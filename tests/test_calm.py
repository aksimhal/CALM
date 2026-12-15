"""Tests: python -m unittest discover tests"""

import tempfile
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

from calm import CALM, load_patients
from calm import tensorfile
from calm.data import drop_repeated_rows, mayo_2020, read_cohort
from calm.evaluate import auc, dynamic_c, global_c, km_event_rate
from calm.features import N_INPUTS, compute_features
from calm.features import Standardizer
from calm.model import CALMEnsemble
from calm.score import arm_for, released_weights_available
from calm.train import arm_patients, cross_validate

SYNTHETIC = Path(__file__).resolve().parents[1] / 'data' / 'synthetic_dataset.csv'


class Features(unittest.TestCase):

    def setUp(self):
        self.patient = load_patients(SYNTHETIC, require_outcome=False)[0]

    def test_shape(self):
        x = compute_features(self.patient.labs, self.patient.visit_days)
        self.assertEqual(x.shape, (len(self.patient.visit_days), N_INPUTS))
        self.assertEqual(x.dtype, np.float32)

    def test_later_visits_do_not_change_earlier_inputs(self):
        p = self.patient
        full = compute_features(p.labs, p.visit_days)
        for k in range(2, len(p.visit_days)):
            np.testing.assert_array_equal(
                compute_features(p.labs[:k], p.visit_days[:k]), full[:k])

    def test_missing_values_carried_forward(self):
        labs = np.array([[5.0, 1.0, 7.0, 13.0, 4.0, 1.0],
                         [np.nan, 1.0, 7.0, 13.0, 4.0, 1.0]])
        x = compute_features(labs, np.array([0, 100]))
        self.assertEqual(x[1, 0], x[0, 0])


class Data(unittest.TestCase):

    def test_repeated_rows_dropped(self):
        df = pd.DataFrame({
            'patient_id': ['a'] * 3, 'diagnosis_date': ['2020-01-01'] * 3,
            'visit_date': ['2020-01-05', '2020-04-05', '2020-07-05'],
            'involved_flc_mg_dl': [5, 5, 6], 'uninvolved_flc_mg_dl': [1, 1, 1],
            'total_protein_g_dl': [7, 7, 7], 'hemoglobin_g_dl': [13, 13, 13],
            'albumin_g_dl': [4, 4, 4], 'm_spike_g_dl': [1, 1, 1]})
        self.assertEqual(len(drop_repeated_rows(read_cohort(df))), 2)

    def test_mayo(self):
        self.assertEqual(mayo_2020(1.0, 5.0, 1.0, 10), 0)
        self.assertEqual(mayo_2020(2.5, 5.0, 1.0, 10), 1)
        self.assertEqual(mayo_2020(2.5, 30.0, 1.0, 25), 2)
        self.assertEqual(mayo_2020(np.nan, np.nan, np.nan, np.nan), 0)


class ModelFiles(unittest.TestCase):

    def test_tensorfile_round_trip(self):
        a = {'w': np.random.default_rng(0).normal(size=(3, 4)).astype(np.float32),
             'n': np.arange(5, dtype=np.int64)}
        with tempfile.TemporaryDirectory() as d:
            tensorfile.save(a, Path(d) / 't.safetensors')
            b = tensorfile.load(Path(d) / 't.safetensors')
        for k in a:
            np.testing.assert_array_equal(a[k], b[k])

    def test_save_load_round_trip(self):
        patients = load_patients(SYNTHETIC, require_outcome=False)[:20]
        X = np.concatenate([compute_features(p.labs, p.visit_days)
                            for p in patients])
        model = CALM('calm_blood', CALMEnsemble(n_networks=2, input_size=N_INPUTS),
                     Standardizer.fit(X))
        with tempfile.TemporaryDirectory() as d:
            model.save(Path(d) / 'calm_blood')
            again = CALM.load('calm_blood', Path(d) / 'calm_blood')
        p = patients[0]
        self.assertEqual(model.score_at(p, None), again.score_at(p, None))


@unittest.skipUnless(released_weights_available(),
                     'released weights are available upon publication')
class ReleasedModel(unittest.TestCase):
    """Scores of the released model on synthetic-patients, day 450."""

    EXPECTED = {
        'SYN-0001': ('calm', -3.592887544631958, 'Low', 0.027249970769688898),
        'SYN-0002': ('calm', -3.5804059982299803, 'Low', 0.027543798122793537),
        'SYN-0005': ('calm_blood', -0.9826809525489807, 'High', 0.23142550257916003),
    }

    def test_scores(self):
        models = {a: CALM.load(a) for a in ('calm', 'calm_blood')}
        patients = {p.patient_id: p for p in
                    load_patients(SYNTHETIC, require_outcome=False)}
        for pid, (arm, raw, zone, prob) in self.EXPECTED.items():
            p = patients[pid]
            self.assertEqual(arm_for(p), arm)
            row = next(r for r in models[arm].assess(p) if r['day'] == 450)
            self.assertAlmostEqual(row['raw'], raw, places=5)
            self.assertEqual(row['zone'], zone)
            self.assertAlmostEqual(row['prob_2yr'], prob, places=5)


class Measures(unittest.TestCase):

    def test_global_c(self):
        days = np.array([100.0, 200.0, 300.0, 400.0])
        events = np.array([1.0, 1.0, 0.0, 0.0])
        self.assertEqual(global_c(np.array([4.0, 3.0, 2.0, 1.0]), days, events), 1.0)
        self.assertEqual(global_c(np.array([1.0, 2.0, 3.0, 4.0]), days, events), 0.0)

    def test_dynamic_c(self):
        grid = np.array([90, 180, 270])
        days = np.array([200.0, 400.0])
        events = np.array([1.0, 0.0])
        M = np.array([[2.0, 3.0, np.nan], [1.0, 1.0, 1.0]])
        self.assertEqual(dynamic_c(M, grid, days, events), 1.0)

    def test_auc(self):
        self.assertEqual(auc([0, 0, 1, 1], [0.1, 0.4, 0.35, 0.8]), 0.75)
        self.assertEqual(auc([0, 1], [0.5, 0.5]), 0.5)

    def test_km(self):
        self.assertAlmostEqual(km_event_rate([1.0, 3.0], [1, 0]), 0.5)


class Training(unittest.TestCase):

    def test_cross_validation_runs(self):
        patients = arm_patients(load_patients(SYNTHETIC)[:40], 'calm_blood')
        cv = cross_validate(patients, 'calm_blood', max_epochs=1, log=None)
        self.assertEqual(len(cv.model.ensemble.networks), 5)
        self.assertEqual(cv.oof_scores.shape, (len(patients), len(cv.grid)))
        self.assertTrue(np.isfinite(cv.oof_full).all())


if __name__ == '__main__':
    unittest.main()

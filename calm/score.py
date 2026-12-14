"""
Scoring patients with a CALM model.

A model has two arms. CALM uses bone marrow plasma cells (BMPC) and the
Mayo 20/2/20 group; CALM-Blood uses blood tests only and is used when no
BMPC result exists. Every 90 days from diagnosis, CALM reads all labs up to
that day and gives:

    raw          the ensemble's risk score
    calibrated   the raw score recentered for time since diagnosis: the
                 cohort's average score falls as follow-up lengthens, so each
                 assessment day's average is brought back to the 6-month
                 average before zones are applied
    zone         Low / Intermediate / High
    prob_2yr     probability of progression within 2 years

An assessment needs at least two visits on or before its day.
"""

from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
import torch

from calm import tensorfile
from calm.data import Patient, load_patients
from calm.features import N_INPUTS, Standardizer, compute_features
from calm.model import CALMEnsemble

ARMS = {
    'calm': {'label': 'CALM', 'static': True, 'mayo': True},
    'calm_blood': {'label': 'CALM-Blood', 'static': False, 'mayo': False},
}
WEIGHTS_DIR = Path(__file__).resolve().parent / 'weights'
RELEASED_WEIGHTS_MISSING = (
    'The released CALM weights are not in this repository yet: they will be '
    'available upon publication (see calm/weights/README.md). Until then, '
    'train a model with `calm train` and load it from the directory it '
    'writes (`--model DIR`, or CALM.load(arm, DIR / arm)).')


def released_weights_available():
    """True when the released model's weight files are installed."""
    return all((WEIGHTS_DIR / arm).with_suffix('.safetensors').exists()
               for arm in ARMS)
ASSESSMENT_INTERVAL_DAYS = 90
MIN_VISITS = 2
ZONES = ('Low', 'Intermediate', 'High')


def arm_for(patient: Patient) -> str:
    return 'calm_blood' if np.isnan(patient.bmpc) else 'calm'


def network_inputs(seq, visit_days, bmpc, mayo_group, standardizer,
                   static_standardizer):
    """Tensors for one patient's visit sequence (batch of one)."""
    # Column-major, the layout the released scores were computed with; the
    # matrix product rounds the last bit differently for row-major input.
    x = torch.FloatTensor(np.asfortranarray(standardizer.transform(seq))).unsqueeze(0)
    length = torch.LongTensor([len(seq)])
    days = torch.FloatTensor(np.asarray(visit_days, np.float32)).unsqueeze(0)
    static = None
    if static_standardizer is not None:
        sv = np.nan_to_num(np.array([[bmpc]], dtype=np.float32), nan=0.0)
        static = torch.FloatTensor(static_standardizer.transform(sv))
    mayo = torch.LongTensor([int(mayo_group)])
    return x, length, days, static, mayo


class CALM:
    """One arm of a CALM model: networks, input scaling and calibration."""

    def __init__(self, arm, ensemble, standardizer, static_standardizer=None,
                 calibration=None):
        self.arm = arm
        self.ensemble = ensemble.eval()
        self.standardizer = standardizer
        self.static_standardizer = static_standardizer
        self.calibration = calibration

    # ------------------------------------------------------------ files
    @classmethod
    def load(cls, arm='calm', path=None):
        """
        Load an arm. ``path`` is the file stem of a model written by
        ``save`` (``<path>.safetensors`` + ``<path>.json``); by default the
        released model (available upon publication).
        """
        if path is None and not released_weights_available():
            raise FileNotFoundError(RELEASED_WEIGHTS_MISSING)
        stem = Path(path) if path is not None else WEIGHTS_DIR / arm
        with open(stem.with_suffix('.json')) as f:
            meta = json.load(f)
        spec = ARMS[meta['arm']]
        ensemble = CALMEnsemble(n_networks=meta['n_networks'],
                                input_size=N_INPUTS,
                                static_size=1 if spec['static'] else 0,
                                use_mayo=spec['mayo'])
        state = {k: torch.from_numpy(v) for k, v in
                 tensorfile.load(stem.with_suffix('.safetensors')).items()}
        ensemble.load_state_dict(state)
        static = meta.get('static_standardizer')
        return cls(meta['arm'], ensemble,
                   Standardizer.from_dict(meta['standardizer']),
                   Standardizer.from_dict(static) if static else None,
                   meta.get('calibration'))

    def save(self, path):
        """Write ``<path>.safetensors`` (weights) and ``<path>.json``."""
        stem = Path(path)
        stem.parent.mkdir(parents=True, exist_ok=True)
        tensorfile.save({k: v.detach().cpu().numpy() for k, v in
                         self.ensemble.state_dict().items()},
                        stem.with_suffix('.safetensors'))
        meta = {'model': ARMS[self.arm]['label'], 'arm': self.arm,
                'n_networks': len(self.ensemble.networks),
                'inputs_per_visit': N_INPUTS,
                'static_inputs': ['bmpc_pct'] if ARMS[self.arm]['static'] else [],
                'uses_mayo_2020_group': ARMS[self.arm]['mayo'],
                'assessment_interval_days': ASSESSMENT_INTERVAL_DAYS,
                'standardizer': self.standardizer.to_dict()}
        if self.static_standardizer is not None:
            meta['static_standardizer'] = self.static_standardizer.to_dict()
        if self.calibration is not None:
            meta['calibration'] = self.calibration
        with open(stem.with_suffix('.json'), 'w') as f:
            json.dump(meta, f, indent=1)

    # ------------------------------------------------------------ scores
    def raw_score(self, labs, visit_days, bmpc=np.nan, mayo_group=1,
                  network=None):
        """
        Raw score for a visit sequence (all visits are used). ``network``
        picks one of the ensemble's networks; by default their mean.
        """
        seq = compute_features(labs, visit_days)
        inputs = network_inputs(seq, visit_days, bmpc, mayo_group,
                                self.standardizer, self.static_standardizer)
        nets = self.ensemble.networks if network is None \
            else [self.ensemble.networks[network]]
        with torch.no_grad():
            scores = [net(*inputs).squeeze().item() for net in nets]
        return float(np.mean(scores))

    def score_at(self, patient: Patient, day, network=None):
        """Raw score from the visits on or before ``day`` (None = all);
        NaN with fewer than two such visits."""
        keep = slice(None) if day is None else patient.visit_days <= day
        days = patient.visit_days[keep]
        if len(days) < MIN_VISITS:
            return float('nan')
        return self.raw_score(patient.labs[keep], days, patient.bmpc,
                              patient.mayo_group, network)

    def calibrate(self, raw, day):
        drift = self.calibration['drift']
        table = {int(k): v for k, v in drift['table'].items()}
        keys = np.array(sorted(table))
        nearest = int(keys[np.argmin(np.abs(keys - day))])
        return float(raw - table[nearest] + drift['reference_mean'])

    def zone(self, calibrated):
        z = self.calibration['zone_boundaries']
        if calibrated < z['low']:
            return ZONES[0]
        return ZONES[2] if calibrated >= z['high'] else ZONES[1]

    def prob_2yr(self, calibrated):
        p = self.calibration['platt']
        return float(1 / (1 + np.exp(-(p['a'] * calibrated + p['b']))))

    def assess(self, patient: Patient, until_day=None):
        """
        Every 90-day assessment from diagnosis up to the last visit (or up
        to, not including, ``until_day``), as a list of dicts.
        """
        last = until_day if until_day is not None else patient.visit_days[-1] + 1
        rows = []
        day = ASSESSMENT_INTERVAL_DAYS
        while day < last:
            raw = self.score_at(patient, day)
            if not np.isnan(raw):
                cal = self.calibrate(raw, day)
                rows.append({'patient_id': patient.patient_id,
                             'model': ARMS[self.arm]['label'],
                             'day': day, 'raw': raw, 'calibrated': cal,
                             'zone': self.zone(cal),
                             'prob_2yr': self.prob_2yr(cal),
                             'n_visits': int((patient.visit_days <= day).sum())})
            day += ASSESSMENT_INTERVAL_DAYS
        return rows


def score_cohort(source, models=None) -> pd.DataFrame:
    """
    Assessments for every patient in a cohort file (or DataFrame), each
    patient scored by CALM when BMPC is available, else by CALM-Blood.
    """
    models = models or {arm: CALM.load(arm) for arm in ARMS}
    rows = []
    for p in load_patients(source, require_outcome=False):
        rows += models[arm_for(p)].assess(p)
    return pd.DataFrame(rows)

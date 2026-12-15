"""
The synthetic dataset: synthetic-patients for trying the code end to end.

Nothing here is fitted to patient data. Every parameter is a hand-set,
typical value. Each synthetic-patient gets first-visit labs, a Mayo 20/2/20 group and
a progression time drawn from that group's rough 2-year rate. Labs are then
drawn about every 3 months. Before progression, the involved free light
chain, M-spike and total protein climb, and hemoglobin and albumin drift
down. Some synthetic-patients who never progress have a smaller rise or a short-lived
jump. Results on this dataset show that the code runs; they say nothing
about how CALM performs on real patients.

    calm synthetic -o synthetic_dataset.csv
"""

from __future__ import annotations

import numpy as np
import pandas as pd

N_PATIENTS = 400
SEED = 42
# rough yearly progression hazard by Mayo 20/2/20 points (0, 1, 2+), set so
# 2-year rates are near 6%, 18% and 44%
HAZARD_PER_YEAR = (0.032, 0.10, 0.29)
VISIT_EVERY_DAYS = 91
VISIT_JITTER_DAYS = 18
NOISE_SD = {'involved_flc_mg_dl': 0.08, 'uninvolved_flc_mg_dl': 0.08,
            'm_spike_g_dl': 0.05, 'total_protein_g_dl': 0.025,
            'albumin_g_dl': 0.03, 'hemoglobin_g_dl': 0.03}
MISSING_RATE = 0.04
NO_BMPC_RATE = 0.15


def _ramp(days, start, end):
    """0 before ``start``, rising smoothly to 1 at ``end``."""
    t = np.clip((days - start) / max(end - start, 1.0), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def _patient(rng, number):
    light_chain_only = rng.random() < 0.12
    spike0 = 0.0 if light_chain_only else float(np.clip(rng.lognormal(np.log(1.3), 0.5), 0.2, 4.5))
    involved0 = float(rng.lognormal(np.log(4.0 if not light_chain_only else 12.0), 0.9))
    uninvolved0 = float(rng.lognormal(np.log(1.0), 0.35))
    bmpc = float(np.clip(rng.normal(22, 10), 10, 59))
    points = int(spike0 > 2) + int(involved0 / uninvolved0 > 20) + int(bmpc > 20)
    hazard = HAZARD_PER_YEAR[min(points, 2)] * np.exp(rng.normal(0, 0.5))
    progression_years = rng.exponential(1 / hazard)
    followup_years = rng.uniform(1.0, 10.0)
    progressed = progression_years < followup_years
    end_day = (progression_years if progressed else followup_years) * 365.25

    base = {'involved_flc_mg_dl': involved0, 'uninvolved_flc_mg_dl': uninvolved0,
            'm_spike_g_dl': spike0,
            'total_protein_g_dl': 6.9 + 0.75 * spike0 + rng.normal(0, 0.35),
            'albumin_g_dl': rng.normal(4.1, 0.3),
            'hemoglobin_g_dl': rng.normal(13.4, 1.1)}
    fold = {m: 1.0 for m in base}
    start = end = end_day
    if progressed:
        lead = rng.uniform(1.0, 3.0) * 365.25
        start, end = max(end_day - lead, 0.0), end_day
        fold.update({'involved_flc_mg_dl': rng.uniform(2.0, 6.0),
                     'm_spike_g_dl': rng.uniform(1.4, 2.4),
                     'total_protein_g_dl': rng.uniform(1.08, 1.25),
                     'hemoglobin_g_dl': rng.uniform(0.82, 0.93),
                     'albumin_g_dl': rng.uniform(0.86, 0.96)})
    elif rng.random() < 0.25:
        start = rng.uniform(0.0, end_day)
        end = start + rng.uniform(2.0, 5.0) * 365.25
        fold.update({'involved_flc_mg_dl': rng.uniform(1.2, 1.8),
                     'm_spike_g_dl': rng.uniform(1.1, 1.4)})
    bump = None
    if not progressed and rng.random() < 0.15:
        bump = (rng.uniform(0.0, end_day), rng.uniform(1.8, 3.0), rng.uniform(40, 90))

    days, d = [], int(rng.integers(5, 60))
    stop = end_day - (rng.uniform(15, 60) if progressed else 0)
    while d <= stop:
        days.append(d)
        d += VISIT_EVERY_DAYS + int(rng.integers(-VISIT_JITTER_DAYS, VISIT_JITTER_DAYS + 1))
    days = np.array(days, float)

    labs = {}
    for m, v0 in base.items():
        v = v0 * (1 + (fold[m] - 1) * _ramp(days, start, end))
        if bump is not None and m in ('involved_flc_mg_dl', 'uninvolved_flc_mg_dl'):
            day, size, width = bump
            v = v * (1 + (size - 1) * np.exp(-((days - day) / width) ** 2))
        v = v * np.exp(rng.normal(0, NOISE_SD[m], len(days)))
        v = np.round(np.maximum(v, 0.0), 2)
        v[rng.random(len(days)) < MISSING_RATE] = np.nan
        labs[m] = v

    diagnosis = pd.Timestamp('2012-01-01') + pd.Timedelta(days=int(rng.integers(0, 6 * 365)))
    rows = pd.DataFrame({
        'patient_id': f'SYN-{number:04d}',
        'diagnosis_date': diagnosis.date(),
        'visit_date': [(diagnosis + pd.Timedelta(days=int(x))).date() for x in days],
        **labs,
        'bmpc_pct': np.nan if rng.random() < NO_BMPC_RATE else round(bmpc),
        'progressed': int(progressed),
        'progression_date': (diagnosis + pd.Timedelta(days=int(end_day))).date()
        if progressed else None,
    })
    return rows


def generate(n_patients=N_PATIENTS, seed=SEED) -> pd.DataFrame:
    """The synthetic dataset as a cohort-file DataFrame."""
    rng = np.random.default_rng(seed)
    frames = []
    while len(frames) < n_patients:
        rows = _patient(rng, len(frames) + 1)
        if len(rows):           # progressed before a first visit: redraw
            frames.append(rows)
    columns = ['patient_id', 'diagnosis_date', 'visit_date',
               'involved_flc_mg_dl', 'uninvolved_flc_mg_dl', 'm_spike_g_dl',
               'total_protein_g_dl', 'albumin_g_dl', 'hemoglobin_g_dl',
               'bmpc_pct', 'progressed', 'progression_date']
    return pd.concat(frames, ignore_index=True)[columns]

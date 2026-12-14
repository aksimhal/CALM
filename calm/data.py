"""
Reading a cohort file into patients.

A cohort file is a CSV with one row per visit (laboratory draw). Columns:

    patient_id             any identifier
    diagnosis_date         date of smoldering myeloma diagnosis
    visit_date             date of the laboratory draw
    involved_flc_mg_dl     involved serum free light chain, mg/dL
    uninvolved_flc_mg_dl   uninvolved serum free light chain, mg/dL
    m_spike_g_dl           serum M-spike, g/dL
    total_protein_g_dl     serum total protein, g/dL
    albumin_g_dl           serum albumin, g/dL
    hemoglobin_g_dl        hemoglobin, g/dL
    bmpc_pct               bone marrow plasma cells at diagnosis, % (optional;
                           CALM-Blood is used when it is missing)
    progressed             1 if the patient progressed to multiple myeloma,
                           else 0 (needed for training and evaluation only)
    progression_date       date of progression (needed when progressed = 1)
    mayo_2020_group        optional Mayo 20/2/20 group (0 low, 1 intermediate,
                           2 high, or the words); computed from first-visit
                           labs and bmpc_pct when absent

Missing lab values are allowed. Per-patient values (diagnosis date, BMPC,
outcome) are read from the patient's first row.
"""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pandas as pd

# The six inputs in the order the model reads them.
MARKERS = ('involved_flc_mg_dl', 'uninvolved_flc_mg_dl', 'total_protein_g_dl',
           'hemoglobin_g_dl', 'albumin_g_dl', 'm_spike_g_dl')
REQUIRED = ('patient_id', 'diagnosis_date', 'visit_date') + MARKERS
OUTCOME = ('progressed', 'progression_date')

MIN_VISITS = 2              # a patient needs two visits to be scored
MIN_FOLLOWUP_DAYS = 90      # and follow-up to the first assessment point
MAYO_WORDS = {'low': 0, 'intermediate': 1, 'high': 2}


@dataclass
class Patient:
    """One patient's visits, ready for the model."""
    patient_id: object
    visit_days: np.ndarray      # (T,) days from diagnosis, int64, ascending
    labs: np.ndarray            # (T, 6) float64 in MARKERS order, NaN = missing
    bmpc: float                 # NaN when not available
    mayo_group: int             # Mayo 20/2/20 group, 0/1/2
    event_days: float = np.nan  # days from diagnosis to progression or last visit
    event: float = 0.0          # 1.0 progressed, 0.0 censored


def read_cohort(source) -> pd.DataFrame:
    """Read and check a cohort CSV (or take a DataFrame); dates parsed,
    labs numeric, rows sorted by patient and visit date."""
    df = source.copy() if isinstance(source, pd.DataFrame) else \
        pd.read_csv(Path(source))
    missing = [c for c in REQUIRED if c not in df.columns]
    if missing:
        raise ValueError(f'cohort file is missing columns: {missing}')
    for c in ('diagnosis_date', 'visit_date', 'progression_date'):
        if c in df.columns:
            df[c] = pd.to_datetime(df[c])
    for c in MARKERS + ('bmpc_pct',):
        if c in df.columns:
            df[c] = pd.to_numeric(df[c], errors='coerce')
    return df.sort_values(['patient_id', 'visit_date'], kind='stable')


def drop_repeated_rows(df: pd.DataFrame) -> pd.DataFrame:
    """
    Drop rows on which none of the six markers changed from the patient's
    previous row: a blood count drawn without a protein panel, or values
    carried forward at export. They hold no new measurement, so a visit
    always means one.
    """
    prev = df.groupby('patient_id')[list(MARKERS)].shift(1)
    cur = df[list(MARKERS)]
    same = (cur.values == prev.values) | (cur.isna().values & prev.isna().values)
    repeat = same.all(axis=1) & prev[MARKERS[0]].notna().values
    return df[~repeat].copy()


def mayo_2020(m_spike, involved, uninvolved, bmpc) -> int:
    """Mayo 20/2/20 group from first-visit labs: one point each for M-spike
    > 2 g/dL, involved/uninvolved FLC ratio > 20, BMPC > 20%."""
    points = 0
    points += bool(m_spike > 2)
    points += bool(uninvolved > 0 and involved / uninvolved > 20)
    points += bool(bmpc > 20)
    return min(points, 2)


def _mayo_group(rows: pd.DataFrame, labs: np.ndarray, bmpc: float) -> int:
    if 'mayo_2020_group' in rows.columns:
        v = rows['mayo_2020_group'].iloc[0]
        if isinstance(v, str):
            return MAYO_WORDS[v.strip().lower()]
        if pd.notna(v):
            return int(v)
    inv, uninv, _, _, _, spike = labs[0]
    return mayo_2020(spike, inv, uninv, bmpc)


def to_patient(rows: pd.DataFrame) -> Patient:
    """One patient's rows (sorted by visit date) as a Patient; outcome
    fields are left empty when the file has no outcome columns."""
    diag = rows['diagnosis_date'].iloc[0]
    days = (rows['visit_date'] - diag).dt.days.values.astype(np.int64)
    labs = rows[list(MARKERS)].values.astype(np.float64)
    bmpc = float(rows['bmpc_pct'].iloc[0]) if 'bmpc_pct' in rows.columns \
        else np.nan
    p = Patient(rows['patient_id'].iloc[0], days, labs, bmpc,
                _mayo_group(rows, labs, bmpc))
    if 'progressed' in rows.columns:
        progressed = rows['progressed'].iloc[0] == 1
        prog_date = rows['progression_date'].iloc[0] \
            if 'progression_date' in rows.columns else pd.NaT
        if progressed and pd.notna(prog_date):
            p.event_days, p.event = float((prog_date - diag).days), 1.0
        else:
            p.event_days, p.event = float(days[-1]), 0.0
    return p


def load_patients(source, require_outcome=True) -> list[Patient]:
    """
    Patients from a cohort file, after dropping repeated rows. With
    ``require_outcome`` (training and evaluation), only patients with at
    least two visits and follow-up reaching the first assessment point
    (90 days) are kept.
    """
    df = drop_repeated_rows(read_cohort(source))
    if require_outcome and 'progressed' not in df.columns:
        raise ValueError('training and evaluation need a progressed column')
    patients = [to_patient(rows) for _, rows in df.groupby('patient_id',
                                                           sort=True)]
    if not require_outcome:
        return patients
    return [p for p in patients
            if len(p.visit_days) >= MIN_VISITS
            and p.event_days >= MIN_FOLLOWUP_DAYS]

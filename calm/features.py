"""
The 29 model inputs per visit.

Each of seven series (the six labs plus the log involved/uninvolved FLC
ratio) gives four channels, all computed from that visit and earlier ones
only, so a patient's inputs at a visit never change when later visits arrive:

    level     log(value + 0.01), carried forward over missing values
    delta     level minus the patient's own baseline (mean of the first two
              visits)
    retreat   level minus its running maximum (0 at a new peak, negative
              once the value falls back)
    change    level minus the level at the most recent visit at least 3
              months earlier (0 until such a visit exists)

plus one M-spike indicator (M-spike > 0.05 g/dL), which separates
light-chain-only disease from a small M-spike: 7 x 4 + 1 = 29.
"""

from __future__ import annotations

import numpy as np

from calm.data import MARKERS

EPS = 0.01
CHANGE_WINDOW_DAYS = 3 * 30.44
SPIKE_PRESENT_G_DL = 0.05
N_INPUTS = 29

SERIES = ('involved_flc', 'uninvolved_flc', 'total_protein', 'hemoglobin',
          'albumin', 'm_spike', 'flc_ratio')
CHANNELS = ('level', 'delta', 'retreat', 'change')
INPUT_NAMES = [f'{s}:{c}' for c in CHANNELS for s in SERIES] + ['m_spike_present']


def _carry_forward(col: np.ndarray) -> None:
    """Fill missing values with the last observed one, in place."""
    last = np.nan
    for j in range(len(col)):
        if not np.isnan(col[j]):
            last = col[j]
        elif not np.isnan(last):
            col[j] = last


def _change(levels: np.ndarray, days: np.ndarray) -> np.ndarray:
    out = np.zeros_like(levels)
    for i in range(len(days)):
        past = np.where(days <= days[i] - CHANGE_WINDOW_DAYS)[0]
        if len(past):
            out[i] = levels[i] - levels[past[-1]]
    return out


def compute_features(labs: np.ndarray, visit_days: np.ndarray) -> np.ndarray:
    """
    (T, 29) float32 inputs for one patient.

    labs        (T, 6) raw values in ``calm.data.MARKERS`` order, NaN = missing
    visit_days  (T,) days from diagnosis, ascending
    """
    labs = np.asarray(labs, dtype=np.float64)
    with np.errstate(invalid='ignore'):
        log_labs = np.log(np.clip(labs, 0.0, None) + EPS)
    ratio = log_labs[:, 0] - log_labs[:, 1]
    levels = np.column_stack([log_labs, ratio])
    for j in range(levels.shape[1]):
        _carry_forward(levels[:, j])
    levels = np.nan_to_num(levels, nan=0.0)

    baseline = levels[:min(2, len(levels))].mean(axis=0)
    delta = levels - baseline
    retreat = levels - np.maximum.accumulate(levels, axis=0)

    days = np.asarray(visit_days, dtype=np.int64)
    days = (days - days[0]).astype(np.float64)
    change = _change(levels, days)

    spike = labs[:, MARKERS.index('m_spike_g_dl')]
    spike_present = np.nan_to_num((spike > SPIKE_PRESENT_G_DL).astype(np.float64),
                                  nan=0.0)

    out = np.concatenate([levels, delta, retreat, change, spike_present[:, None]],
                         axis=1)
    return out.astype(np.float32)


class Standardizer:
    """Per-input centering and scaling (population SD), fitted once on the
    whole training cohort. Arithmetic matches scikit-learn's StandardScaler
    so the released weights see exactly the inputs they were trained on."""

    def __init__(self, mean, scale):
        self.mean = np.asarray(mean, dtype=np.float64)
        self.scale = np.asarray(scale, dtype=np.float64)

    @classmethod
    def fit(cls, X):
        X = np.asarray(X)
        n = X.shape[0]
        total = np.sum(X, axis=0, dtype=np.float64)
        mean = total / n
        centered = X - mean
        correction = np.sum(centered, axis=0, dtype=np.float64)
        centered **= 2
        var = (np.sum(centered, axis=0, dtype=np.float64)
               - correction ** 2 / n) / n
        scale = np.sqrt(var)
        scale[scale < 10 * np.finfo(scale.dtype).eps] = 1.0
        return cls(mean, scale)

    def transform(self, X):
        """Standardized float32 inputs (statistics rounded to float32 first)."""
        X = np.array(X, dtype=np.float32)
        X -= self.mean.astype(np.float32)
        X /= self.scale.astype(np.float32)
        return X

    def to_dict(self):
        return {'mean': self.mean.tolist(), 'scale': self.scale.tolist()}

    @classmethod
    def from_dict(cls, d):
        return cls(d['mean'], d['scale'])

"""
Performance measures.

global C    Harrell's C on one score per patient, from their full history,
            against time from diagnosis to progression or censoring. It asks
            whether patients who progress sooner have higher scores.

dynamic C   Antolini's time-dependent C on the 90-day assessments. For each
            patient who progresses, their score at the last assessment
            before progression is compared with the scores, at that same
            assessment, of every patient still free of progression later.
            It asks whether, at the moment it matters, the patient about to
            progress ranks above those who are not.

td-AUC      At an assessment (6, 12, 24, 36, 48 months), the AUC separating
            patients who progress within the next 24 months from those
            followed past 24 months without progression (patients censored
            inside the window are left out); reported per assessment and as
            the mean.

Confidence intervals: 2.5th and 97.5th percentiles over 500 patient-level
bootstrap resamples (seed 42), the same resamples for every measure.
"""

from __future__ import annotations

import numpy as np

ASSESSMENT_INTERVAL_DAYS = 90
TD_AUC_MONTHS = (6, 12, 24, 36, 48)
TD_AUC_HORIZON_MONTHS = 24
DAYS_PER_MONTH = 30.44
N_BOOT = 500
SEED = 42


def global_c(scores, event_days, events, idx=None):
    idx = np.arange(len(event_days)) if idx is None else idx
    s, t, e = scores[idx], event_days[idx], events[idx]
    concordant = ties = pairs = 0.0
    for a in range(len(idx)):
        if e[a] != 1.0 or np.isnan(s[a]):
            continue
        later = (t > t[a]) & ~np.isnan(s)
        concordant += np.sum(s[a] > s[later])
        ties += np.sum(s[a] == s[later])
        pairs += later.sum()
    return (concordant + 0.5 * ties) / pairs if pairs else np.nan


def dynamic_c(M, grid, event_days, events, idx=None):
    idx = np.arange(len(event_days)) if idx is None else idx
    column = {int(d): k for k, d in enumerate(grid)}
    t, e = event_days[idx], events[idx]
    concordant = ties = pairs = 0.0
    for a in range(len(idx)):
        if e[a] != 1.0:
            continue
        day = int(t[a] // ASSESSMENT_INTERVAL_DAYS) * ASSESSMENT_INTERVAL_DAYS
        if day not in column:
            continue
        k = column[day]
        s_i = M[idx[a], k]
        if np.isnan(s_i):
            continue
        s_j = M[idx[t > t[a]], k]
        s_j = s_j[~np.isnan(s_j)]
        concordant += np.sum(s_i > s_j)
        ties += np.sum(s_i == s_j)
        pairs += len(s_j)
    return (concordant + 0.5 * ties) / pairs if pairs else np.nan


def auc(labels, scores):
    """Area under the ROC curve (ties count one half)."""
    labels, scores = np.asarray(labels), np.asarray(scores, float)
    _, inverse, counts = np.unique(scores, return_inverse=True,
                                   return_counts=True)
    ranks = (np.cumsum(counts) - (counts - 1) / 2)[inverse]
    n1, n0 = int((labels == 1).sum()), int((labels == 0).sum())
    return (ranks[labels == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)


def td_auc(M, grid, event_days, events, months,
           horizon_months=TD_AUC_HORIZON_MONTHS, idx=None):
    day = int(round(months * DAYS_PER_MONTH / ASSESSMENT_INTERVAL_DAYS)) \
        * ASSESSMENT_INTERVAL_DAYS
    column = {int(d): k for k, d in enumerate(grid)}
    if day not in column:
        return np.nan
    horizon = int(horizon_months * DAYS_PER_MONTH)
    label = np.full(len(event_days), -1)
    label[(events == 1.0) & (event_days > day)
          & (event_days <= day + horizon)] = 1
    label[event_days > day + horizon] = 0
    s = M[:, column[day]]
    idx = np.arange(len(event_days)) if idx is None else idx
    sel = idx[((label >= 0) & ~np.isnan(s))[idx]]
    if len(np.unique(label[sel])) < 2:
        return np.nan
    return auc(label[sel], s[sel])


def km_event_rate(years, events, horizon_years=2.0):
    """Kaplan-Meier probability of progression by ``horizon_years``."""
    years, events = np.asarray(years, float), np.asarray(events)
    order = np.argsort(years)
    surv, at_risk = 1.0, len(years)
    for t, e in zip(years[order], events[order]):
        if t > horizon_years:
            break
        if e:
            surv *= 1 - 1 / at_risk
        at_risk -= 1
    return 1 - surv


def evaluate(M, full, grid, event_days, events, n_boot=N_BOOT, seed=SEED):
    """
    Global C, dynamic C and td-AUC with bootstrap intervals.

    M      (n_patients, n_days) raw scores on the assessment grid
    full   (n_patients,) full-history scores
    """
    event_days = np.asarray(event_days, float)
    events = np.asarray(events, float)
    measures = {
        'global_c': lambda i: global_c(full, event_days, events, i),
        'dynamic_c': lambda i: dynamic_c(M, grid, event_days, events, i),
    }
    for m in TD_AUC_MONTHS:
        measures[f'td_auc_{m}mo'] = (lambda i, m=m: td_auc(
            M, grid, event_days, events, m, idx=i))

    def td_auc_mean(i):
        return np.nanmean([measures[f'td_auc_{m}mo'](i) for m in TD_AUC_MONTHS])

    measures['td_auc_mean'] = td_auc_mean
    n = len(event_days)
    rng = np.random.default_rng(seed)
    resamples = [rng.integers(0, n, n) for _ in range(n_boot)]
    out = {'patients': n, 'progressions': int(events.sum())}
    for name, fn in measures.items():
        boots = np.array([fn(i) for i in resamples])
        lo, hi = np.nanpercentile(boots, [2.5, 97.5])
        out[name] = {'value': float(fn(None)), 'ci': [float(lo), float(hi)]}
    return out

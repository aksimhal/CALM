"""
Calibration, fitted on out-of-fold scores.

1. Drift table: the mean raw score among patients still at risk at each
   90-day assessment (days with at least 20 scored patients). A score is
   recentered by subtracting its day's mean and adding the 6-month mean, so
   one set of zone boundaries holds throughout follow-up.

2. Zones: Low / Intermediate / High boundaries on recentered 6-month
   scores, chosen so each zone's 2-year progression rate (Kaplan-Meier)
   matches the Mayo 20/2/20 low / intermediate / high rates (6.2%, 17.9%,
   44.2%). A grid search over boundary pairs keeps pairs within 1
   percentage point of all three rates and picks the one placing the most
   patients in Low or High; if no pair is that close, the pair with the
   smallest squared error.

3. Two-year probability: a logistic map from recentered score to
   progression within 24 months, fitted on every (patient, assessment) pair
   whose 24-month outcome is known.
"""

from __future__ import annotations

import numpy as np

from calm.evaluate import km_event_rate

REFERENCE_DAY = 180
MIN_PATIENTS_PER_DAY = 20
TARGET_2YR_RATES = {'low': 0.062, 'int': 0.179, 'high': 0.442}
RATE_TOLERANCE = 0.010
MIN_ZONE_PATIENTS = 15
MIN_BOUNDARY_GAP = 0.3
N_CANDIDATES = 160
HORIZON_DAYS = int(24 * 30.44)


def drift_table(M, grid):
    """Mean raw score per assessment day; recentering reference = 6 months."""
    means = {}
    for k, day in enumerate(grid):
        col = M[:, k]
        if np.isfinite(col).sum() >= MIN_PATIENTS_PER_DAY:
            means[int(day)] = float(np.nanmean(col))
    days = np.array(sorted(means))
    ref = int(days[np.argmin(np.abs(days - REFERENCE_DAY))])
    return {'reference_day': ref, 'reference_mean': means[ref],
            'table': {str(d): v for d, v in means.items()}}


def recenter(M, grid, drift):
    """Recentered score matrix."""
    table = {int(k): v for k, v in drift['table'].items()}
    days = np.array(sorted(table))
    out = np.full_like(M, np.nan)
    for k, day in enumerate(grid):
        nearest = int(days[np.argmin(np.abs(days - day))])
        out[:, k] = M[:, k] - table[nearest] + drift['reference_mean']
    return out


def fit_zones(scores, years_left, events):
    """Zone boundaries on one assessment day's scores (see module notes)."""
    scores = np.asarray(scores, float)
    events = np.asarray(events, bool)
    years_left = np.asarray(years_left, float)
    lows = np.quantile(scores, np.linspace(0.02, 0.75, N_CANDIDATES))
    highs = np.quantile(scores, np.linspace(0.25, 0.98, N_CANDIDATES))
    target = TARGET_2YR_RATES
    best_err, best_decisive = (None, np.inf), (None, -1)
    for lo in lows:
        for hi in highs:
            if hi <= lo + MIN_BOUNDARY_GAP:
                continue
            zl, zh = scores < lo, scores >= hi
            zi = ~zl & ~zh
            if min(zl.sum(), zi.sum(), zh.sum()) < MIN_ZONE_PATIENTS:
                continue
            rates = (km_event_rate(years_left[zl], events[zl]),
                     km_event_rate(years_left[zi], events[zi]),
                     km_event_rate(years_left[zh], events[zh]))
            goals = (target['low'], target['int'], target['high'])
            err = sum((r - g) ** 2 for r, g in zip(rates, goals))
            if err < best_err[1]:
                best_err = ((float(lo), float(hi)), err)
            if all(abs(r - g) <= RATE_TOLERANCE for r, g in zip(rates, goals)):
                decisive = int(zl.sum() + zh.sum())
                if decisive > best_decisive[1]:
                    best_decisive = ((float(lo), float(hi)), decisive)
    if best_decisive[0] is not None:
        (lo, hi), how = best_decisive[0], 'most decisive within tolerance'
    elif best_err[0] is not None:
        (lo, hi), how = best_err[0], 'smallest squared error'
    else:
        raise ValueError('too few patients at 6 months to fit zones')
    zl, zh = scores < lo, scores >= hi
    zi = ~zl & ~zh
    return {'low': lo, 'high': hi, 'selection': how,
            'rates_2yr': {'low': km_event_rate(years_left[zl], events[zl]),
                          'int': km_event_rate(years_left[zi], events[zi]),
                          'high': km_event_rate(years_left[zh], events[zh])},
            'patients': {'low': int(zl.sum()), 'int': int(zi.sum()),
                         'high': int(zh.sum())}}


def logistic_1d(x, y, max_iter=100, tol=1e-10, ridge=1e-6):
    """Unpenalized one-variable logistic regression by Newton's method
    (``ridge`` only guards the solve). Returns (slope, intercept)."""
    X = np.column_stack([np.asarray(x, float), np.ones(len(x))])
    y = np.asarray(y, float)
    w = np.zeros(2)
    for _ in range(max_iter):
        p = 1 / (1 + np.exp(-(X @ w)))
        grad = X.T @ (p - y) + ridge * w
        hess = (X * (p * (1 - p))[:, None]).T @ X + ridge * np.eye(2)
        step = np.linalg.solve(hess, grad)
        w -= step
        if np.abs(step).max() < tol:
            break
    return float(w[0]), float(w[1])


def fit_prob_2yr(CAL, grid, event_days, events):
    scores, labels = [], []
    for k, day in enumerate(grid):
        col = CAL[:, k]
        ok = np.isfinite(col)
        case = ok & (events == 1.0) & (event_days > day) \
            & (event_days <= day + HORIZON_DAYS)
        control = ok & (event_days > day + HORIZON_DAYS)
        scores += [col[case], col[control]]
        labels += [np.ones(case.sum()), np.zeros(control.sum())]
    a, b = logistic_1d(np.concatenate(scores), np.concatenate(labels))
    return {'a': a, 'b': b}


def calibrate(M, grid, event_days, events):
    """Drift table, zone boundaries and 2-year probability map from an
    out-of-fold raw score matrix."""
    event_days = np.asarray(event_days, float)
    events = np.asarray(events, float)
    drift = drift_table(M, grid)
    CAL = recenter(M, grid, drift)
    k = int(np.where(np.asarray(grid) == REFERENCE_DAY)[0][0])
    at_risk = np.isfinite(CAL[:, k]) & (event_days > REFERENCE_DAY)
    zones = fit_zones(CAL[at_risk, k],
                      (event_days[at_risk] - REFERENCE_DAY) / 365.25,
                      events[at_risk])
    return {'drift': drift,
            'zone_boundaries': {'low': zones['low'], 'high': zones['high']},
            'zone_fit': {'target_2yr_rates': dict(TARGET_2YR_RATES),
                         'rates_2yr_at_6_months': zones['rates_2yr'],
                         'patients_at_6_months': zones['patients'],
                         'selection': zones['selection']},
            'platt': fit_prob_2yr(CAL, grid, event_days, events)}

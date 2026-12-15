"""
The calm command: score, train and evaluate CALM.

    calm score COHORT.csv [-o assessments.csv] [--model DIR]
    calm train COHORT.csv -o DIR
    calm evaluate COHORT.csv [--model DIR] [-o evaluation.json]
    calm synthetic [-o synthetic_dataset.csv]

COHORT.csv uses the cohort-file columns described in ``calm.data``.
``--model DIR`` is a directory written by ``calm train``; without it the
released model is used (its weights are available upon publication).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from calm.calibrate import calibrate
from calm.data import load_patients
from calm.evaluate import evaluate
from calm.score import (ARMS, CALM, RELEASED_WEIGHTS_MISSING, WEIGHTS_DIR,
                        released_weights_available, score_cohort)
from calm.train import arm_patients, assessment_grid, cross_validate, score_patients


def _models(model_dir):
    if not model_dir and not released_weights_available():
        sys.exit(RELEASED_WEIGHTS_MISSING)
    d = Path(model_dir) if model_dir else WEIGHTS_DIR
    return {arm: CALM.load(arm, d / arm) for arm in ARMS}


def _table(results):
    lines = []
    for arm, r in results.items():
        cell = lambda m: f"{r[m]['value']:.3f} ({r[m]['ci'][0]:.3f}-{r[m]['ci'][1]:.3f})"
        lines.append(f"{ARMS[arm]['label']:<11} {r['patients']:>4} patients, "
                     f"{r['progressions']:>3} progressed | global C {cell('global_c')} "
                     f"| dynamic C {cell('dynamic_c')} | td-AUC {cell('td_auc_mean')}")
    return '\n'.join(lines)


def cmd_score(args):
    out = score_cohort(args.cohort, _models(args.model))
    out.to_csv(args.output, index=False)
    print(f'{out["patient_id"].nunique()} patients, {len(out)} assessments '
          f'-> {args.output}')


def cmd_train(args):
    patients = load_patients(args.cohort)
    out = Path(args.output)
    out.mkdir(parents=True, exist_ok=True)
    results, rows = {}, []
    for arm in ARMS:
        pts = arm_patients(patients, arm)
        print(f'{ARMS[arm]["label"]}: {len(pts)} patients')
        cv = cross_validate(pts, arm, seed=args.seed)
        ed = np.array([p.event_days for p in pts])
        ev = np.array([p.event for p in pts])
        cv.model.calibration = calibrate(cv.oof_scores, cv.grid, ed, ev)
        cv.model.save(out / arm)
        results[arm] = evaluate(cv.oof_scores, cv.oof_full, cv.grid, ed, ev)
        for i, p in enumerate(pts):
            for k, day in enumerate(cv.grid):
                raw = cv.oof_scores[i, k]
                if np.isnan(raw):
                    continue
                cal = cv.model.calibrate(raw, int(day))
                rows.append({'patient_id': p.patient_id, 'model': ARMS[arm]['label'],
                             'fold': int(cv.folds[i]), 'day': int(day), 'raw': raw,
                             'calibrated': cal, 'zone': cv.model.zone(cal),
                             'prob_2yr': cv.model.prob_2yr(cal)})
    pd.DataFrame(rows).to_csv(out / 'out_of_fold_assessments.csv', index=False)
    with open(out / 'evaluation.json', 'w') as f:
        json.dump(results, f, indent=1)
    print('\nout-of-fold performance\n' + _table(results))
    print(f'\nmodel, out-of-fold assessments and evaluation -> {out}/')


def cmd_evaluate(args):
    patients = load_patients(args.cohort)
    results = {}
    for arm, model in _models(args.model).items():
        pts = arm_patients(patients, arm)
        ed = np.array([p.event_days for p in pts])
        ev = np.array([p.event for p in pts])
        grid = assessment_grid(ed)
        M, full = score_patients(model, pts, grid)
        results[arm] = evaluate(M, full, grid, ed, ev)
    print(_table(results))
    if args.output:
        with open(args.output, 'w') as f:
            json.dump(results, f, indent=1)


def cmd_synthetic(args):
    from calm.synthetic import generate
    df = generate(args.patients, args.seed)
    df.to_csv(args.output, index=False)
    print(f'{df["patient_id"].nunique()} synthetic-patients, {len(df)} visits -> {args.output}')


def main(argv=None):
    ap = argparse.ArgumentParser(prog='calm', description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='command', required=True)

    p = sub.add_parser('score', help='score every patient every 90 days')
    p.add_argument('cohort')
    p.add_argument('-o', '--output', default='assessments.csv')
    p.add_argument('--model', help='directory written by calm train')
    p.set_defaults(fn=cmd_score)

    p = sub.add_parser('train', help='train, calibrate and evaluate both arms')
    p.add_argument('cohort')
    p.add_argument('-o', '--output', required=True)
    p.add_argument('--seed', type=int, default=42)
    p.set_defaults(fn=cmd_train)

    p = sub.add_parser('evaluate', help='global C, dynamic C and td-AUC on a cohort')
    p.add_argument('cohort')
    p.add_argument('--model', help='directory written by calm train')
    p.add_argument('-o', '--output', help='write the results as JSON')
    p.set_defaults(fn=cmd_evaluate)

    p = sub.add_parser('synthetic', help='write the synthetic dataset')
    p.add_argument('-o', '--output', default='synthetic_dataset.csv')
    p.add_argument('--patients', type=int, default=400,
                   help='number of synthetic-patients (default 400)')
    p.add_argument('--seed', type=int, default=42)
    p.set_defaults(fn=cmd_synthetic)

    args = ap.parse_args(argv)
    args.fn(args)


if __name__ == '__main__':
    main()

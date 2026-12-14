"""
Training CALM.

Five-fold cross-validation: each fold trains one network on four fifths of
the patients and scores the held-out fifth, so every patient gets
out-of-fold scores, which are used for calibration and evaluation. The five
networks together are the released model.

Each patient contributes three training views: their visits truncated at
one third, two thirds and all of their history (at least two visits each).
A truncated view is kept only if the patient has not yet progressed by its
last visit, so the model learns to score a patient partway through
follow-up, as it is used.

Settings: Adam (learning rate 5e-4, weight decay 1e-4), batches of 32
views, gradient norm clipped at 1, learning rate halved after 5 epochs
without improvement in held-out loss, training stopped after 15, at most
100 epochs; the network from the best held-out epoch is kept. Inputs are
standardized with means and SDs from the whole cohort.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass

import numpy as np
import torch
from torch.nn.utils.rnn import pad_sequence

from calm.features import N_INPUTS, Standardizer, compute_features
from calm.loss import calm_loss
from calm.model import CALMEnsemble, CALMNetwork
from calm.score import ARMS, ASSESSMENT_INTERVAL_DAYS, CALM, network_inputs

SEED = 42
N_FOLDS = 5
N_VIEWS = 3
MIN_VISITS = 2
LEARNING_RATE = 5e-4
WEIGHT_DECAY = 1e-4
BATCH_SIZE = 32
MAX_EPOCHS = 100
PATIENCE = 15
LR_PATIENCE = 5
LR_FACTOR = 0.5
GRAD_CLIP = 1.0


@dataclass
class TrainingSet:
    """Model-ready arrays for a cohort, one entry per patient."""
    seqs: list            # (T, 29) float32 inputs, unscaled
    targets: np.ndarray   # (n, 2) years to event or censoring, event
    visit_days: list      # (T,) float32 days since diagnosis
    static: np.ndarray    # (n, 1) BMPC with missing as 0, or None
    mayo: np.ndarray      # (n,) Mayo 20/2/20 group


def training_set(patients, arm) -> TrainingSet:
    seqs, targets, vdays, static, mayo = [], [], [], [], []
    for p in patients:
        seqs.append(compute_features(p.labs, p.visit_days))
        targets.append([max(p.event_days / 365.25, 0.01), p.event])
        vdays.append(p.visit_days.astype(np.float32))
        static.append(np.nan_to_num(np.array([p.bmpc], np.float32), nan=0.0))
        mayo.append(p.mayo_group)
    return TrainingSet(seqs, np.array(targets, np.float32), vdays,
                       np.array(static, np.float32) if ARMS[arm]['static'] else None,
                       np.array(mayo, np.int64))


def arm_patients(patients, arm):
    """CALM trains and is evaluated on patients with a BMPC result;
    CALM-Blood on everyone."""
    if ARMS[arm]['static']:
        return [p for p in patients if not np.isnan(p.bmpc)]
    return list(patients)


def assign_folds(events, n_folds=N_FOLDS, seed=SEED):
    """Folds balanced for progression."""
    rng = np.random.default_rng(seed)
    folds = np.empty(len(events), dtype=np.int64)
    for e in (0.0, 1.0):
        idx = rng.permutation(np.where(np.asarray(events) == e)[0])
        folds[idx] = np.arange(len(idx)) % n_folds
    return folds


# ------------------------------------------------------------------- views

class Views:
    """The 1/3, 2/3 and full-history views of a set of patients."""

    def __init__(self, seqs, targets, vdays, static, mayo):
        self.d = (seqs, targets, vdays, static, mayo)
        self.items = []
        for i, s in enumerate(seqs):
            T = len(s)
            lengths = {min(max(int(round(T * v / N_VIEWS)), MIN_VISITS), T)
                       for v in range(1, N_VIEWS + 1)}
            for tl in sorted(lengths):
                if targets[i][0] - vdays[i][tl - 1] / 365.25 > 0 or tl == T:
                    self.items.append((i, tl))

    def batches(self, rng=None):
        order = rng.permutation(len(self.items)) if rng is not None \
            else np.arange(len(self.items))
        for b in range(0, len(order), BATCH_SIZE):
            yield collate([self.item(*self.items[j])
                           for j in order[b:b + BATCH_SIZE]])

    def item(self, i, tl):
        seqs, targets, vdays, static, mayo = self.d
        total = float(targets[i][0])
        end_day = vdays[i][tl - 1]
        remaining = max(total - end_day / 365.25, 0.01)
        return (torch.FloatTensor(seqs[i][:tl]),
                torch.FloatTensor([remaining, targets[i][1], total]),
                None if static is None else torch.FloatTensor(static[i]),
                int(mayo[i]),
                torch.FloatTensor(vdays[i][:tl]))


def collate(batch):
    seqs, targets, statics, mayos, days = zip(*batch)
    return (pad_sequence(seqs, batch_first=True),
            torch.LongTensor([len(s) for s in seqs]),
            pad_sequence(days, batch_first=True),
            torch.stack(statics) if statics[0] is not None else None,
            torch.LongTensor(mayos),
            torch.stack(targets))


# ----------------------------------------------------------------- training

def new_network(arm, seed):
    torch.manual_seed(seed)
    np.random.seed(seed)
    return CALMNetwork(input_size=N_INPUTS,
                       static_size=1 if ARMS[arm]['static'] else 0,
                       use_mayo=ARMS[arm]['mayo'])


def run_epoch(net, views, optimizer=None, rng=None):
    training = optimizer is not None
    net.train(training)
    total, n = 0.0, 0
    with torch.enable_grad() if training else torch.no_grad():
        for x, lengths, days, static, mayo, targets in views.batches(rng):
            score, visit_scores = net(x, lengths, days, static, mayo,
                                      return_sequences=True)
            loss = calm_loss(score, visit_scores, targets, days, lengths)
            if training:
                optimizer.zero_grad()
                loss.backward()
                torch.nn.utils.clip_grad_norm_(net.parameters(), GRAD_CLIP)
                optimizer.step()
            total += loss.item()
            n += 1
    return total / max(n, 1)


def fit(net, train_views, val_views, seed, max_epochs=MAX_EPOCHS, log=print):
    """Train one network; keeps the weights of the best held-out epoch."""
    optimizer = torch.optim.Adam(net.parameters(), lr=LEARNING_RATE,
                                 weight_decay=WEIGHT_DECAY)
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer, mode='min', factor=LR_FACTOR, patience=LR_PATIENCE)
    rng = np.random.default_rng(seed)
    best, best_state, waited, epoch = float('inf'), None, 0, -1
    for epoch in range(max_epochs):
        train_loss = run_epoch(net, train_views, optimizer, rng)
        val_loss = run_epoch(net, val_views)
        scheduler.step(val_loss)
        if val_loss < best:
            best, waited, best_state = val_loss, 0, copy.deepcopy(net.state_dict())
        else:
            waited += 1
        if log and epoch % 10 == 0:
            log(f'    epoch {epoch + 1:3d}: train {train_loss:.4f} '
                f'held-out {val_loss:.4f}')
        if waited >= PATIENCE:
            break
    if best_state is not None:
        net.load_state_dict(best_state)
    return epoch + 1


# ------------------------------------------------------- cross-validation

def assessment_grid(event_days):
    """Assessment days (every 90 days) spanning the cohort's follow-up."""
    return np.arange(ASSESSMENT_INTERVAL_DAYS,
                     int(np.max(event_days)) + ASSESSMENT_INTERVAL_DAYS,
                     ASSESSMENT_INTERVAL_DAYS)


def score_patients(model, patients, grid, folds=None):
    """
    Raw scores on the assessment grid (n_patients, n_days; NaN where not
    scored, including on and after the event or censoring day) and on each
    patient's full history. With ``folds``, each patient is scored by the
    network that did not see them in training (out-of-fold).
    """
    M = np.full((len(patients), len(grid)), np.nan)
    full = np.full(len(patients), np.nan)
    for i, p in enumerate(patients):
        net = None if folds is None else int(folds[i])
        for k, day in enumerate(grid):
            if day >= p.event_days:
                break
            M[i, k] = model.score_at(p, int(day), network=net)
        full[i] = model.score_at(p, None, network=net)
    return M, full


@dataclass
class CrossValidation:
    model: CALM               # the five networks, uncalibrated
    folds: np.ndarray         # held-out fold per patient
    grid: np.ndarray          # assessment days
    oof_scores: np.ndarray    # (n_patients, n_days) out-of-fold raw scores
    oof_full: np.ndarray      # (n_patients,) out-of-fold full-history scores


def cross_validate(patients, arm='calm', folds=None, seed=SEED,
                   max_epochs=MAX_EPOCHS, log=print) -> CrossValidation:
    """
    Train the five networks of one arm and score every patient out of fold.
    ``patients`` are the arm's training patients (see ``arm_patients``);
    ``folds`` (one per patient, 0-4) are assigned when not given.
    """
    data = training_set(patients, arm)
    if folds is None:
        folds = assign_folds(data.targets[:, 1], seed=seed)
    folds = np.asarray(folds)
    standardizer = Standardizer.fit(np.vstack(data.seqs))
    static_standardizer = Standardizer.fit(data.static) \
        if data.static is not None else None
    seqs = [standardizer.transform(s) for s in data.seqs]
    static = static_standardizer.transform(data.static) \
        if static_standardizer is not None else None

    def subset(idx):
        return Views([seqs[i] for i in idx], data.targets[idx],
                     [data.visit_days[i] for i in idx],
                     static[idx] if static is not None else None,
                     data.mayo[idx])

    networks = []
    for fold in range(N_FOLDS):
        train_idx = np.where(folds != fold)[0]
        val_idx = np.where(folds == fold)[0]
        if log:
            log(f'  fold {fold + 1}/{N_FOLDS}: {len(train_idx)} training, '
                f'{len(val_idx)} held-out patients')
        net = new_network(arm, seed + fold)
        epochs = fit(net, subset(train_idx), subset(val_idx), seed + fold,
                     max_epochs=max_epochs, log=log)
        if log:
            log(f'  fold {fold + 1} done after {epochs} epochs')
        networks.append(net.eval())

    ensemble = CALMEnsemble(n_networks=0)
    ensemble.networks.extend(networks)
    model = CALM(arm, ensemble, standardizer, static_standardizer)
    grid = assessment_grid([p.event_days for p in patients])
    M, full = score_patients(model, patients, grid, folds)
    return CrossValidation(model, folds, grid, M, full)

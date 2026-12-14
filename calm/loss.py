"""
The training objective.

Half of the loss ranks patients (Cox partial likelihood), half asks each
visit whether progression comes within 24 months (binary cross-entropy):

    loss = 0.5 * ranking + 0.5 * BCE(24 months)

The ranking term is dual Cox: the average of a Cox likelihood on time from
diagnosis and one on time remaining from the view's last visit. The first
teaches who progresses earlier overall; the second teaches who is closer to
progression now, which is the question asked at every assessment.

The BCE term is applied at every visit in the view. Its label is 1 if
progression comes within 24 months of that visit. A visit whose 24-month
window is cut short by censoring is left out.
"""

from __future__ import annotations

import torch
import torch.nn.functional as F

RANKING_WEIGHT = 0.5        # vs the 24-month BCE
ABSOLUTE_TIME_WEIGHT = 0.5  # Cox on time from diagnosis vs time remaining
HORIZON_YEARS = 2.0


def cox_loss(risk, times, events):
    """Negative Cox partial log-likelihood, averaged over events."""
    if risk.dim() == 0:
        risk, times, events = risk[None], times[None], events[None]
    order = torch.argsort(times, descending=True)
    r, e = risk[order], events[order]
    log_lik = r - torch.logcumsumexp(r, dim=0)
    observed = e.bool()
    return -log_lik[observed].mean() if observed.any() else risk.sum() * 0.0


def calm_loss(score, visit_scores, targets, visit_days, lengths):
    """
    score         (batch,) score at each view's last visit
    visit_scores  (batch, visits) score at every visit
    targets       (batch, 3): years remaining after the view's last visit,
                  event (1/0), years from diagnosis to event or censoring
    visit_days    (batch, visits) days since diagnosis
    lengths       (batch,) visits in each view
    """
    remaining, events, total = targets[:, 0], targets[:, 1], targets[:, 2]
    ranking = ((1 - ABSOLUTE_TIME_WEIGHT) * cox_loss(score, remaining, events)
               + ABSOLUTE_TIME_WEIGHT * cox_loss(score, total, events))

    n_visits = visit_scores.shape[1]
    left = total[:, None] - visit_days / 365.25
    progressor = (events == 1.0)[:, None]
    real = (torch.arange(n_visits, device=score.device)[None, :]
            < lengths[:, None])
    label = (progressor & (left > 0) & (left <= HORIZON_YEARS)).float()
    known = (progressor & (left > 0)) | (left > HORIZON_YEARS)
    use = (real & known).float()
    bce = F.binary_cross_entropy_with_logits(visit_scores, label,
                                             reduction='none')
    bce = (bce * use).sum() / use.sum() if use.sum() > 0 \
        else visit_scores.sum() * 0.0
    return RANKING_WEIGHT * ranking + (1 - RANKING_WEIGHT) * bce

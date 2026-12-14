"""
The CALM network: a causal transformer encoder over a patient's visits.

Each visit's 29 inputs are projected to 64 dimensions. The Mayo 20/2/20
group at diagnosis is added as a learned embedding (CALM only), and each
visit's time since diagnosis is added as a sinusoidal encoding, so uneven
visit spacing is seen as it is. Two encoder layers with a causal mask let
every visit attend to itself and earlier visits only. A linear readout of
the most recent visit (joined with BMPC for CALM) gives the risk score.

A released model is an ensemble: the five networks trained in five-fold
cross-validation, whose scores are averaged.
"""

from __future__ import annotations

import math

import torch
import torch.nn as nn

D_MODEL = 64
N_HEADS = 2
N_LAYERS = 2
FEEDFORWARD = 128
DROPOUT = 0.3
N_MAYO_GROUPS = 3
SHORTEST_PERIOD_DAYS = 60.0
LONGEST_PERIOD_DAYS = 3650.0


class VisitTimeEncoding(nn.Module):
    """Sinusoidal encoding of days since diagnosis, with periods spaced
    logarithmically from 60 days to 10 years."""

    def __init__(self, d_model=D_MODEL, dropout=DROPOUT):
        super().__init__()
        self.dropout = nn.Dropout(p=dropout)
        periods = torch.logspace(math.log10(SHORTEST_PERIOD_DAYS),
                                 math.log10(LONGEST_PERIOD_DAYS), d_model // 2)
        self.register_buffer('freqs', 2.0 * math.pi / periods)

    def forward(self, x, visit_days):
        angles = visit_days.unsqueeze(-1).float() * self.freqs
        return self.dropout(x + torch.cat([torch.sin(angles), torch.cos(angles)],
                                          dim=-1))


class CALMNetwork(nn.Module):
    """
    One network.

    input_size   inputs per visit (29)
    static_size  per-patient inputs joined at the readout (1 = BMPC for
                 CALM, 0 for CALM-Blood)
    use_mayo     add the Mayo 20/2/20 embedding (CALM only)
    """

    def __init__(self, input_size=29, static_size=0, use_mayo=False):
        super().__init__()
        self.static_size = static_size
        self.use_mayo = use_mayo
        # Layers are created in this order so a given seed reproduces the
        # released networks' initial weights.
        self.input_projection = nn.Linear(input_size, D_MODEL)
        self.pos_encoder = VisitTimeEncoding()
        if use_mayo:
            self.mayo_embedding = nn.Embedding(N_MAYO_GROUPS, D_MODEL)
        layer = nn.TransformerEncoderLayer(
            d_model=D_MODEL, nhead=N_HEADS, dim_feedforward=FEEDFORWARD,
            dropout=DROPOUT, batch_first=True, activation='gelu')
        self.transformer_encoder = nn.TransformerEncoder(layer,
                                                         num_layers=N_LAYERS)
        self.dropout_layer = nn.Dropout(DROPOUT)
        self.readout = nn.Linear(D_MODEL + static_size, 1)

    def forward(self, x, lengths, visit_days, static=None, mayo=None,
                return_sequences=False):
        """
        x           (batch, visits, input_size), padded at the end
        lengths     (batch,) number of real visits
        visit_days  (batch, visits) days since diagnosis
        static      (batch, static_size) or None
        mayo        (batch,) Mayo group or None

        Returns the score at each patient's last visit, and with
        ``return_sequences`` also the score at every visit (used in
        training).
        """
        n_visits = x.size(1)
        h = self.input_projection(x)
        if self.use_mayo and mayo is not None:
            h = h + self.mayo_embedding(mayo).unsqueeze(1)
        h = self.pos_encoder(h, visit_days)

        future = torch.triu(torch.ones(n_visits, n_visits, device=x.device,
                                       dtype=torch.bool), diagonal=1)
        padding = (torch.arange(n_visits, device=x.device).unsqueeze(0)
                   >= lengths.unsqueeze(1))
        layers = self.transformer_encoder.layers
        for layer in layers[:-1]:
            h = layer(h, src_mask=future, src_key_padding_mask=padding)
        # The last layer is applied step by step (same post-norm arithmetic
        # as nn.TransformerEncoderLayer), exactly as the released weights
        # were trained, so scores reproduce bit for bit.
        last = layers[-1]
        attn, _ = last.self_attn(h, h, h, attn_mask=future,
                                 key_padding_mask=padding, need_weights=True,
                                 average_attn_weights=True)
        h = last.norm1(h + last.dropout1(attn))
        ff = last.linear2(last.dropout(last.activation(last.linear1(h))))
        h = last.norm2(h + last.dropout2(ff))

        idx = (lengths - 1).view(-1, 1, 1).expand(-1, 1, h.size(2))
        final = h.gather(1, idx).squeeze(1)
        if static is not None and self.static_size > 0:
            final = torch.cat([final, static], dim=1)
        score = self.readout(self.dropout_layer(final)).squeeze(1)
        if not return_sequences:
            return score

        seq = h
        if static is not None and self.static_size > 0:
            seq = torch.cat([h, static.unsqueeze(1).expand(-1, n_visits, -1)],
                            dim=2)
        seq_scores = self.readout(self.dropout_layer(seq)).squeeze(-1)
        return score, seq_scores


class CALMEnsemble(nn.Module):
    """The networks of a released model, scored together."""

    def __init__(self, n_networks=5, **network_args):
        super().__init__()
        self.networks = nn.ModuleList(CALMNetwork(**network_args)
                                      for _ in range(n_networks))

    def forward(self, x, lengths, visit_days, static=None, mayo=None):
        """(n_networks, batch) scores; the model's score is their mean."""
        return torch.stack([net(x, lengths, visit_days, static, mayo)
                            for net in self.networks])

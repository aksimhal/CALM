# CALM

**Cancer AI Longitudinal Modeling** for smoldering multiple myeloma. CALM is
a transformer that reads a patient's serial laboratory tests and updates
their risk of progression to multiple myeloma every 3 months, as a
Low / Intermediate / High risk zone and a 2-year probability of progression.

This repository holds the code that trains, calibrates, scores and
evaluates CALM, a synthetic dataset to try it on, and the CALM website.

- **Preprint:** [Predicting progression in smoldering multiple myeloma: a dynamic AI model that updates risk at every clinical visit](https://www.medrxiv.org/content/10.64898/2026.12.13.26370313) (medRxiv, 2026; doi:10.64898/2026.12.13.26370313)
- **Website:** https://aksimhal.github.io/CALM/

> **The Python weights of the released model will be available upon
> publication** (see [`calm/weights/README.md`](calm/weights/README.md)).
> Until then, every step works with a model you train yourself, and the
> website's calculator runs the released model in the browser.

> **Research use only.** CALM is not a medical device and must not be used to
> make decisions about an individual patient's care.

## The repository at a glance

```
calm/                    the Python package
  data.py                reads the cohort file; Mayo 20/2/20 group
  features.py            the 29 inputs computed at each visit
  model.py               the causal transformer
  loss.py                the training objective (dual-Cox + 24-month term)
  train.py               five-fold cross-validation training
  calibrate.py           drift correction, risk zones, 2-year probability
  score.py               loading a model and scoring patients
  evaluate.py            global C, dynamic C and td-AUC with bootstrap CIs
  synthetic.py           the generator behind the synthetic dataset
  tensorfile.py          reads and writes .safetensors weight files
  cli.py                 the `calm` command
  weights/               the released model (Python weights upon publication)
data/
  synthetic_dataset.csv  400 synthetic-patients in the input format
tests/                   unit tests: python -m unittest discover tests
site/                    the CALM website, served with GitHub Pages
.github/workflows/       builds and publishes the website
pyproject.toml           package metadata and the `calm` command
```

## Where to start

| If you want to... | Start here |
| --- | --- |
| understand how CALM works | [How CALM works](#how-calm-works), then read the modules in pipeline order: `features.py`, `model.py`, `loss.py`, `train.py`, `calibrate.py` |
| try the code end to end | [Quick start](#quick-start) on the synthetic dataset |
| prepare your own data | [Input format](#input-format) |
| train CALM on your own cohort | `calm train` ([Quick start](#quick-start), step 1) |
| check a model on a cohort with outcomes | `calm evaluate` ([Quick start](#quick-start), step 3) |
| score patients with the released model | the website's calculator now; in Python, [The released model](#the-released-model) (weights upon publication) |
| work on the website | [The website](#the-website) |

## Install

Python 3.10 or later. From a clone of this repository:

```bash
pip install .
```

The only dependencies are numpy, pandas and PyTorch. This installs the
`calm` command.

## Quick start

Everything below runs on the synthetic dataset in a few minutes on a laptop
CPU.

1. **Train** both models (CALM and CALM-Blood) with five-fold
   cross-validation, calibrate them and evaluate them out of fold:

   ```bash
   calm train data/synthetic_dataset.csv -o my_model
   ```

   `my_model/` then holds each model's weights and calibration
   (`calm.*`, `calm_blood.*`), every out-of-fold assessment
   (`out_of_fold_assessments.csv`) and the evaluation (`evaluation.json`).

2. **Score** every synthetic-patient every 90 days:

   ```bash
   calm score data/synthetic_dataset.csv --model my_model -o assessments.csv
   ```

3. **Evaluate** a model on a cohort with outcomes:

   ```bash
   calm evaluate data/synthetic_dataset.csv --model my_model
   ```

Once the released weights are published, leave out `--model` to use them.

From Python:

```python
from calm import CALM, load_patients

model = CALM.load('calm', 'my_model/calm')      # 'calm_blood' for CALM-Blood
patients = load_patients('data/synthetic_dataset.csv', require_outcome=False)
for row in model.assess(patients[0]):
    print(row['day'], row['zone'], round(row['prob_2yr'], 3))
```

## Input format

A CSV file with one row per laboratory draw:

| Column | Meaning |
| --- | --- |
| `patient_id` | any identifier |
| `diagnosis_date` | date of smoldering myeloma diagnosis |
| `visit_date` | date of the draw |
| `involved_flc_mg_dl` | involved serum free light chain, mg/dL |
| `uninvolved_flc_mg_dl` | uninvolved serum free light chain, mg/dL |
| `m_spike_g_dl` | serum M-spike, g/dL |
| `total_protein_g_dl` | serum total protein, g/dL |
| `albumin_g_dl` | serum albumin, g/dL |
| `hemoglobin_g_dl` | hemoglobin, g/dL |
| `bmpc_pct` | bone marrow plasma cells at diagnosis, % (optional) |
| `progressed` | 1 if the patient progressed to multiple myeloma, else 0 (training and evaluation) |
| `progression_date` | date of progression (training and evaluation) |
| `mayo_2020_group` | optional Mayo 20/2/20 group (0/1/2 or low/intermediate/high); computed from first-visit labs and `bmpc_pct` when absent |

Divide free light chains reported in mg/L by 10, and values reported in g/L
by 10. Missing lab values are allowed. Patients with a `bmpc_pct` value are
scored by CALM, patients without one by CALM-Blood.

## What comes out

`calm score` writes one row per patient every 90 days from diagnosis, up
to the latest visit:

| Column | Meaning |
| --- | --- |
| `model` | CALM or CALM-Blood |
| `day` | days since diagnosis |
| `raw` | the network's risk score from the visits up to that day |
| `calibrated` | the score after drift correction, on the scale the zones use |
| `zone` | Low, Intermediate or High |
| `prob_2yr` | probability of progression within 2 years |
| `n_visits` | visits used |

## How CALM works

Each module's docstring describes its part in full.

- **Inputs** (`calm/features.py`). For each of seven series (the six labs
  plus the involved/uninvolved FLC ratio), every visit gets four values: the
  log level, its change from the patient's own baseline, its distance below
  the patient's running peak, and its change over the last 3 months or more.
  An M-spike indicator brings the total to 29 per visit. Each value uses
  only that visit and earlier ones.
- **Network** (`calm/model.py`). A causal transformer encoder: two layers
  over the visit sequence, with the time since diagnosis encoded so uneven
  visit spacing is seen as it is. CALM adds the Mayo 20/2/20 group at
  diagnosis and the bone marrow plasma cell percentage; CALM-Blood uses
  neither.
- **Training objective** (`calm/loss.py`). A dual-Cox ranking loss (time from
  diagnosis and time remaining) plus a per-visit 24-month cross-entropy.
- **Training** (`calm/train.py`). Five-fold cross-validation. Each patient
  contributes views of their history truncated at one third, two thirds
  and all of it. The five networks form the model, and their out-of-fold
  scores are used for calibration and evaluation.
- **Calibration** (`calm/calibrate.py`). Scores are recentered for time since
  diagnosis. Low / Intermediate / High zone boundaries are set so the
  zones' 2-year progression rates match the Mayo 20/2/20 low / intermediate
  / high rates (6.2%, 17.9%, 44.2%). A logistic map gives the 2-year
  probability of progression.
- **Evaluation** (`calm/evaluate.py`). Global C (Harrell, one score per
  patient from their full history), dynamic C (Antolini, at each 90-day
  assessment) and td-AUC for progression within 24 months, with bootstrap
  confidence intervals.

## The released model

The released model is the one described in the manuscript, trained at
Memorial Sloan Kettering Cancer Center. Its input scaling and calibration
are in `calm/weights/` (`calm.json`, `calm_blood.json`); **its Python
weights will be available upon publication.** The website's calculator runs
the same model now (`site/public/model/`).

Scored out of fold with this code on the MSK development cohort, the
released model reproduces the reported results: CALM global C 0.828 (95% CI
0.799-0.859) and dynamic C 0.827 (0.790-0.860); CALM-Blood 0.810 and 0.805.
Scores can differ from one machine to another in the last float32 digit
(around 1e-7), depending on the PyTorch version and the number of CPU
threads.

## The synthetic dataset

`data/synthetic_dataset.csv` holds 400 synthetic-patients, written by
`calm synthetic` (`calm/synthetic.py`). The simulation uses hand-set, typical
values and is not fitted to any patient data. In progressors, the labs climb
in the years before progression. Use it to check that the code runs and to
see the input format. Results on it say nothing about how CALM performs on
real patients.

## The website

`site/` is the CALM website: an explainer, example synthetic-patients and a
calculator that runs CALM in the browser. It is a Vite + React app.

```bash
cd site
npm install
npm run dev        # http://localhost:5180
```

`npm run build` writes a static site to `site/dist/` that works from any path
(GitHub Pages included), and `npm test` checks the browser's input
calculation against the Python package. On every push to `main` that touches
`site/`, `.github/workflows/pages.yml` tests, builds and publishes it.

| Path | Contents |
| --- | --- |
| `site/src/content/results.ts` | every number quoted on the site (MSK results), from the manuscript |
| `site/public/model/` | the released model as one ONNX file per model (`calm.onnx`, `calm_blood.onnx`), each averaging the five networks; the same model's integrated gradients for the calculator's lab contributions (`calm_attr.onnx`, `calm_blood_attr.onnx`); input scaling and calibration (`config.json`); the feature-test synthetic-patients (`goldens.json`) |
| `site/public/examples/patients.json` | example synthetic-patients, precomputed with CALM, with integrated-gradients heat maps |
| `site/public/data/cohort_template.csv` | header-only column template for the calculator's cohort mode (hidden on the site for now) |

No patient data are in this repository.

## Citation

If you use CALM, please cite the preprint:

> Simhal AK, Firestone RS, et al. Predicting progression in smoldering
> multiple myeloma: a dynamic AI model that updates risk at every clinical
> visit. medRxiv 2026. doi:10.64898/2026.12.13.26370313

```bibtex
@article{Simhal2026.12.13.26370313,
  author  = {Simhal, Anish Kumar and Firestone, Ross S. and Maeng, Cecilie Velsoe and Werling, Mikkel and Akhlaghi, Theresia and Miller, Kevin and Garces, Juan-Jose and Maclachlan, Kylee H. and Mailankody, Sham and Hassoun, Hani and Shah, Urvi A. and Korde, Neha and Tan, Carlyn R. and Rajeeve, Sridevi and Hashmi, Hamza and Lesokhin, Alexander M. and Niemann, Carsten Utoft and Maura, Francesco and Usmani, Saad Z. and Thorsteinsdottir, Sigrun and Deasy, Joseph O. and Hultcrantz, Malin},
  title   = {Predicting progression in smoldering multiple myeloma: a dynamic AI model that updates risk at every clinical visit},
  journal = {medRxiv},
  year    = {2026},
  doi     = {10.64898/2026.12.13.26370313},
  url     = {https://www.medrxiv.org/content/10.64898/2026.12.13.26370313}
}
```

## License

AGPL-3.0. See [`LICENSE`](LICENSE).

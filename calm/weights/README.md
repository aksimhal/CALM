# Released model weights

**The Python weights of the released CALM model will be available upon
publication.**

When published, this folder will hold the network weights of both models:

| File | Contents |
| --- | --- |
| `calm.safetensors` | CALM (with bone marrow plasma cell percentage) |
| `calm_blood.safetensors` | CALM-Blood (blood tests only) |

Each file holds the five networks from five-fold cross-validation; their
average is the CALM score. The website's calculator already runs the
released model, from `site/public/model/calm.onnx` and `calm_blood.onnx`.

The files already here, `calm.json` and `calm_blood.json`, hold each model's
input scaling and calibration: the drift correction, the zone boundaries and
the 2-year probability map.

Until the weights are published, everything else in the repository works.
Train a model on your own data or on the synthetic dataset with
`calm train`, then score with it by passing `--model` (see the top-level
README). Without the weights, `CALM.load('calm')` and `calm score` without
`--model` stop with a message pointing here.

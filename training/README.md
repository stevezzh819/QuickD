# QuickD Quality Model Training

This workspace is for internal supervised training. It is intentionally outside
the Electron runtime.

## Input

Export data from the dev AI debug page with `Export Training Dataset`. The export
contains human categories, pass/fail verdicts, detector scores, and local
`sourcePath` values for records created in the debug labeling lab.

## Recommended command

```bash
python training/train_quality_model.py \
  --dataset /path/to/quickd-dataset.json \
  --output-dir training/out \
  --model-version quickd-quality-v1
```

The script is a production scaffold: it validates labels, creates shoot-level
splits, and writes the ONNX model plus `model-manifest.json`. Install PyTorch,
torchvision, and ONNX in the training environment before running full training.

## Release artifacts

Copy these files into `src/renderer/public/models/` before packaging QuickD:

- `quickd-quality-v1.onnx`
- `model-manifest.json`


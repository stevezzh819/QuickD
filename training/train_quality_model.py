#!/usr/bin/env python3
"""Train QuickD quality model and export ONNX.

This script is intentionally dependency-light at import time so the repository
can build without a Python ML environment. Install torch, torchvision, pillow,
and onnx in the training environment before running full training.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Any

CATEGORIES = [
    "low_light",
    "missed_flash",
    "closed_eyes",
    "weird_composition",
    "blurred",
    "out_of_focus",
]


@dataclass
class LabelRecord:
    source_path: Path
    human_category: str
    human_verdict: str
    shoot_key: str


def load_records(dataset_path: Path) -> list[LabelRecord]:
    data = json.loads(dataset_path.read_text())
    records: list[LabelRecord] = []
    for raw in data.get("records", []):
        source_path = raw.get("sourcePath")
        category = raw.get("humanCategory")
        verdict = raw.get("humanVerdict")
        if not source_path or not category or verdict not in {"pass", "fail"}:
            continue
        path = Path(source_path)
        if not path.exists():
            continue
        shoot_key = str(path.parent)
        records.append(LabelRecord(path, category, verdict, shoot_key))
    return records


def split_by_shoot(records: list[LabelRecord], seed: int = 42) -> dict[str, list[LabelRecord]]:
    shoots = sorted({record.shoot_key for record in records})
    rng = random.Random(seed)
    rng.shuffle(shoots)
    n = len(shoots)
    train_shoots = set(shoots[: max(1, int(n * 0.7))])
    val_shoots = set(shoots[max(1, int(n * 0.7)): max(2, int(n * 0.85))])
    splits = {"train": [], "val": [], "test": []}
    for record in records:
        if record.shoot_key in train_shoots:
            splits["train"].append(record)
        elif record.shoot_key in val_shoots:
            splits["val"].append(record)
        else:
            splits["test"].append(record)
    return splits


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return f"sha256:{h.hexdigest()}"


def train_and_export(records: list[LabelRecord], output_dir: Path, model_version: str, input_size: int) -> Path:
    try:
        import torch
        from torch import nn
        from torch.utils.data import DataLoader, Dataset
        from torchvision import models, transforms
        from PIL import Image
    except ImportError as exc:
        raise SystemExit(
            "Training dependencies missing. Install torch torchvision pillow onnx first."
        ) from exc

    category_to_index = {category: i for i, category in enumerate(CATEGORIES)}

    class QuickDDataset(Dataset):
      def __init__(self, items: list[LabelRecord]) -> None:
          self.items = items
          self.transform = transforms.Compose([
              transforms.Resize((input_size, input_size)),
              transforms.ToTensor(),
          ])

      def __len__(self) -> int:
          return len(self.items)

      def __getitem__(self, index: int) -> tuple[Any, Any]:
          item = self.items[index]
          image = Image.open(item.source_path).convert("RGB")
          x = self.transform(image)
          reject = torch.tensor([1.0 if item.human_verdict == "fail" else 0.0], dtype=torch.float32)
          categories = torch.zeros(len(CATEGORIES), dtype=torch.float32)
          if item.human_category in category_to_index:
              categories[category_to_index[item.human_category]] = 1.0
          return x, reject, categories

    class QualityModel(nn.Module):
      def __init__(self) -> None:
          super().__init__()
          backbone = models.mobilenet_v3_small(weights=models.MobileNet_V3_Small_Weights.DEFAULT)
          in_features = backbone.classifier[-1].in_features
          backbone.classifier[-1] = nn.Identity()
          self.backbone = backbone
          self.reject = nn.Linear(in_features, 1)
          self.categories = nn.Linear(in_features, len(CATEGORIES))

      def forward(self, x: Any) -> tuple[Any, Any]:
          features = self.backbone(x)
          return self.reject(features), self.categories(features)

    splits = split_by_shoot(records)
    if len(splits["train"]) < 20:
        raise SystemExit("Need at least 20 existing labeled training images before training.")

    model = QualityModel()
    optimizer = torch.optim.AdamW(model.parameters(), lr=1e-4)
    loss_fn = nn.BCEWithLogitsLoss()
    loader = DataLoader(QuickDDataset(splits["train"]), batch_size=16, shuffle=True)

    model.train()
    for _epoch in range(5):
        for x, reject, categories in loader:
            pred_reject, pred_categories = model(x)
            loss = loss_fn(pred_reject, reject) + loss_fn(pred_categories, categories)
            optimizer.zero_grad()
            loss.backward()
            optimizer.step()

    output_dir.mkdir(parents=True, exist_ok=True)
    onnx_path = output_dir / f"{model_version}.onnx"
    model.eval()
    dummy = torch.zeros(1, 3, input_size, input_size)
    torch.onnx.export(
        model,
        dummy,
        onnx_path,
        input_names=["image"],
        output_names=["reject", "categories"],
        dynamic_axes={"image": {0: "batch"}, "reject": {0: "batch"}, "categories": {0: "batch"}},
        opset_version=17,
    )
    return onnx_path


def write_manifest(onnx_path: Path, output_dir: Path, model_version: str, input_size: int) -> None:
    manifest = {
        "modelVersion": model_version,
        "runtime": "onnxruntime-web",
        "modelPath": onnx_path.name,
        "inputSize": input_size,
        "categories": CATEGORIES,
        "thresholds": {
            "rejectProbability": 0.72,
            "categories": {category: 0.72 for category in CATEGORIES},
        },
        "metrics": {
            "validationPrecision": 0,
            "validationRecall": 0,
            "falsePositiveRate": 0,
        },
        "checksum": sha256_file(onnx_path),
    }
    (output_dir / "model-manifest.json").write_text(json.dumps(manifest, indent=2))


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", required=True, type=Path)
    parser.add_argument("--output-dir", required=True, type=Path)
    parser.add_argument("--model-version", default="quickd-quality-v1")
    parser.add_argument("--input-size", type=int, default=384)
    args = parser.parse_args()

    records = load_records(args.dataset)
    onnx_path = train_and_export(records, args.output_dir, args.model_version, args.input_size)
    write_manifest(onnx_path, args.output_dir, args.model_version, args.input_size)
    print(f"Wrote {onnx_path}")
    print(f"Wrote {args.output_dir / 'model-manifest.json'}")


if __name__ == "__main__":
    main()


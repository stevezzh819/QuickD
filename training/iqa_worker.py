#!/usr/bin/env python3
"""Persistent pyiqa worker for QuickD development builds.

Protocol:
  stdin JSONL:  {"id": "request-id", "path": "/absolute/image.jpg"}
  stdout JSONL: {"id": "...", "ok": true, "scores": {...}}

The worker keeps PyTorch and IQA metrics loaded so Electron does not pay the
import/model startup cost for every image.
"""

from __future__ import annotations

import json
import sys
import traceback
from pathlib import Path
from typing import Any

import pyiqa


def scalar(value: Any) -> float:
    if hasattr(value, "detach"):
        value = value.detach().cpu().reshape(-1)[0]
    return float(value)


def main() -> int:
    metrics = {
        "niqe": pyiqa.create_metric("niqe", device="cpu"),
        "brisque": pyiqa.create_metric("brisque", device="cpu"),
    }

    print(json.dumps({"ready": True, "metrics": list(metrics.keys())}), flush=True)

    for line in sys.stdin:
        try:
            request = json.loads(line)
            request_id = str(request.get("id", ""))
            image_path = Path(str(request.get("path", "")))
            if not image_path.exists():
                raise FileNotFoundError(str(image_path))

            niqe = scalar(metrics["niqe"](str(image_path)))
            brisque = scalar(metrics["brisque"](str(image_path)))
            # BRISQUE is typically 0-100 where lower is better. Clamp to a
            # problem-risk score because QuickD module confidence means reject risk.
            brisque_risk = max(0.0, min(1.0, brisque / 100.0))
            # NIQE lower is better; broad practical range is roughly 0-10+.
            niqe_risk = max(0.0, min(1.0, (niqe - 2.0) / 8.0))
            risk = max(brisque_risk, niqe_risk)

            print(json.dumps({
                "id": request_id,
                "ok": True,
                "scores": {
                    "niqe": niqe,
                    "brisque": brisque,
                    "niqeRisk": niqe_risk,
                    "brisqueRisk": brisque_risk,
                    "iqaRisk": risk,
                },
            }), flush=True)
        except Exception as exc:
            print(json.dumps({
                "id": str(locals().get("request", {}).get("id", "")),
                "ok": False,
                "error": str(exc),
                "traceback": traceback.format_exc(limit=4),
            }), flush=True)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Valida modelos stones y guarda comparación (incluye F1)."""

import json
import sys
from pathlib import Path

import numpy as np
from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "models/stones/Agrovisionapi-stones.v2-stones.yolov8/data.yaml"
RUNS = ROOT / "models/stones/runs"
OUT = RUNS / "comparison_val.json"


def f1_score(precision: float, recall: float) -> float:
    if precision + recall == 0:
        return 0.0
    return 2 * precision * recall / (precision + recall)


def metrics_from_val(model_path: Path) -> dict:
    m = YOLO(str(model_path))
    r = m.val(data=str(DATA), device=0, verbose=False)
    precision = float(r.box.mp)
    recall = float(r.box.mr)
    f1_ultra = float(np.asarray(r.box.f1).mean())
    f1 = f1_ultra if np.isfinite(f1_ultra) else f1_score(precision, recall)
    return {
        "model": model_path.parent.parent.name,
        "mAP50": float(r.box.map50),
        "mAP50_95": float(r.box.map),
        "precision": precision,
        "recall": recall,
        "f1": f1,
    }


def main() -> None:
    rows = []

    models = (
        "stones_v1",
        "stones_v2",
        "stones_v2_rerun",
        "stones_grid010",
    )
    if len(sys.argv) > 1:
        models = tuple(sys.argv[1:])
    for name in models:
        weights = RUNS / name / "weights" / "best.pt"
        if not weights.exists():
            print(f"SKIP {name}: no existe {weights}")
            continue
        print(f"Validando {name}...")
        rows.append(metrics_from_val(weights))

    OUT.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    print(f"Guardado: {OUT}")
    for row in rows:
        print(row)


if __name__ == "__main__":
    main()

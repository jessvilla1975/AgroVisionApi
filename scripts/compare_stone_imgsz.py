"""Compara el mismo peso de piedras a varias resoluciones de inferencia."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from ultralytics import YOLO


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WEIGHTS = (
    PROJECT_ROOT
    / "models"
    / "stones"
    / "tuning"
    / "stones_phase2_controlled"
    / "runs"
    / "resolution_adamw_lr0003_960"
    / "weights"
    / "best.pt"
)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Evalúa un peso a 512, 640 y 960 sin reentrenar."
    )
    parser.add_argument("dataset", help="Ruta exacta del dataset o de data.yaml")
    parser.add_argument("--weights", default=str(DEFAULT_WEIGHTS))
    parser.add_argument("--sizes", default="512,640,960")
    parser.add_argument("--conf", type=float, default=0.15)
    parser.add_argument("--iou", type=float, default=0.6)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--device", default="0")
    parser.add_argument("--workers", type=int, default=0)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    data = Path(args.dataset)
    data_yaml = data if data.suffix.lower() in {".yaml", ".yml"} else data / "data.yaml"
    data_yaml = data_yaml.resolve()
    weights = Path(args.weights).resolve()
    if not data_yaml.is_file():
        raise FileNotFoundError(f"No se encontró {data_yaml}")
    if not weights.is_file():
        raise FileNotFoundError(f"No se encontró {weights}")

    sizes = [int(item.strip()) for item in args.sizes.split(",") if item.strip()]
    model = YOLO(str(weights))
    rows = []
    for imgsz in sizes:
        metrics = model.val(
            data=str(data_yaml),
            split="val",
            imgsz=imgsz,
            conf=args.conf,
            iou=args.iou,
            batch=args.batch,
            device=args.device,
            workers=args.workers,
            plots=False,
            verbose=False,
            project=str(PROJECT_ROOT / "models" / "stones" / "tuning" / "imgsz_probe"),
            name=f"val_{imgsz}",
            exist_ok=True,
        )
        precision = float(metrics.box.mp)
        recall = float(metrics.box.mr)
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        row = {
            "imgsz": imgsz,
            "confidence": args.conf,
            "nms_iou": args.iou,
            "precision": precision,
            "recall": recall,
            "f1": f1,
            "map50": float(metrics.box.map50),
            "map50_95": float(metrics.box.map),
        }
        rows.append(row)
        print(
            f"imgsz={imgsz} P={precision:.4f} R={recall:.4f} "
            f"F1={f1:.4f} mAP50={row['map50']:.4f}"
        )

    report = {
        "weights": str(weights),
        "dataset": str(data_yaml),
        "results": rows,
    }
    output = PROJECT_ROOT / "models" / "stones" / "tuning" / "imgsz_probe" / "comparison.json"
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nGuardado: {output}")


if __name__ == "__main__":
    main()

"""Entrenamiento final YOLO con hiperparámetros de un trial del grid search."""

import argparse
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "models/stones/Agrovisionapi-stones.v2-stones.yolov8/data.yaml"
RUNS = ROOT / "models/stones/runs"

# Trials del grid (40 épocas en búsqueda → 120 en producción)
TRIAL_PARAMS = {
    "002": dict(lr0=0.001, batch=8, optimizer="SGD", weight_decay=0.0005),
    "010": dict(lr0=0.01, batch=8, optimizer="SGD", weight_decay=0.0005),
}


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Entrena stones con hiperparámetros de un trial")
    p.add_argument("--trial", default="010", choices=sorted(TRIAL_PARAMS.keys()))
    p.add_argument("--name", default=None, help="Carpeta en runs/ (default: stones_grid<Trial>)")
    p.add_argument("--epochs", type=int, default=120)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--device", default="0")
    return p.parse_args()


def main() -> None:
    args = parse_args()
    params = TRIAL_PARAMS[args.trial]
    run_name = args.name or f"stones_grid{args.trial}"
    out = RUNS / run_name / "weights" / "best.pt"

    print(f"Trial {args.trial} -> {run_name}")
    print(f"Hiperparámetros: {params}")
    print(f"Épocas: {args.epochs} | imgsz: 960 | seed: {args.seed}")
    print(f"Salida: {out}\n")

    model = YOLO("yolov8s.pt")
    model.train(
        data=str(DATA),
        epochs=args.epochs,
        imgsz=960,
        device=args.device,
        workers=4,
        seed=args.seed,
        patience=100,
        project=str(RUNS),
        name=run_name,
        exist_ok=False,
        pretrained=True,
        **params,
    )
    print(f"Listo: {out}")


if __name__ == "__main__":
    main()

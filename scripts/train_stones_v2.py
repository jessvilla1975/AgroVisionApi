"""Entrenamiento final con hiperparámetros ganadores del grid search (grid_002)."""

import argparse
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "models/stones/Agrovisionapi-stones.v2-stones.yolov8/data.yaml"
RUNS = ROOT / "models/stones/runs"

# Ganador grid_002
BEST = dict(lr0=0.001, batch=8, optimizer="SGD", weight_decay=0.0005)


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser()
    p.add_argument("--name", default="stones_v2_rerun", help="Carpeta en models/stones/runs/")
    p.add_argument("--epochs", type=int, default=120)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--device", default="0")
    return p.parse_args()


def main() -> None:
    args = parse_args()
    out = RUNS / args.name / "weights" / "best.pt"

    print(f"Entrenamiento desde cero: yolov8s.pt -> {args.name}")
    print(f"Hiperparámetros: {BEST}")
    print(f"Salida esperada: {out}\n")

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
        name=args.name,
        exist_ok=False,
        pretrained=True,
        **BEST,
    )
    print(f"Listo: {out}")


if __name__ == "__main__":
    main()

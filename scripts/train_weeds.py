"""Entrenamiento del modelo de malezas (weeds) con los hiperparámetros ganadores del grid search."""

import argparse
import re
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
TASK_CONFIG = {
    "detection": {
        "data": ROOT / "agrovisionapi-weeds.v2i.yolov8/data.yaml",
        "runs": ROOT / "models/weeds/runs",
        "model": "yolov8s.pt",
        "prefix": "weeds_v",
    },
    "segmentation": {
        "data": ROOT
        / "agrovisionapi-weeds-segmentation.v1-malezas-segv.1.0.0.yolov8/data.yaml",
        "runs": ROOT / "models/weeds/segmentation/runs",
        "model": "yolov8s-seg.pt",
        "prefix": "weeds_seg_v",
    },
}

# Ganador grid_002 (reutilizado desde stones)
BEST = dict(lr0=0.001, batch=8, optimizer="SGD", weight_decay=0.0005)


def parse_args() -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Entrena el modelo de malezas")
    p.add_argument(
        "--task",
        choices=sorted(TASK_CONFIG),
        default="detection",
        help="Tipo de modelo a entrenar",
    )
    p.add_argument(
        "--name",
        default=None,
        help="Nombre opcional (default: siguiente version disponible para la tarea)",
    )
    p.add_argument(
        "--model",
        default=None,
        help="Pesos base (default: yolov8s.pt o yolov8s-seg.pt según --task)",
    )
    p.add_argument("--epochs", type=int, default=120)
    p.add_argument("--imgsz", type=int, default=960)
    p.add_argument("--seed", type=int, default=42)
    p.add_argument("--device", default="0")
    return p.parse_args()


def next_version_name(runs: Path, prefix: str) -> str:
    versions = []
    for path in runs.glob(f"{prefix}*"):
        match = re.fullmatch(rf"{re.escape(prefix)}(\d+)", path.name)
        if path.is_dir() and match:
            versions.append(int(match.group(1)))
    return f"{prefix}{max(versions, default=0) + 1}"


def main() -> None:
    args = parse_args()
    config = TASK_CONFIG[args.task]
    data = config["data"]
    runs = config["runs"]
    base_model = args.model or config["model"]
    if not data.exists():
        raise SystemExit(f"No se encontro el dataset: {data}")

    runs.mkdir(parents=True, exist_ok=True)
    run_name = args.name or next_version_name(runs, config["prefix"])
    run_dir = runs / run_name
    if run_dir.exists():
        raise SystemExit(
            f"El run '{run_name}' ya existe en {run_dir}. "
            "Usa otro --name o no lo indiques para crear la siguiente version."
        )
    out = run_dir / "weights" / "best.pt"

    print(f"Tarea: {args.task}")
    print(f"Entrenamiento desde cero: {base_model} -> {run_name}")
    print(f"Dataset: {data}")
    print(f"Hiperparámetros: {BEST}")
    print(f"Épocas: {args.epochs} | imgsz: {args.imgsz} | seed: {args.seed}")
    print(f"Salida esperada: {out}\n")

    model = YOLO(base_model)
    model.train(
        data=str(data),
        epochs=args.epochs,
        imgsz=args.imgsz,
        device=args.device,
        workers=4,
        seed=args.seed,
        patience=100,
        project=str(runs),
        name=run_name,
        exist_ok=False,
        pretrained=True,
        **BEST,
    )
    print(f"Listo: {out}")


if __name__ == "__main__":
    main()

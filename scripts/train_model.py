r"""Entrena e instala versiones YOLO en el catálogo de AgroVision.

Ejemplos:
  python scripts/train_model.py stones "C:\datasets\stones-v4" --epochs 120
  python scripts/train_model.py weeds "C:\datasets\weeds-v2" --task segmentation
  python scripts/train_model.py stress "C:\datasets\stress-v1" --version stress_v1
"""

from __future__ import annotations

import argparse
import json
import re
import shutil
from datetime import datetime
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
MODEL_ALIASES = {
    "stone": "stones",
    "stones": "stones",
    "weed": "weeds",
    "weeds": "weeds",
    "stress": "stress",
}


def safe_version(value: str) -> str:
    normalized = re.sub(r"[^a-zA-Z0-9_.-]+", "_", value.strip())
    normalized = normalized.strip("._-")
    if not normalized:
        raise ValueError("La versión no puede quedar vacía")
    return normalized


def runs_directory(model: str, task: str) -> Path:
    base = PROJECT_ROOT / "models" / model
    if task == "segmentation":
        return base / "segmentation" / "runs"
    return base / "runs"


def resolve_data_yaml(dataset: Path) -> Path:
    candidate = dataset if dataset.suffix.lower() in {".yaml", ".yml"} else dataset / "data.yaml"
    candidate = candidate.resolve()
    if not candidate.is_file():
        raise FileNotFoundError(f"No se encontró data.yaml en: {candidate}")
    return candidate


def default_version(model: str) -> str:
    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    return f"{model}_{timestamp}"


def install_existing(source: Path, destination: Path, metadata: dict) -> None:
    source = source.resolve()
    best = source / "weights" / "best.pt"
    if not best.is_file():
        raise FileNotFoundError(f"No existe el peso entrenado: {best}")
    if destination.exists():
        raise FileExistsError(f"La versión ya existe: {destination}")

    destination.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(source, destination)
    (destination / "agrovision-model.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )


def train(args: argparse.Namespace, model: str, version: str, destination: Path) -> None:
    import torch
    from ultralytics import YOLO

    data_yaml = resolve_data_yaml(Path(args.dataset))
    if destination.exists():
        raise FileExistsError(f"La versión ya existe: {destination}")

    if args.device == "auto":
        device = 0 if torch.cuda.is_available() else "cpu"
    else:
        device = int(args.device) if args.device.isdigit() else args.device

    base_model = args.base_model or (
        "yolov8n-seg.pt" if args.task == "segmentation" else "yolov8n.pt"
    )
    destination.parent.mkdir(parents=True, exist_ok=True)
    print(f"Modelo: {model}")
    print(f"Tarea: {args.task}")
    print(f"Versión: {version}")
    print(f"Dispositivo: {device}")
    print(f"Destino: {destination}")

    YOLO(base_model).train(
        data=str(data_yaml),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        device=device,
        workers=args.workers,
        patience=args.patience,
        project=str(destination.parent),
        name=destination.name,
        exist_ok=False,
        seed=args.seed,
        plots=True,
        optimizer=args.optimizer,
        lr0=args.lr0,
        lrf=args.lrf,
        momentum=args.momentum,
        weight_decay=args.weight_decay,
        cos_lr=args.cos_lr,
        warmup_epochs=args.warmup_epochs,
        mosaic=args.mosaic,
        close_mosaic=args.close_mosaic,
        scale=args.scale,
        translate=args.translate,
        degrees=args.degrees,
        flipud=args.flipud,
        fliplr=args.fliplr,
        copy_paste=args.copy_paste,
    )

    best = destination / "weights" / "best.pt"
    if not best.is_file():
        raise RuntimeError(f"El entrenamiento terminó sin generar {best}")
    (destination / "agrovision-model.json").write_text(
        json.dumps(
            {
                "model": model,
                "task": args.task,
                "version": version,
                "dataset": str(data_yaml),
                "base_model": base_model,
                "epochs": args.epochs,
                "patience": args.patience,
                "optimizer": args.optimizer,
                "lr0": args.lr0,
                "lrf": args.lrf,
                "momentum": args.momentum,
                "weight_decay": args.weight_decay,
                "cos_lr": args.cos_lr,
                "installed_at": datetime.now().isoformat(timespec="seconds"),
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Entrena e instala modelos de AgroVision automáticamente."
    )
    parser.add_argument("model", choices=sorted(MODEL_ALIASES))
    parser.add_argument("dataset", nargs="?", help="Carpeta del dataset o ruta a data.yaml")
    parser.add_argument("--task", choices=("detection", "segmentation"), default="detection")
    parser.add_argument("--version", help="Nombre de versión; por defecto se genera con fecha y hora")
    parser.add_argument("--epochs", type=int, default=120)
    parser.add_argument(
        "--patience",
        type=int,
        default=0,
        help="Épocas sin mejora antes de detenerse; 0 desactiva la parada temprana",
    )
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--device", default="auto", help="auto, cpu, 0, 1...")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--base-model", help="Peso base de Ultralytics")
    parser.add_argument("--optimizer", default="auto", help="auto, SGD, Adam, AdamW...")
    parser.add_argument("--lr0", type=float, default=0.01)
    parser.add_argument("--lrf", type=float, default=0.01)
    parser.add_argument("--momentum", type=float, default=0.937)
    parser.add_argument("--weight-decay", type=float, default=0.0005)
    parser.add_argument("--cos-lr", action="store_true")
    parser.add_argument("--warmup-epochs", type=float, default=3.0)
    parser.add_argument("--mosaic", type=float, default=1.0)
    parser.add_argument("--close-mosaic", type=int, default=10)
    parser.add_argument("--scale", type=float, default=0.5)
    parser.add_argument("--translate", type=float, default=0.1)
    parser.add_argument("--degrees", type=float, default=0.0)
    parser.add_argument("--flipud", type=float, default=0.0)
    parser.add_argument("--fliplr", type=float, default=0.5)
    parser.add_argument("--copy-paste", type=float, default=0.0)
    parser.add_argument(
        "--install-existing",
        metavar="RUN_DIR",
        help="Instala una ejecución ya terminada en vez de entrenar",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    model = MODEL_ALIASES[args.model]
    version = safe_version(args.version or default_version(model))
    destination = runs_directory(model, args.task) / version

    if args.install_existing:
        install_existing(
            Path(args.install_existing),
            destination,
            {
                "model": model,
                "task": args.task,
                "version": version,
                "source_run": str(Path(args.install_existing).resolve()),
                "installed_at": datetime.now().isoformat(timespec="seconds"),
            },
        )
    else:
        if not args.dataset:
            raise ValueError("Debes indicar la ruta exacta del dataset")
        train(args, model, version, destination)

    print(f"\nModelo instalado correctamente: {destination}")
    print(f"Pesos: {destination / 'weights' / 'best.pt'}")


if __name__ == "__main__":
    main()

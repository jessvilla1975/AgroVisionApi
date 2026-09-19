"""
Grid Search de hiperparámetros para YOLOv8s — detección de piedras (tesis).

Uso (desde la raíz del proyecto, con .venv-train activo):
  python scripts/grid_search_stones.py
  python scripts/grid_search_stones.py --epochs 40 --quick
  python scripts/grid_search_stones.py --epochs 120 --name final_best

Resultados: models/stones/runs/grid_search/grid_search_results.csv
"""

from __future__ import annotations

import argparse
import csv
import itertools
import json
import time
from datetime import datetime, timezone
from pathlib import Path

from ultralytics import YOLO

ROOT = Path(__file__).resolve().parents[1]
DATA_YAML = ROOT / "models/stones/Agrovisionapi-stones.v2-stones.yolov8/data.yaml"
RUNS_DIR = ROOT / "models/stones/runs"
OUTPUT_DIR = RUNS_DIR / "grid_search"

# Espacio completo (24 combinaciones con --quick desactivado)
FULL_GRID = {
    "lr0": [0.001, 0.005, 0.01],
    "batch": [8, 16],
    "optimizer": ["SGD", "AdamW"],
    "weight_decay": [0.0001, 0.0005],
}

# Espacio reducido para exploración inicial (8 combinaciones)
QUICK_GRID = {
    "lr0": [0.001, 0.005, 0.01],
    "batch": [8, 16],
    "optimizer": ["SGD"],
    "weight_decay": [0.0001, 0.0005],
}


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Grid Search YOLOv8s — piedras")
    parser.add_argument("--data", type=Path, default=DATA_YAML, help="Ruta a data.yaml")
    parser.add_argument("--epochs", type=int, default=50, help="Épocas por trial (30-50 en búsqueda)")
    parser.add_argument("--imgsz", type=int, default=960, help="Tamaño de imagen (fijo en búsqueda)")
    parser.add_argument("--device", default="0", help="GPU id o 'cpu'")
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--quick", action="store_true", help="Usar espacio reducido (8 trials)")
    parser.add_argument("--patience", type=int, default=15, help="Early stopping (épocas sin mejora)")
    parser.add_argument(
        "--model",
        default="yolov8s.pt",
        help="Pesos iniciales (siempre yolov8s.pt por trial, no fine-tune entre trials)",
    )
    return parser.parse_args()


def load_last_epoch_metrics(save_dir: Path) -> dict[str, float | None]:
    """Lee la última fila de results.csv generada por Ultralytics."""
    results_csv = save_dir / "results.csv"
    if not results_csv.exists():
        return {}

    with results_csv.open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    if not rows:
        return {}

    last = rows[-1]
    keys = {
        "mAP50": "metrics/mAP50(B)",
        "mAP50_95": "metrics/mAP50-95(B)",
        "precision": "metrics/precision(B)",
        "recall": "metrics/recall(B)",
    }
    out: dict[str, float | None] = {}
    for name, col in keys.items():
        raw = last.get(col)
        try:
            out[name] = float(raw) if raw not in (None, "") else None
        except (TypeError, ValueError):
            out[name] = None
    return out


def run_grid_search(args: argparse.Namespace) -> None:
    if not args.data.exists():
        raise FileNotFoundError(f"No se encontró data.yaml: {args.data}")

    param_grid = QUICK_GRID if args.quick else FULL_GRID
    keys = list(param_grid.keys())
    combinations = [
        dict(zip(keys, values))
        for values in itertools.product(*(param_grid[k] for k in keys))
    ]

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    results_path = OUTPUT_DIR / "grid_search_results.csv"
    summary_path = OUTPUT_DIR / "grid_search_summary.json"

    fieldnames = [
        "trial_id",
        "run_name",
        "lr0",
        "batch",
        "optimizer",
        "weight_decay",
        "epochs",
        "imgsz",
        "mAP50",
        "mAP50_95",
        "precision",
        "recall",
        "duration_min",
        "save_dir",
    ]

    all_results: list[dict] = []
    started = datetime.now(timezone.utc)

    print(f"Trials a ejecutar: {len(combinations)}")
    print(f"Épocas por trial: {args.epochs} | imgsz: {args.imgsz} | device: {args.device}")
    print(f"Resultados en: {OUTPUT_DIR}\n")

    for i, params in enumerate(combinations, start=1):
        trial_id = f"{i:03d}"
        run_name = f"grid_{trial_id}"
        t0 = time.perf_counter()

        print(f"[{trial_id}/{len(combinations):03d}] {params}")

        model = YOLO(args.model)
        model.train(
            data=str(args.data),
            epochs=args.epochs,
            imgsz=args.imgsz,
            device=args.device,
            workers=args.workers,
            seed=args.seed,
            patience=args.patience,
            project=str(RUNS_DIR),
            name=run_name,
            exist_ok=True,
            verbose=True,
            **params,
        )

        save_dir = Path(model.trainer.save_dir)
        metrics = load_last_epoch_metrics(save_dir)
        duration_min = (time.perf_counter() - t0) / 60.0

        row = {
            "trial_id": trial_id,
            "run_name": run_name,
            **params,
            "epochs": args.epochs,
            "imgsz": args.imgsz,
            "duration_min": round(duration_min, 2),
            "save_dir": str(save_dir),
            **{k: metrics.get(k) for k in ("mAP50", "mAP50_95", "precision", "recall")},
        }
        all_results.append(row)

        with results_path.open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, fieldnames=fieldnames)
            writer.writeheader()
            writer.writerows(all_results)

        print(
            f"  → mAP50={row.get('mAP50')} | P={row.get('precision')} | R={row.get('recall')} "
            f"| {duration_min:.1f} min\n"
        )

    valid = [r for r in all_results if r.get("mAP50") is not None]
    if not valid:
        print("No se obtuvieron métricas válidas.")
        return

    best = max(valid, key=lambda r: r["mAP50"])
    summary = {
        "started_utc": started.isoformat(),
        "finished_utc": datetime.now(timezone.utc).isoformat(),
        "n_trials": len(combinations),
        "epochs_per_trial": args.epochs,
        "imgsz": args.imgsz,
        "param_grid": param_grid,
        "baseline_reference": "stones_v1: lr0 default, batch=8, imgsz=960, epochs=120",
        "best_trial": best,
    }

    summary_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")

    print("=" * 60)
    print("MEJOR COMBINACIÓN (por mAP@50 en validación):")
    print(json.dumps(best, indent=2, ensure_ascii=False))
    print(f"\nTabla completa: {results_path}")
    print(f"Resumen JSON:   {summary_path}")
    print(
        "\nSiguiente paso: entrenar 120 épocas solo con la mejor combinación, "
        f"por ejemplo name='stones_v2' y los hiperparámetros de arriba."
    )


if __name__ == "__main__":
    run_grid_search(parse_args())

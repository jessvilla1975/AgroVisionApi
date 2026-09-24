"""Compara optimizadores e hiperparámetros para el detector de piedras.

La búsqueda usa únicamente el conjunto de validación. El conjunto test debe
reservarse para evaluar una sola vez al ganador final.
"""

from __future__ import annotations

import argparse
import csv
import json
from dataclasses import asdict, dataclass
from datetime import datetime
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BASE_MODEL = (
    PROJECT_ROOT / "models" / "stones" / "runs" / "stones_grid010" / "weights" / "best.pt"
)


@dataclass(frozen=True)
class Trial:
    name: str
    optimizer: str
    lr0: float
    lrf: float
    momentum: float
    weight_decay: float
    cos_lr: bool
    mosaic: float
    close_mosaic: int
    scale: float
    translate: float
    degrees: float
    flipud: float = 0.5
    fliplr: float = 0.5


TRIALS = (
    Trial("sgd_lr003", "SGD", 0.003, 0.01, 0.90, 0.0005, True, 0.50, 5, 0.30, 0.08, 10.0),
    Trial("sgd_lr006", "SGD", 0.006, 0.01, 0.937, 0.0005, True, 1.00, 5, 0.40, 0.10, 10.0),
    Trial("sgd_lr010", "SGD", 0.010, 0.01, 0.937, 0.0005, False, 1.00, 10, 0.50, 0.10, 0.0),
    Trial("adam_lr0003", "Adam", 0.0003, 0.01, 0.90, 0.0005, True, 0.25, 5, 0.20, 0.05, 10.0),
    Trial("adam_lr0007", "Adam", 0.0007, 0.01, 0.90, 0.0005, True, 0.50, 5, 0.30, 0.08, 10.0),
    Trial("adam_lr0010", "Adam", 0.0010, 0.01, 0.90, 0.0010, False, 1.00, 10, 0.40, 0.10, 0.0),
    Trial("adamw_lr0003", "AdamW", 0.0003, 0.01, 0.90, 0.0010, True, 0.25, 5, 0.20, 0.05, 10.0),
    Trial("adamw_lr0007", "AdamW", 0.0007, 0.01, 0.90, 0.0010, True, 0.50, 5, 0.30, 0.08, 10.0),
    Trial("adamw_lr0010", "AdamW", 0.0010, 0.01, 0.90, 0.0010, False, 1.00, 10, 0.40, 0.10, 0.0),
)


def resolve_data_yaml(value: str) -> Path:
    path = Path(value)
    candidate = path if path.suffix.lower() in {".yaml", ".yml"} else path / "data.yaml"
    candidate = candidate.resolve()
    if not candidate.is_file():
        raise FileNotFoundError(f"No se encontró data.yaml en: {candidate}")
    return candidate


def parse_thresholds(value: str) -> list[float]:
    thresholds = sorted({float(item.strip()) for item in value.split(",") if item.strip()})
    if not thresholds or any(item <= 0 or item >= 1 for item in thresholds):
        raise ValueError("Los umbrales deben estar entre 0 y 1")
    return thresholds


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Busca una combinación para lograr alta precisión sin destruir el recall."
    )
    parser.add_argument("dataset", help="Ruta exacta del dataset o de su data.yaml")
    parser.add_argument("--base-model", default=str(DEFAULT_BASE_MODEL))
    parser.add_argument("--study", default="stones_grid010_optimizers")
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--device", default="0")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--target-precision", type=float, default=0.80)
    parser.add_argument("--min-recall", type=float, default=0.30)
    parser.add_argument(
        "--thresholds",
        default="0.25,0.35,0.45,0.50,0.55,0.60,0.65",
        help="Umbrales de confianza separados por comas",
    )
    parser.add_argument(
        "--only",
        help="Nombres de ensayos separados por comas; por defecto ejecuta los nueve",
    )
    return parser.parse_args()


def choose_operating_point(
    measurements: list[dict], target_precision: float, min_recall: float
) -> tuple[dict, bool]:
    eligible = [
        row
        for row in measurements
        if row["precision"] >= target_precision and row["recall"] >= min_recall
    ]
    if eligible:
        return max(eligible, key=lambda row: (row["recall"], row["map50_95"])), True

    usable = [row for row in measurements if row["recall"] >= min_recall]
    pool = usable or measurements
    return max(pool, key=lambda row: (row["f1"], row["map50_95"])), False


def validate_thresholds(
    weights: Path,
    data_yaml: Path,
    thresholds: list[float],
    args: argparse.Namespace,
    validation_root: Path,
    trial_name: str,
) -> list[dict]:
    from ultralytics import YOLO

    model = YOLO(str(weights))
    measurements = []
    for confidence in thresholds:
        metrics = model.val(
            data=str(data_yaml),
            split="val",
            conf=confidence,
            imgsz=args.imgsz,
            batch=args.batch,
            device=args.device,
            workers=args.workers,
            plots=False,
            verbose=False,
            project=str(validation_root),
            name=f"{trial_name}_conf_{confidence:.2f}",
            exist_ok=True,
        )
        precision = float(metrics.box.mp)
        recall = float(metrics.box.mr)
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        measurements.append(
            {
                "confidence": confidence,
                "precision": precision,
                "recall": recall,
                "f1": f1,
                "map50": float(metrics.box.map50),
                "map50_95": float(metrics.box.map),
            }
        )
    return measurements


def write_summary(path: Path, rows: list[dict]) -> None:
    columns = (
        "trial",
        "optimizer",
        "lr0",
        "confidence",
        "precision",
        "recall",
        "f1",
        "map50",
        "map50_95",
        "target_reached",
        "run_dir",
    )
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows({key: row[key] for key in columns} for row in rows)


def main() -> None:
    args = parse_args()
    if args.epochs <= 0 or args.batch <= 0:
        raise ValueError("epochs y batch deben ser mayores que cero")
    if not 0 < args.target_precision <= 1 or not 0 <= args.min_recall <= 1:
        raise ValueError("target-precision y min-recall deben estar entre 0 y 1")

    data_yaml = resolve_data_yaml(args.dataset)
    base_model = Path(args.base_model).resolve()
    if not base_model.is_file():
        raise FileNotFoundError(f"No se encontró el peso base: {base_model}")

    selected_names = (
        {item.strip() for item in args.only.split(",") if item.strip()} if args.only else None
    )
    trials = [trial for trial in TRIALS if selected_names is None or trial.name in selected_names]
    known_names = {trial.name for trial in TRIALS}
    unknown = selected_names - known_names if selected_names else set()
    if unknown:
        raise ValueError(f"Ensayos desconocidos: {', '.join(sorted(unknown))}")
    if not trials:
        raise ValueError("No se seleccionó ningún ensayo")

    thresholds = parse_thresholds(args.thresholds)
    study_root = PROJECT_ROOT / "models" / "stones" / "tuning" / args.study
    runs_root = study_root / "runs"
    validation_root = study_root / "validation"
    study_root.mkdir(parents=True, exist_ok=True)

    from ultralytics import YOLO

    summary = []
    for index, trial in enumerate(trials, start=1):
        run_dir = runs_root / trial.name
        result_path = study_root / f"{trial.name}.json"
        print(f"\n[{index}/{len(trials)}] {trial.name}: {trial.optimizer}, lr0={trial.lr0}")

        if result_path.is_file():
            result = json.loads(result_path.read_text(encoding="utf-8"))
            print("Resultado existente; se omite el entrenamiento.")
        else:
            if run_dir.exists():
                raise FileExistsError(
                    f"Existe una ejecución incompleta en {run_dir}. "
                    "Cámbiale el nombre al estudio o elimina solamente esa ejecución."
                )
            model = YOLO(str(base_model))
            model.train(
                data=str(data_yaml),
                epochs=args.epochs,
                imgsz=args.imgsz,
                batch=args.batch,
                device=args.device,
                workers=args.workers,
                patience=0,
                project=str(runs_root),
                name=trial.name,
                exist_ok=False,
                seed=args.seed,
                deterministic=True,
                plots=False,
                optimizer=trial.optimizer,
                lr0=trial.lr0,
                lrf=trial.lrf,
                momentum=trial.momentum,
                weight_decay=trial.weight_decay,
                cos_lr=trial.cos_lr,
                warmup_epochs=2.0,
                mosaic=trial.mosaic,
                close_mosaic=trial.close_mosaic,
                scale=trial.scale,
                translate=trial.translate,
                degrees=trial.degrees,
                flipud=trial.flipud,
                fliplr=trial.fliplr,
            )
            weights = run_dir / "weights" / "best.pt"
            if not weights.is_file():
                raise RuntimeError(f"El ensayo no generó {weights}")
            measurements = validate_thresholds(
                weights, data_yaml, thresholds, args, validation_root, trial.name
            )
            operating_point, target_reached = choose_operating_point(
                measurements, args.target_precision, args.min_recall
            )
            result = {
                "trial": asdict(trial),
                "run_dir": str(run_dir),
                "measurements": measurements,
                "operating_point": operating_point,
                "target_reached": target_reached,
            }
            result_path.write_text(
                json.dumps(result, indent=2, ensure_ascii=False), encoding="utf-8"
            )

        point = result["operating_point"]
        trial_config = result["trial"]
        summary.append(
            {
                "trial": trial_config["name"],
                "optimizer": trial_config["optimizer"],
                "lr0": trial_config["lr0"],
                **point,
                "target_reached": result["target_reached"],
                "run_dir": result["run_dir"],
            }
        )
        write_summary(study_root / "summary.csv", summary)

    eligible = [row for row in summary if row["target_reached"]]
    if eligible:
        winner = max(eligible, key=lambda row: (row["recall"], row["map50_95"]))
    else:
        winner = max(summary, key=lambda row: (row["f1"], row["map50_95"]))

    winner_document = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "dataset": str(data_yaml),
        "base_model": str(base_model),
        "target_precision": args.target_precision,
        "min_recall": args.min_recall,
        "target_reached": bool(eligible),
        "winner": winner,
    }
    (study_root / "winner.json").write_text(
        json.dumps(winner_document, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    print("\nBúsqueda terminada")
    print(json.dumps(winner_document, indent=2, ensure_ascii=False))
    if not eligible:
        print("\nNingún ensayo alcanzó simultáneamente la precisión y el recall objetivo.")


if __name__ == "__main__":
    main()

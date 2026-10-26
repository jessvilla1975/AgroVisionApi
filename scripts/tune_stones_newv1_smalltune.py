"""Ajustes pequeños sobre el ganador stones_newv1_sgd_lr003_e130.

Cada ensayo cambia un solo hiperparámetro. SGD, lr0, imgsz y el resto
quedan fijos. Se evalúa en validación. El test no se usa.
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
    PROJECT_ROOT
    / "models"
    / "stones"
    / "runs"
    / "stones_newv1_sgd_lr003_e130"
    / "weights"
    / "best.pt"
)


@dataclass(frozen=True)
class Trial:
    name: str
    change: str
    train: bool = True
    cls: float = 0.5
    mosaic: float = 1.0
    scale: float = 0.5
    mixup: float = 0.0
    hsv_h: float = 0.015
    hsv_s: float = 0.7
    hsv_v: float = 0.4
    weight_decay: float = 0.0005


TRIALS = (
    Trial("baseline", "ninguno (ganador actual)", train=False),
    Trial("cls_08", "cls=0.8", cls=0.8),
    Trial("mosaic_07", "mosaic=0.7", mosaic=0.7),
    Trial("scale_03", "scale=0.3", scale=0.3),
    Trial("mixup_005", "mixup=0.05", mixup=0.05),
    Trial("hsv_mild", "HSV h=0.005 s=0.4 v=0.5", hsv_h=0.005, hsv_s=0.4, hsv_v=0.5),
    Trial("wd_001", "weight_decay=0.001", weight_decay=0.001),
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
        description="Ajustes pequeños de hiperparámetros sobre el ganador stones."
    )
    parser.add_argument("dataset", help="Ruta exacta del dataset o de data.yaml")
    parser.add_argument("--base-model", default=str(DEFAULT_BASE_MODEL))
    parser.add_argument("--study", default="stones_newv1_smalltune")
    parser.add_argument("--epochs", type=int, default=130)
    parser.add_argument("--imgsz", type=int, default=512)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--workers", type=int, default=0)
    parser.add_argument("--device", default="0")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--target-precision", type=float, default=0.80)
    parser.add_argument("--min-recall", type=float, default=0.50)
    parser.add_argument(
        "--thresholds",
        default="0.15,0.25,0.35,0.45,0.50,0.55,0.60",
    )
    parser.add_argument("--only", help="Ensayos separados por comas")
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
        "change",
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


def write_report(study_root: Path, rows: list[dict], winner: dict, args: argparse.Namespace) -> None:
    lines = [
        "# Informe ajustes pequeños Stones newv1",
        "",
        f"- Generado: {datetime.now().isoformat(timespec='seconds')}",
        f"- Precisión objetivo: {args.target_precision:.0%}",
        f"- Recall mínimo: {args.min_recall:.0%}",
        f"- Épocas: {args.epochs}",
        "- Test utilizado: no",
        "- Fijos: SGD lr0=0.003, imgsz=512, mosaic=1.0 salvo el ensayo que lo cambia",
        "- Variable: un hiperparámetro por ensayo",
        "",
        "| Ensayo | Cambio | conf | P | R | F1 | mAP50 | mAP50-95 | objetivo |",
        "|---|---|---:|---:|---:|---:|---:|---:|---|",
    ]
    for row in rows:
        lines.append(
            f"| {row['trial']} | {row['change']} | {row['confidence']:.2f} | "
            f"{row['precision']:.2%} | {row['recall']:.2%} | {row['f1']:.2%} | "
            f"{row['map50']:.2%} | {row['map50_95']:.2%} | {row['target_reached']} |"
        )
    lines.extend(
        [
            "",
            "## Ganador",
            "",
            f"- Ensayo: `{winner['trial']}`",
            f"- Cambio: {winner['change']}",
            f"- Precisión: {winner['precision']:.2%}",
            f"- Recall: {winner['recall']:.2%}",
            f"- Pesos: `{winner['run_dir']}`",
        ]
    )
    (study_root / "REPORT.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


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
        action = "eval" if not trial.train else "train"
        print(f"\n[{index}/{len(trials)}] {trial.name}: {trial.change} ({action})")

        if result_path.is_file():
            result = json.loads(result_path.read_text(encoding="utf-8"))
            print("Resultado existente; se omite el ensayo.")
        else:
            if trial.train and run_dir.exists():
                raise FileExistsError(
                    f"Existe una ejecución incompleta en {run_dir}. "
                    "Cambia --study o elimina solamente esa carpeta."
                )
            if trial.train:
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
                    optimizer="SGD",
                    lr0=0.003,
                    lrf=0.01,
                    momentum=0.90,
                    weight_decay=trial.weight_decay,
                    cos_lr=True,
                    warmup_epochs=3.0,
                    cls=trial.cls,
                    mosaic=trial.mosaic,
                    close_mosaic=10,
                    scale=trial.scale,
                    translate=0.1,
                    degrees=0.0,
                    mixup=trial.mixup,
                    hsv_h=trial.hsv_h,
                    hsv_s=trial.hsv_s,
                    hsv_v=trial.hsv_v,
                    flipud=0.5,
                    fliplr=0.5,
                )
                weights = run_dir / "weights" / "best.pt"
                if not weights.is_file():
                    raise RuntimeError(f"El ensayo no generó {weights}")
            else:
                weights = base_model
                run_dir = base_model.parent.parent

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
                "change": trial_config["change"],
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
    write_report(study_root, summary, winner, args)
    print(f"\nBúsqueda terminada. Informe: {study_root / 'REPORT.md'}")
    print(json.dumps(winner_document, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

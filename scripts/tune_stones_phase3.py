"""Fase 3: compara MixUp y HSV sobre la configuración ganadora de Stones.

Todos los ensayos parten del mismo peso base y solo cambian los parámetros
de augmentación indicados. El conjunto test no se utiliza.
"""

from __future__ import annotations

import argparse
import csv
import json
from dataclasses import asdict, dataclass
from datetime import datetime
from pathlib import Path

from tune_stones_phase2 import (
    DEFAULT_BASE_MODEL,
    choose_point,
    evaluate,
    parse_float_list,
    resolve_data_yaml,
    result_rank,
)


PROJECT_ROOT = Path(__file__).resolve().parents[1]
PHASE2_WINNER = (
    PROJECT_ROOT
    / "models"
    / "stones"
    / "tuning"
    / "stones_phase2_controlled"
    / "winner.json"
)


@dataclass(frozen=True)
class Augmentation:
    name: str
    mixup: float
    hsv_h: float
    hsv_s: float
    hsv_v: float


MIXUP_TRIALS = (
    Augmentation("mixup005", 0.05, 0.015, 0.7, 0.4),
    Augmentation("mixup010", 0.10, 0.015, 0.7, 0.4),
)
HSV_TRIAL = Augmentation("hsv_moderate", 0.0, 0.005, 0.4, 0.5)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Compara MixUp y HSV sobre AdamW a 960 px."
    )
    parser.add_argument("dataset", help="Ruta exacta del dataset o de data.yaml")
    parser.add_argument("--base-model", default=str(DEFAULT_BASE_MODEL))
    parser.add_argument("--study", default="stones_phase3_augmentation")
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--imgsz", type=int, default=960)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--workers", type=int, default=0)
    parser.add_argument("--device", default="0")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--target-precision", type=float, default=0.80)
    parser.add_argument("--min-recall", type=float, default=0.40)
    parser.add_argument(
        "--thresholds",
        default="0.15,0.25,0.35,0.45,0.50,0.55,0.60",
    )
    parser.add_argument("--nms-ious", default="0.50,0.60,0.70")
    return parser.parse_args()


def train_experiment(
    augmentation: Augmentation,
    data_yaml: Path,
    base_model: Path,
    args: argparse.Namespace,
    study_root: Path,
    thresholds: list[float],
    nms_ious: list[float],
) -> dict:
    from ultralytics import YOLO

    experiment_name = f"{augmentation.name}_{args.imgsz}"
    run_dir = study_root / "runs" / experiment_name
    result_path = study_root / f"{experiment_name}.json"
    if result_path.is_file():
        print(f"{experiment_name}: resultado existente; se omite.")
        return json.loads(result_path.read_text(encoding="utf-8"))
    if run_dir.exists():
        raise FileExistsError(
            f"Existe una ejecución incompleta: {run_dir}. "
            "Elimina solamente esa carpeta o utiliza otro --study."
        )

    print(
        f"\nEntrenando {experiment_name}: mixup={augmentation.mixup}, "
        f"HSV=({augmentation.hsv_h}, {augmentation.hsv_s}, {augmentation.hsv_v})"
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
        project=str(study_root / "runs"),
        name=experiment_name,
        exist_ok=False,
        seed=args.seed,
        deterministic=True,
        plots=False,
        optimizer="AdamW",
        lr0=0.0003,
        lrf=0.01,
        momentum=0.90,
        weight_decay=0.001,
        cos_lr=True,
        warmup_epochs=2.0,
        box=7.5,
        cls=0.5,
        dfl=1.5,
        mosaic=0.25,
        close_mosaic=5,
        scale=0.20,
        translate=0.05,
        degrees=10.0,
        flipud=0.5,
        fliplr=0.5,
        mixup=augmentation.mixup,
        copy_paste=0.0,
        hsv_h=augmentation.hsv_h,
        hsv_s=augmentation.hsv_s,
        hsv_v=augmentation.hsv_v,
    )
    weights = run_dir / "weights" / "best.pt"
    if not weights.is_file():
        raise RuntimeError(f"No se generó {weights}")
    measurements = evaluate(
        weights,
        data_yaml,
        thresholds,
        nms_ious,
        args,
        study_root / "validation",
        experiment_name,
    )
    operating_point, target_reached = choose_point(
        measurements,
        args.target_precision,
        args.min_recall,
    )
    result = {
        "experiment": experiment_name,
        "stage": "augmentation",
        "optimizer": "AdamW",
        "lr0": 0.0003,
        "imgsz": args.imgsz,
        "batch": args.batch,
        "epochs": args.epochs,
        "loss_gains": {"box": 7.5, "cls": 0.5, "dfl": 1.5},
        "augmentation": asdict(augmentation),
        "run_dir": str(run_dir),
        "weights": str(weights),
        "measurements": measurements,
        "operating_point": operating_point,
        "target_reached": target_reached,
    }
    result_path.write_text(
        json.dumps(result, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    return result


def load_phase2_baseline() -> dict:
    if not PHASE2_WINNER.is_file():
        raise FileNotFoundError(f"No se encontró el ganador de fase 2: {PHASE2_WINNER}")
    winner = json.loads(PHASE2_WINNER.read_text(encoding="utf-8"))["winner"]
    return {
        "experiment": "phase2_adamw_960",
        "stage": "baseline",
        "optimizer": winner["candidate"]["optimizer"],
        "lr0": winner["candidate"]["lr0"],
        "imgsz": winner["imgsz"],
        "batch": winner["batch"],
        "epochs": winner["epochs"],
        "loss_gains": winner["loss_gains"],
        "augmentation": {
            "name": "baseline",
            "mixup": 0.0,
            "hsv_h": 0.015,
            "hsv_s": 0.7,
            "hsv_v": 0.4,
        },
        "run_dir": winner["run_dir"],
        "weights": winner["weights"],
        "measurements": winner["measurements"],
        "operating_point": winner["operating_point"],
        "target_reached": winner["target_reached"],
    }


def flatten(result: dict) -> dict:
    point = result["operating_point"]
    augmentation = result["augmentation"]
    return {
        "stage": result["stage"],
        "experiment": result["experiment"],
        "mixup": augmentation["mixup"],
        "hsv_h": augmentation["hsv_h"],
        "hsv_s": augmentation["hsv_s"],
        "hsv_v": augmentation["hsv_v"],
        "confidence": point["confidence"],
        "nms_iou": point["nms_iou"],
        "precision": point["precision"],
        "recall": point["recall"],
        "f1": point["f1"],
        "map50": point["map50"],
        "map50_95": point["map50_95"],
        "target_reached": result["target_reached"],
        "weights": result["weights"],
    }


def write_report(
    study_root: Path,
    results: list[dict],
    winner: dict,
    args: argparse.Namespace,
) -> None:
    rows = [flatten(result) for result in results]
    columns = tuple(rows[0])
    with (study_root / "comparison.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)

    lines = [
        "# Informe de optimización Stones — Fase 3",
        "",
        f"- Generado: {datetime.now().isoformat(timespec='seconds')}",
        f"- Precisión objetivo: {args.target_precision:.0%}",
        f"- Recall mínimo: {args.min_recall:.0%}",
        "- Test utilizado: no",
        "",
        "| Etapa | Experimento | MixUp | HSV H/S/V | conf | IoU NMS | P | R | F1 | mAP50 | mAP50-95 |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for row in rows:
        hsv = f"{row['hsv_h']:.3f}/{row['hsv_s']:.2f}/{row['hsv_v']:.2f}"
        lines.append(
            f"| {row['stage']} | {row['experiment']} | {row['mixup']:.2f} | "
            f"{hsv} | {row['confidence']:.2f} | {row['nms_iou']:.2f} | "
            f"{row['precision']:.2%} | {row['recall']:.2%} | {row['f1']:.2%} | "
            f"{row['map50']:.2%} | {row['map50_95']:.2%} |"
        )
    winner_row = flatten(winner)
    lines.extend(
        [
            "",
            "## Ganador de la fase 3",
            "",
            f"- Experimento: `{winner_row['experiment']}`",
            f"- Pesos: `{winner_row['weights']}`",
            f"- Precisión: {winner_row['precision']:.2%}",
            f"- Recall: {winner_row['recall']:.2%}",
            f"- F1: {winner_row['f1']:.2%}",
            "",
            "El conjunto test continúa reservado para el modelo final.",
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
    thresholds = parse_float_list(args.thresholds, "thresholds")
    nms_ious = parse_float_list(args.nms_ious, "nms-ious")
    study_root = PROJECT_ROOT / "models" / "stones" / "tuning" / args.study
    study_root.mkdir(parents=True, exist_ok=True)

    baseline = load_phase2_baseline()
    mixup_results = [
        train_experiment(
            augmentation,
            data_yaml,
            base_model,
            args,
            study_root,
            thresholds,
            nms_ious,
        )
        for augmentation in MIXUP_TRIALS
    ]
    hsv_result = train_experiment(
        HSV_TRIAL,
        data_yaml,
        base_model,
        args,
        study_root,
        thresholds,
        nms_ious,
    )
    best_mixup = max(mixup_results, key=result_rank)
    best_mixup_value = best_mixup["augmentation"]["mixup"]
    combined = Augmentation(
        f"mixup{int(best_mixup_value * 100):03d}_hsv",
        best_mixup_value,
        HSV_TRIAL.hsv_h,
        HSV_TRIAL.hsv_s,
        HSV_TRIAL.hsv_v,
    )
    combined_result = train_experiment(
        combined,
        data_yaml,
        base_model,
        args,
        study_root,
        thresholds,
        nms_ious,
    )

    results = [baseline, *mixup_results, hsv_result, combined_result]
    winner = max(results, key=result_rank)
    winner_document = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "dataset": str(data_yaml),
        "base_model": str(base_model),
        "target_precision": args.target_precision,
        "min_recall": args.min_recall,
        "test_used": False,
        "winner": winner,
    }
    (study_root / "winner.json").write_text(
        json.dumps(winner_document, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    write_report(study_root, results, winner, args)
    print(f"\nBúsqueda terminada. Informe: {study_root / 'REPORT.md'}")
    print(json.dumps(flatten(winner), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

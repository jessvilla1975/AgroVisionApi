"""Segunda fase controlada de optimización del detector de piedras.

Orden experimental:
1. Compara los dos candidatos anteriores a 640 px.
2. Repite ambos a 960 px cambiando únicamente la resolución y el batch.
3. Sobre el ganador a 960 px prueba cls=0.5, 0.8 y 1.0.
4. Evalúa cada peso con varios umbrales de confianza e IoU de NMS.

Solo se utiliza validación. El conjunto test queda reservado para el modelo
final elegido después de revisar este informe.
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
PREVIOUS_STUDY = (
    PROJECT_ROOT / "models" / "stones" / "tuning" / "stones_grid010_optimizers"
)


@dataclass(frozen=True)
class Candidate:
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


CANDIDATES = (
    Candidate(
        "adamw_lr0003",
        "AdamW",
        0.0003,
        0.01,
        0.90,
        0.0010,
        True,
        0.25,
        5,
        0.20,
        0.05,
        10.0,
    ),
    Candidate(
        "sgd_lr003",
        "SGD",
        0.003,
        0.01,
        0.90,
        0.0005,
        True,
        0.50,
        5,
        0.30,
        0.08,
        10.0,
    ),
)


def parse_float_list(value: str, label: str) -> list[float]:
    values = sorted({float(item.strip()) for item in value.split(",") if item.strip()})
    if not values or any(item <= 0 or item >= 1 for item in values):
        raise ValueError(f"Los valores de {label} deben estar entre 0 y 1")
    return values


def resolve_data_yaml(value: str) -> Path:
    path = Path(value)
    candidate = path if path.suffix.lower() in {".yaml", ".yml"} else path / "data.yaml"
    candidate = candidate.resolve()
    if not candidate.is_file():
        raise FileNotFoundError(f"No se encontró data.yaml en: {candidate}")
    return candidate


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Compara resolución, cls e IoU NMS de forma controlada."
    )
    parser.add_argument("dataset", help="Ruta exacta del dataset o de data.yaml")
    parser.add_argument("--base-model", default=str(DEFAULT_BASE_MODEL))
    parser.add_argument("--study", default="stones_phase2_controlled")
    parser.add_argument("--epochs", type=int, default=30)
    parser.add_argument("--imgsz", type=int, default=960)
    parser.add_argument("--batch", type=int, default=8)
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--device", default="0")
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--target-precision", type=float, default=0.80)
    parser.add_argument("--min-recall", type=float, default=0.40)
    parser.add_argument(
        "--thresholds",
        default="0.15,0.25,0.35,0.45,0.50,0.55,0.60",
    )
    parser.add_argument("--nms-ious", default="0.50,0.60,0.70")
    parser.add_argument("--cls-gains", default="0.5,0.8,1.0")
    return parser.parse_args()


def choose_point(
    measurements: list[dict], target_precision: float, min_recall: float
) -> tuple[dict, bool]:
    eligible = [
        row
        for row in measurements
        if row["precision"] >= target_precision and row["recall"] >= min_recall
    ]
    if eligible:
        return max(eligible, key=lambda row: (row["recall"], row["map50_95"])), True

    useful = [row for row in measurements if row["recall"] >= min_recall]
    pool = useful or measurements
    return max(pool, key=lambda row: (row["f1"], row["map50_95"])), False


def evaluate(
    weights: Path,
    data_yaml: Path,
    thresholds: list[float],
    nms_ious: list[float],
    args: argparse.Namespace,
    validation_root: Path,
    experiment_name: str,
) -> list[dict]:
    from ultralytics import YOLO

    model = YOLO(str(weights))
    measurements = []
    for nms_iou in nms_ious:
        for confidence in thresholds:
            metrics = model.val(
                data=str(data_yaml),
                split="val",
                conf=confidence,
                iou=nms_iou,
                imgsz=args.imgsz,
                batch=args.batch,
                device=args.device,
                workers=args.workers,
                plots=False,
                verbose=False,
                project=str(validation_root),
                name=f"{experiment_name}_iou_{nms_iou:.2f}_conf_{confidence:.2f}",
                exist_ok=True,
            )
            precision = float(metrics.box.mp)
            recall = float(metrics.box.mr)
            f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
            measurements.append(
                {
                    "confidence": confidence,
                    "nms_iou": nms_iou,
                    "precision": precision,
                    "recall": recall,
                    "f1": f1,
                    "map50": float(metrics.box.map50),
                    "map50_95": float(metrics.box.map),
                }
            )
    return measurements


def train_experiment(
    candidate: Candidate,
    cls_gain: float,
    stage: str,
    data_yaml: Path,
    base_model: Path,
    args: argparse.Namespace,
    study_root: Path,
    thresholds: list[float],
    nms_ious: list[float],
) -> dict:
    from ultralytics import YOLO

    cls_label = str(cls_gain).replace(".", "")
    experiment_name = (
        f"{stage}_{candidate.name}_{args.imgsz}"
        if stage == "resolution"
        else f"{stage}_{candidate.name}_{args.imgsz}_cls{cls_label}"
    )
    run_dir = study_root / "runs" / experiment_name
    result_path = study_root / f"{experiment_name}.json"
    if result_path.is_file():
        print(f"{experiment_name}: resultado existente; se omite.")
        return json.loads(result_path.read_text(encoding="utf-8"))
    if run_dir.exists():
        raise FileExistsError(
            f"Existe una ejecución incompleta: {run_dir}. "
            "Elimina solo esa carpeta o usa otro --study."
        )

    print(
        f"\nEntrenando {experiment_name}: {candidate.optimizer}, "
        f"lr0={candidate.lr0}, cls={cls_gain}, imgsz={args.imgsz}"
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
        optimizer=candidate.optimizer,
        lr0=candidate.lr0,
        lrf=candidate.lrf,
        momentum=candidate.momentum,
        weight_decay=candidate.weight_decay,
        cos_lr=candidate.cos_lr,
        warmup_epochs=2.0,
        box=7.5,
        cls=cls_gain,
        dfl=1.5,
        mosaic=candidate.mosaic,
        close_mosaic=candidate.close_mosaic,
        scale=candidate.scale,
        translate=candidate.translate,
        degrees=candidate.degrees,
        flipud=candidate.flipud,
        fliplr=candidate.fliplr,
        mixup=0.0,
        copy_paste=0.0,
        hsv_h=0.015,
        hsv_s=0.7,
        hsv_v=0.4,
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
        "stage": stage,
        "candidate": asdict(candidate),
        "imgsz": args.imgsz,
        "batch": args.batch,
        "epochs": args.epochs,
        "loss_gains": {"box": 7.5, "cls": cls_gain, "dfl": 1.5},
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


def previous_baselines(
    target_precision: float,
    min_recall: float,
) -> list[dict]:
    results = []
    by_name = {candidate.name: candidate for candidate in CANDIDATES}
    for name, candidate in by_name.items():
        source = PREVIOUS_STUDY / f"{name}.json"
        if not source.is_file():
            continue
        previous = json.loads(source.read_text(encoding="utf-8"))
        measurements = [
            {**measurement, "nms_iou": 0.70}
            for measurement in previous["measurements"]
        ]
        point, reached = choose_point(measurements, target_precision, min_recall)
        results.append(
            {
                "experiment": f"baseline_{name}_640",
                "stage": "baseline",
                "candidate": asdict(candidate),
                "imgsz": 640,
                "batch": 16,
                "epochs": 30,
                "loss_gains": {"box": 7.5, "cls": 0.5, "dfl": 1.5},
                "run_dir": previous["run_dir"],
                "weights": str(Path(previous["run_dir"]) / "weights" / "best.pt"),
                "measurements": measurements,
                "operating_point": point,
                "target_reached": reached,
            }
        )
    return results


def result_rank(result: dict) -> tuple:
    point = result["operating_point"]
    return (
        bool(result["target_reached"]),
        point["recall"] if result["target_reached"] else point["f1"],
        point["map50_95"],
    )


def flatten(result: dict) -> dict:
    candidate = result["candidate"]
    point = result["operating_point"]
    return {
        "stage": result["stage"],
        "experiment": result["experiment"],
        "optimizer": candidate["optimizer"],
        "lr0": candidate["lr0"],
        "imgsz": result["imgsz"],
        "batch": result["batch"],
        "cls": result["loss_gains"]["cls"],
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


def write_report(study_root: Path, results: list[dict], winner: dict, args: argparse.Namespace) -> None:
    rows = [flatten(result) for result in results]
    columns = tuple(rows[0])
    with (study_root / "comparison.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows(rows)

    lines = [
        "# Informe de optimización Stones — Fase 2",
        "",
        f"- Generado: {datetime.now().isoformat(timespec='seconds')}",
        f"- Precisión objetivo: {args.target_precision:.0%}",
        f"- Recall mínimo: {args.min_recall:.0%}",
        "- Test utilizado: no",
        "",
        "| Etapa | Experimento | Opt. | imgsz | cls | conf | IoU NMS | P | R | F1 | mAP50 | mAP50-95 |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for row in rows:
        lines.append(
            f"| {row['stage']} | {row['experiment']} | {row['optimizer']} | "
            f"{row['imgsz']} | {row['cls']:.2f} | {row['confidence']:.2f} | "
            f"{row['nms_iou']:.2f} | {row['precision']:.2%} | {row['recall']:.2%} | "
            f"{row['f1']:.2%} | {row['map50']:.2%} | {row['map50_95']:.2%} |"
        )
    winner_row = flatten(winner)
    lines.extend(
        [
            "",
            "## Ganador del screening",
            "",
            f"- Experimento: `{winner_row['experiment']}`",
            f"- Pesos: `{winner_row['weights']}`",
            f"- Precisión: {winner_row['precision']:.2%}",
            f"- Recall: {winner_row['recall']:.2%}",
            f"- Confianza: {winner_row['confidence']:.2f}",
            f"- IoU NMS: {winner_row['nms_iou']:.2f}",
            "",
            "El ganador aún debe reentrenarse a convergencia y evaluarse una sola vez en test.",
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
    cls_gains = sorted({float(item.strip()) for item in args.cls_gains.split(",") if item.strip()})
    if cls_gains != [0.5, 0.8, 1.0]:
        raise ValueError("Esta fase controlada requiere --cls-gains 0.5,0.8,1.0")

    study_root = PROJECT_ROOT / "models" / "stones" / "tuning" / args.study
    study_root.mkdir(parents=True, exist_ok=True)
    baselines = previous_baselines(args.target_precision, args.min_recall)

    resolution_results = [
        train_experiment(
            candidate,
            0.5,
            "resolution",
            data_yaml,
            base_model,
            args,
            study_root,
            thresholds,
            nms_ious,
        )
        for candidate in CANDIDATES
    ]
    resolution_winner = max(resolution_results, key=result_rank)
    winner_name = resolution_winner["candidate"]["name"]
    winner_candidate = next(item for item in CANDIDATES if item.name == winner_name)

    cls_results = [resolution_winner]
    for cls_gain in (0.8, 1.0):
        cls_results.append(
            train_experiment(
                winner_candidate,
                cls_gain,
                "cls",
                data_yaml,
                base_model,
                args,
                study_root,
                thresholds,
                nms_ious,
            )
        )
    screening_winner = max(cls_results, key=result_rank)
    all_results = baselines + [
        result for result in resolution_results if result is not resolution_winner
    ] + cls_results

    winner_document = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "dataset": str(data_yaml),
        "base_model": str(base_model),
        "target_precision": args.target_precision,
        "min_recall": args.min_recall,
        "test_used": False,
        "winner": screening_winner,
    }
    (study_root / "winner.json").write_text(
        json.dumps(winner_document, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    write_report(study_root, all_results, screening_winner, args)
    print(f"\nBúsqueda terminada. Informe: {study_root / 'REPORT.md'}")
    print(json.dumps(flatten(screening_winner), indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

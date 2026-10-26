"""Evalúa todos los modelos stones nombrados en validación a umbrales fijos.

Usa val de Ultralytics con plots=False. No toca el split test.
Cada modelo se evalúa sobre el data.yaml con el que se entrenó y a su imgsz.
Los datasets distintos no son comparables entre sí.
"""

from __future__ import annotations

import argparse
import csv
import json
from datetime import datetime
from pathlib import Path


PROJECT_ROOT = Path(__file__).resolve().parents[1]
RUNS_ROOT = PROJECT_ROOT / "models" / "stones" / "runs"
DEFAULT_STUDY = PROJECT_ROOT / "models" / "stones" / "reports" / "val_conf_all"
PRODUCTION_VERSION = "stones_newv11_adamw_lr0010_e60"
PATH_FIXES = (
    (
        r"C:\Users\User\Desktop\orto\AgrovisionApi",
        r"C:\Users\User\Desktop\Archivos\orto\AgrovisionApi",
    ),
)


def parse_thresholds(value: str) -> list[float]:
    thresholds = sorted({float(item.strip()) for item in value.split(",") if item.strip()})
    if not thresholds or any(item <= 0 or item >= 1 for item in thresholds):
        raise ValueError("Los umbrales deben estar entre 0 y 1")
    return thresholds


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Informe de validación a umbral fijo para modelos stones."
    )
    parser.add_argument("--runs-root", default=str(RUNS_ROOT))
    parser.add_argument("--out", default=str(DEFAULT_STUDY))
    parser.add_argument("--thresholds", default="0.25,0.35,0.45,0.50")
    parser.add_argument("--target-precision", type=float, default=0.80)
    parser.add_argument("--min-recall", type=float, default=0.50)
    parser.add_argument("--batch", type=int, default=0, help="0 = según imgsz")
    parser.add_argument("--device", default="0")
    parser.add_argument("--workers", type=int, default=0)
    parser.add_argument("--only", help="Versiones separadas por comas")
    parser.add_argument("--force", action="store_true", help="Ignora la caché por modelo")
    return parser.parse_args()


def parse_args_yaml(path: Path) -> dict[str, str]:
    values: dict[str, str] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        if not line or line.startswith("#") or line.startswith(" ") or ":" not in line:
            continue
        key, value = line.split(":", 1)
        values[key.strip()] = value.strip().strip("'\"")
    return values


def resolve_data_yaml(raw: str) -> Path | None:
    candidate = Path(raw)
    if candidate.is_file():
        return candidate.resolve()
    for old, new in PATH_FIXES:
        if raw.startswith(old):
            fixed = Path(new + raw[len(old) :])
            if fixed.is_file():
                return fixed.resolve()
    return None


def dataset_label(data_yaml: Path) -> str:
    name = data_yaml.parent.name
    aliases = {
        "stonesV2.v2-stones_new_v1.1.0.yolov8": "v1.1.0 (actual)",
        "stonesV2.v1-stones_new_v1.0.0.yolov8": "v1.0.0",
        "Agrovisionapi-stones.v6-hardneg.yolov8": "v6 hardneg",
        "Agrovisionapi-stones.v5-tiled640.yolov8": "v5 tiled640",
        "Agrovisionapi-stones.v4-stonesv1.1.2.yolov8": "v4",
        "Agrovisionapi-stones.v3-stonesv1.1.1.yolov8": "v3",
        "Agrovisionapi-stones.v2-stones.yolov8": "v2",
    }
    return aliases.get(name, name)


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


def val_batch(imgsz: int, override: int) -> int:
    if override > 0:
        return override
    return 8 if imgsz >= 800 else 16


def discover_models(runs_root: Path, only: set[str] | None) -> list[dict]:
    models = []
    for run_dir in sorted(path for path in runs_root.iterdir() if path.is_dir()):
        if only is not None and run_dir.name not in only:
            continue
        weights = run_dir / "weights" / "best.pt"
        args_path = run_dir / "args.yaml"
        meta_path = run_dir / "agrovision-model.json"
        record = {
            "version": run_dir.name,
            "run_dir": str(run_dir),
            "weights": str(weights),
            "skip_reason": "",
            "data_yaml": "",
            "dataset": "",
            "imgsz": 0,
            "epochs": "",
            "optimizer": "",
            "lr0": "",
            "production": run_dir.name == PRODUCTION_VERSION,
        }
        if not weights.is_file():
            record["skip_reason"] = "sin best.pt"
            models.append(record)
            continue
        if not args_path.is_file():
            record["skip_reason"] = "sin args.yaml"
            models.append(record)
            continue
        args = parse_args_yaml(args_path)
        data_yaml = resolve_data_yaml(args.get("data", ""))
        if data_yaml is None:
            record["skip_reason"] = f"dataset no encontrado: {args.get('data', '')}"
            models.append(record)
            continue
        if meta_path.is_file():
            meta = json.loads(meta_path.read_text(encoding="utf-8"))
            record["optimizer"] = str(meta.get("optimizer") or args.get("optimizer", ""))
            record["lr0"] = str(meta.get("lr0") if meta.get("lr0") is not None else args.get("lr0", ""))
            record["epochs"] = str(meta.get("epochs") or args.get("epochs", ""))
        else:
            record["optimizer"] = args.get("optimizer", "")
            record["lr0"] = args.get("lr0", "")
            record["epochs"] = args.get("epochs", "")
        record["data_yaml"] = str(data_yaml)
        record["dataset"] = dataset_label(data_yaml)
        record["imgsz"] = int(float(args.get("imgsz", "512")))
        models.append(record)
    return models


def evaluate_model(record: dict, thresholds: list[float], args: argparse.Namespace, val_root: Path) -> list[dict]:
    from ultralytics import YOLO

    model = YOLO(record["weights"])
    measurements = []
    batch = val_batch(record["imgsz"], args.batch)
    for confidence in thresholds:
        metrics = model.val(
            data=record["data_yaml"],
            split="val",
            conf=confidence,
            imgsz=record["imgsz"],
            batch=batch,
            device=args.device,
            workers=args.workers,
            plots=False,
            verbose=False,
            project=str(val_root),
            name=f"{record['version']}_conf_{confidence:.2f}",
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


def pct(value: float) -> str:
    return f"{value:.1%}"


def write_csv(path: Path, rows: list[dict], columns: tuple[str, ...]) -> None:
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=columns)
        writer.writeheader()
        writer.writerows({key: row.get(key, "") for key in columns} for row in rows)


def write_report(
    out_dir: Path,
    evaluated: list[dict],
    skipped: list[dict],
    args: argparse.Namespace,
    thresholds: list[float],
) -> None:
    by_dataset: dict[str, list[dict]] = {}
    for row in evaluated:
        by_dataset.setdefault(row["dataset"], []).append(row)

    lines = [
        "# Informe de validación Stones (umbral fijo)",
        "",
        f"- Generado: {datetime.now().isoformat(timespec='seconds')}",
        "- Split: **val** (test no se usa)",
        "- Método: `model.val(..., plots=False)` de Ultralytics",
        f"- Umbrales: {', '.join(f'{item:.2f}' for item in thresholds)}",
        f"- Objetivo: P ≥ {args.target_precision:.0%} y R ≥ {args.min_recall:.0%}",
        f"- Modelo en producción: `{PRODUCTION_VERSION}`",
        "- Cada modelo se evalúa en **su propio dataset** y a **su imgsz** de entrenamiento.",
        "- No compares cifras entre bloques de dataset distintos.",
        "",
    ]

    for dataset, models in by_dataset.items():
        ranked = sorted(
            models,
            key=lambda row: (
                not row["target_reached"],
                -row["op_recall"],
                -row["op_f1"],
            ),
        )
        lines.extend(
            [
                f"## Dataset {dataset}",
                "",
                f"- data.yaml: `{models[0]['data_yaml']}`",
                f"- imgsz típico: {models[0]['imgsz']}",
                "",
                "### Punto de operación",
                "",
                "| Modelo | Opt. | lr0 | ep | imgsz | conf | P | R | F1 | mAP50 | objetivo | prod |",
                "|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|",
            ]
        )
        for row in ranked:
            mark = "sí" if row["production"] else ""
            lines.append(
                f"| `{row['version']}` | {row['optimizer']} | {row['lr0']} | "
                f"{row['epochs']} | {row['imgsz']} | {row['op_confidence']:.2f} | "
                f"{pct(row['op_precision'])} | {pct(row['op_recall'])} | {pct(row['op_f1'])} | "
                f"{pct(row['op_map50'])} | {row['target_reached']} | {mark} |"
            )

        lines.extend(
            [
                "",
                "### Todos los umbrales",
                "",
                "| Modelo | conf | P | R | F1 | mAP50 | mAP50-95 |",
                "|---|---:|---:|---:|---:|---:|---:|",
            ]
        )
        for row in ranked:
            for measurement in row["measurements"]:
                lines.append(
                    f"| `{row['version']}` | {measurement['confidence']:.2f} | "
                    f"{pct(measurement['precision'])} | {pct(measurement['recall'])} | "
                    f"{pct(measurement['f1'])} | {pct(measurement['map50'])} | "
                    f"{pct(measurement['map50_95'])} |"
                )
        lines.append("")

        winner = ranked[0]
        lines.extend(
            [
                f"**Mejor de este dataset (P≥{args.target_precision:.0%} y R≥{args.min_recall:.0%}, si existe):** "
                f"`{winner['version']}` a conf {winner['op_confidence']:.2f} "
                f"(P {pct(winner['op_precision'])}, R {pct(winner['op_recall'])}).",
                "",
            ]
        )

    if skipped:
        lines.extend(["## Omitidos", ""])
        for row in skipped:
            lines.append(f"- `{row['version']}`: {row['skip_reason']}")
        lines.append("")

    lines.extend(
        [
            "## Cómo leer este informe",
            "",
            "- Las imágenes de Ultralytics **no** son estas métricas; salen a ~conf 0.001.",
            "- El número que importa para la app es P/R al **conf de operación**.",
            "- `results.csv` del entrenamiento también usa un umbral muy bajo; no lo compares con esta tabla.",
            "",
        ]
    )
    (out_dir / "REPORT.md").write_text("\n".join(lines), encoding="utf-8")


def main() -> None:
    args = parse_args()
    thresholds = parse_thresholds(args.thresholds)
    only = {item.strip() for item in args.only.split(",") if item.strip()} if args.only else None
    runs_root = Path(args.runs_root)
    out_dir = Path(args.out)
    cache_dir = out_dir / "cache"
    val_root = out_dir / "validation"
    out_dir.mkdir(parents=True, exist_ok=True)
    cache_dir.mkdir(parents=True, exist_ok=True)

    discovered = discover_models(runs_root, only)
    if only:
        missing = only - {row["version"] for row in discovered}
        if missing:
            raise ValueError(f"Versiones no encontradas: {', '.join(sorted(missing))}")

    skipped = [row for row in discovered if row["skip_reason"]]
    pending = [row for row in discovered if not row["skip_reason"]]
    evaluated: list[dict] = []
    detail_rows: list[dict] = []

    for index, record in enumerate(pending, start=1):
        cache_path = cache_dir / f"{record['version']}.json"
        print(
            f"[{index}/{len(pending)}] {record['version']}  "
            f"dataset={record['dataset']} imgsz={record['imgsz']}"
        )
        if cache_path.is_file() and not args.force:
            payload = json.loads(cache_path.read_text(encoding="utf-8"))
            print("  caché")
        else:
            measurements = evaluate_model(record, thresholds, args, val_root)
            operating_point, target_reached = choose_operating_point(
                measurements, args.target_precision, args.min_recall
            )
            payload = {
                **record,
                "measurements": measurements,
                "operating_point": operating_point,
                "target_reached": target_reached,
            }
            cache_path.write_text(
                json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8"
            )
            print(
                f"  op conf={operating_point['confidence']:.2f} "
                f"P={operating_point['precision']:.1%} "
                f"R={operating_point['recall']:.1%}"
            )

        point = payload["operating_point"]
        evaluated.append(
            {
                **record,
                "measurements": payload["measurements"],
                "target_reached": payload["target_reached"],
                "op_confidence": point["confidence"],
                "op_precision": point["precision"],
                "op_recall": point["recall"],
                "op_f1": point["f1"],
                "op_map50": point["map50"],
                "op_map50_95": point["map50_95"],
            }
        )
        for measurement in payload["measurements"]:
            detail_rows.append(
                {
                    "version": record["version"],
                    "dataset": record["dataset"],
                    "optimizer": record["optimizer"],
                    "lr0": record["lr0"],
                    "epochs": record["epochs"],
                    "imgsz": record["imgsz"],
                    "production": record["production"],
                    **measurement,
                    "weights": record["weights"],
                }
            )

    operating_rows = [
        {
            "version": row["version"],
            "dataset": row["dataset"],
            "optimizer": row["optimizer"],
            "lr0": row["lr0"],
            "epochs": row["epochs"],
            "imgsz": row["imgsz"],
            "confidence": row["op_confidence"],
            "precision": row["op_precision"],
            "recall": row["op_recall"],
            "f1": row["op_f1"],
            "map50": row["op_map50"],
            "map50_95": row["op_map50_95"],
            "target_reached": row["target_reached"],
            "production": row["production"],
            "weights": row["weights"],
        }
        for row in evaluated
    ]
    write_csv(
        out_dir / "all_thresholds.csv",
        detail_rows,
        (
            "version",
            "dataset",
            "optimizer",
            "lr0",
            "epochs",
            "imgsz",
            "confidence",
            "precision",
            "recall",
            "f1",
            "map50",
            "map50_95",
            "production",
            "weights",
        ),
    )
    write_csv(
        out_dir / "operating_points.csv",
        operating_rows,
        (
            "version",
            "dataset",
            "optimizer",
            "lr0",
            "epochs",
            "imgsz",
            "confidence",
            "precision",
            "recall",
            "f1",
            "map50",
            "map50_95",
            "target_reached",
            "production",
            "weights",
        ),
    )
    write_report(out_dir, evaluated, skipped, args, thresholds)
    print(f"\nInforme: {out_dir / 'REPORT.md'}")
    print(f"CSV umbrales: {out_dir / 'all_thresholds.csv'}")
    print(f"CSV operación: {out_dir / 'operating_points.csv'}")


if __name__ == "__main__":
    main()

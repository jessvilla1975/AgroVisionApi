"""Cierra el grid search: añade trials faltantes y genera summary.json."""

from __future__ import annotations

import csv
import json
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RUNS = ROOT / "models/stones/runs"
OUTPUT_DIR = RUNS / "grid_search"
RESULTS_CSV = OUTPUT_DIR / "grid_search_results.csv"

TRIALS = [
    ("001", "grid_001", 0.001, 8, 0.0001),
    ("002", "grid_002", 0.001, 8, 0.0005),
    ("003", "grid_003", 0.001, 16, 0.0001),
    ("004", "grid_004", 0.001, 16, 0.0005),
    ("005", "grid_005", 0.005, 8, 0.0001),
    ("006", "grid_006", 0.005, 8, 0.0005),
    ("007", "grid_007", 0.005, 16, 0.0001),
    ("008", "grid_008", 0.005, 16, 0.0005),
    ("009", "grid_009", 0.01, 8, 0.0001),
    ("010", "grid_010", 0.01, 8, 0.0005),
    ("011", "grid_011", 0.01, 16, 0.0001),
    ("012", "grid_012", 0.01, 16, 0.0005),
]

FIELDNAMES = [
    "trial_id", "run_name", "lr0", "batch", "optimizer", "weight_decay",
    "epochs", "imgsz", "mAP50", "mAP50_95", "precision", "recall",
    "epochs_completed", "save_dir",
]


def metrics_from_run(run_dir: Path) -> dict | None:
    csv_path = run_dir / "results.csv"
    if not csv_path.exists():
        return None
    rows = list(csv.DictReader(csv_path.open(encoding="utf-8")))
    if not rows:
        return None
    last = rows[-1]
    return {
        "epochs_completed": int(last["epoch"]),
        "mAP50": float(last["metrics/mAP50(B)"]),
        "mAP50_95": float(last["metrics/mAP50-95(B)"]),
        "precision": float(last["metrics/precision(B)"]),
        "recall": float(last["metrics/recall(B)"]),
    }


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    rows = []
    for trial_id, run_name, lr0, batch, wd in TRIALS:
        run_dir = RUNS / run_name
        m = metrics_from_run(run_dir)
        if not m:
            print(f"SKIP {run_name}: sin results.csv")
            continue
        rows.append({
            "trial_id": trial_id,
            "run_name": run_name,
            "lr0": lr0,
            "batch": batch,
            "optimizer": "SGD",
            "weight_decay": wd,
            "epochs": 40,
            "imgsz": 960,
            "epochs_completed": m["epochs_completed"],
            "save_dir": str(run_dir),
            **{k: m[k] for k in ("mAP50", "mAP50_95", "precision", "recall")},
        })

    with RESULTS_CSV.open("w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=FIELDNAMES)
        w.writeheader()
        w.writerows(rows)

    best = max(rows, key=lambda r: r["mAP50"])
    summary = {
        "generated_utc": datetime.now(timezone.utc).isoformat(),
        "n_trials": len(rows),
        "note": "grid_012 pudo interrumpirse; métricas = última época en results.csv",
        "best_trial": best,
        "ranking_by_mAP50": sorted(
            [{k: r[k] for k in ("trial_id", "run_name", "lr0", "batch", "weight_decay", "mAP50")}
             for r in rows],
            key=lambda x: x["mAP50"],
            reverse=True,
        ),
    }
    summary_path = OUTPUT_DIR / "grid_search_summary.json"
    summary_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")

    print(f"Guardado: {RESULTS_CSV}")
    print(f"Guardado: {summary_path}")
    print("\nMEJOR TRIAL:")
    print(json.dumps(best, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

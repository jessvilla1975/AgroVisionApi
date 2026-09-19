"""Agrega/actualiza F1 en models/stones/runs/comparison_val.json sin revalidar modelos."""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
COMPARISON_PATH = ROOT / "models/stones/runs/comparison_val.json"


def f1_score(precision: float, recall: float) -> float:
    if precision + recall == 0:
        return 0.0
    return 2.0 * precision * recall / (precision + recall)


def main() -> None:
    if not COMPARISON_PATH.exists():
        raise FileNotFoundError(f"No existe: {COMPARISON_PATH}")

    rows = json.loads(COMPARISON_PATH.read_text(encoding="utf-8"))
    if not isinstance(rows, list):
        raise ValueError("comparison_val.json debe ser una lista de métricas por modelo")

    for row in rows:
        precision = float(row.get("precision", 0.0))
        recall = float(row.get("recall", 0.0))
        row["f1"] = f1_score(precision, recall)

    COMPARISON_PATH.write_text(json.dumps(rows, indent=2), encoding="utf-8")
    print(f"Actualizado: {COMPARISON_PATH}")
    for row in rows:
        print(
            f"{row.get('model')}: P={row.get('precision'):.6f}, "
            f"R={row.get('recall'):.6f}, F1={row.get('f1'):.6f}"
        )


if __name__ == "__main__":
    main()

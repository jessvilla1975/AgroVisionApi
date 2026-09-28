"""Mina teselas con falsos positivos del detector de piedras.

No modifica el dataset. Copia a una carpeta de revisión las imágenes donde el
modelo detecta piedras que no coinciden con las etiquetas, para que puedas
confirmar si son errores reales o piedras sin anotar.
"""

from __future__ import annotations

import argparse
import csv
import json
import shutil
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np
from ultralytics import YOLO


IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff"}
PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_WEIGHTS = (
    PROJECT_ROOT
    / "models"
    / "stones"
    / "tuning"
    / "stones_phase2_controlled"
    / "runs"
    / "resolution_adamw_lr0003_960"
    / "weights"
    / "best.pt"
)


def resolve_data_yaml(value: str) -> Path:
    path = Path(value)
    candidate = path if path.suffix.lower() in {".yaml", ".yml"} else path / "data.yaml"
    candidate = candidate.resolve()
    if not candidate.is_file():
        raise FileNotFoundError(f"No se encontró data.yaml en: {candidate}")
    return candidate


def dataset_root(data_yaml: Path) -> Path:
    return data_yaml.parent


def split_image_dir(root: Path, split: str) -> Path:
    name = "valid" if split == "val" else split
    images = root / name / "images"
    if not images.is_dir():
        raise FileNotFoundError(f"No existe la carpeta de imágenes: {images}")
    return images


def load_boxes(label_path: Path, width: int, height: int) -> list[list[float]]:
    if not label_path.is_file():
        return []
    boxes = []
    for line in label_path.read_text(encoding="utf-8").splitlines():
        parts = line.split()
        if len(parts) < 5:
            continue
        center_x, center_y, box_width, box_height = map(float, parts[1:5])
        x1 = (center_x - box_width / 2) * width
        y1 = (center_y - box_height / 2) * height
        x2 = (center_x + box_width / 2) * width
        y2 = (center_y + box_height / 2) * height
        boxes.append([x1, y1, x2, y2])
    return boxes


def box_iou(box: list[float], others: list[list[float]]) -> float:
    if not others:
        return 0.0
    ious = []
    for other in others:
        inter_x1 = max(box[0], other[0])
        inter_y1 = max(box[1], other[1])
        inter_x2 = min(box[2], other[2])
        inter_y2 = min(box[3], other[3])
        inter_w = max(0.0, inter_x2 - inter_x1)
        inter_h = max(0.0, inter_y2 - inter_y1)
        inter = inter_w * inter_h
        area_box = max(0.0, box[2] - box[0]) * max(0.0, box[3] - box[1])
        area_other = max(0.0, other[2] - other[0]) * max(0.0, other[3] - other[1])
        union = area_box + area_other - inter
        ious.append(inter / union if union else 0.0)
    return max(ious)


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Extrae teselas con falsos positivos para revisión manual."
    )
    parser.add_argument("dataset", help="Ruta exacta del dataset o de data.yaml")
    parser.add_argument("--weights", default=str(DEFAULT_WEIGHTS))
    parser.add_argument("--split", choices=("train", "val"), default="train")
    parser.add_argument("--imgsz", type=int, default=960)
    parser.add_argument("--conf", type=float, default=0.15)
    parser.add_argument("--match-iou", type=float, default=0.5)
    parser.add_argument("--nms-iou", type=float, default=0.6)
    parser.add_argument("--device", default="0")
    parser.add_argument("--workers", type=int, default=0)
    parser.add_argument(
        "--output",
        default=str(
            PROJECT_ROOT / "models" / "stones" / "tuning" / "hard_negatives_review"
        ),
    )
    return parser.parse_args()


def draw_overlay(
    image: np.ndarray,
    ground_truth: list[list[float]],
    false_positives: list[dict],
) -> np.ndarray:
    canvas = image.copy()
    for x1, y1, x2, y2 in ground_truth:
        cv2.rectangle(
            canvas,
            (int(x1), int(y1)),
            (int(x2), int(y2)),
            (0, 180, 0),
            2,
        )
    for detection in false_positives:
        x1, y1, x2, y2 = detection["box"]
        cv2.rectangle(
            canvas,
            (int(x1), int(y1)),
            (int(x2), int(y2)),
            (0, 0, 255),
            2,
        )
        cv2.putText(
            canvas,
            f"FP {detection['confidence']:.2f}",
            (int(x1), max(16, int(y1) - 6)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.5,
            (0, 0, 255),
            1,
            cv2.LINE_AA,
        )
    return canvas


def main() -> None:
    args = parse_args()
    if not 0 < args.conf < 1 or not 0 < args.match_iou < 1:
        raise ValueError("conf y match-iou deben estar entre 0 y 1")

    data_yaml = resolve_data_yaml(args.dataset)
    weights = Path(args.weights).resolve()
    if not weights.is_file():
        raise FileNotFoundError(f"No se encontró el peso: {weights}")

    root = dataset_root(data_yaml)
    images_dir = split_image_dir(root, args.split)
    labels_dir = images_dir.parent / "labels"
    output = Path(args.output).resolve()
    if output.exists():
        raise FileExistsError(
            f"El destino ya existe: {output}. Cámbialo con --output o elimínalo."
        )

    empty_dir = output / "empty_with_fp"
    labeled_dir = output / "labeled_with_fp"
    empty_dir.mkdir(parents=True)
    labeled_dir.mkdir(parents=True)

    model = YOLO(str(weights))
    image_paths = sorted(
        path
        for path in images_dir.iterdir()
        if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS
    )
    rows = []
    empty_with_fp = 0
    labeled_with_fp = 0
    total_fp = 0

    for image_path in image_paths:
        image = cv2.imread(str(image_path))
        if image is None:
            raise RuntimeError(f"No se pudo leer {image_path}")
        height, width = image.shape[:2]
        ground_truth = load_boxes(labels_dir / f"{image_path.stem}.txt", width, height)
        prediction = model.predict(
            source=str(image_path),
            imgsz=args.imgsz,
            conf=args.conf,
            iou=args.nms_iou,
            device=args.device,
            workers=args.workers,
            verbose=False,
        )[0]
        false_positives = []
        if prediction.boxes is not None:
            for box in prediction.boxes:
                xyxy = [float(value) for value in box.xyxy[0].tolist()]
                if box_iou(xyxy, ground_truth) < args.match_iou:
                    false_positives.append(
                        {
                            "box": xyxy,
                            "confidence": float(box.conf[0]),
                        }
                    )

        if not false_positives:
            continue

        destination = empty_dir if not ground_truth else labeled_dir
        if ground_truth:
            labeled_with_fp += 1
        else:
            empty_with_fp += 1
        total_fp += len(false_positives)

        shutil.copy2(image_path, destination / image_path.name)
        overlay = draw_overlay(image, ground_truth, false_positives)
        cv2.imwrite(str(destination / f"{image_path.stem}__overlay.jpg"), overlay)
        (destination / f"{image_path.stem}.json").write_text(
            json.dumps(
                {
                    "image": image_path.name,
                    "ground_truth_count": len(ground_truth),
                    "false_positives": false_positives,
                },
                indent=2,
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        rows.append(
            {
                "image": image_path.name,
                "kind": "empty" if not ground_truth else "labeled",
                "ground_truth": len(ground_truth),
                "false_positives": len(false_positives),
                "max_fp_confidence": max(item["confidence"] for item in false_positives),
                "folder": destination.name,
            }
        )

    summary = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "dataset": str(data_yaml),
        "weights": str(weights),
        "split": args.split,
        "imgsz": args.imgsz,
        "conf": args.conf,
        "nms_iou": args.nms_iou,
        "match_iou": args.match_iou,
        "images_scanned": len(image_paths),
        "images_with_fp": len(rows),
        "empty_with_fp": empty_with_fp,
        "labeled_with_fp": labeled_with_fp,
        "false_positives": total_fp,
        "output": str(output),
    }
    (output / "summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    if rows:
        with (output / "review.csv").open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=tuple(rows[0]))
            writer.writeheader()
            writer.writerows(rows)

    print(json.dumps(summary, indent=2, ensure_ascii=False))
    print("\nRevisa primero empty_with_fp: son teselas vacías donde el modelo inventó piedras.")
    print("labeled_with_fp puede mezclar errores reales con piedras que faltaba etiquetar.")


if __name__ == "__main__":
    main()

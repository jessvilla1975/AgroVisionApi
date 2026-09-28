"""Construye Stones v6 a partir de v5 y de la revisión de teselas vacías.

- Conserva las teselas confirmadas sin piedra como negativos.
- Saca del entrenamiento las teselas donde sí había piedra sin etiqueta.
- Genera cajas borrador con el modelo ganador para que puedas corregirlas.
"""

from __future__ import annotations

import json
import shutil
from datetime import datetime
from pathlib import Path

from ultralytics import YOLO


PROJECT_ROOT = Path(__file__).resolve().parents[1]
SOURCE = (
    PROJECT_ROOT
    / "pruebas modelos"
    / "stones"
    / "Agrovisionapi-stones.v5-tiled640.yolov8"
)
DESTINATION = (
    PROJECT_ROOT
    / "pruebas modelos"
    / "stones"
    / "Agrovisionapi-stones.v6-hardneg.yolov8"
)
REVIEW = (
    PROJECT_ROOT
    / "models"
    / "stones"
    / "tuning"
    / "hard_negatives_review"
    / "empty_with_fp"
)
WEIGHTS = (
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


def original_images(folder: Path) -> list[Path]:
    return sorted(
        path
        for path in folder.iterdir()
        if path.is_file()
        and path.suffix.lower() in {".jpg", ".jpeg", ".png"}
        and "__overlay" not in path.name
    )


def yolo_line(box: list[float], width: int, height: int) -> str:
    x1, y1, x2, y2 = box
    center_x = ((x1 + x2) / 2) / width
    center_y = ((y1 + y2) / 2) / height
    box_width = (x2 - x1) / width
    box_height = (y2 - y1) / height
    return (
        f"0 {center_x:.8f} {center_y:.8f} {box_width:.8f} {box_height:.8f}"
    )


def main() -> None:
    if not SOURCE.is_dir():
        raise FileNotFoundError(f"No existe el dataset v5: {SOURCE}")
    if DESTINATION.exists():
        raise FileExistsError(f"El destino ya existe: {DESTINATION}")
    if not WEIGHTS.is_file():
        raise FileNotFoundError(f"No existe el peso ganador: {WEIGHTS}")

    confirmed_negatives = original_images(REVIEW / "no_hay_piedra")
    missing_labels = original_images(REVIEW / "si_hay_piedra")
    uncertain = original_images(REVIEW / "duda")
    pending = missing_labels + uncertain

    shutil.copytree(SOURCE, DESTINATION)
    train_images = DESTINATION / "train" / "images"
    train_labels = DESTINATION / "train" / "labels"
    pending_root = DESTINATION / "pending_annotation"
    pending_images = pending_root / "images"
    pending_labels = pending_root / "labels"
    pending_overlays = pending_root / "overlays"
    pending_images.mkdir(parents=True)
    pending_labels.mkdir(parents=True)
    pending_overlays.mkdir(parents=True)

    removed = []
    for image_path in pending:
        source_image = train_images / image_path.name
        source_label = train_labels / f"{image_path.stem}.txt"
        if source_image.is_file():
            shutil.move(str(source_image), pending_images / image_path.name)
        if source_label.is_file():
            source_label.unlink()
        overlay = REVIEW / "si_hay_piedra" / f"{image_path.stem}__overlay.jpg"
        if not overlay.is_file():
            overlay = REVIEW / "duda" / f"{image_path.stem}__overlay.jpg"
        if overlay.is_file():
            shutil.copy2(overlay, pending_overlays / overlay.name)
        removed.append(image_path.name)

    model = YOLO(str(WEIGHTS))
    draft_count = 0
    for image_path in pending_images.iterdir():
        if not image_path.is_file():
            continue
        prediction = model.predict(
            source=str(image_path),
            imgsz=960,
            conf=0.15,
            iou=0.6,
            device=0,
            workers=0,
            verbose=False,
        )[0]
        image_height, image_width = prediction.orig_shape
        lines = []
        if prediction.boxes is not None:
            for box in prediction.boxes:
                lines.append(yolo_line(box.xyxy[0].tolist(), image_width, image_height))
        (pending_labels / f"{image_path.stem}.txt").write_text(
            "\n".join(lines) + ("\n" if lines else ""),
            encoding="utf-8",
        )
        draft_count += len(lines)

    remaining_train = len(list(train_images.glob("*")))
    remaining_empty = 0
    for label_path in train_labels.glob("*.txt"):
        if not label_path.read_text(encoding="utf-8").strip():
            remaining_empty += 1

    manifest = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "source": str(SOURCE),
        "destination": str(DESTINATION),
        "confirmed_negatives_kept_in_train": [path.name for path in confirmed_negatives],
        "removed_from_train_until_labeled": removed,
        "draft_boxes": draft_count,
        "train_images": remaining_train,
        "train_empty_labels": remaining_empty,
    }
    (DESTINATION / "review-manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(json.dumps(
        {
            "confirmed_negatives": len(confirmed_negatives),
            "pending_annotation": len(removed),
            "draft_boxes": draft_count,
            "train_images": remaining_train,
            "destination": str(DESTINATION),
        },
        indent=2,
        ensure_ascii=False,
    ))


if __name__ == "__main__":
    main()

r"""Genera un dataset YOLO de teselas para mejorar objetos pequeños.

Ejemplo:
  python scripts/tile_yolo_dataset.py "C:\dataset-v4" "C:\dataset-v5"
"""

from __future__ import annotations

import argparse
import json
import math
import random
import shutil
from pathlib import Path

from PIL import Image, ImageStat


IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff"}
SPLITS = ("train", "valid", "test")


def positions(length: int, tile_size: int, overlap: int) -> list[int]:
    if length <= tile_size:
        return [0]
    step = tile_size - overlap
    values = list(range(0, max(1, length - tile_size + 1), step))
    final = length - tile_size
    if not values or values[-1] != final:
        values.append(final)
    return values


def read_boxes(label_path: Path, width: int, height: int) -> list[tuple[int, float, float, float, float]]:
    if not label_path.is_file():
        return []
    boxes = []
    for line_number, line in enumerate(label_path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        parts = line.split()
        if len(parts) != 5:
            raise ValueError(
                f"{label_path}:{line_number} no es una caja YOLO (5 columnas)"
            )
        class_id = int(float(parts[0]))
        center_x, center_y, box_width, box_height = map(float, parts[1:])
        x1 = (center_x - box_width / 2) * width
        y1 = (center_y - box_height / 2) * height
        x2 = (center_x + box_width / 2) * width
        y2 = (center_y + box_height / 2) * height
        boxes.append((class_id, x1, y1, x2, y2))
    return boxes


def boxes_for_tile(
    boxes: list[tuple[int, float, float, float, float]],
    tile_x: int,
    tile_y: int,
    tile_size: int,
    minimum_visibility: float,
    minimum_pixels: float,
) -> list[str]:
    output = []
    tile_x2 = tile_x + tile_size
    tile_y2 = tile_y + tile_size
    for class_id, x1, y1, x2, y2 in boxes:
        original_area = max(0.0, x2 - x1) * max(0.0, y2 - y1)
        clipped_x1 = max(x1, tile_x)
        clipped_y1 = max(y1, tile_y)
        clipped_x2 = min(x2, tile_x2)
        clipped_y2 = min(y2, tile_y2)
        clipped_width = clipped_x2 - clipped_x1
        clipped_height = clipped_y2 - clipped_y1
        clipped_area = max(0.0, clipped_width) * max(0.0, clipped_height)

        if (
            original_area <= 0
            or clipped_area / original_area < minimum_visibility
            or clipped_width < minimum_pixels
            or clipped_height < minimum_pixels
        ):
            continue

        center_x = ((clipped_x1 + clipped_x2) / 2 - tile_x) / tile_size
        center_y = ((clipped_y1 + clipped_y2) / 2 - tile_y) / tile_size
        normalized_width = clipped_width / tile_size
        normalized_height = clipped_height / tile_size
        output.append(
            f"{class_id} {center_x:.8f} {center_y:.8f} "
            f"{normalized_width:.8f} {normalized_height:.8f}"
        )
    return output


def save_tile(
    source_path: Path,
    destination_image: Path,
    destination_label: Path,
    tile_x: int,
    tile_y: int,
    tile_size: int,
    labels: list[str],
) -> None:
    with Image.open(source_path) as source:
        source = source.convert("RGB")
        crop = source.crop(
            (
                tile_x,
                tile_y,
                min(tile_x + tile_size, source.width),
                min(tile_y + tile_size, source.height),
            )
        )
        tile = Image.new("RGB", (tile_size, tile_size), (114, 114, 114))
        tile.paste(crop, (0, 0))
        tile.save(destination_image, quality=95, subsampling=0)
    destination_label.write_text(
        "\n".join(labels) + ("\n" if labels else ""),
        encoding="utf-8",
    )


def has_visual_content(
    source_path: Path,
    tile_x: int,
    tile_y: int,
    tile_size: int,
) -> bool:
    with Image.open(source_path) as source:
        grayscale = source.convert("L").crop(
            (
                tile_x,
                tile_y,
                min(tile_x + tile_size, source.width),
                min(tile_y + tile_size, source.height),
            )
        )
        return ImageStat.Stat(grayscale).stddev[0] >= 2.0


def process_split(
    source_root: Path,
    destination_root: Path,
    split: str,
    args: argparse.Namespace,
) -> dict:
    source_images = source_root / split / "images"
    source_labels = source_root / split / "labels"
    destination_images = destination_root / split / "images"
    destination_labels = destination_root / split / "labels"
    destination_images.mkdir(parents=True, exist_ok=True)
    destination_labels.mkdir(parents=True, exist_ok=True)

    positives = 0
    objects = 0
    negative_candidates = []
    image_paths = sorted(
        path for path in source_images.iterdir()
        if path.is_file() and path.suffix.lower() in IMAGE_EXTENSIONS
    )

    for image_path in image_paths:
        with Image.open(image_path) as image:
            width, height = image.size
        boxes = read_boxes(source_labels / f"{image_path.stem}.txt", width, height)

        for tile_y in positions(height, args.tile_size, args.overlap):
            for tile_x in positions(width, args.tile_size, args.overlap):
                labels = boxes_for_tile(
                    boxes,
                    tile_x,
                    tile_y,
                    args.tile_size,
                    args.minimum_visibility,
                    args.minimum_pixels,
                )
                name = f"{image_path.stem}__x{tile_x:05d}_y{tile_y:05d}"
                record = (image_path, name, tile_x, tile_y, labels)
                if labels:
                    save_tile(
                        image_path,
                        destination_images / f"{name}.jpg",
                        destination_labels / f"{name}.txt",
                        tile_x,
                        tile_y,
                        args.tile_size,
                        labels,
                    )
                    positives += 1
                    objects += len(labels)
                else:
                    negative_candidates.append(record)

    randomizer = random.Random(args.seed + SPLITS.index(split))
    randomizer.shuffle(negative_candidates)
    negative_target = min(
        len(negative_candidates),
        math.ceil(positives * args.negative_ratio),
    )
    negatives = 0
    for image_path, name, tile_x, tile_y, labels in negative_candidates:
        if negatives >= negative_target:
            break
        if not has_visual_content(image_path, tile_x, tile_y, args.tile_size):
            continue
        save_tile(
            image_path,
            destination_images / f"{name}.jpg",
            destination_labels / f"{name}.txt",
            tile_x,
            tile_y,
            args.tile_size,
            labels,
        )
        negatives += 1

    return {
        "source_images": len(image_paths),
        "positive_tiles": positives,
        "negative_tiles": negatives,
        "objects": objects,
    }


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Divide un dataset YOLO detection en teselas solapadas."
    )
    parser.add_argument("source", help="Dataset original que contiene data.yaml")
    parser.add_argument("destination", help="Carpeta nueva para el dataset generado")
    parser.add_argument("--tile-size", type=int, default=640)
    parser.add_argument("--overlap", type=int, default=128)
    parser.add_argument("--negative-ratio", type=float, default=0.15)
    parser.add_argument("--minimum-visibility", type=float, default=0.5)
    parser.add_argument("--minimum-pixels", type=float, default=2.0)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--force", action="store_true")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    source = Path(args.source).resolve()
    destination = Path(args.destination).resolve()
    if not (source / "data.yaml").is_file():
        raise FileNotFoundError(f"No existe {source / 'data.yaml'}")
    if args.overlap < 0 or args.overlap >= args.tile_size:
        raise ValueError("--overlap debe ser menor que --tile-size")
    if destination.exists():
        if not args.force:
            raise FileExistsError(
                f"El destino ya existe: {destination}. Usa --force para regenerarlo."
            )
        shutil.rmtree(destination)

    summary = {
        split: process_split(source, destination, split, args)
        for split in SPLITS
    }
    (destination / "data.yaml").write_text(
        "train: ../train/images\n"
        "val: ../valid/images\n"
        "test: ../test/images\n\n"
        "nc: 1\n"
        "names: ['stones']\n",
        encoding="utf-8",
    )
    (destination / "tiling.json").write_text(
        json.dumps(
            {
                "source": str(source),
                "tile_size": args.tile_size,
                "overlap": args.overlap,
                "negative_ratio": args.negative_ratio,
                "minimum_visibility": args.minimum_visibility,
                "minimum_pixels": args.minimum_pixels,
                "splits": summary,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    print(f"\nDataset generado: {destination}")


if __name__ == "__main__":
    main()

"""
Run stone detection over preprocessed polygon tiles and generate:
- per-tile annotated detections
- detections summary JSON
- full orthomosaic preview overlay with detections
"""
import argparse
import json
import os
import re
import sys
from pathlib import Path

try:
    import cv2
    import numpy as np
    from ultralytics import YOLO
except ImportError as exc:
    print(json.dumps({
        "type": "fatal",
        "error": f"Dependencia Python faltante: {exc}. Instala requirements.txt.",
    }, ensure_ascii=False), flush=True)
    sys.exit(1)


TILE_RE = re.compile(r"tile_r(\d+)_c(\d+)", re.IGNORECASE)
CLASS_COLORS = [
    "#e6194b", "#3cb44b", "#ffe119", "#4363d8", "#f58231",
    "#911eb4", "#46f0f0", "#f032e6", "#bcf60c", "#fabebe",
    "#008080", "#e6beff", "#9a6324", "#fffac8", "#800000",
]


def emit(obj):
    print(json.dumps(obj, ensure_ascii=False), flush=True)


def parse_tile_position(name: str):
    m = TILE_RE.search(name)
    if not m:
        return None
    row = int(m.group(1))
    col = int(m.group(2))
    return row, col


def class_color(class_id: int, override: str | None = None):
    color_hex = override if override and re.fullmatch(r"#[0-9a-fA-F]{6}", override) else CLASS_COLORS[class_id % len(CLASS_COLORS)]
    rgb = tuple(int(color_hex[i:i + 2], 16) for i in (1, 3, 5))
    return color_hex, (rgb[2], rgb[1], rgb[0])


def draw_detection_label(image, x, y, text, color):
    font = cv2.FONT_HERSHEY_SIMPLEX
    scale = 0.42
    thickness = 1
    (text_width, text_height), baseline = cv2.getTextSize(
        text, font, scale, thickness
    )
    left = max(0, min(int(x), image.shape[1] - text_width - 8))
    top = max(text_height + baseline + 6, int(y) - 4)
    cv2.rectangle(
        image,
        (left, top - text_height - baseline - 5),
        (left + text_width + 7, top + 2),
        color,
        cv2.FILLED,
    )
    cv2.putText(
        image,
        text,
        (left + 4, top - baseline - 1),
        font,
        scale,
        (255, 255, 255),
        thickness,
        cv2.LINE_AA,
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="Preprocessed tiles directory")
    parser.add_argument("--output", required=True, help="Detection output directory")
    parser.add_argument("--model", required=True, help="YOLO model path")
    parser.add_argument("--manifest", required=True, help="Polygon manifest.json path")
    parser.add_argument("--preview", required=True, help="Orthophoto preview image")
    parser.add_argument("--overlay-out", required=True, help="Output orthophoto overlay image")
    parser.add_argument("--conf", type=float, default=0.25)
    parser.add_argument("--task", default="detection", choices=("detection", "segmentation"))
    parser.add_argument("--color", default=None, help="Color hexadecimal para el modelo")
    parser.add_argument("--label", default=None, help="Etiqueta visible del modelo")
    parser.add_argument("--originals", default=None, help="Original color polygon tiles directory")
    args = parser.parse_args()

    input_dir = Path(args.input)
    originals_dir = Path(args.originals) if args.originals else None
    output_dir = Path(args.output)
    tiles_out = output_dir / "tiles"
    output_dir.mkdir(parents=True, exist_ok=True)
    tiles_out.mkdir(parents=True, exist_ok=True)

    with open(args.manifest, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    tile_size = int(manifest.get("tileSize", 1024))
    source_w = int(manifest.get("sourceWidth", 1))
    source_h = int(manifest.get("sourceHeight", 1))

    preview = cv2.imread(args.preview, cv2.IMREAD_COLOR)
    if preview is None:
        raise RuntimeError(f"No se pudo leer preview: {args.preview}")
    ph, pw = preview.shape[:2]
    sx = pw / source_w
    sy = ph / source_h

    model = YOLO(args.model)

    files = sorted([p for p in input_dir.iterdir() if p.suffix.lower() in (".jpg", ".jpeg", ".png")])
    total = len(files)
    if total == 0:
        emit({"type": "complete", "count": 0, "detections": 0})
        return

    all_detections = []
    for i, img_path in enumerate(files, start=1):
        pos = parse_tile_position(img_path.name)
        if not pos:
            emit({"type": "skip_file", "filename": img_path.name, "reason": "nombre_no_valido"})
            continue
        row, col = pos
        tile_x = (col - 1) * tile_size
        tile_y = (row - 1) * tile_size

        results = model.predict(source=str(img_path), conf=args.conf, verbose=False)
        pred = results[0]
        annotated = cv2.imread(str(img_path), cv2.IMREAD_COLOR)
        if annotated is None:
            emit({"type": "skip_file", "filename": img_path.name, "reason": "imagen_no_legible"})
            continue
        color_overlay = annotated.copy()
        tile_labels = []

        names = pred.names if hasattr(pred, "names") else model.names
        mask_polygons = pred.masks.xy if pred.masks is not None else []
        count_file = 0
        for detection_index, box in enumerate(pred.boxes):
            cls_id = int(box.cls.item())
            conf = float(box.conf.item())
            color_hex, color_bgr = class_color(cls_id, args.color)
            x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
            gx1 = tile_x + x1
            gy1 = tile_y + y1
            gx2 = tile_x + x2
            gy2 = tile_y + y2
            visible_label = args.label or str(names.get(cls_id, cls_id))
            tile_labels.append(
                (x1, y1, f"{visible_label} {conf:.2f}", color_bgr)
            )

            polygon_tile = None
            polygon_global = None
            if detection_index < len(mask_polygons) and len(mask_polygons[detection_index]) >= 3:
                polygon = np.asarray(mask_polygons[detection_index], dtype=np.float32)
                polygon_tile = [[round(float(x), 2), round(float(y), 2)] for x, y in polygon]
                polygon_global = [
                    [round(tile_x + float(x), 2), round(tile_y + float(y), 2)]
                    for x, y in polygon
                ]

                tile_points = np.rint(polygon).astype(np.int32).reshape((-1, 1, 2))
                cv2.fillPoly(color_overlay, [tile_points], color_bgr)
                cv2.polylines(annotated, [tile_points], True, color_bgr, 1, cv2.LINE_AA)

                preview_points = np.asarray(
                    [[(tile_x + x) * sx, (tile_y + y) * sy] for x, y in polygon],
                    dtype=np.float32,
                )
                preview_points = np.rint(preview_points).astype(np.int32).reshape((-1, 1, 2))
                preview_overlay = preview.copy()
                cv2.fillPoly(preview_overlay, [preview_points], color_bgr)
                preview = cv2.addWeighted(preview_overlay, 0.42, preview, 0.58, 0)
                cv2.polylines(preview, [preview_points], True, color_bgr, 1, cv2.LINE_AA)
            else:
                cv2.rectangle(
                    annotated,
                    (int(x1), int(y1)),
                    (int(x2), int(y2)),
                    color_bgr,
                    1,
                )
                cv2.rectangle(
                    preview,
                    (int(gx1 * sx), int(gy1 * sy)),
                    (int(gx2 * sx), int(gy2 * sy)),
                    color_bgr,
                    1,
                )

            all_detections.append(
                {
                    "tile": img_path.name,
                    "row": row,
                    "col": col,
                    "class_id": cls_id,
                    "class_name": str(names.get(cls_id, cls_id)),
                    "color": color_hex,
                    "confidence": round(conf, 4),
                    "polygon_tile": polygon_tile,
                    "polygon_global": polygon_global,
                    "bbox_tile": {
                        "x1": round(x1, 2),
                        "y1": round(y1, 2),
                        "x2": round(x2, 2),
                        "y2": round(y2, 2),
                    },
                    "bbox_global": {
                        "x1": round(gx1, 2),
                        "y1": round(gy1, 2),
                        "x2": round(gx2, 2),
                        "y2": round(gy2, 2),
                    },
                }
            )
            count_file += 1

        if len(mask_polygons):
            annotated = cv2.addWeighted(color_overlay, 0.42, annotated, 0.58, 0)
            # Redraw mask contours after blending so boundaries stay crisp.
            for detection_index, box in enumerate(pred.boxes):
                if detection_index >= len(mask_polygons) or len(mask_polygons[detection_index]) < 3:
                    continue
                cls_id = int(box.cls.item())
                _, color_bgr = class_color(cls_id, args.color)
                points = np.rint(mask_polygons[detection_index]).astype(np.int32).reshape((-1, 1, 2))
                cv2.polylines(annotated, [points], True, color_bgr, 1, cv2.LINE_AA)
        for label_x, label_y, label_text, label_color in tile_labels:
            draw_detection_label(
                annotated, label_x, label_y, label_text, label_color
            )
        cv2.imwrite(str(tiles_out / img_path.name), annotated)

        emit({"type": "progress", "current": i, "total": total, "filename": img_path.name, "detections": count_file})

    cv2.imwrite(args.overlay_out, preview)

    summary = {
        "total_tiles": total,
        "total_detections": len(all_detections),
        "source_width": source_w,
        "source_height": source_h,
        "tiles_dir": str(tiles_out),
        "overlay_file": str(args.overlay_out),
        "detections": all_detections,
    }
    with open(output_dir / "detections.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)

    emit({"type": "complete", "count": total, "detections": len(all_detections)})


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        emit({"type": "fatal", "error": str(exc)})
        raise SystemExit(1) from exc

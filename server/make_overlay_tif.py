"""
Genera un TIF anotado con los bounding-boxes de detección de piedras
dibujados sobre el ortomosaico original a resolución completa.

Uso:
  python make_overlay_tif.py --tif <ortomosaico.tif>
                              --detections <detections.json>
                              --output <output.tif>
"""
import argparse
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import rasterio


THICKNESS   = 1


def hex_to_bgr(value):
    value = str(value or "#e6194b").lstrip("#")
    if len(value) != 6:
        value = "e6194b"
    try:
        red, green, blue = (int(value[index:index + 2], 16) for index in (0, 2, 4))
        return blue, green, red
    except ValueError:
        return 75, 25, 230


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
    parser.add_argument("--tif",        required=True, help="Ortomosaico TIF original")
    parser.add_argument("--detections", required=True, help="detections.json")
    parser.add_argument("--output",     required=True, help="Archivo TIF de salida")
    args = parser.parse_args()

    tif_path = Path(args.tif)
    if not tif_path.exists():
        print(f"ERROR: TIF no encontrado: {tif_path}", file=sys.stderr)
        sys.exit(1)

    with open(args.detections, "r", encoding="utf-8") as f:
        data = json.load(f)

    detections  = data.get("detections", [])
    src_w       = int(data.get("source_width",  1))
    src_h       = int(data.get("source_height", 1))

    print(f"Leyendo GeoTIFF {tif_path.name} ...", flush=True)
    with rasterio.open(tif_path) as source:
        raster = source.read()
        profile = source.profile.copy()
        tags = source.tags()
        band_tags = [source.tags(index) for index in range(1, source.count + 1)]

    if raster.shape[0] < 3:
        rgb = np.repeat(raster[0:1], 3, axis=0)
    else:
        rgb = raster[:3]
    img = np.ascontiguousarray(np.moveaxis(rgb, 0, -1)[:, :, ::-1])
    tif_h, tif_w = img.shape[:2]
    sx = tif_w / src_w
    sy = tif_h / src_h

    print(f"TIF: {tif_w}×{tif_h}  fuente: {src_w}×{src_h}  escala: {sx:.4f},{sy:.4f}", flush=True)
    print(f"Dibujando {len(detections)} detecciones ...", flush=True)

    for det in detections:
        color = hex_to_bgr(det.get("color"))
        polygon = det.get("polygon_global") or []
        box = det.get("bbox_global")

        if len(polygon) >= 3:
            points = np.array([
                [int(round(point[0] * sx)), int(round(point[1] * sy))]
                for point in polygon
            ], dtype=np.int32)
            overlay = img.copy()
            cv2.fillPoly(overlay, [points], color)
            cv2.addWeighted(overlay, 0.32, img, 0.68, 0, img)
            cv2.polylines(img, [points], True, color, 1, cv2.LINE_AA)
        elif box:
            x1 = int(round(box["x1"] * sx))
            y1 = int(round(box["y1"] * sy))
            x2 = int(round(box["x2"] * sx))
            y2 = int(round(box["y2"] * sy))
            cv2.rectangle(img, (x1, y1), (x2, y2), color, THICKNESS)
        else:
            continue

        if box:
            label = det.get("model_label") or det.get("class_name") or "Modelo"
            try:
                confidence = float(det.get("confidence", 0))
            except (TypeError, ValueError):
                confidence = 0.0
            draw_detection_label(
                img,
                float(box["x1"]) * sx,
                float(box["y1"]) * sy,
                f"{label} {confidence:.2f}",
                color,
            )

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    print(f"Guardando {out_path.name} ...", flush=True)
    annotated_rgb = np.moveaxis(img[:, :, ::-1], -1, 0)
    raster[:3] = annotated_rgb[:raster.shape[0]]
    profile.update(driver="GTiff", BIGTIFF="IF_SAFER")
    with rasterio.open(out_path, "w", **profile) as destination:
        destination.write(raster)
        destination.update_tags(**tags)
        for index, current_tags in enumerate(band_tags, start=1):
            if current_tags:
                destination.update_tags(index, **current_tags)
    print("OK", flush=True)


if __name__ == "__main__":
    main()

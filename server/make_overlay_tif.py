"""
Genera un GeoTIFF anotado con las detecciones dibujadas sobre el ortomosaico.

Uso:
  python make_overlay_tif.py --tif <ortomosaico.tif>
                              --detections <detections.json>
                              --output <output.tif>
"""
import argparse
import json
import sys
from pathlib import Path

GEO_TAG_CODES = (33550, 33922, 34264, 34735, 34736, 34737, 42112, 42113)
THICKNESS = 1


def fail(message):
    print(json.dumps({"error": message}), flush=True)
    raise SystemExit(1)


try:
    import cv2
    import numpy as np
    import tifffile
except ModuleNotFoundError as exc:
    missing = getattr(exc, "name", None) or str(exc)
    fail(f"Falta la dependencia Python '{missing}' para generar el GeoTIFF etiquetado.")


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


def log(message):
    print(message, file=sys.stderr, flush=True)


def extra_geotags(page):
    tags = []
    for code in GEO_TAG_CODES:
        tag = page.tags.get(code)
        if tag is None:
            continue
        tags.append((code, tag.dtype, tag.count, tag.value, True))
    return tags


def to_uint8(channel):
    if channel.dtype == np.uint8:
        return channel
    if np.issubdtype(channel.dtype, np.integer):
        info = np.iinfo(channel.dtype)
        return (channel.astype(np.float32) * (255.0 / max(info.max, 1))).clip(0, 255).astype(np.uint8)
    return (np.clip(channel.astype(np.float32), 0, 1) * 255).astype(np.uint8)


def split_rgb_alpha(array):
    if array.ndim == 2:
        rgb = np.repeat(array[:, :, None], 3, axis=2)
        return rgb, None
    if array.ndim != 3:
        raise RuntimeError(f"Formato de GeoTIFF no soportado: {array.shape}")

    first_is_channels = array.shape[0] in (3, 4) and array.shape[0] < min(array.shape[1], array.shape[2])
    if first_is_channels:
        array = np.moveaxis(array, 0, -1)

    channels = array.shape[2]
    if channels == 1:
        return np.repeat(array, 3, axis=2), None
    if channels < 3:
        raise RuntimeError(f"El GeoTIFF tiene {channels} canales; se necesitan al menos 3")
    rgb = array[:, :, :3]
    alpha = array[:, :, 3] if channels >= 4 else None
    return rgb, alpha


def read_geotiff(tif_path):
    with tifffile.TiffFile(tif_path) as tif:
        page = tif.pages[0]
        array = page.asarray()
        extra_tags = extra_geotags(page)
        is_bigtiff = bool(tif.is_bigtiff)
        if not extra_tags:
            raise RuntimeError("El archivo no conserva etiquetas de georreferenciación")
    rgb, alpha = split_rgb_alpha(array)
    rgb = to_uint8(rgb)
    alpha = None if alpha is None else to_uint8(alpha)
    bgr = np.ascontiguousarray(rgb[:, :, ::-1])
    return bgr, alpha, extra_tags, is_bigtiff


def write_geotiff(out_path, bgr, alpha, extra_tags, is_bigtiff):
    rgb = np.ascontiguousarray(bgr[:, :, ::-1])
    extrasamples = None
    if alpha is not None and alpha.shape[:2] == rgb.shape[:2]:
        data = np.dstack([rgb, alpha])
        extrasamples = "unassalpha"
    else:
        data = rgb

    kwargs = {
        "photometric": "rgb",
        "compression": "adobe_deflate",
        "extratags": extra_tags,
        "metadata": False,
        "bigtiff": is_bigtiff or data.nbytes > 3_500_000_000,
    }
    if extrasamples:
        kwargs["extrasamples"] = extrasamples
    tifffile.imwrite(out_path, data, **kwargs)


def draw_detections(img, detections, scale_x, scale_y):
    fill_layer = None
    outlines = []
    labels = []

    for det in detections:
        color = hex_to_bgr(det.get("color"))
        polygon = det.get("polygon_global") or []
        box = det.get("bbox_global")

        if len(polygon) >= 3:
            points = np.array([
                [int(round(point[0] * scale_x)), int(round(point[1] * scale_y))]
                for point in polygon
            ], dtype=np.int32)
            if fill_layer is None:
                fill_layer = img.copy()
            cv2.fillPoly(fill_layer, [points], color)
            outlines.append((points, color))
        elif box:
            x1 = int(round(box["x1"] * scale_x))
            y1 = int(round(box["y1"] * scale_y))
            x2 = int(round(box["x2"] * scale_x))
            y2 = int(round(box["y2"] * scale_y))
            outlines.append(((x1, y1, x2, y2), color))
        else:
            continue

        if box:
            label = det.get("model_label") or det.get("class_name") or "Modelo"
            try:
                confidence = float(det.get("confidence", 0))
            except (TypeError, ValueError):
                confidence = 0.0
            labels.append((
                float(box["x1"]) * scale_x,
                float(box["y1"]) * scale_y,
                f"{label} {confidence:.2f}",
                color,
            ))

    if fill_layer is not None:
        cv2.addWeighted(fill_layer, 0.32, img, 0.68, 0, img)

    for item, color in outlines:
        if isinstance(item, np.ndarray):
            cv2.polylines(img, [item], True, color, 1, cv2.LINE_AA)
        else:
            x1, y1, x2, y2 = item
            cv2.rectangle(img, (x1, y1), (x2, y2), color, THICKNESS)

    for x, y, text, color in labels:
        draw_detection_label(img, x, y, text, color)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--tif", required=True, help="Ortomosaico TIF original")
    parser.add_argument("--detections", required=True, help="detections.json")
    parser.add_argument("--output", required=True, help="Archivo TIF de salida")
    args = parser.parse_args()

    tif_path = Path(args.tif)
    if not tif_path.exists():
        fail(f"Ortomosaico no encontrado: {tif_path.name}")

    detections_path = Path(args.detections)
    if not detections_path.exists():
        fail("No hay un archivo de detecciones para exportar")

    try:
        data = json.loads(detections_path.read_text(encoding="utf-8"))
    except json.JSONDecodeError:
        fail("El archivo de detecciones no es un JSON válido")

    detections = data.get("detections", [])
    src_w = max(int(data.get("source_width", 1) or 1), 1)
    src_h = max(int(data.get("source_height", 1) or 1), 1)

    log(f"Leyendo GeoTIFF {tif_path.name} ...")
    try:
        img, alpha, extra_tags, is_bigtiff = read_geotiff(tif_path)
    except Exception as exc:
        fail(f"No se pudo leer el ortomosaico: {exc}")

    tif_h, tif_w = img.shape[:2]
    scale_x = tif_w / src_w
    scale_y = tif_h / src_h
    log(f"TIF: {tif_w}x{tif_h}  fuente: {src_w}x{src_h}  detecciones: {len(detections)}")
    draw_detections(img, detections, scale_x, scale_y)

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    log(f"Guardando {out_path.name} ...")
    try:
        write_geotiff(out_path, img, alpha, extra_tags, is_bigtiff)
    except Exception as exc:
        fail(f"No se pudo guardar el GeoTIFF etiquetado: {exc}")
    log("OK")


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as exc:
        fail(str(exc) or "No se pudo generar el GeoTIFF etiquetado.")

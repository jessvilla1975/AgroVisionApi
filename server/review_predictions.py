"""Compara best.pt con las etiquetas y pinta aciertos, no vistas y falsos positivos."""
from __future__ import annotations

import argparse
import csv
import html
import json
import sys
from pathlib import Path

import cv2
import numpy as np


def emit(payload):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


MATCH_IOU = 0.5
SPLITS = ("valid", "train", "test")


def parse_yaml_paths(yaml_path: Path):
    data = {"path": "", "train": "", "val": "", "test": ""}
    for line in yaml_path.read_text(encoding="utf-8").splitlines():
        if ":" not in line or line.lstrip().startswith("#"):
            continue
        key, value = line.split(":", 1)
        key = key.strip()
        value = value.split("#", 1)[0].strip().strip("'\"")
        if key in data:
            data[key] = value
    root = yaml_path.parent
    if data["path"]:
        candidate = Path(data["path"])
        root = candidate if candidate.is_absolute() else (yaml_path.parent / candidate)
    conventional = {
        "train": ["train/images", "train", "images/train"],
        "valid": ["valid/images", "val/images", "valid", "val", "images/valid"],
        "test": ["test/images", "test", "images/test"],
    }
    splits = {}
    for key, alias in (("train", "train"), ("val", "valid"), ("test", "test")):
        relative = data[key]
        candidates = []
        if relative:
            folder = Path(relative)
            candidates.append(folder if folder.is_absolute() else (root / folder))
            candidates.append(yaml_path.parent / relative.lstrip("./").replace("../", "", 1))
            candidates.append(yaml_path.parent / relative.replace("../", ""))
        for extra in conventional[alias]:
            candidates.append(yaml_path.parent / extra)
        for resolved in candidates:
            if resolved.is_dir():
                splits[alias] = resolved
                break
    return splits


def load_boxes(label_path: Path, width: int, height: int) -> list[list[float]]:
    if not label_path.is_file():
        return []
    boxes = []
    for line in label_path.read_text(encoding="utf-8").splitlines():
        parts = line.split()
        if len(parts) == 5:
            cx, cy, bw, bh = map(float, parts[1:5])
            boxes.append(
                [(cx - bw / 2) * width, (cy - bh / 2) * height, (cx + bw / 2) * width, (cy + bh / 2) * height]
            )
        elif len(parts) >= 6:
            xs = [float(parts[index]) * width for index in range(1, len(parts), 2)]
            ys = [float(parts[index]) * height for index in range(2, len(parts), 2)]
            if xs and ys:
                boxes.append([min(xs), min(ys), max(xs), max(ys)])
    return boxes


def iou(a, b):
    x1, y1 = max(a[0], b[0]), max(a[1], b[1])
    x2, y2 = min(a[2], b[2]), min(a[3], b[3])
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    union = area_a + area_b - inter
    return inter / union if union else 0.0


def match(preds, ground_truth):
    used = set()
    true_positives, false_positives = [], []
    for pred in sorted(preds, key=lambda item: item["conf"], reverse=True):
        best_index, best_iou = -1, MATCH_IOU
        for index, box in enumerate(ground_truth):
            if index in used:
                continue
            score = iou(pred["box"], box)
            if score >= best_iou:
                best_iou = score
                best_index = index
        if best_index >= 0:
            used.add(best_index)
            true_positives.append(pred)
        else:
            false_positives.append(pred)
    missed = [box for index, box in enumerate(ground_truth) if index not in used]
    return true_positives, false_positives, missed


def original_name(filename: str) -> str:
    return Path(filename).stem.split(".rf.")[0]


def draw(image, true_positives, false_positives, missed, title):
    canvas = image.copy()
    for pred in true_positives:
        x1, y1, x2, y2 = [int(value) for value in pred["box"]]
        cv2.rectangle(canvas, (x1, y1), (x2, y2), (70, 170, 60), 2)
    for box in missed:
        x1, y1, x2, y2 = [int(value) for value in box]
        cv2.rectangle(canvas, (x1, y1), (x2, y2), (0, 140, 255), 2)
        cv2.putText(canvas, "no vista", (x1, max(14, y1 - 4)), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (0, 140, 255), 1, cv2.LINE_AA)
    for pred in false_positives:
        x1, y1, x2, y2 = [int(value) for value in pred["box"]]
        cv2.rectangle(canvas, (x1, y1), (x2, y2), (40, 40, 230), 2)
        cv2.putText(canvas, f"falso {pred['conf']:.2f}", (x1, min(canvas.shape[0] - 6, y2 + 14)), cv2.FONT_HERSHEY_SIMPLEX, 0.45, (40, 40, 230), 1, cv2.LINE_AA)
    cv2.rectangle(canvas, (0, 0), (canvas.shape[1], 18), (0, 0, 0), -1)
    cv2.putText(canvas, title, (4, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1, cv2.LINE_AA)
    return canvas


def choose_confidence(records):
    best_conf, best_f1 = 0.25, -1.0
    pool = [record for record in records if record["split"] == "valid"] or records
    for conf in np.round(np.arange(0.05, 0.81, 0.05), 2):
        tp = fp = fn = 0
        for record in pool:
            preds = [pred for pred in record["preds"] if pred["conf"] >= conf]
            true_positives, false_positives, missed = match(preds, record["gt"])
            tp += len(true_positives)
            fp += len(false_positives)
            fn += len(missed)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        if f1 > best_f1 + 1e-6 or (abs(f1 - best_f1) <= 1e-6 and conf > best_conf):
            best_f1 = f1
            best_conf = float(conf)
    return best_conf


def write_page(output, rows, confidence, title):
    labels = (("valid", "Validacion"), ("train", "Entrenamiento"), ("test", "Prueba"))
    sections = []
    for split, label in labels:
        cards = [row for row in rows if row["split"] == split]
        if not cards:
            continue
        body = []
        for row in cards:
            body.append(
                "<article>"
                f"<img src='{html.escape(row['imagen'])}' alt='{html.escape(row['recorte_original'])}'>"
                f"<p><strong>{html.escape(row['recorte_original'])}</strong></p>"
                f"<p>No vistas: {row['no_vistas']} · Falsos: {row['falsos']} · Aciertos: {row['aciertos']}</p>"
                f"<p class='file'>{html.escape(row['archivo'])}</p>"
                "</article>"
            )
        no_vistas = sum(row["no_vistas"] for row in cards)
        falsos = sum(row["falsos"] for row in cards)
        sections.append(
            f"<section><h2>{label}: {len(cards)} fotos, {no_vistas} no vistas, {falsos} falsos</h2>"
            f"<div class='grid'>{''.join(body)}</div></section>"
        )
    if not sections:
        sections.append("<p>No hubo no vistas ni falsos positivos.</p>")
    page = f"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Revision {html.escape(title)}</title>
<style>
body {{ font-family: sans-serif; margin: 24px; background: #111; color: #eee; }}
.legend span {{ display: inline-block; margin-right: 16px; padding: 4px 8px; }}
.no-vista {{ background: #e68600; color: #111; }}
.falso {{ background: #e62828; }}
.acierto {{ background: #3ca83c; }}
.grid {{ display: grid; grid-template-columns: repeat(auto-fill, minmax(320px, 1fr)); gap: 16px; }}
article {{ background: #1c1c1c; padding: 8px; }}
img {{ width: 100%; height: auto; }}
.file {{ color: #999; font-size: 12px; word-break: break-all; }}
</style>
</head>
<body>
<h1>{html.escape(title)} — no vistas y falsos positivos</h1>
<p>Modelo best.pt, confianza {confidence:.2f}, coincidencia IoU {MATCH_IOU:.2f}. Naranja: etiqueta que el modelo no vio. Rojo: deteccion sin etiqueta. Verde: acierto.</p>
<p class="legend"><span class="no-vista">No vista</span><span class="falso">Falso positivo</span><span class="acierto">Acierto</span></p>
{''.join(sections)}
</body>
</html>
"""
    (output / "index.html").write_text(page, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--weights", required=True)
    parser.add_argument("--data", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--device", default="0")
    args = parser.parse_args()

    from ultralytics import YOLO

    yaml_path = Path(args.data)
    splits = parse_yaml_paths(yaml_path)
    if not splits:
        emit({"type": "fatal", "error": "No encontré carpetas train/valid/test en el data.yaml."})
        sys.exit(1)

    output = Path(args.output)
    images_dir_out = output / "imagenes"
    images_dir_out.mkdir(parents=True, exist_ok=True)
    model = YOLO(args.weights)
    records = []
    total = 0
    for split, images_dir in splits.items():
        total += sum(1 for path in images_dir.iterdir() if path.suffix.lower() in {".jpg", ".jpeg", ".png"})
    emit({"type": "started", "total": total})

    current = 0
    for split, images_dir in splits.items():
        labels_dir = images_dir.parent / "labels"
        paths = sorted(path for path in images_dir.iterdir() if path.suffix.lower() in {".jpg", ".jpeg", ".png"})
        if not paths:
            continue
        results = model.predict(
            source=[str(path) for path in paths],
            imgsz=int(args.imgsz),
            conf=0.05,
            iou=0.7,
            batch=4,
            device=args.device,
            workers=0,
            verbose=False,
            stream=True,
        )
        for result in results:
            image_path = Path(result.path)
            image = cv2.imread(str(image_path))
            if image is None:
                current += 1
                continue
            height, width = image.shape[:2]
            preds = []
            if result.boxes is not None:
                for box in result.boxes:
                    preds.append({"box": [float(value) for value in box.xyxy[0].tolist()], "conf": float(box.conf[0])})
            records.append({
                "split": split,
                "path": image_path,
                "gt": load_boxes(labels_dir / f"{image_path.stem}.txt", width, height),
                "preds": preds,
                "image": image,
            })
            current += 1
            emit({"type": "progress", "current": current, "total": total, "filename": image_path.name})

    confidence = choose_confidence(records) if records else 0.25
    rows = []
    for record in records:
        preds = [pred for pred in record["preds"] if pred["conf"] >= confidence]
        true_positives, false_positives, missed = match(preds, record["gt"])
        if not false_positives and not missed:
            continue
        source = original_name(record["path"].name)
        safe_name = f"{record['split']}__{record['path'].stem}.jpg"
        canvas = draw(record["image"], true_positives, false_positives, missed, f"{record['split']} | {source}")
        cv2.imwrite(str(images_dir_out / safe_name), canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 90])
        rows.append({
            "split": record["split"],
            "archivo": record["path"].name,
            "recorte_original": source,
            "etiquetas": len(record["gt"]),
            "aciertos": len(true_positives),
            "no_vistas": len(missed),
            "falsos": len(false_positives),
            "confianza_max_falso": max((item["conf"] for item in false_positives), default=0),
            "imagen": f"imagenes/{safe_name}",
        })

    order = {"valid": 0, "train": 1, "test": 2}
    rows.sort(key=lambda row: (order.get(row["split"], 9), -row["no_vistas"], -row["falsos"], row["recorte_original"]))
    if rows:
        with (output / "resumen.csv").open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
            writer.writeheader()
            writer.writerows(rows)
    write_page(output, rows, confidence, Path(args.weights).parents[1].name)
    emit({
        "type": "complete",
        "images": len(rows),
        "confidence": confidence,
        "aciertos": sum(row["aciertos"] for row in rows),
        "falsos": sum(row["falsos"] for row in rows),
        "noVistas": sum(row["no_vistas"] for row in rows),
    })


if __name__ == "__main__":
    main()

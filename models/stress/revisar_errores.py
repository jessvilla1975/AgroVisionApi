"""Marca plantas con estrés no vistas y falsos positivos del detector."""

from __future__ import annotations

import csv
import html
from pathlib import Path

import cv2
import numpy as np
from ultralytics import YOLO


DATASET = Path(
    r"C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\pruebas modelos\stress\agrovisionapi-sickplants3.v1-stressv1.0.9.yolov8"
)
WEIGHTS = Path(
    r"C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\models\stress\runs\stress_v109_yolov8m_adamw_e120\weights\best.pt"
)
OUTPUT = WEIGHTS.parents[1] / "revision_etiquetas"
MATCH_IOU = 0.5
SPLITS = ("valid", "train", "test")


def load_boxes(label_path: Path, width: int, height: int) -> list[list[float]]:
    if not label_path.is_file():
        return []
    boxes = []
    for line in label_path.read_text(encoding="utf-8").splitlines():
        parts = line.split()
        if len(parts) < 5:
            continue
        cx, cy, bw, bh = map(float, parts[1:5])
        boxes.append(
            [
                (cx - bw / 2) * width,
                (cy - bh / 2) * height,
                (cx + bw / 2) * width,
                (cy + bh / 2) * height,
            ]
        )
    return boxes


def iou(a: list[float], b: list[float]) -> float:
    x1 = max(a[0], b[0])
    y1 = max(a[1], b[1])
    x2 = min(a[2], b[2])
    y2 = min(a[3], b[3])
    inter = max(0.0, x2 - x1) * max(0.0, y2 - y1)
    area_a = max(0.0, a[2] - a[0]) * max(0.0, a[3] - a[1])
    area_b = max(0.0, b[2] - b[0]) * max(0.0, b[3] - b[1])
    union = area_a + area_b - inter
    return inter / union if union else 0.0


def match(preds: list[dict], ground_truth: list[list[float]]) -> tuple[list[dict], list[dict], list[list[float]]]:
    used = set()
    true_positives = []
    false_positives = []
    for pred in sorted(preds, key=lambda item: item["conf"], reverse=True):
        best_index = -1
        best_iou = MATCH_IOU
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
    stem = Path(filename).stem
    return stem.split(".rf.")[0]


def draw(image: np.ndarray, true_positives: list[dict], false_positives: list[dict], missed: list[list[float]], title: str) -> np.ndarray:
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
        cv2.putText(
            canvas,
            f"falso {pred['conf']:.2f}",
            (x1, min(canvas.shape[0] - 6, y2 + 14)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.45,
            (40, 40, 230),
            1,
            cv2.LINE_AA,
        )
    cv2.rectangle(canvas, (0, 0), (canvas.shape[1], 18), (0, 0, 0), -1)
    cv2.putText(canvas, title, (4, 13), cv2.FONT_HERSHEY_SIMPLEX, 0.4, (255, 255, 255), 1, cv2.LINE_AA)
    return canvas


def choose_confidence(records: list[dict]) -> float:
    best_conf = 0.25
    best_f1 = -1.0
    for conf in np.round(np.arange(0.05, 0.81, 0.05), 2):
        tp = fp = fn = 0
        for record in records:
            if record["split"] != "valid":
                continue
            preds = [pred for pred in record["preds"] if pred["conf"] >= conf]
            true_positives, false_positives, missed = match(preds, record["gt"])
            tp += len(true_positives)
            fp += len(false_positives)
            fn += len(missed)
        precision = tp / (tp + fp) if tp + fp else 0.0
        recall = tp / (tp + fn) if tp + fn else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        print(f"conf={conf:.2f} P={precision:.3f} R={recall:.3f} F1={f1:.3f} tp={tp} fp={fp} fn={fn}")
        if f1 > best_f1 + 1e-6 or (abs(f1 - best_f1) <= 1e-6 and conf > best_conf):
            best_f1 = f1
            best_conf = float(conf)
    print(f"confianza elegida={best_conf:.2f} F1={best_f1:.3f}")
    return best_conf


def main() -> None:
    images_dir_out = OUTPUT / "imagenes"
    images_dir_out.mkdir(parents=True, exist_ok=True)
    model = YOLO(str(WEIGHTS))
    records = []
    for split in SPLITS:
        images_dir = DATASET / split / "images"
        labels_dir = DATASET / split / "labels"
        paths = sorted(path for path in images_dir.iterdir() if path.suffix.lower() in {".jpg", ".jpeg", ".png"})
        results = model.predict(
            source=[str(path) for path in paths],
            imgsz=512,
            conf=0.05,
            iou=0.7,
            batch=4,
            device=0,
            workers=0,
            verbose=False,
            stream=True,
        )
        by_name = {path.name: path for path in paths}
        for result in results:
            image_path = Path(result.path)
            if image_path.name not in by_name:
                image_path = by_name[image_path.name]
            image = cv2.imread(str(image_path))
            height, width = image.shape[:2]
            preds = []
            if result.boxes is not None:
                for box in result.boxes:
                    preds.append(
                        {
                            "box": [float(value) for value in box.xyxy[0].tolist()],
                            "conf": float(box.conf[0]),
                        }
                    )
            records.append(
                {
                    "split": split,
                    "path": image_path,
                    "gt": load_boxes(labels_dir / f"{image_path.stem}.txt", width, height),
                    "preds": preds,
                    "image": image,
                }
            )

    confidence = choose_confidence(records)
    rows = []
    for record in records:
        preds = [pred for pred in record["preds"] if pred["conf"] >= confidence]
        true_positives, false_positives, missed = match(preds, record["gt"])
        record.update(tp=true_positives, fp=false_positives, fn=missed)
        if not false_positives and not missed:
            continue
        source = original_name(record["path"].name)
        safe_name = f"{record['split']}__{record['path'].stem}.jpg"
        title = f"{record['split']} | {source}"
        canvas = draw(record["image"], true_positives, false_positives, missed, title)
        cv2.imwrite(str(images_dir_out / safe_name), canvas, [int(cv2.IMWRITE_JPEG_QUALITY), 92])
        rows.append(
            {
                "split": record["split"],
                "archivo": record["path"].name,
                "recorte_original": source,
                "etiquetas": len(record["gt"]),
                "aciertos": len(true_positives),
                "no_vistas": len(missed),
                "falsos": len(false_positives),
                "confianza_max_falso": max((item["conf"] for item in false_positives), default=0),
                "imagen": f"imagenes/{safe_name}",
            }
        )

    if not rows:
        (OUTPUT / "index.html").write_text(
            "<!DOCTYPE html><html lang='es'><body><p>No hubo no vistas ni falsos positivos.</p></body></html>",
            encoding="utf-8",
        )
        print(f"fotos_con_error=0\nsalida={OUTPUT}")
        return

    rows.sort(key=lambda row: ({"valid": 0, "train": 1, "test": 2}[row["split"]], -row["no_vistas"], -row["falsos"], row["recorte_original"]))
    with (OUTPUT / "resumen.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

    sections = []
    for split, label in (("valid", "Validacion"), ("train", "Entrenamiento"), ("test", "Prueba")):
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

    page = f"""<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<title>Revision estres v1.0.9</title>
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
<h1>estres v1.0.9 — plantas no vistas y falsos positivos</h1>
<p>Modelo best.pt, confianza {confidence:.2f}, coincidencia IoU {MATCH_IOU:.2f}. Naranja: etiqueta que el modelo no vio. Rojo: deteccion sin etiqueta. Verde: acierto.</p>
<p class="legend"><span class="no-vista">No vista</span><span class="falso">Falso positivo</span><span class="acierto">Acierto</span></p>
{''.join(sections)}
</body>
</html>
"""
    (OUTPUT / "index.html").write_text(page, encoding="utf-8")
    print(f"fotos_con_error={len(rows)}")
    print(f"salida={OUTPUT}")


if __name__ == "__main__":
    main()

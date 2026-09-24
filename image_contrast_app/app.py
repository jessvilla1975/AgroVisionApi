"""
Flask application for batch image contrast and preprocessing.
Procesa imágenes con OpenCV: exposición, contraste y pipelines de preprocesamiento
para piedras/malezas en cultivos de caña (CLAHE, bilateral, LAB, Otsu, ExG, etc.).
"""
import os
import uuid
import zipfile
import io
from pathlib import Path

import cv2
import numpy as np
from scipy.stats import boxcox
from flask import Flask, request, jsonify, send_file, send_from_directory, url_for, render_template

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = 500 * 1024 * 1024  # 500 MB for large batches
app.config["UPLOAD_EXTENSIONS"] = {".jpg", ".jpeg", ".png", ".tiff", ".tif"}
app.config["UPLOAD_FOLDER"] = Path(__file__).parent / "uploads"
app.config["PROCESSED_FOLDER"] = Path(__file__).parent / "processed"

app.config["UPLOAD_FOLDER"].mkdir(exist_ok=True)
app.config["PROCESSED_FOLDER"].mkdir(exist_ok=True)


def allowed_file(filename):
    return Path(filename).suffix.lower() in app.config["UPLOAD_EXTENSIONS"]


def apply_exposure(image: np.ndarray, exposure: float) -> np.ndarray:
    """
    Baja o sube exposición: new = image * exposure.
    exposure en [0.5, 1.0]: 1.0 = original, 0.5 = más oscuro (menos exposición).
    """
    exposure = max(0.5, min(1.0, float(exposure)))
    if image.dtype != np.uint8:
        image = np.clip(image, 0, 255).astype(np.uint8)
    img_f = image.astype(np.float64) * exposure
    return np.clip(img_f, 0, 255).astype(np.uint8)


def apply_contrast(image: np.ndarray, contrast: float) -> np.ndarray:
    """
    Ajusta contraste: new = (old - 128) * factor + 128.
    contrast en [-100, 100]: 0 = original, negativo = menos contraste, positivo = más contraste.
    """
    contrast = max(-100, min(100, float(contrast)))
    factor = 1.0 + (contrast / 100.0)
    if image.dtype != np.uint8:
        image = np.clip(image, 0, 255).astype(np.uint8)
    img_f = image.astype(np.float64)
    result = (img_f - 128) * factor + 128
    result = np.clip(result, 0, 255).astype(np.uint8)
    return result


def apply_hsv_adjustments(
    image: np.ndarray,
    saturation_pct: float = 100.0,
    intensity_pct: float = 100.0,
    hue_degrees: float = 0.0,
) -> np.ndarray:
    """
    Ajusta saturación (canal S), intensidad (canal V) y matiz (desplazamiento H).
    saturation_pct e intensity_pct: 100 = sin cambio; hue_degrees: 0 = sin cambio.
    En OpenCV, H ∈ [0, 180) equivale a 0°–360° (cada unidad ≈ 2°).
    """
    if image.ndim != 3:
        return image
    if image.shape[2] == 4:
        bgr = image[:, :, :3]
        a = image[:, :, 3:4]
        out = apply_hsv_adjustments(bgr, saturation_pct, intensity_pct, hue_degrees)
        return np.concatenate([out, a], axis=2)
    if image.shape[2] < 3:
        return image

    sat = max(0.0, min(200.0, float(saturation_pct))) / 100.0
    intensity = max(0.0, min(200.0, float(intensity_pct))) / 100.0
    hue_degrees = max(-180.0, min(180.0, float(hue_degrees)))

    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)
    h = h.astype(np.float32) + (hue_degrees / 2.0)
    h = np.mod(h, 180).astype(np.uint8)
    s = np.clip(s.astype(np.float32) * sat, 0, 255).astype(np.uint8)
    v = np.clip(v.astype(np.float32) * intensity, 0, 255).astype(np.uint8)
    merged = cv2.merge([h, s, v])
    return cv2.cvtColor(merged, cv2.COLOR_HSV2BGR)


# ---------- Preprocesamiento (literatura: piedras/malezas en caña) ----------

def _ensure_bgr(img: np.ndarray) -> np.ndarray:
    """Convierte a BGR 3 canales si viene en escala de grises."""
    if img.ndim == 2:
        return cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    return img


def _ensure_grayscale(img: np.ndarray) -> np.ndarray:
    """Convierte a escala de grises si es BGR."""
    if img.ndim == 3:
        return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    return img


def apply_clahe(image: np.ndarray, clip_limit: float = 2.0, tile_size: int = 8) -> np.ndarray:
    """
    CLAHE (Contrast Limited Adaptive Histogram Equalization).
    Referencia: plagas/hojas — CLAHE + bilateral (PMC Plant Pathology).
    """
    tile_size = max(2, min(16, int(tile_size)))
    clip_limit = max(0.1, min(8.0, float(clip_limit)))
    clahe = cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=(tile_size, tile_size))
    if image.ndim == 3:
        lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        l = clahe.apply(l)
        lab = cv2.merge([l, a, b])
        return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)
    return clahe.apply(image)


def apply_bilateral(image: np.ndarray, d: int = 9, sigma_color: float = 75, sigma_space: float = 75) -> np.ndarray:
    """
    Filtro bilateral: suaviza preservando bordes.
    Pipeline piedras: Bilateral → Normalización [0,1] → LAB L* → Otsu (Frontiers/ScienceDirect).
    """
    d = max(1, min(15, int(d)))
    if d % 2 == 0:
        d += 1
    sigma_color = max(1, min(200, float(sigma_color)))
    sigma_space = max(1, min(200, float(sigma_space)))
    return cv2.bilateralFilter(image, d, sigma_color, sigma_space)


def apply_normalize_01(image: np.ndarray) -> np.ndarray:
    """Normaliza intensidades a [0, 1] y escala de vuelta a [0, 255] uint8."""
    img = image.astype(np.float64)
    if img.ndim == 3:
        for c in range(img.shape[2]):
            min_val, max_val = img[:, :, c].min(), img[:, :, c].max()
            if max_val > min_val:
                img[:, :, c] = (img[:, :, c] - min_val) / (max_val - min_val)
            else:
                img[:, :, c] = 0
    else:
        min_val, max_val = img.min(), img.max()
        if max_val > min_val:
            img = (img - min_val) / (max_val - min_val)
        else:
            img = np.zeros_like(img)
    return (np.clip(img, 0, 1) * 255).astype(np.uint8)


def apply_lab_l(image: np.ndarray) -> np.ndarray:
    """
    Espacio LAB, canal L* (luminancia). Salida en escala de grises.
    Pipeline piedras: útil antes de Otsu para segmentación (Frontiers).
    """
    if image.ndim == 2:
        return image
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    l, _, _ = cv2.split(lab)
    return l


def apply_otsu(image: np.ndarray) -> np.ndarray:
    """
    Umbral binario con método de Otsu. Entrada en escala de grises.
    Malezas: ExG + Otsu (Plant Methods, Codefinity); Piedras: LAB L* + Otsu.
    """
    gray = _ensure_grayscale(image)
    _, binary = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return binary


def apply_exg(image: np.ndarray) -> np.ndarray:
    """
    Índice Excess Green: ExG = 2*G - R - B (canales normalizados [0,1]).
    Referencia: detección de maleza en remolacha/caña (ExG + Otsu, Plant Methods).
    Salida: escala de grises (vegetación clara, suelo oscuro).
    """
    if image.ndim == 2:
        return image
    b, g, r = cv2.split(image)
    r, g, b = r.astype(np.float64), g.astype(np.float64), b.astype(np.float64)
    s = np.clip(r + g + b, 1e-6, None)
    rn, gn, bn = r / s, g / s, b / s
    exg = 2 * gn - rn - bn
    exg = np.clip((exg + 1) / 2 * 255, 0, 255).astype(np.uint8)
    return exg


def apply_exg_otsu(image: np.ndarray) -> np.ndarray:
    """ExG seguido de Otsu: máscara binaria vegetación vs suelo (malezas en caña)."""
    exg = apply_exg(image)
    return apply_otsu(exg)


def apply_hsv_channel(image: np.ndarray, channel: str = "v") -> np.ndarray:
    """
    Convierte a HSV y devuelve un canal como imagen en escala de grises.
    Referencia: malezas — HSV + GLCM + segmentación (Scientific Reports).
    channel: 'h' (hue), 's' (saturation), 'v' (value).
    """
    if image.ndim == 2:
        return image
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)
    if channel == "h":
        return h
    if channel == "s":
        return s
    return v


def apply_butterworth(image: np.ndarray, cutoff: float = 30, order: int = 2) -> np.ndarray:
    """
    Filtro Butterworth low-pass (elimina ruido de alta frecuencia).
    Referencia: clasificación de textura de suelo (PubMed Central).
    Se aplica sobre escala de grises; si es color, se aplica por canal.
    """
    cutoff = max(1, min(200, float(cutoff)))
    order = max(1, min(6, int(order)))
    gray = _ensure_grayscale(image)
    h, w = gray.shape
    cy, cx = h // 2, w // 2
    y = np.fft.fftfreq(h).reshape(-1, 1)
    x = np.fft.fftfreq(w).reshape(1, -1)
    d = np.sqrt(x * x + y * y)
    d = np.fft.fftshift(d)
    d = np.maximum(d, 1e-10)
    # Low-pass: H = 1 / (1 + (D/cutoff)^(2*order)); cutoff en frecuencias normalizadas
    freq_scale = min(h, w) / (2 * np.pi)
    c = cutoff / freq_scale
    H = 1.0 / (1.0 + (d / c) ** (2 * order))
    H = np.fft.fftshift(H)
    f = np.fft.fft2(gray.astype(np.float64))
    f = np.fft.fftshift(f)
    f = f * H
    f = np.fft.ifftshift(f)
    out = np.fft.ifft2(f).real
    out = np.clip(out, 0, 255).astype(np.uint8)
    return out


def apply_boxcox(image: np.ndarray, lam: float = 0.5) -> np.ndarray:
    """
    Transformación Box-Cox para normalizar distribución de intensidades (solo valores > 0).
    Referencia: textura de suelo agrícola (PubMed Central).
    """
    lam = max(-2, min(2, float(lam)))
    gray = _ensure_grayscale(image)
    flat = gray.astype(np.float64).ravel() + 1.0
    transformed, _ = boxcox(flat, lmbda=lam)
    out = transformed.reshape(gray.shape)
    out = (out - out.min()) / (out.max() - out.min() + 1e-10) * 255
    return np.clip(out, 0, 255).astype(np.uint8)


def apply_gamma(image: np.ndarray, gamma: float = 1.0) -> np.ndarray:
    """
    Corrección gamma. Referencia: plagas/dron — Gamma + flip + YOLOv8 (MDPI).
    gamma < 1 aclara sombras; gamma > 1 oscurece.
    """
    gamma = max(0.2, min(3.0, float(gamma)))
    inv_gamma = 1.0 / gamma
    table = np.array([((i / 255.0) ** inv_gamma) * 255 for i in range(256)]).astype(np.uint8)
    return cv2.LUT(image, table)


def apply_morphological(image: np.ndarray, op: str = "open", kernel_size: int = 5) -> np.ndarray:
    """
    Operaciones morfológicas. Referencia: malezas vs hojas de caña (Sujaritha et al., IIETA).
    op: 'open' (elimina ruido pequeño), 'close' (rellena huecos), 'both'.
    """
    kernel_size = max(3, min(21, int(kernel_size)))
    if kernel_size % 2 == 0:
        kernel_size += 1
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel_size, kernel_size))
    gray = _ensure_grayscale(image)
    if op == "open":
        return cv2.morphologyEx(gray, cv2.MORPH_OPEN, kernel)
    if op == "close":
        return cv2.morphologyEx(gray, cv2.MORPH_CLOSE, kernel)
    if op == "both":
        gray = cv2.morphologyEx(gray, cv2.MORPH_OPEN, kernel)
        return cv2.morphologyEx(gray, cv2.MORPH_CLOSE, kernel)
    return gray


def apply_brightness_delta(image: np.ndarray, delta: float = 0) -> np.ndarray:
    """
    Ajuste de brillo (simula variaciones de luz en campo).
    Referencia: piedras en cultivos — brillo aleatorio (Frontiers).
    delta en [-100, 100]: suma a cada píxel.
    """
    delta = max(-100, min(100, float(delta)))
    img = image.astype(np.int32) + int(delta)
    return np.clip(img, 0, 255).astype(np.uint8)


def process_image(
    img: np.ndarray,
    exposure: float,
    contrast: float,
    pipeline: str,
    steps: dict,
    saturation_pct: float = 100.0,
    intensity_pct: float = 100.0,
    hue_degrees: float = 0.0,
) -> np.ndarray:
    """
    Aplica exposición, contraste, ajustes HSV básicos y opcionalmente un pipeline.
    pipeline: 'none' | 'piedras' | 'malezas' | 'custom'
    steps: dict con claves por técnica y valores de parámetros.
    """
    if img.ndim == 3 and img.shape[2] == 4:
        b, g, r, a = cv2.split(img)
        rgb = cv2.merge([b, g, r])
        rgb = apply_exposure(rgb, exposure)
        rgb = apply_contrast(rgb, contrast)
        rgb = apply_hsv_adjustments(rgb, saturation_pct, intensity_pct, hue_degrees)
        rgb = _apply_pipeline(rgb, pipeline, steps)
        return cv2.merge([rgb, a])
    img = apply_exposure(img, exposure)
    img = apply_contrast(img, contrast)
    img = apply_hsv_adjustments(img, saturation_pct, intensity_pct, hue_degrees)
    return _apply_pipeline(img, pipeline, steps)


def _apply_pipeline(img: np.ndarray, pipeline: str, steps: dict) -> np.ndarray:
    """Aplica el pipeline elegido (piedras, malezas o pasos personalizados)."""
    def get(key, default=None):
        return steps.get(key) if isinstance(steps, dict) else default

    if pipeline == "piedras":
        # Bilateral → Normalización [0,1] → (opcional LAB L*)
        img = apply_bilateral(img, d=9, sigma_color=75, sigma_space=75)
        img = apply_normalize_01(img)
        if get("lab_l_after_piedras", True):
            img = apply_lab_l(img)
            if get("otsu_after_lab", False):
                img = apply_otsu(img)
            img = _ensure_bgr(img)
        return img

    if pipeline == "malezas":
        # Normalizar → ExG → Otsu (máscara binaria vegetación/suelo)
        img = apply_normalize_01(img)
        img = apply_exg_otsu(img)
        return _ensure_bgr(img)

    if pipeline != "custom":
        return img

    # Orden recomendado: bilateral → normalize → CLAHE → gamma → brightness → LAB/ExG/HSV → Otsu → morph
    if get("bilateral", {}).get("enabled"):
        cfg = get("bilateral", {})
        img = apply_bilateral(img, d=cfg.get("d", 9), sigma_color=cfg.get("sigma_color", 75), sigma_space=cfg.get("sigma_space", 75))
    if get("normalize_01"):
        img = apply_normalize_01(img)
    if get("clahe", {}).get("enabled"):
        cfg = get("clahe", {})
        img = apply_clahe(img, clip_limit=cfg.get("clip_limit", 2.0), tile_size=cfg.get("tile_size", 8))
    if get("gamma", {}).get("enabled"):
        g = get("gamma", {}).get("value", 1.0)
        img = apply_gamma(img, gamma=g)
    if get("brightness_delta") is not None and get("brightness_delta") != 0:
        img = apply_brightness_delta(img, delta=get("brightness_delta"))
    if get("butterworth", {}).get("enabled"):
        cfg = get("butterworth", {})
        img = apply_butterworth(img, cutoff=cfg.get("cutoff", 30), order=cfg.get("order", 2))
        img = _ensure_bgr(img)
    if get("boxcox", {}).get("enabled"):
        cfg = get("boxcox", {})
        img = apply_boxcox(img, lam=cfg.get("lam", 0.5))
        img = _ensure_bgr(img)
    # Espacios / índices (salen en gris)
    if get("lab_l"):
        img = apply_lab_l(img)
    elif get("exg"):
        img = apply_exg_otsu(img) if get("exg_otsu") else apply_exg(img)
        img = _ensure_bgr(img)
    elif get("hsv_channel"):
        ch = get("hsv_channel")
        if ch in ("h", "s", "v"):
            img = apply_hsv_channel(img, channel=ch)
            img = _ensure_bgr(img)
    if get("otsu") and img.ndim == 3:
        img = apply_otsu(img)
        img = _ensure_bgr(img)
    if get("morphological", {}).get("enabled"):
        cfg = get("morphological", {})
        img = apply_morphological(img, op=cfg.get("op", "open"), kernel_size=cfg.get("kernel_size", 5))
        img = _ensure_bgr(img)
    return img


def process_and_save(
    input_path: Path,
    output_path: Path,
    exposure: float,
    contrast: float,
    pipeline: str = "none",
    steps: dict | None = None,
    saturation_pct: float = 100.0,
    intensity_pct: float = 100.0,
    hue_degrees: float = 0.0,
) -> tuple[bool, str]:
    """Carga imagen, aplica ajustes básicos y pipeline de preprocesamiento, guarda."""
    try:
        img = cv2.imread(str(input_path), cv2.IMREAD_UNCHANGED)
        if img is None:
            return False, "No se pudo leer la imagen"

        img = process_image(
            img,
            exposure,
            contrast,
            pipeline or "none",
            steps or {},
            saturation_pct=saturation_pct,
            intensity_pct=intensity_pct,
            hue_degrees=hue_degrees,
        )

        ext = output_path.suffix.lower()
        if ext in (".jpg", ".jpeg"):
            # JPEG quality 100, no chroma subsampling for best quality
            cv2.imwrite(
                str(output_path),
                img,
                [cv2.IMWRITE_JPEG_QUALITY, 100],
            )
        elif ext == ".png":
            cv2.imwrite(
                str(output_path),
                img,
                [cv2.IMWRITE_PNG_COMPRESSION, 0],
            )
        else:
            # TIFF
            cv2.imwrite(str(output_path), img)

        return True, ""
    except Exception as e:
        return False, str(e)


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/upload", methods=["POST"])
def upload():
    if "files[]" not in request.files and "files" not in request.files:
        return jsonify({"error": "No se enviaron archivos"}), 400

    files = request.files.getlist("files[]") or request.files.getlist("files")
    uploaded = []

    for f in files:
        if not f or not f.filename:
            continue
        if not allowed_file(f.filename):
            continue
        ext = Path(f.filename).suffix.lower()
        unique_id = str(uuid.uuid4())
        safe_name = f"{unique_id}{ext}"
        path = app.config["UPLOAD_FOLDER"] / safe_name
        f.save(path)
        uploaded.append({
            "id": unique_id,
            "name": f.filename,
            "url": url_for("serve_upload", filename=safe_name),
        })

    return jsonify({"files": uploaded})


@app.route("/uploads/<path:filename>")
def serve_upload(filename):
    return send_from_directory(app.config["UPLOAD_FOLDER"], filename)


@app.route("/process", methods=["POST"])
def process():
    data = request.get_json()
    if not data or "ids" not in data:
        return jsonify({"error": "Faltan ids"}), 400

    exposure = float(data.get("exposure", 1.0))
    contrast = float(data.get("contrast", 0))
    saturation_pct = float(data.get("saturation", 100))
    intensity_pct = float(data.get("intensity", 100))
    hue_degrees = float(data.get("hue", 0))
    pipeline = (data.get("pipeline") or "none").strip().lower()
    if pipeline not in ("none", "piedras", "malezas", "custom"):
        pipeline = "none"
    steps = data.get("steps")
    if not isinstance(steps, dict):
        steps = {}

    ids = data["ids"]
    if not ids:
        return jsonify({"error": "No hay imágenes para procesar"}), 400

    upload_dir = app.config["UPLOAD_FOLDER"]
    processed_dir = app.config["PROCESSED_FOLDER"]
    results = []

    for item in ids:
        file_id = item if isinstance(item, str) else item.get("id")
        orig_name = item.get("name", "") if isinstance(item, dict) else ""
        # Find uploaded file by id (filename is {uuid}.ext)
        found = None
        for p in upload_dir.iterdir():
            if p.stem == file_id:
                found = p
                break
        if not found or not found.is_file():
            results.append({"id": file_id, "error": "Archivo no encontrado"})
            continue

        ext = found.suffix
        out_path = processed_dir / f"{file_id}{ext}"

        ok, err = process_and_save(
            found,
            out_path,
            exposure,
            contrast,
            pipeline,
            steps,
            saturation_pct=saturation_pct,
            intensity_pct=intensity_pct,
            hue_degrees=hue_degrees,
        )
        if not ok:
            results.append({"id": file_id, "error": err})
            continue

        results.append({
            "id": file_id,
            "name": orig_name or f"{file_id}{ext}",
            "filename": out_path.name,
            "url": url_for("serve_processed", filename=out_path.name),
        })

    return jsonify({"processed": results})


@app.route("/processed/<path:filename>")
def serve_processed(filename):
    resp = send_from_directory(app.config["PROCESSED_FOLDER"], filename)
    resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate, max-age=0"
    resp.headers["Pragma"] = "no-cache"
    return resp


@app.route("/download/<path:filename>")
def download(filename):
    return send_from_directory(
        app.config["PROCESSED_FOLDER"],
        filename,
        as_attachment=True,
        download_name=filename,
    )


@app.route("/download_zip", methods=["POST"])
def download_zip():
    data = request.get_json()
    if not data or "ids" not in data:
        return jsonify({"error": "Faltan ids"}), 400

    processed_dir = app.config["PROCESSED_FOLDER"]
    names = data.get("names") or {}  # id -> display name

    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for file_id in data["ids"]:
            for path in processed_dir.iterdir():
                if path.stem == file_id and path.is_file():
                    arcname = names.get(file_id, path.name)
                    zf.write(path, arcname)
                    break

    buffer.seek(0)
    return send_file(
        buffer,
        mimetype="application/zip",
        as_attachment=True,
        download_name="processed_images.zip",
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)

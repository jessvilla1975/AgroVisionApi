"""
Standalone image preprocessing script for polygon tiles.
Called from Node.js server via child_process.spawn.
Usage: python preprocess.py --input <dir> --output <dir> --config <json>
Outputs JSON progress lines to stdout.
"""
import sys
import os
import json
import argparse

try:
    import cv2
    import numpy as np
except ImportError as exc:
    print(json.dumps({
        "type": "fatal",
        "error": f"Dependencia Python faltante: {exc}. Instala requirements.txt.",
    }, ensure_ascii=False), flush=True)
    sys.exit(1)

try:
    from scipy.stats import boxcox as scipy_boxcox
    HAS_SCIPY = True
except ImportError:
    HAS_SCIPY = False


# --------------- Processing functions ---------------

def apply_exposure(image, exposure):
    exposure = max(0.5, min(1.0, float(exposure)))
    img_f = image.astype(np.float64) * exposure
    return np.clip(img_f, 0, 255).astype(np.uint8)


def apply_contrast(image, contrast):
    contrast = max(-100, min(100, float(contrast)))
    factor = 1.0 + (contrast / 100.0)
    img_f = image.astype(np.float64)
    result = (img_f - 128) * factor + 128
    return np.clip(result, 0, 255).astype(np.uint8)


def apply_hsv_adjustments(image, saturation_pct=100.0, intensity_pct=100.0, hue_degrees=0.0):
    if image.ndim != 3 or image.shape[2] < 3:
        return image
    if image.shape[2] == 4:
        bgr = image[:, :, :3]
        a = image[:, :, 3:4]
        out = apply_hsv_adjustments(bgr, saturation_pct, intensity_pct, hue_degrees)
        return np.concatenate([out, a], axis=2)

    sat = max(0.0, min(200.0, float(saturation_pct))) / 100.0
    intensity = max(0.0, min(200.0, float(intensity_pct))) / 100.0
    hue_degrees = max(-180.0, min(180.0, float(hue_degrees)))

    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)
    h = np.mod(h.astype(np.float32) + (hue_degrees / 2.0), 180).astype(np.uint8)
    s = np.clip(s.astype(np.float32) * sat, 0, 255).astype(np.uint8)
    v = np.clip(v.astype(np.float32) * intensity, 0, 255).astype(np.uint8)
    return cv2.cvtColor(cv2.merge([h, s, v]), cv2.COLOR_HSV2BGR)


def _ensure_bgr(img):
    if img.ndim == 2:
        return cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
    return img


def _ensure_grayscale(img):
    if img.ndim == 3:
        return cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    return img


def apply_clahe(image, clip_limit=2.0, tile_size=8):
    tile_size = max(2, min(16, int(tile_size)))
    clip_limit = max(0.1, min(8.0, float(clip_limit)))
    clahe = cv2.createCLAHE(clipLimit=clip_limit, tileGridSize=(tile_size, tile_size))
    if image.ndim == 3:
        lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
        l, a, b = cv2.split(lab)
        l = clahe.apply(l)
        return cv2.cvtColor(cv2.merge([l, a, b]), cv2.COLOR_LAB2BGR)
    return clahe.apply(image)


def apply_bilateral(image, d=9, sigma_color=75, sigma_space=75):
    d = max(1, min(15, int(d)))
    if d % 2 == 0:
        d += 1
    sigma_color = max(1, min(200, float(sigma_color)))
    sigma_space = max(1, min(200, float(sigma_space)))
    return cv2.bilateralFilter(image, d, sigma_color, sigma_space)


def apply_normalize_01(image):
    img = image.astype(np.float64)
    if img.ndim == 3:
        for c in range(img.shape[2]):
            mn, mx = img[:, :, c].min(), img[:, :, c].max()
            if mx > mn:
                img[:, :, c] = (img[:, :, c] - mn) / (mx - mn)
            else:
                img[:, :, c] = 0
    else:
        mn, mx = img.min(), img.max()
        if mx > mn:
            img = (img - mn) / (mx - mn)
        else:
            img = np.zeros_like(img)
    return (np.clip(img, 0, 1) * 255).astype(np.uint8)


def apply_lab_l(image):
    if image.ndim == 2:
        return image
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    l, _, _ = cv2.split(lab)
    return l


def apply_otsu(image):
    gray = _ensure_grayscale(image)
    _, binary = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    return binary


def apply_exg(image):
    if image.ndim == 2:
        return image
    b, g, r = cv2.split(image)
    r, g, b = r.astype(np.float64), g.astype(np.float64), b.astype(np.float64)
    s = np.clip(r + g + b, 1e-6, None)
    rn, gn, bn = r / s, g / s, b / s
    exg = 2 * gn - rn - bn
    return np.clip((exg + 1) / 2 * 255, 0, 255).astype(np.uint8)


def apply_exg_otsu(image):
    return apply_otsu(apply_exg(image))


def _exg_float(image):
    bgr = _ensure_bgr(image)[:, :, :3]
    blue, green, red = cv2.split(bgr)
    red = red.astype(np.float32)
    green = green.astype(np.float32)
    blue = blue.astype(np.float32)
    total = np.clip(red + green + blue, 1e-6, None)
    return (2 * (green / total)) - (red / total) - (blue / total)


def apply_exg_color(image):
    """ExG en color: verde sano, amarillo intermedio, rosado con poco verde."""
    bgr = _ensure_bgr(image)[:, :, :3]
    level = np.clip((_exg_float(bgr) + 0.15) / 1.15, 0, 1)
    pink = np.array([176, 90, 214], np.float32)
    yellow = np.array([40, 190, 235], np.float32)
    green = np.array([42, 150, 48], np.float32)
    midpoint = 0.42
    level_3d = level[..., None]
    low = np.clip(level_3d / midpoint, 0, 1)
    high = np.clip((level_3d - midpoint) / (1 - midpoint), 0, 1)
    color = np.where(
        level_3d < midpoint,
        (pink * (1 - low)) + (yellow * low),
        (yellow * (1 - high)) + (green * high),
    )
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
    scale = 0.72 + (0.55 * gray)
    return np.clip(color * scale[..., None], 0, 255).astype(np.uint8)


def apply_exg_yellow(image):
    """ExG c: realza la hoja seca. El verde sano queda oscuro, de fondo."""
    bgr = _ensure_bgr(image)[:, :, :3]
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    hue = hsv[:, :, 0].astype(np.float32)
    saturation = hsv[:, :, 1].astype(np.float32)
    value = hsv[:, :, 2].astype(np.float32)
    exg = _exg_float(bgr)
    # La hoja seca queda naranja o amarilla y con poco ExG. El verde sano no entra.
    yellow_hue = np.clip(1 - (np.maximum(8 - hue, hue - 32) / 10), 0, 1)
    not_green = np.clip((0.45 - exg) / 0.25, 0, 1)
    bright_leaf = np.clip((value - 85) / 90, 0, 1)
    vivid = np.clip((saturation - 30) / 60, 0, 1)
    score = yellow_hue * not_green * bright_leaf * vivid
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32)
    texture = 0.55 + (0.45 * (gray / 255.0))
    background = np.array([42, 48, 38], np.float32) * texture[..., None]
    highlight = np.array([20, 215, 255], np.float32) * (0.75 + (0.4 * (value / 255.0)))[..., None]
    strength = score[..., None]
    color = (background * (1 - strength)) + (highlight * strength)
    return np.clip(color, 0, 255).astype(np.uint8)


def apply_gli(image):
    """Green Leaf Index = (2G - R - B) / (2G + R + B), mapeado a 0-255.

    Indice de verdor RGB usado en la deteccion de gaps de despoblacion en cana
    (Green Leaf Index). Valores positivos (claros) = vegetacion; negativos
    (oscuros) = suelo expuesto o vegetacion sin vida.
    """
    if image.ndim == 2:
        return image
    b, g, r = cv2.split(image[:, :, :3])
    r, g, b = r.astype(np.float64), g.astype(np.float64), b.astype(np.float64)
    denom = np.clip(2 * g + r + b, 1e-6, None)
    gli = (2 * g - r - b) / denom
    return np.clip((gli + 1) / 2 * 255, 0, 255).astype(np.uint8)


def apply_gli_otsu(image):
    return apply_otsu(apply_gli(image))


def apply_hsv_channel(image, channel="v"):
    if image.ndim == 2:
        return image
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    h, s, v = cv2.split(hsv)
    return {"h": h, "s": s, "v": v}.get(channel, v)


def apply_butterworth(image, cutoff=30, order=2):
    cutoff = max(1, min(200, float(cutoff)))
    order = max(1, min(6, int(order)))
    gray = _ensure_grayscale(image)
    h, w = gray.shape
    y = np.fft.fftfreq(h).reshape(-1, 1)
    x = np.fft.fftfreq(w).reshape(1, -1)
    d = np.sqrt(x * x + y * y)
    d = np.fft.fftshift(d)
    d = np.maximum(d, 1e-10)
    freq_scale = min(h, w) / (2 * np.pi)
    c = cutoff / freq_scale
    H = 1.0 / (1.0 + (d / c) ** (2 * order))
    H = np.fft.fftshift(H)
    f = np.fft.fftshift(np.fft.fft2(gray.astype(np.float64)))
    f = f * H
    out = np.fft.ifft2(np.fft.ifftshift(f)).real
    return np.clip(out, 0, 255).astype(np.uint8)


def apply_boxcox(image, lam=0.5):
    if not HAS_SCIPY:
        return image
    lam = max(-2, min(2, float(lam)))
    gray = _ensure_grayscale(image)
    flat = gray.astype(np.float64).ravel() + 1.0
    transformed, _ = scipy_boxcox(flat, lmbda=lam)
    out = transformed.reshape(gray.shape)
    out = (out - out.min()) / (out.max() - out.min() + 1e-10) * 255
    return np.clip(out, 0, 255).astype(np.uint8)


def apply_gamma(image, gamma=1.0):
    gamma = max(0.2, min(3.0, float(gamma)))
    inv_gamma = 1.0 / gamma
    table = np.array([((i / 255.0) ** inv_gamma) * 255 for i in range(256)]).astype(np.uint8)
    return cv2.LUT(image, table)


def apply_morphological(image, op="open", kernel_size=5):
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


def apply_brightness_delta(image, delta=0):
    delta = max(-100, min(100, float(delta)))
    img = image.astype(np.int32) + int(delta)
    return np.clip(img, 0, 255).astype(np.uint8)


def _nodata_mask(bgr):
    """Recorte gris del mosaico: no es suelo ni cultivo."""
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    return (hsv[:, :, 1] < 18) & (gray > 145) & (gray < 235)


def _rotation_matrix(shape, angle):
    height, width = shape
    center = (width / 2.0, height / 2.0)
    matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
    cosine, sine = abs(matrix[0, 0]), abs(matrix[0, 1])
    bound_w = int(round(height * sine + width * cosine))
    bound_h = int(round(height * cosine + width * sine))
    matrix[0, 2] += bound_w / 2.0 - center[0]
    matrix[1, 2] += bound_h / 2.0 - center[1]
    return matrix, bound_w, bound_h


def _row_angle(green):
    small = cv2.resize(green, (160, 160), interpolation=cv2.INTER_AREA)
    best_angle, best_var = 0.0, -1.0
    for angle in range(0, 180, 2):
        matrix = cv2.getRotationMatrix2D((80, 80), float(angle), 1.0)
        rotated = cv2.warpAffine(small, matrix, (160, 160), flags=cv2.INTER_LINEAR, borderValue=0)
        variance = float(rotated[24:136, 24:136].mean(axis=1).var())
        if variance > best_var:
            best_angle, best_var = float(angle), variance
    return best_angle, best_var


def quitar_surcos_mask(image):
    """Máscara del suelo que corre entre hileras.

    La hilera se arma con el verde y se cierra a lo largo del surco, así la
    hoja seca que está en la caña no se confunde con el suelo.
    """
    bgr = _ensure_bgr(image)[:, :, :3]
    height, width = bgr.shape[:2]
    exg = _exg_float(bgr)
    green = np.clip((exg - 0.015) / 0.22, 0, 1).astype(np.float32)
    hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)
    hue = hsv[:, :, 0].astype(np.float32)
    sat = hsv[:, :, 1].astype(np.float32)
    val = hsv[:, :, 2].astype(np.float32)
    yellow = ((hue >= 8) & (hue <= 42) & (sat >= 45) & (val >= 70)).astype(np.float32)
    empty = _nodata_mask(bgr)
    green[empty] = 0

    angle, variance = _row_angle(green)
    matrix, bound_w, bound_h = _rotation_matrix(green.shape, angle)
    rotated = cv2.warpAffine(green, matrix, (bound_w, bound_h), flags=cv2.INTER_LINEAR, borderValue=0)
    cover = cv2.warpAffine((~empty).astype(np.float32), matrix, (bound_w, bound_h), flags=cv2.INTER_LINEAR, borderValue=0)
    along = max(41, (min(bound_w, bound_h) // 6) | 1)
    band = cv2.GaussianBlur(cv2.blur(rotated, (along, 1)), (1, 5), 0)
    profile = (band * cover).sum(axis=1) / np.clip(cover.sum(axis=1), 1.0, None)
    profile = cv2.GaussianBlur(profile.reshape(-1, 1), (1, 11), 0).ravel()
    valid = cover.sum(axis=1) > (bound_w * 0.25)
    if int(valid.sum()) < 10 or variance < 0.0004:
        return np.zeros((height, width), np.uint8)

    hi = float(np.percentile(profile[valid], 72))
    lo = float(np.percentile(profile[valid], 28))
    if hi - lo < 0.035:
        return np.zeros((height, width), np.uint8)

    crop_rows = profile >= (lo + 0.42 * (hi - lo))
    crop = np.repeat(crop_rows[:, None], bound_w, axis=1).astype(np.uint8) * 255
    span = min(height, width)
    dilate_h = max(7, (span // 45) | 1)
    crop = cv2.dilate(crop, cv2.getStructuringElement(cv2.MORPH_RECT, (1, dilate_h)))
    crop[cover < 0.45] = 0
    inverse = cv2.invertAffineTransform(matrix)
    crop_back = cv2.warpAffine(crop, inverse, (width, height), flags=cv2.INTER_NEAREST, borderValue=0)

    near_h = max(11, (span // 30) | 1)
    near = cv2.dilate(crop_back, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (1, near_h)))
    on_row = (near > 0)
    protect = ((green > 0.28) | (yellow > 0.5)) & on_row
    furrow = (crop_back == 0) & (~empty) & (~protect)
    furrow = cv2.morphologyEx(
        furrow.astype(np.uint8) * 255,
        cv2.MORPH_OPEN,
        cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (3, 3)),
    )
    return furrow


def _pintar_surcos(image, mask):
    if mask is None or not np.any(mask):
        return _ensure_bgr(image)
    out = _ensure_bgr(image).copy()
    out[mask > 0] = 0
    return out


# --------------- Pipeline orchestration ---------------

def _apply_pipeline(img, pipeline, steps):
    def get(key, default=None):
        return steps.get(key, default) if isinstance(steps, dict) else default

    if pipeline == "piedras":
        # Solo los ajustes básicos (exposición, contraste, saturación, intensidad, matiz).
        return _ensure_bgr(img)

    if pipeline == "malezas":
        return _ensure_bgr(img)

    if pipeline == "estres":
        surcos = quitar_surcos_mask(img) if get("quitar_surcos") else None
        view = get("exg_view") or "a"
        if view == "none":
            out = _ensure_bgr(img)
        elif view == "b":
            out = apply_exg_color(img)
        elif view == "c":
            out = apply_exg_yellow(img)
        else:
            out = _ensure_bgr(apply_exg(img))
        return _pintar_surcos(out, surcos)

    if pipeline == "despoblacion":
        # Indice GLI (Green Leaf Index) + Otsu, igual que la metodologia validada
        # de deteccion de gaps en cana: separa vegetacion (blanco) de suelo (negro)
        # usando la dominancia del verde, mejor que el gris y robusto a iluminacion.
        img = apply_gli_otsu(img)
        img = _ensure_bgr(img)
        # Cierre morfologico para rellenar pequenos huecos dentro del dosel.
        img = apply_morphological(img, op="close", kernel_size=3)
        return _ensure_bgr(img)

    if pipeline != "custom":
        return img

    if get("bilateral", {}).get("enabled"):
        cfg = get("bilateral", {})
        img = apply_bilateral(img, d=cfg.get("d", 9), sigma_color=cfg.get("sigma_color", 75), sigma_space=cfg.get("sigma_space", 75))
    if get("normalize_01"):
        img = apply_normalize_01(img)
    if get("clahe", {}).get("enabled"):
        cfg = get("clahe", {})
        img = apply_clahe(img, clip_limit=cfg.get("clip_limit", 2.0), tile_size=cfg.get("tile_size", 8))
    if get("gamma", {}).get("enabled"):
        img = apply_gamma(img, gamma=get("gamma", {}).get("value", 1.0))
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


def process_image(img, config):
    exposure = float(config.get("exposure", 1.0))
    contrast = float(config.get("contrast", 0))
    saturation = float(config.get("saturation", 100))
    intensity = float(config.get("intensity", 100))
    hue = float(config.get("hue", 0))
    pipeline = config.get("pipeline", "none")
    steps = config.get("steps", {})

    if img.ndim == 3 and img.shape[2] == 4:
        b, g, r, a = cv2.split(img)
        rgb = cv2.merge([b, g, r])
        rgb = apply_exposure(rgb, exposure)
        rgb = apply_contrast(rgb, contrast)
        rgb = apply_hsv_adjustments(rgb, saturation, intensity, hue)
        rgb = _apply_pipeline(rgb, pipeline, steps)
        return cv2.merge([_ensure_bgr(rgb), a])

    img = apply_exposure(img, exposure)
    img = apply_contrast(img, contrast)
    img = apply_hsv_adjustments(img, saturation, intensity, hue)
    img = _apply_pipeline(img, pipeline, steps)
    return _ensure_bgr(img)


def emit(obj):
    print(json.dumps(obj, ensure_ascii=False), flush=True)


def write_image(path, image, output_format="jpeg"):
    fmt = (output_format or "jpeg").lower()
    if fmt == "jpeg":
        params = [
            cv2.IMWRITE_JPEG_QUALITY, 100,
            cv2.IMWRITE_JPEG_OPTIMIZE, 1,
        ]
        if hasattr(cv2, "IMWRITE_JPEG_SAMPLING_FACTOR") and hasattr(cv2, "IMWRITE_JPEG_SAMPLING_FACTOR_444"):
            params.extend([
                cv2.IMWRITE_JPEG_SAMPLING_FACTOR,
                cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444,
            ])
        cv2.imwrite(path, image, params)
    else:
        cv2.imwrite(path, image, [cv2.IMWRITE_PNG_COMPRESSION, 1])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True)
    parser.add_argument("--output", required=True)
    parser.add_argument("--config", required=True)
    args = parser.parse_args()

    with open(args.config, "r", encoding="utf-8") as f:
        config = json.load(f)

    output_format = config.get("outputFormat", "jpeg")
    out_ext = "jpg" if output_format == "jpeg" else "png"

    os.makedirs(args.output, exist_ok=True)

    files = sorted(
        [f for f in os.listdir(args.input) if f.lower().endswith((".jpg", ".jpeg", ".png", ".tif", ".tiff"))]
    )
    total = len(files)
    emit({
        "type": "started",
        "total": total,
        "message": f"Encontradas {total} imágenes para preprocesar",
    })

    if total == 0:
        emit({"type": "complete", "count": 0, "errors": 0})
        return

    errors = 0
    for i, fname in enumerate(files):
        input_path = os.path.join(args.input, fname)
        out_name = os.path.splitext(fname)[0] + f".{out_ext}"
        output_path = os.path.join(args.output, out_name)

        emit({
            "type": "progress",
            "current": i + 1,
            "total": total,
            "filename": fname,
            "phase": "processing",
        })

        try:
            img = cv2.imread(input_path, cv2.IMREAD_UNCHANGED)
            if img is None:
                raise ValueError("No se pudo leer la imagen")

            result = process_image(img, config)
            write_image(output_path, result, output_format)

            size_mb = os.path.getsize(output_path) / (1024 * 1024)
            emit({
                "type": "progress",
                "current": i + 1,
                "total": total,
                "filename": out_name,
                "sizeMB": round(size_mb, 2),
                "phase": "written",
            })
        except Exception as e:
            errors += 1
            emit({"type": "error_file", "filename": fname, "error": str(e)})

    emit({"type": "complete", "count": total - errors, "errors": errors})


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        emit({"type": "fatal", "error": f"{type(exc).__name__}: {exc}"})
        sys.exit(1)

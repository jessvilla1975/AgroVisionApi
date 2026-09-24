"""
Despoblacion (crop gap) detection via computer vision (no trained model).

Pipeline:
1. Accumulate a FINE coverage grid (vegetation vs valid pixels) in a single pass
   over the preprocessed binary tiles, using the color tiles to mask the white
   background outside the orthomosaic.
2. Estimate the grid cell size automatically (autocorrelation of the fine
   vegetation-fraction grid) unless a manual cell size is given.
3. Aggregate the fine grid into square analysis cells and compute vegetation
   coverage per cell.
4. Classify each cell into 3 severity levels by comparing its coverage with the
   local median of nearby cells (adapts to row crops and avoids global false alarms).
5. Write despoblacion.json, overlay.png (colored cells) and outline.png (bordes sin relleno).

Pixel size (meters/pixel) is read from the GeoTIFF ModelPixelScaleTag (33550),
same logic used by orthophoto_bounds.py.
"""
import argparse
import json
import re
from pathlib import Path

import cv2
import numpy as np


TILE_RE = re.compile(r"tile_r(\d+)_c(\d+)", re.IGNORECASE)

# Level colors in BGR (OpenCV) for the overlay.
LEVEL_COLORS_BGR = {
    1: (80, 175, 76),    # verde
    2: (40, 190, 250),   # amarillo / ambar
    3: (60, 60, 230),    # rojo
}
# Borde de cuadricula en el mapa coloreado (gris oscuro, no negro).
GRID_BORDER_BGR = (72, 72, 72)
# Transparencia del relleno de celdas y de los bordes sobre el ortomosaico.
OVERLAY_FILL_ALPHA = 0.45
GRID_BORDER_ALPHA = 0.40
OUTLINE_BORDER_ALPHA = 0.70

# Fine base cell for the first-pass accumulation (meters).
BASE_CELL_M = 0.10
# Plausible crop row-spacing range for the auto estimator (meters).
MIN_SPACING_M = 0.25
MAX_SPACING_M = 3.0
# Default grid cell when row spacing cannot be estimated (meters).
DEFAULT_GRID_CELL_M = 1.0
# Smoothing window = SMOOTH_FACTOR x row-spacing, to average the row/aisle
# pattern so normal aisles are not flagged as depopulation.
SMOOTH_FACTOR = 6
# Display grid must span several row periods for stable classification.
MIN_GRID_SPACINGS = 2
# Classify each cell against its local neighborhood (not the global plot average).
LOCAL_MEDIAN_K = 5
# Severity thresholds relative to the local healthy reference of nearby cells.
GREEN_LOCAL_RATIO = 0.75   # >= -> sano
YELLOW_LOCAL_RATIO = 0.55  # >= -> moderada ; < -> severa (despoblado)


def emit(obj):
    print(json.dumps(obj, ensure_ascii=False), flush=True)


def draw_cell_borders(
    image_bgr: np.ndarray,
    lvl: np.ndarray,
    analyzed: np.ndarray,
    grid_px: int,
    source_w: int,
    source_h: int,
    *,
    levels: tuple[int, ...] | None = None,
    color: tuple[int, int, int] | None = None,
    thickness: int = 1,
    in_place: bool = False,
) -> np.ndarray:
    """Dibuja bordes de celdas analizadas sobre una imagen preview."""
    out = image_bgr if in_place else image_bgr.copy()
    ph, pw = out.shape[:2]
    sx = pw / float(source_w)
    sy = ph / float(source_h)
    line_th = max(1, int(round(thickness * max(sx, sy))))

    for r in range(lvl.shape[0]):
        for c in range(lvl.shape[1]):
            if not analyzed[r, c]:
                continue
            level = int(lvl[r, c])
            if levels is not None and level not in levels:
                continue
            border_color = color if color is not None else LEVEL_COLORS_BGR[level]
            x0_s = c * grid_px
            y0_s = r * grid_px
            x1_s = min(source_w, x0_s + grid_px)
            y1_s = min(source_h, y0_s + grid_px)
            x0 = int(round(x0_s * sx))
            y0 = int(round(y0_s * sy))
            x1 = max(x0 + 1, int(round(x1_s * sx)) - 1)
            y1 = max(y0 + 1, int(round(y1_s * sy)) - 1)
            cv2.rectangle(out, (x0, y0), (x1, y1), border_color, line_th, lineType=cv2.LINE_AA)
    return out


def apply_cell_borders(
    image_bgr: np.ndarray,
    lvl: np.ndarray,
    analyzed: np.ndarray,
    grid_px: int,
    source_w: int,
    source_h: int,
    *,
    levels: tuple[int, ...] | None = None,
    color: tuple[int, int, int] | None = None,
    thickness: int = 1,
    alpha: float = 1.0,
) -> np.ndarray:
    """Dibuja bordes de celdas; si alpha < 1, los mezcla con la imagen base."""
    base = image_bgr
    if alpha >= 0.999:
        return draw_cell_borders(
            base, lvl, analyzed, grid_px, source_w, source_h,
            levels=levels, color=color, thickness=thickness, in_place=False,
        )

    bordered = draw_cell_borders(
        base, lvl, analyzed, grid_px, source_w, source_h,
        levels=levels, color=color, thickness=thickness, in_place=False,
    )
    mask = np.any(bordered != base, axis=2)
    if not np.any(mask):
        return base

    blend = cv2.addWeighted(bordered, alpha, base, 1.0 - alpha, 0)
    out = base.copy()
    out[mask] = blend[mask]
    return out


def build_comparison_outline(
    preview_bgr: np.ndarray,
    lvl: np.ndarray,
    analyzed: np.ndarray,
    grid_px: int,
    source_w: int,
    source_h: int,
) -> np.ndarray:
    """
    Ortomosaico con la misma cuadricula del mapa superior: gris en todas las
    celdas analizadas y bordes amarillo/rojo en moderada y severa (sin relleno).
    """
    out = preview_bgr.copy()
    out = apply_cell_borders(
        out, lvl, analyzed, grid_px, source_w, source_h,
        color=GRID_BORDER_BGR, thickness=1, alpha=GRID_BORDER_ALPHA,
    )
    out = apply_cell_borders(
        out, lvl, analyzed, grid_px, source_w, source_h,
        levels=(2,), color=LEVEL_COLORS_BGR[2], thickness=2, alpha=OUTLINE_BORDER_ALPHA,
    )
    out = apply_cell_borders(
        out, lvl, analyzed, grid_px, source_w, source_h,
        levels=(3,), color=LEVEL_COLORS_BGR[3], thickness=2, alpha=min(1.0, OUTLINE_BORDER_ALPHA + 0.15),
    )
    return out


def write_outline_preview(
    preview_bgr: np.ndarray,
    lvl: np.ndarray,
    analyzed: np.ndarray,
    grid_px: int,
    source_w: int,
    source_h: int,
    outline_levels: tuple[int, ...] = (2, 3),
    thickness: int = 2,
) -> np.ndarray:
    """Dibuja solo bordes de celdas sobre el ortomosaico (sin relleno interior)."""
    return draw_cell_borders(
        preview_bgr, lvl, analyzed, grid_px, source_w, source_h,
        levels=outline_levels, thickness=thickness,
    )


def parse_tile_position(name: str):
    m = TILE_RE.search(name)
    if not m:
        return None
    return int(m.group(1)), int(m.group(2))


def read_meters_per_pixel(geotiff_path: Path):
    """Read ground sample distance (meters/pixel) from ModelPixelScaleTag."""
    try:
        import tifffile
    except ImportError as exc:
        raise RuntimeError(f"tifffile no disponible: {exc}")

    if not Path(geotiff_path).exists():
        raise RuntimeError(f"GeoTIFF no encontrado: {geotiff_path}")

    with tifffile.TiffFile(str(geotiff_path)) as tif:
        page = tif.pages[0]
        scale = page.tags.get(33550)  # ModelPixelScaleTag
        if scale is None:
            raise RuntimeError("GeoTIFF sin ModelPixelScaleTag (33550)")
        vals = scale.value
        if vals is None or len(vals) < 2:
            raise RuntimeError("ModelPixelScaleTag invalido")
        sx = abs(float(vals[0]))
        sy = abs(float(vals[1]))
        mppx = (sx + sy) / 2.0 if sy > 0 else sx
        if mppx <= 0:
            raise RuntimeError("Escala de pixel no positiva en GeoTIFF")
        return mppx


def estimate_period_1d(sig, min_lag, max_lag):
    """First strong autocorrelation peak (period) of a 1D signal, in lag units."""
    sig = np.asarray(sig, dtype=np.float64)
    sig = sig - sig.mean()
    n = len(sig)
    lo = max(2, int(min_lag))
    hi = min(n - 1, int(max_lag))
    if n < 8 or hi <= lo:
        return None, 0.0
    ac = np.correlate(sig, sig, mode="full")[n - 1:]
    if ac[0] <= 0:
        return None, 0.0
    ac = ac / ac[0]
    best_lag, best_val = None, -1.0
    for i in range(lo, hi):
        if ac[i] > ac[i - 1] and ac[i] >= ac[i + 1] and ac[i] > best_val:
            best_val = ac[i]
            best_lag = i
    if best_lag is None or best_val < 0.15:
        return None, 0.0
    return best_lag, float(best_val)


def estimate_row_spacing_px(veg_frac, base_px, mppx):
    """Estimate crop row spacing (in source pixels) from the fine veg grid."""
    base_m = base_px * mppx
    min_lag = MIN_SPACING_M / base_m
    max_lag = MAX_SPACING_M / base_m

    col_sig = veg_frac.mean(axis=0)  # variation across X (vertical rows)
    row_sig = veg_frac.mean(axis=1)  # variation across Y (horizontal rows)

    lag_x, val_x = estimate_period_1d(col_sig, min_lag, max_lag)
    lag_y, val_y = estimate_period_1d(row_sig, min_lag, max_lag)

    candidates = []
    if lag_x:
        candidates.append((val_x, lag_x))
    if lag_y:
        candidates.append((val_y, lag_y))
    if not candidates:
        return None
    candidates.sort(reverse=True)  # strongest peak wins
    best_lag = candidates[0][1]
    return best_lag * base_px


def aggregate_field_mean(field, r_factor):
    """Block-average a fine-resolution scalar field into coarser grid cells."""
    pad_r = (r_factor - field.shape[0] % r_factor) % r_factor
    pad_c = (r_factor - field.shape[1] % r_factor) % r_factor
    padded = np.pad(field, ((0, pad_r), (0, pad_c)), constant_values=0.0)
    pr, pc = padded.shape
    return padded.reshape(pr // r_factor, r_factor, pc // r_factor, r_factor).mean(axis=(1, 3))


def local_median_filter(field, k):
    """Odd-sized median filter that works on float coverage grids."""
    if k < 3 or k % 2 == 0:
        raise ValueError("local_median_filter requires an odd kernel size >= 3")
    scaled = np.clip(field * 10000.0, 0, 65535).astype(np.uint16)
    return cv2.medianBlur(scaled, k).astype(np.float32) / 10000.0


def estimate_spacing_px_from_grid(veg_count, valid_count, base_px, mppx):
    """Estimate crop row spacing from the accumulated fine vegetation grid."""
    with np.errstate(divide="ignore", invalid="ignore"):
        veg_frac = np.where(valid_count > 0, veg_count / np.maximum(valid_count, 1), np.nan)
    mean_frac = np.nanmean(veg_frac) if np.isfinite(np.nanmean(veg_frac)) else 0.0
    veg_frac_filled = np.where(np.isfinite(veg_frac), veg_frac, mean_frac)
    spacing_px = estimate_row_spacing_px(veg_frac_filled, base_px, mppx)
    if spacing_px and spacing_px > 0:
        return int(round(spacing_px))
    return max(base_px, int(round(DEFAULT_GRID_CELL_M / mppx / MIN_GRID_SPACINGS)))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", required=True, help="Mascara binaria preprocesada (vegetacion)")
    parser.add_argument("--originals", required=True, help="Tiles de color originales (poligonos/)")
    parser.add_argument("--manifest", required=True, help="manifest.json de poligonos")
    parser.add_argument("--geotiff", required=True, help="GeoTIFF georreferenciado (metros/pixel)")
    parser.add_argument("--preview", required=True, help="Preview del ortomosaico (png)")
    parser.add_argument("--overlay-out", required=True, help="Salida overlay.png anotado")
    parser.add_argument(
        "--outline-out",
        default=None,
        help="Salida outline.png (ortomosaico con bordes de celdas despoblada)",
    )
    parser.add_argument("--output", required=True, help="Directorio de salida")
    parser.add_argument("--cell-size-m", type=float, default=1.0, help="Tamano de celda manual (metros)")
    parser.add_argument("--auto-cell", action="store_true",
                        help="Estimar el tamano de celda a partir del espaciado de hileras")
    parser.add_argument("--veg-threshold", type=float, default=20.0,
                        help="%% minimo de vegetacion para NO considerar despoblada la celda")
    parser.add_argument("--min-valid-ratio", type=float, default=0.5,
                        help="Fraccion minima de pixeles validos para analizar una celda")
    parser.add_argument("--invert-mask", action="store_true",
                        help="Invertir: usar pixeles claros como vegetacion")
    args = parser.parse_args()

    input_dir = Path(args.input)
    originals_dir = Path(args.originals)
    output_dir = Path(args.output)
    output_dir.mkdir(parents=True, exist_ok=True)

    with open(args.manifest, "r", encoding="utf-8") as f:
        manifest = json.load(f)
    tile_size = int(manifest.get("tileSize", 1024))
    source_w = int(manifest.get("sourceWidth", 1))
    source_h = int(manifest.get("sourceHeight", 1))

    emit({"type": "log", "message": f"[Despoblacion] Leyendo escala de pixel de {Path(args.geotiff).name}..."})
    mppx = read_meters_per_pixel(Path(args.geotiff))
    emit({"type": "log", "message": f"[Despoblacion] Escala: {mppx:.4f} m/pixel"})

    min_valid_ratio = max(0.0, min(1.0, float(args.min_valid_ratio)))

    # --- Pass 1: accumulate fine coverage grid ---
    base_px = max(2, int(round(BASE_CELL_M / mppx)))
    base_cols = int(np.ceil(source_w / base_px))
    base_rows = int(np.ceil(source_h / base_px))
    n_base = base_rows * base_cols

    veg_count = np.zeros(n_base, dtype=np.int64)
    valid_count = np.zeros(n_base, dtype=np.int64)

    files = sorted([p for p in input_dir.iterdir()
                    if p.suffix.lower() in (".jpg", ".jpeg", ".png")])
    total = len(files)
    if total == 0:
        emit({"type": "complete", "count": 0, "regions": 0, "levels": {"1": 0, "2": 0, "3": 0}})
        return

    for i, img_path in enumerate(files, start=1):
        pos = parse_tile_position(img_path.name)
        if not pos:
            emit({"type": "skip_file", "filename": img_path.name, "reason": "nombre_no_valido"})
            continue
        row, col = pos
        tile_x = (col - 1) * tile_size
        tile_y = (row - 1) * tile_size

        mask = cv2.imread(str(img_path), cv2.IMREAD_GRAYSCALE)
        if mask is None:
            emit({"type": "skip_file", "filename": img_path.name, "reason": "lectura"})
            continue
        h, w = mask.shape[:2]

        # ExG+Otsu deja la vegetacion en BLANCO; el suelo en negro.
        veg = (mask < 128) if args.invert_mask else (mask >= 128)

        orig_path = originals_dir / img_path.name
        if orig_path.exists():
            color = cv2.imread(str(orig_path), cv2.IMREAD_COLOR)
            if color is not None and color.shape[:2] == (h, w):
                valid = ~np.all(color >= 250, axis=2)
            else:
                valid = np.ones((h, w), dtype=bool)
        else:
            valid = np.ones((h, w), dtype=bool)

        ys = np.arange(h) + tile_y
        xs = np.arange(w) + tile_x
        row_in = (ys >= 0) & (ys < source_h)
        col_in = (xs >= 0) & (xs < source_w)
        in_bounds = row_in[:, None] & col_in[None, :]

        gr = np.clip(ys // base_px, 0, base_rows - 1).astype(np.int64)
        gc = np.clip(xs // base_px, 0, base_cols - 1).astype(np.int64)
        cell_id = (gr[:, None] * base_cols + gc[None, :])

        ids = cell_id.ravel()
        valid_flat = (valid & in_bounds).ravel()
        np.add.at(valid_count, ids[valid_flat], 1)
        veg_valid_flat = (veg & valid & in_bounds).ravel()
        np.add.at(veg_count, ids[veg_valid_flat], 1)

        emit({"type": "progress", "current": i, "total": total, "filename": img_path.name})

    veg_count = veg_count.reshape(base_rows, base_cols)
    valid_count = valid_count.reshape(base_rows, base_cols)

    spacing_px = estimate_spacing_px_from_grid(veg_count, valid_count, base_px, mppx)
    spacing_m = spacing_px * mppx
    emit({"type": "log", "message": (
        f"[Despoblacion] Espaciado de hileras estimado: {spacing_m:.2f} m ({spacing_px}px)"
    )})

    # --- Determine display grid cell size ---
    if args.auto_cell:
        cell_px = max(base_px, spacing_px * MIN_GRID_SPACINGS)
        source_label = "automatico"
    else:
        cell_size_m = max(BASE_CELL_M, float(args.cell_size_m))
        cell_px = max(base_px, int(round(cell_size_m / mppx)))
        source_label = "manual"

    cell_size_m = cell_px * mppx
    emit({"type": "log", "message": (
        f"[Despoblacion] Cuadricula de visualizacion ({source_label}): "
        f"{cell_size_m:.2f} m ({cell_px}px por celda)"
    )})

    # --- Smoothed coverage at fine scale (averages row/aisle pattern) ---
    win = max(3, int(round(SMOOTH_FACTOR * spacing_px / base_px)))
    if win % 2 == 0:
        win += 1
    win_m = win * base_px * mppx
    emit({"type": "log", "message": (
        f"[Despoblacion] Suavizado de cobertura ~{win_m:.2f} m "
        f"(promedia hileras y pasillos antes de clasificar)"
    )})

    veg_f = veg_count.astype(np.float32)
    val_f = valid_count.astype(np.float32)
    veg_s = cv2.boxFilter(veg_f, -1, (win, win), normalize=False)
    val_s = cv2.boxFilter(val_f, -1, (win, win), normalize=False)

    full_valid = (base_px * base_px) * (win * win)
    analyzed_fine = val_s >= (min_valid_ratio * full_valid)
    with np.errstate(divide="ignore", invalid="ignore"):
        coverage_fine = np.where(val_s > 0, veg_s / np.maximum(val_s, 1.0), 0.0)

    # --- Aggregate smoothed coverage into display grid cells ---
    r_factor = max(1, int(round(cell_px / base_px)))
    grid_px = r_factor * base_px
    coverage = aggregate_field_mean(coverage_fine, r_factor)
    analyzed_frac = aggregate_field_mean(analyzed_fine.astype(np.float32), r_factor)
    analyzed = analyzed_frac >= min_valid_ratio

    cov_valid = coverage[analyzed]
    if cov_valid.size == 0:
        emit({"type": "complete", "count": total, "regions": 0,
              "levels": {"1": 0, "2": 0, "3": 0}, "area_total_m2": 0})
        return

    # Baseline global solo como respaldo en bordes; la severidad se calcula
    # comparando cada celda con la mediana local (zona sana vecina).
    baseline = max(float(np.percentile(cov_valid, 90)), 1e-3)
    coverage_fill = np.where(analyzed, coverage, 0.0).astype(np.float32)
    local_ref = local_median_filter(coverage_fill, LOCAL_MEDIAN_K)
    local_ref = np.maximum(local_ref, baseline * 0.5)
    ratio = np.clip(coverage / np.maximum(local_ref, 1e-3), 0.0, 1.5)

    emit({"type": "log", "message": (
        f"[Despoblacion] Referencia local (mediana {LOCAL_MEDIAN_K}x{LOCAL_MEDIAN_K}) | "
        f"cobertura base global {baseline * 100:.0f}%"
    )})

    # nivel 1 sano(verde), 2 moderada(amarillo), 3 severa/despoblado(rojo)
    lvl = np.zeros_like(coverage, dtype=np.uint8)
    lvl[analyzed & (ratio >= GREEN_LOCAL_RATIO)] = 1
    lvl[analyzed & (ratio >= YELLOW_LOCAL_RATIO) & (ratio < GREEN_LOCAL_RATIO)] = 2
    lvl[analyzed & (ratio < YELLOW_LOCAL_RATIO)] = 3

    # Suppress isolated misclassified cells (salt-and-pepper from diagonal rows).
    if np.any(analyzed):
        lvl_masked = np.where(analyzed, lvl, 0).astype(np.uint8)
        lvl_med = cv2.medianBlur(lvl_masked, 3)
        lvl = np.where(analyzed, lvl_med, 0).astype(np.uint8)

    cell_area_m2 = (grid_px * mppx) ** 2
    levels_count = {
        1: int(np.sum(lvl == 1)),
        2: int(np.sum(lvl == 2)),
        3: int(np.sum(lvl == 3)),
    }
    areas_m2 = {k_: round(levels_count[k_] * cell_area_m2, 3) for k_ in (1, 2, 3)}
    despoblada_area = round(areas_m2[2] + areas_m2[3], 3)
    analyzed_area = round(sum(levels_count.values()) * cell_area_m2, 3)
    despoblada_pct = round(100.0 * despoblada_area / analyzed_area, 2) if analyzed_area > 0 else 0.0

    emit({"type": "log", "message": (
        f"[Despoblacion] Cobertura base (sano) {baseline * 100:.0f}% | "
        f"despoblada {despoblada_pct:.1f}% del area analizada"
    )})

    # --- Cuadricula discreta sobre el preview (sin heatmap continuo) ---
    preview = cv2.imread(args.preview, cv2.IMREAD_COLOR)
    if preview is None:
        raise RuntimeError(f"No se pudo leer preview: {args.preview}")
    ph, pw = preview.shape[:2]

    lvl_display = np.where(analyzed, lvl, 0).astype(np.uint8)
    lvl_up = cv2.resize(lvl_display, (pw, ph), interpolation=cv2.INTER_NEAREST)
    analyzed_up = lvl_up > 0

    heat = np.zeros_like(preview)
    for level, color in LEVEL_COLORS_BGR.items():
        heat[lvl_up == level] = color

    alpha = OVERLAY_FILL_ALPHA
    blended = cv2.addWeighted(heat, alpha, preview, 1 - alpha, 0)
    out = np.where(analyzed_up[:, :, None], blended, preview)
    out = apply_cell_borders(
        out, lvl, analyzed, grid_px, source_w, source_h,
        color=GRID_BORDER_BGR, thickness=1, alpha=GRID_BORDER_ALPHA,
    )
    cv2.imwrite(args.overlay_out, out)

    outline_path = Path(args.outline_out or Path(args.overlay_out).parent / "outline.png")
    outline = build_comparison_outline(
        preview, lvl, analyzed, grid_px, source_w, source_h,
    )
    cv2.imwrite(str(outline_path), outline)

    summary = {
        "meters_per_pixel": round(mppx, 6),
        "auto_cell": bool(args.auto_cell),
        "grid_cell_m": round(cell_size_m, 4),
        "row_spacing_m": round(spacing_m, 4),
        "smooth_window_m": round(win_m, 4),
        "baseline_coverage": round(baseline, 4),
        "green_ratio": GREEN_LOCAL_RATIO,
        "yellow_ratio": YELLOW_LOCAL_RATIO,
        "local_median_k": LOCAL_MEDIAN_K,
        "min_valid_ratio": round(min_valid_ratio, 4),
        "invert_mask": bool(args.invert_mask),
        "source_width": source_w,
        "source_height": source_h,
        "levels": {str(k_): v for k_, v in levels_count.items()},
        "areas_m2": {
            "1": areas_m2[1],
            "2": areas_m2[2],
            "3": areas_m2[3],
            "despoblada": despoblada_area,
            "analizada": analyzed_area,
        },
        "despoblada_pct": despoblada_pct,
        "overlay_file": str(args.overlay_out),
        "outline_file": str(outline_path),
    }
    with open(output_dir / "despoblacion.json", "w", encoding="utf-8") as f:
        json.dump(summary, f, ensure_ascii=False, indent=2)

    emit({
        "type": "complete",
        "count": total,
        "levels": {str(k_): v for k_, v in levels_count.items()},
        "despoblada_pct": despoblada_pct,
        "area_total_m2": despoblada_area,
    })


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:  # noqa: BLE001
        emit({"type": "error", "message": str(exc)})
        raise

import json
import sys
from pathlib import Path


def fail(message):
    print(json.dumps({"error": message}))
    raise SystemExit(1)


def bounds_with_rasterio(tif_path):
    import rasterio
    from rasterio.warp import transform_bounds

    with rasterio.open(tif_path) as src:
        if src.crs is None:
            raise RuntimeError("El GeoTIFF no tiene sistema de coordenadas (CRS)")
        west, south, east, north = transform_bounds(
            src.crs, "EPSG:4326", *src.bounds, densify_pts=21
        )
    return [[float(south), float(west)], [float(north), float(east)]]


def parse_geo_keys(raw):
    if raw is None:
        return {}
    vals = [int(v) for v in raw]
    if len(vals) < 4:
        return {}
    key_count = vals[3]
    keys = {}
    idx = 4
    for _ in range(key_count):
        if idx + 3 >= len(vals):
            break
        key_id = vals[idx]
        value_offset = vals[idx + 3]
        keys[key_id] = value_offset
        idx += 4
    return keys


def bounds_with_tifffile(tif_path):
    import tifffile
    from pyproj import Transformer

    with tifffile.TiffFile(tif_path) as tif:
        page = tif.pages[0]
        tags = page.tags
        width = int(page.imagewidth)
        height = int(page.imagelength)
        tie = tags.get(33922)
        scale = tags.get(33550)
        geo_keys_raw = tags.get(34735)
        if tie is None or scale is None or geo_keys_raw is None:
            raise RuntimeError("Faltan etiquetas de georreferenciación en el GeoTIFF")

        tie_vals = tie.value
        scale_vals = scale.value
        geo_keys = parse_geo_keys(geo_keys_raw.value)
        if len(tie_vals) < 6 or len(scale_vals) < 2:
            raise RuntimeError("Etiquetas de georreferenciación inválidas")

        min_x = float(tie_vals[3])
        max_y = float(tie_vals[4])
        sx = float(scale_vals[0])
        sy = float(scale_vals[1])
        max_x = min_x + sx * width
        min_y = max_y - sy * height
        epsg = geo_keys.get(3072) or geo_keys.get(2048)
        if not epsg:
            raise RuntimeError("No se encontró el código EPSG en el GeoTIFF")

        transformer = Transformer.from_crs(f"EPSG:{int(epsg)}", "EPSG:4326", always_xy=True)
        lons, lats = [], []
        for x, y in ((min_x, min_y), (max_x, min_y), (max_x, max_y), (min_x, max_y)):
            lon, lat = transformer.transform(x, y)
            lons.append(float(lon))
            lats.append(float(lat))
        return [[min(lats), min(lons)], [max(lats), max(lons)]]


def read_bounds(tif_path):
    import_errors = []
    last_error = None
    for reader in (bounds_with_rasterio, bounds_with_tifffile):
        try:
            return reader(tif_path)
        except ImportError as exc:
            import_errors.append(str(exc))
        except Exception as exc:
            last_error = exc
            if any(token in str(exc) for token in ('CRS', 'EPSG', 'georreferen')):
                raise
    if last_error:
        raise last_error
    fail(
        'Faltan dependencias Python para leer el GeoTIFF (tifffile/pyproj o rasterio). '
        'Instala con: pip install -r requirements.txt'
    )


def main():
    if len(sys.argv) < 2:
        fail("Ruta de GeoTIFF requerida")

    tif_path = Path(sys.argv[1])
    if not tif_path.exists():
        fail("GeoTIFF no encontrado")

    try:
        bounds = read_bounds(tif_path)
    except SystemExit:
        raise
    except Exception as exc:
        fail(str(exc) or "No se pudieron leer las coordenadas del ortomosaico")

    print(json.dumps({"bounds": bounds}))


if __name__ == "__main__":
    try:
        main()
    except SystemExit:
        raise
    except Exception as exc:
        fail(str(exc) or "No se pudieron leer las coordenadas del ortomosaico")

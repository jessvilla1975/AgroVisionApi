import json
import sys
from pathlib import Path

import tifffile
from pyproj import Transformer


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
        _tiff_tag_location = vals[idx + 1]
        _count = vals[idx + 2]
        value_offset = vals[idx + 3]
        keys[key_id] = value_offset
        idx += 4
    return keys


def main():
    if len(sys.argv) < 2:
        raise RuntimeError("GeoTIFF path required")

    tif_path = Path(sys.argv[1])
    if not tif_path.exists():
        raise RuntimeError("GeoTIFF not found")

    with tifffile.TiffFile(tif_path) as tif:
        page = tif.pages[0]
        tags = page.tags

        width = int(page.imagewidth)
        height = int(page.imagelength)

        tie = tags.get(33922)  # ModelTiepointTag
        scale = tags.get(33550)  # ModelPixelScaleTag
        geo_keys_raw = tags.get(34735)  # GeoKeyDirectoryTag

        if tie is None or scale is None or geo_keys_raw is None:
            raise RuntimeError("Missing georeferencing tags in GeoTIFF")

        tie_vals = tie.value
        scale_vals = scale.value
        geo_keys = parse_geo_keys(geo_keys_raw.value)

        if len(tie_vals) < 6 or len(scale_vals) < 2:
            raise RuntimeError("Invalid georeferencing tags")

        min_x = float(tie_vals[3])
        max_y = float(tie_vals[4])
        sx = float(scale_vals[0])
        sy = float(scale_vals[1])
        max_x = min_x + sx * width
        min_y = max_y - sy * height

        epsg = geo_keys.get(3072) or geo_keys.get(2048)
        if not epsg:
            raise RuntimeError("EPSG code not found in GeoTIFF keys")

        src_crs = f"EPSG:{int(epsg)}"
        transformer = Transformer.from_crs(src_crs, "EPSG:4326", always_xy=True)

        corners = [
            (min_x, min_y),
            (max_x, min_y),
            (max_x, max_y),
            (min_x, max_y),
        ]

        lons = []
        lats = []
        for x, y in corners:
            lon, lat = transformer.transform(x, y)
            lons.append(float(lon))
            lats.append(float(lat))

        bounds = [[min(lats), min(lons)], [max(lats), max(lons)]]
        print(json.dumps({"bounds": bounds}))


if __name__ == "__main__":
    try:
        main()
    except Exception as exc:
        print(json.dumps({"error": str(exc)}))
        sys.exit(1)

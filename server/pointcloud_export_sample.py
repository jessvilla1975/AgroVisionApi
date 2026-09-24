"""
Exporta una muestra de la nube de puntos a binario para el visor web.
Formato (little-endian):
  uint32: número de puntos N
  N * 3 * float32: posiciones x,y,z
  N * 3 * float32: color rgb en [0,1] según elevación
"""
import struct
import sys

import numpy as np
from plyfile import PlyData

try:
    from matplotlib import colormaps as mpl_colormaps
    _viridis = mpl_colormaps["viridis"]
except Exception:
    from matplotlib import cm as mpl_cm
    _viridis = mpl_cm.get_cmap("viridis")

try:
    import laspy
except Exception:
    laspy = None


def sample_indices(n, max_points):
    if n <= max_points:
        return np.arange(n, dtype=np.int64)
    rng = np.random.default_rng(42)
    return rng.choice(n, size=max_points, replace=False).astype(np.int64)


def read_ply(path, max_points):
    ply = PlyData.read(path)
    verts = ply["vertex"]
    x = np.asarray(verts["x"], dtype=np.float64)
    y = np.asarray(verts["y"], dtype=np.float64)
    z = np.asarray(verts["z"], dtype=np.float64)
    n = x.size
    if n > max_points:
        idx = sample_indices(n, max_points)
        x, y, z = x[idx], y[idx], z[idx]
    return x.astype(np.float32), y.astype(np.float32), z.astype(np.float32)


def read_las(path, max_points):
    if laspy is None:
        raise RuntimeError("laspy no está instalado")
    las = laspy.read(path)
    n = int(las.header.point_count)
    if n == 0:
        return np.array([], np.float32), np.array([], np.float32), np.array([], np.float32)
    idx = sample_indices(n, min(max_points, n))
    idx.sort()
    sub = las[idx]
    x = np.asarray(sub.x, dtype=np.float32)
    y = np.asarray(sub.y, dtype=np.float32)
    z = np.asarray(sub.z, dtype=np.float32)
    return x, y, z


def load_cloud(path, max_points):
    ext = path.lower().split(".")[-1]
    if ext == "ply":
        return read_ply(path, max_points)
    if ext in ("las", "laz"):
        return read_las(path, max_points)
    raise RuntimeError(f"Formato no soportado: .{ext}")


def elevation_colors(z):
    z = np.asarray(z, dtype=np.float64)
    lo, hi = float(np.min(z)), float(np.max(z))
    if hi - lo < 1e-6:
        t = np.zeros_like(z, dtype=np.float64)
    else:
        t = (z - lo) / (hi - lo)
    rgba = _viridis(np.clip(t, 0, 1))
    return rgba[:, :3].astype(np.float32)


def main():
    if len(sys.argv) < 4:
        raise RuntimeError("Uso: pointcloud_export_sample.py <nube> <salida.bin> <max_puntos>")

    cloud_path = sys.argv[1]
    out_path = sys.argv[2]
    max_points = int(sys.argv[3])

    x, y, z = load_cloud(cloud_path, max_points)
    n = int(x.size)
    if n == 0:
        raise RuntimeError("Nube vacía")

    pos = np.column_stack((x, y, z)).astype(np.float32).ravel()
    col = elevation_colors(z).ravel()
    z_min = float(np.min(z))
    z_max = float(np.max(z))

    with open(out_path, "wb") as f:
        f.write(struct.pack("<I", n))
        f.write(pos.tobytes())
        f.write(col.tobytes())
        f.write(struct.pack("<dd", z_min, z_max))


if __name__ == "__main__":
    main()

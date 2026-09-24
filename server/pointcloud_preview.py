"""Genera una imagen de vista previa de la nube de puntos (sin metadatos de rutas)."""
import os
import sys

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
from plyfile import PlyData

try:
    import laspy
except Exception:
    laspy = None


def sample_indices(n, max_points):
    if n <= max_points:
        return np.arange(n, dtype=np.int64)
    rng = np.random.default_rng(42)
    return rng.choice(n, size=max_points, replace=False).astype(np.int64)


def read_ply(path, max_points=400_000):
    ply = PlyData.read(path)
    verts = ply["vertex"]
    x = np.asarray(verts["x"], dtype=np.float64)
    y = np.asarray(verts["y"], dtype=np.float64)
    z = np.asarray(verts["z"], dtype=np.float64)
    n = x.size
    if n > max_points:
        idx = sample_indices(n, max_points)
        x, y, z = x[idx], y[idx], z[idx]
    return x, y, z


def read_las(path, max_points=400_000):
    if laspy is None:
        raise RuntimeError("laspy no está instalado para leer LAS/LAZ")
    las = laspy.read(path)
    n = int(las.header.point_count)
    if n == 0:
        return np.array([]), np.array([]), np.array([])
    idx = sample_indices(n, min(max_points, n))
    idx.sort()
    sub = las[idx]
    x = np.asarray(sub.x, dtype=np.float64)
    y = np.asarray(sub.y, dtype=np.float64)
    z = np.asarray(sub.z, dtype=np.float64)
    return x, y, z


def load_cloud(path):
    ext = os.path.splitext(path)[1].lower()
    if ext == ".ply":
        return read_ply(path)
    if ext in (".las", ".laz"):
        return read_las(path)
    raise RuntimeError(f"Formato no soportado: {ext}")


def normalize(arr):
    mn = np.nanmin(arr)
    mx = np.nanmax(arr)
    if mx - mn < 1e-9:
        return np.zeros_like(arr)
    return (arr - mn) / (mx - mn)


def main():
    if len(sys.argv) < 3:
        raise RuntimeError("Uso: pointcloud_preview.py <input_cloud> <output_png>")

    cloud_path = sys.argv[1]
    out_path = sys.argv[2]

    x, y, z = load_cloud(cloud_path)
    if x.size == 0:
        raise RuntimeError("La nube de puntos está vacía")

    # Planta: muchos puntos, bien legible. 3D: menos puntos para no saturar.
    n_plan = min(280_000, x.size)
    idx_plan = sample_indices(x.size, n_plan)
    xp, yp, zp = x[idx_plan], y[idx_plan], z[idx_plan]
    cp = normalize(zp)

    n_3d = min(55_000, x.size)
    idx_3d = sample_indices(x.size, n_3d)
    x3, y3, z3 = x[idx_3d], y[idx_3d], z[idx_3d]
    c3 = normalize(z3)

    fig = plt.figure(figsize=(14, 6.2), dpi=140, facecolor="#111111")

    ax0 = fig.add_subplot(1, 2, 1)
    ax0.set_facecolor("#111111")
    ax0.scatter(
        xp,
        yp,
        c=cp,
        cmap="viridis",
        s=0.35,
        alpha=0.92,
        linewidths=0,
        rasterized=True,
    )
    ax0.set_aspect("equal", adjustable="box")
    ax0.set_title("Planta (XY), color por elevación", color="#e0e0e0", fontsize=11, pad=8)
    ax0.tick_params(colors="#888888", labelsize=8)
    ax0.set_xlabel("X", color="#888888", fontsize=9)
    ax0.set_ylabel("Y", color="#888888", fontsize=9)
    ax0.grid(True, alpha=0.15, color="#444444")

    ax1 = fig.add_subplot(1, 2, 2, projection="3d")
    ax1.set_facecolor("#111111")
    ax1.scatter(
        x3,
        y3,
        z3,
        c=c3,
        cmap="viridis",
        s=0.35,
        alpha=0.9,
        linewidths=0,
        depthshade=True,
    )
    ax1.view_init(elev=22, azim=-60)
    ax1.set_title("Perspectiva 3D (muestra)", color="#e0e0e0", fontsize=11, pad=10)
    ax1.set_axis_off()
    ax1.grid(False)
    ax1.xaxis.pane.fill = False
    ax1.yaxis.pane.fill = False
    ax1.zaxis.pane.fill = False

    fig.subplots_adjust(left=0.05, right=0.98, top=0.92, bottom=0.08, wspace=0.22)
    fig.savefig(
        out_path,
        facecolor=fig.get_facecolor(),
        bbox_inches="tight",
        pad_inches=0.12,
        metadata={"Software": "AgroVision", "Description": "Vista previa de nube de puntos"},
    )
    plt.close(fig)


if __name__ == "__main__":
    main()

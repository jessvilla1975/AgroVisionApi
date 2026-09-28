"""Copia un dataset YOLO y fusiona todas sus clases en una sola.

Sirve para corregir datasets donde el mismo objeto fue etiquetado con nombres
distintos. El dataset original nunca se modifica.
"""

from __future__ import annotations

import argparse
import json
import shutil
from datetime import datetime
from pathlib import Path

import yaml


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Fusiona clases de un dataset YOLO.")
    parser.add_argument("source", help="Carpeta que contiene data.yaml")
    parser.add_argument("destination", help="Nueva carpeta para el dataset corregido")
    parser.add_argument("--name", default="weeds", help="Nombre de la clase resultante")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    source = Path(args.source).resolve()
    destination = Path(args.destination).resolve()
    data_yaml = source / "data.yaml"
    if not data_yaml.is_file():
        raise FileNotFoundError(f"No se encontró {data_yaml}")
    if destination.exists():
        raise FileExistsError(f"El destino ya existe: {destination}")

    shutil.copytree(source, destination)
    changed_instances = 0
    total_instances = 0
    label_files = 0
    for split in ("train", "valid", "test"):
        labels_dir = destination / split / "labels"
        if not labels_dir.is_dir():
            continue
        for label_path in labels_dir.glob("*.txt"):
            output = []
            for line in label_path.read_text(encoding="utf-8").splitlines():
                parts = line.split()
                if not parts:
                    continue
                total_instances += 1
                if parts[0] != "0":
                    changed_instances += 1
                parts[0] = "0"
                output.append(" ".join(parts))
            label_path.write_text(
                "\n".join(output) + ("\n" if output else ""),
                encoding="utf-8",
            )
            label_files += 1

    config = yaml.safe_load((destination / "data.yaml").read_text(encoding="utf-8"))
    config["nc"] = 1
    config["names"] = [args.name]
    (destination / "data.yaml").write_text(
        yaml.safe_dump(config, sort_keys=False, allow_unicode=True),
        encoding="utf-8",
    )
    manifest = {
        "created_at": datetime.now().isoformat(timespec="seconds"),
        "source": str(source),
        "class_name": args.name,
        "label_files": label_files,
        "instances": total_instances,
        "remapped_instances": changed_instances,
    }
    (destination / "class-merge.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(json.dumps(manifest, indent=2, ensure_ascii=False))


if __name__ == "__main__":
    main()

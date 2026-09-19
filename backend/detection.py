import re
from pathlib import Path
from typing import Dict, List, Mapping, Optional, Sequence, Tuple
from uuid import uuid4

import cv2
from fastapi import HTTPException, UploadFile, status
from ultralytics import YOLO

from .schemas import BBox, DetectionItem, DetectionTargetInfo, Point, PredictResponse


ROOT = Path(__file__).resolve().parents[1]
MODEL_RUNS: Dict[str, Dict[str, Path]] = {
    "stones": {
        "detection": ROOT / "models" / "stones" / "runs",
    },
    "weeds": {
        "detection": ROOT / "models" / "weeds" / "runs",
        "segmentation": ROOT / "models" / "weeds" / "segmentation" / "runs",
    },
}
# Cada tipo de deteccion resuelve a uno o varios modelos
TARGETS: Dict[str, Tuple[str, ...]] = {
    "stones": ("stones",),
    "weeds": ("weeds",),
    "combined": ("stones", "weeds"),
}
TARGET_LABELS: Dict[str, str] = {
    "stones": "Piedras",
    "weeds": "Malezas",
    "combined": "Piedras + Malezas",
}
ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".png"}

UPLOADS_DIR = ROOT / "data" / "uploads"
OUTPUTS_DIR = ROOT / "data" / "outputs"

UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)

_models: Dict[Tuple[str, str, str], YOLO] = {}


def _version_sort_key(version: str) -> Tuple[int, int, str]:
    match = re.search(r"_v(\d+)$", version)
    return (1, int(match.group(1)), version) if match else (0, 0, version)


def discover_versions(kind: str, task: str) -> Dict[str, Path]:
    runs_dir = MODEL_RUNS.get(kind, {}).get(task)
    if runs_dir is None or not runs_dir.exists():
        return {}
    paths = {
        run_dir.name: run_dir / "weights" / "best.pt"
        for run_dir in runs_dir.iterdir()
        if run_dir.is_dir() and (run_dir / "weights" / "best.pt").is_file()
    }
    return dict(sorted(paths.items(), key=lambda item: _version_sort_key(item[0]), reverse=True))


def get_model(
    kind: str,
    task: str = "detection",
    version: Optional[str] = None,
) -> Tuple[YOLO, str]:
    if kind not in MODEL_RUNS:
        raise HTTPException(status_code=400, detail=f"Modelo no soportado: {kind}")
    if task not in MODEL_RUNS[kind]:
        raise HTTPException(
            status_code=400,
            detail=f"La tarea '{task}' no esta soportada para '{kind}'",
        )
    versions = discover_versions(kind, task)
    if not versions:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=(
                f"No se encontraron modelos de '{kind}' para '{task}' en: "
                f"{MODEL_RUNS[kind][task]}"
            ),
        )
    selected = version or next(iter(versions))
    model_path = versions.get(selected)
    if model_path is None:
        raise HTTPException(
            status_code=400,
            detail=f"Version '{selected}' no disponible para '{kind}'",
        )
    cache_key = (kind, task, selected)
    if cache_key not in _models:
        _models[cache_key] = YOLO(str(model_path))
    return _models[cache_key], selected


def list_targets() -> List[DetectionTargetInfo]:
    targets = []
    for target, kinds in TARGETS.items():
        versions = {
            kind: {
                task: list(discover_versions(kind, task))
                for task in MODEL_RUNS[kind]
            }
            for kind in kinds
        }
        tasks = {
            kind: [task for task, task_versions in versions[kind].items() if task_versions]
            for kind in kinds
        }
        targets.append(
            DetectionTargetInfo(
                id=target,
                label=TARGET_LABELS[target],
                models=list(kinds),
                tasks=tasks,
                versions=versions,
                available=all(tasks[kind] for kind in kinds),
            )
        )
    return targets


async def _store_upload(upload_file: UploadFile) -> Tuple[str, Path]:
    if not upload_file.filename:
        raise HTTPException(status_code=400, detail="Archivo invalido")
    ext = Path(upload_file.filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail="Solo se permiten imagenes JPG o PNG")

    file_id = uuid4().hex[:12]
    input_path = UPLOADS_DIR / f"{file_id}{ext}"
    input_path.write_bytes(await upload_file.read())
    return file_id, input_path


def _detections_from(
    result,
    kind: str,
    task: str,
    version: str,
) -> List[DetectionItem]:
    names = result.names or {}
    dets: List[DetectionItem] = []
    polygons = result.masks.xy if result.masks is not None else []
    for index, box in enumerate(result.boxes):
        cls_id = int(box.cls.item())
        x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
        polygon = None
        if index < len(polygons):
            polygon = [
                Point(x=round(float(x), 2), y=round(float(y), 2))
                for x, y in polygons[index]
            ]
        dets.append(
            DetectionItem(
                model=kind,
                task=task,
                model_version=version,
                cls_id=cls_id,
                cls_name=str(names.get(cls_id, cls_id)),
                confidence=round(float(box.conf.item()), 4),
                bbox=BBox(x1=x1, y1=y1, x2=x2, y2=y2),
                polygon=polygon,
            )
        )
    return dets


async def run_prediction(
    upload_file: UploadFile,
    target: str = "stones",
    conf: float = 0.25,
    tasks: Optional[Mapping[str, str]] = None,
    versions: Optional[Mapping[str, str]] = None,
) -> PredictResponse:
    kinds: Sequence[str] = TARGETS.get(target, ())
    if not kinds:
        raise HTTPException(status_code=400, detail=f"Tipo de deteccion no soportado: {target}")

    file_id, input_path = await _store_upload(upload_file)
    run_name = f"predict_{file_id}"
    run_dir = OUTPUTS_DIR / run_name
    run_dir.mkdir(parents=True, exist_ok=True)

    # Todos los modelos del target dibujan sobre el mismo lienzo
    canvas = cv2.imread(str(input_path))
    dets: List[DetectionItem] = []
    selected_tasks: Dict[str, str] = {}
    selected_versions: Dict[str, str] = {}
    for kind in kinds:
        requested_task = tasks.get(kind, "detection") if tasks else "detection"
        requested_version = versions.get(kind) if versions else None
        model, selected_version = get_model(kind, requested_task, requested_version)
        selected_tasks[kind] = requested_task
        selected_versions[kind] = selected_version
        result = model.predict(source=str(input_path), conf=conf, verbose=False)[0]
        dets.extend(_detections_from(result, kind, requested_task, selected_version))
        if canvas is not None:
            canvas = result.plot(img=canvas)

    annotated_url = None
    if canvas is not None and cv2.imwrite(str(run_dir / input_path.name), canvas):
        annotated_url = f"/outputs/{run_name}/{input_path.name}"

    counts: Dict[str, int] = {}
    for det in dets:
        key = f"{det.model}/{det.cls_name}"
        counts[key] = counts.get(key, 0) + 1

    return PredictResponse(
        filename=upload_file.filename,
        target=target,
        models=list(kinds),
        model_tasks=selected_tasks,
        model_versions=selected_versions,
        total_detections=len(dets),
        counts_by_class=counts,
        detections=dets,
        annotated_image_url=annotated_url,
    )


async def run_stones_prediction(upload_file: UploadFile, conf: float = 0.25) -> PredictResponse:
    return await run_prediction(upload_file, target="stones", conf=conf)


async def run_weeds_prediction(upload_file: UploadFile, conf: float = 0.25) -> PredictResponse:
    return await run_prediction(upload_file, target="weeds", conf=conf)

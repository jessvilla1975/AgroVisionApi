from pathlib import Path
from typing import List
from uuid import uuid4

from fastapi import HTTPException, UploadFile, status
from ultralytics import YOLO

from .schemas import BBox, DetectionItem, PredictResponse


ROOT = Path(__file__).resolve().parents[1]
MODEL_PATH = ROOT / "models" / "stones" / "runs" / "stones_v1" / "weights" / "best.pt"
UPLOADS_DIR = ROOT / "data" / "uploads"
OUTPUTS_DIR = ROOT / "data" / "outputs"

UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)

_model = None


def get_model() -> YOLO:
    global _model
    if _model is None:
        if not MODEL_PATH.exists():
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=f"No se encontro el modelo entrenado en: {MODEL_PATH}",
            )
        _model = YOLO(str(MODEL_PATH))
    return _model


async def run_stones_prediction(upload_file: UploadFile, conf: float = 0.25) -> PredictResponse:
    if not upload_file.filename:
        raise HTTPException(status_code=400, detail="Archivo invalido")
    ext = Path(upload_file.filename).suffix.lower()
    if ext not in {".jpg", ".jpeg", ".png"}:
        raise HTTPException(status_code=400, detail="Solo se permiten imagenes JPG o PNG")

    file_id = uuid4().hex[:12]
    input_name = f"{file_id}{ext}"
    input_path = UPLOADS_DIR / input_name

    contents = await upload_file.read()
    input_path.write_bytes(contents)

    model = get_model()
    run_name = f"predict_{file_id}"
    results = model.predict(
        source=str(input_path),
        conf=conf,
        save=True,
        project=str(OUTPUTS_DIR),
        name=run_name,
        exist_ok=True,
        verbose=False,
    )

    pred = results[0]
    dets: List[DetectionItem] = []
    names = pred.names if hasattr(pred, "names") else model.names
    for box in pred.boxes:
        cls_id = int(box.cls.item())
        conf_val = float(box.conf.item())
        x1, y1, x2, y2 = [float(v) for v in box.xyxy[0].tolist()]
        dets.append(
            DetectionItem(
                cls_id=cls_id,
                cls_name=str(names.get(cls_id, cls_id)),
                confidence=round(conf_val, 4),
                bbox=BBox(x1=x1, y1=y1, x2=x2, y2=y2),
            )
        )

    annotated_name = input_path.name
    annotated_path = OUTPUTS_DIR / run_name / annotated_name
    annotated_url = f"/outputs/{run_name}/{annotated_name}" if annotated_path.exists() else None

    return PredictResponse(
        filename=upload_file.filename,
        total_detections=len(dets),
        detections=dets,
        annotated_image_url=annotated_url,
    )

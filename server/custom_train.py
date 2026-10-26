"""Entrena YOLOv8 (detección o segmentación) sobre un data.yaml de Roboflow.

Emite una línea JSON por evento para que el servidor pinte gráficas en vivo.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
import time
from datetime import datetime, timezone
from pathlib import Path


def emit(payload):
    sys.stdout.write(json.dumps(payload, ensure_ascii=False) + "\n")
    sys.stdout.flush()


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def load_config(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def pick_metric(metrics, *keys):
    for key in keys:
        if key in metrics and metrics[key] is not None:
            return metrics[key]
    return None


def summarize(metrics):
    return {
        "precision": pick_metric(metrics, "metrics/precision(M)", "metrics/precision(B)"),
        "recall": pick_metric(metrics, "metrics/recall(M)", "metrics/recall(B)"),
        "mAP50": pick_metric(metrics, "metrics/mAP50(M)", "metrics/mAP50(B)"),
        "mAP50_95": pick_metric(metrics, "metrics/mAP50-95(M)", "metrics/mAP50-95(B)"),
        "boxLoss": pick_metric(metrics, "train/box_loss"),
        "clsLoss": pick_metric(metrics, "train/cls_loss"),
        "dflLoss": pick_metric(metrics, "train/dfl_loss"),
        "valBoxLoss": pick_metric(metrics, "val/box_loss"),
    }


def evaluate(best, data_yaml, split, imgsz, batch, device):
    from ultralytics import YOLO

    result = YOLO(str(best)).val(
        data=str(data_yaml),
        split=split,
        imgsz=imgsz,
        batch=batch,
        device=device,
        workers=0,
        plots=False,
        verbose=False,
    )
    box = getattr(result, "box", None)
    mask = getattr(result, "seg", None) or getattr(result, "mask", None)
    source = mask if mask is not None and hasattr(mask, "map50") else box
    if source is None:
        return None
    return {
        "precision": round(float(source.mp), 4),
        "recall": round(float(source.mr), 4),
        "mAP50": round(float(source.map50), 4),
        "mAP50_95": round(float(source.map), 4),
    }


def run_train(config):
    os.environ.setdefault("YOLO_VERBOSE", "False")
    import torch
    from ultralytics import YOLO

    device = str(config.get("device") or "0")
    if device != "cpu" and not torch.cuda.is_available():
        emit({"type": "fatal", "error": "Este Python no tiene CUDA. Usa el entorno weeds-gpu o elige CPU."})
        sys.exit(1)

    epochs = int(config["epochs"])
    imgsz = int(config["imgsz"])
    batch = int(config["batch"])
    data_yaml = config["dataYaml"]
    run_name = config["runName"]
    runs_dir = config["runsDir"]
    base_model = config["baseModel"]

    emit({
        "type": "started",
        "run": run_name,
        "cuda": bool(torch.cuda.is_available()),
        "gpu": torch.cuda.get_device_name(0) if torch.cuda.is_available() else None,
    })

    model = YOLO(base_model)
    epoch_started = {"t": time.time()}

    def on_epoch_start(trainer):
        epoch_started["t"] = time.time()
        emit({"type": "epoch_start", "epoch": int(trainer.epoch) + 1, "total": epochs})

    def on_batch_end(trainer):
        current = int(getattr(trainer, "batch_idx", 0) or 0) + 1
        total = int(getattr(getattr(trainer, "train_loader", None), "__len__", lambda: 0)() or 0)
        if total and current % max(1, total // 8) != 0 and current != total:
            return
        emit({
            "type": "batch",
            "epoch": int(trainer.epoch) + 1,
            "total": epochs,
            "batch": current,
            "batchTotal": total,
        })

    def on_epoch_end(trainer):
        raw = {key: round(float(value), 4) for key, value in (trainer.metrics or {}).items()}
        emit({
            "type": "epoch",
            "epoch": int(trainer.epoch) + 1,
            "total": epochs,
            "seconds": round(time.time() - epoch_started["t"], 2),
            "metrics": raw,
            "summary": summarize(raw),
        })

    model.add_callback("on_train_epoch_start", on_epoch_start)
    model.add_callback("on_train_batch_end", on_batch_end)
    model.add_callback("on_fit_epoch_end", on_epoch_end)

    model.train(
        data=str(data_yaml),
        epochs=epochs,
        patience=int(config.get("patience", 30)),
        imgsz=imgsz,
        batch=batch,
        device=device,
        workers=int(config.get("workers", 0)),
        optimizer=config.get("optimizer") or "auto",
        lr0=float(config.get("lr0", 0.001)),
        lrf=float(config.get("lrf", 0.01)),
        momentum=float(config.get("momentum", 0.937)),
        weight_decay=float(config.get("weightDecay", 0.0005)),
        cos_lr=bool(config.get("cosLr", True)),
        warmup_epochs=float(config.get("warmupEpochs", 3)),
        mosaic=float(config.get("mosaic", 1.0)),
        close_mosaic=int(config.get("closeMosaic", 10)),
        scale=float(config.get("scale", 0.5)),
        translate=float(config.get("translate", 0.1)),
        degrees=float(config.get("degrees", 0.0)),
        flipud=float(config.get("flipud", 0.0)),
        fliplr=float(config.get("fliplr", 0.5)),
        hsv_h=float(config.get("hsvH", 0.015)),
        hsv_s=float(config.get("hsvS", 0.7)),
        hsv_v=float(config.get("hsvV", 0.4)),
        erasing=float(config.get("erasing", 0.4)),
        seed=int(config.get("seed", 42)),
        plots=True,
        verbose=False,
        project=str(runs_dir),
        name=run_name,
        exist_ok=False,
    )

    trainer = getattr(model, "trainer", None)
    run_dir = Path(getattr(trainer, "save_dir", Path(runs_dir) / run_name))
    best = run_dir / "weights" / "best.pt"
    if not best.exists():
        for folder in sorted(Path(runs_dir).glob(f"{run_name}*"), key=lambda item: item.stat().st_mtime, reverse=True):
            candidate = folder / "weights" / "best.pt"
            if candidate.exists():
                run_dir = folder
                best = candidate
                break
    if not best.exists():
        emit({"type": "fatal", "error": "El entrenamiento terminó sin weights/best.pt."})
        sys.exit(1)
    run_name = run_dir.name

    final = evaluate(best, data_yaml, "val", imgsz, batch, device)
    test_metrics = None
    if config.get("hasTest"):
        try:
            test_metrics = evaluate(best, data_yaml, "test", imgsz, batch, device)
        except Exception as exc:  # noqa: BLE001
            emit({"type": "raw", "line": f"No se pudo evaluar test: {exc}"})

    meta = {
        "model": config.get("category") or "custom",
        "task": "segmentation" if config.get("task") == "segment" else "detection",
        "version": run_name,
        "sourceProject": config.get("folder"),
        "labels": "dataset Roboflow",
        "dataset": str(data_yaml),
        "base_model": Path(base_model).name,
        "epochs": epochs,
        "imgsz": imgsz,
        "optimizer": config.get("optimizer"),
        "train_images": config.get("trainImages"),
        "valid_images": config.get("validImages"),
        "test_images": config.get("testImages") or 0,
        "metrics": final,
        "test_metrics": test_metrics,
        "installed_at": now_iso(),
    }
    (run_dir / "agrovision-model.json").write_text(
        json.dumps(meta, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    emit({"type": "complete", "run": run_name, "metrics": final, "testMetrics": test_metrics})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", required=True)
    args = parser.parse_args()
    try:
        run_train(load_config(args.config))
    except Exception as exc:  # noqa: BLE001
        emit({"type": "fatal", "error": str(exc)})
        sys.exit(1)


if __name__ == "__main__":
    main()

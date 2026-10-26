# Informe de validación Stones (umbral fijo)

- Generado: 2026-09-29T12:11:27
- Split: **val** (test no se usa)
- Método: `model.val(..., plots=False)` de Ultralytics
- Umbrales: 0.25, 0.35, 0.45, 0.50
- Objetivo: P ≥ 80% y R ≥ 50%
- Modelo en producción: `stones_newv11_adamw_lr0010_e60`
- Cada modelo se evalúa en **su propio dataset** y a **su imgsz** de entrenamiento.
- No compares cifras entre bloques de dataset distintos.

## Dataset v4

- data.yaml: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\pruebas modelos\stones\Agrovisionapi-stones.v4-stonesv1.1.2.yolov8\data.yaml`
- imgsz típico: 640

### Punto de operación

| Modelo | Opt. | lr0 | ep | imgsz | conf | P | R | F1 | mAP50 | objetivo | prod |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| `stones_20260920_181311` | auto | 0.01 | 120 | 640 | 0.25 | 49.4% | 24.2% | 32.5% | 16.4% | False |  |

### Todos los umbrales

| Modelo | conf | P | R | F1 | mAP50 | mAP50-95 |
|---|---:|---:|---:|---:|---:|---:|
| `stones_20260920_181311` | 0.25 | 49.4% | 24.2% | 32.5% | 16.4% | 4.5% |
| `stones_20260920_181311` | 0.35 | 60.3% | 16.1% | 25.4% | 12.1% | 3.4% |
| `stones_20260920_181311` | 0.45 | 66.0% | 9.4% | 16.4% | 7.5% | 2.2% |
| `stones_20260920_181311` | 0.50 | 74.3% | 7.7% | 13.9% | 6.2% | 1.8% |

**Mejor de este dataset (P≥80% y R≥50%, si existe):** `stones_20260920_181311` a conf 0.25 (P 49.4%, R 24.2%).

## Dataset v5 tiled640

- data.yaml: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\pruebas modelos\stones\Agrovisionapi-stones.v5-tiled640.yolov8\data.yaml`
- imgsz típico: 640

### Punto de operación

| Modelo | Opt. | lr0 | ep | imgsz | conf | P | R | F1 | mAP50 | objetivo | prod |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| `stones_adam_lr0007_120` | Adam | 0.0007 | 120 | 640 | 0.25 | 50.0% | 47.1% | 48.5% | 36.9% | False |  |
| `stones_adamw_lr0003_120` | AdamW | 0.0003 | 120 | 640 | 0.25 | 54.6% | 45.5% | 49.7% | 38.6% | False |  |
| `stones_grid010_e120_v2` | SGD | 0.003 | 120 | 960 | 0.25 | 57.6% | 45.5% | 50.8% | 35.4% | False |  |
| `stones_v5_tiled640_yolov8s` | auto | 0.01 | 120 | 640 | 0.35 | 56.3% | 44.6% | 49.8% | 34.5% | False |  |
| `stones_grid010_e200_v1` | SGD | 0.01 | 200 | 960 | 0.25 | 64.0% | 37.7% | 47.5% | 30.2% | False |  |

### Todos los umbrales

| Modelo | conf | P | R | F1 | mAP50 | mAP50-95 |
|---|---:|---:|---:|---:|---:|---:|
| `stones_adam_lr0007_120` | 0.25 | 50.0% | 47.1% | 48.5% | 36.9% | 11.2% |
| `stones_adam_lr0007_120` | 0.35 | 64.5% | 36.7% | 46.8% | 29.6% | 9.2% |
| `stones_adam_lr0007_120` | 0.45 | 78.3% | 21.9% | 34.2% | 18.7% | 6.2% |
| `stones_adam_lr0007_120` | 0.50 | 86.1% | 13.1% | 22.7% | 12.2% | 3.9% |
| `stones_adamw_lr0003_120` | 0.25 | 54.6% | 45.5% | 49.7% | 38.6% | 11.9% |
| `stones_adamw_lr0003_120` | 0.35 | 59.9% | 41.8% | 49.3% | 33.3% | 10.5% |
| `stones_adamw_lr0003_120` | 0.45 | 73.8% | 28.4% | 41.0% | 24.6% | 8.0% |
| `stones_adamw_lr0003_120` | 0.50 | 80.5% | 20.6% | 32.8% | 18.4% | 6.3% |
| `stones_grid010_e120_v2` | 0.25 | 57.6% | 45.5% | 50.8% | 35.4% | 10.6% |
| `stones_grid010_e120_v2` | 0.35 | 71.9% | 32.6% | 44.9% | 27.0% | 8.3% |
| `stones_grid010_e120_v2` | 0.45 | 79.9% | 19.3% | 31.1% | 17.1% | 5.5% |
| `stones_grid010_e120_v2` | 0.50 | 84.0% | 14.2% | 24.3% | 12.9% | 4.1% |
| `stones_v5_tiled640_yolov8s` | 0.25 | 51.2% | 47.7% | 49.4% | 39.9% | 12.2% |
| `stones_v5_tiled640_yolov8s` | 0.35 | 56.3% | 44.6% | 49.8% | 34.5% | 10.7% |
| `stones_v5_tiled640_yolov8s` | 0.45 | 70.1% | 30.0% | 42.0% | 25.5% | 8.1% |
| `stones_v5_tiled640_yolov8s` | 0.50 | 77.7% | 21.0% | 33.1% | 18.9% | 6.3% |
| `stones_grid010_e200_v1` | 0.25 | 64.0% | 37.7% | 47.5% | 30.2% | 9.3% |
| `stones_grid010_e200_v1` | 0.35 | 77.2% | 22.7% | 35.1% | 19.7% | 6.4% |
| `stones_grid010_e200_v1` | 0.45 | 87.4% | 10.1% | 18.2% | 9.8% | 3.3% |
| `stones_grid010_e200_v1` | 0.50 | 90.7% | 5.3% | 10.0% | 5.3% | 1.9% |

**Mejor de este dataset (P≥80% y R≥50%, si existe):** `stones_adam_lr0007_120` a conf 0.25 (P 50.0%, R 47.1%).

## Dataset v6 hardneg

- data.yaml: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\pruebas modelos\stones\Agrovisionapi-stones.v6-hardneg.yolov8\data.yaml`
- imgsz típico: 960

### Punto de operación

| Modelo | Opt. | lr0 | ep | imgsz | conf | P | R | F1 | mAP50 | objetivo | prod |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| `stones_adamw_960_v6` | AdamW | 0.0003 | 60 | 960 | 0.25 | 56.3% | 46.1% | 50.7% | 35.8% | False |  |

### Todos los umbrales

| Modelo | conf | P | R | F1 | mAP50 | mAP50-95 |
|---|---:|---:|---:|---:|---:|---:|
| `stones_adamw_960_v6` | 0.25 | 56.3% | 46.1% | 50.7% | 35.8% | 11.2% |
| `stones_adamw_960_v6` | 0.35 | 69.5% | 34.2% | 45.9% | 28.4% | 9.1% |
| `stones_adamw_960_v6` | 0.45 | 79.5% | 20.7% | 32.9% | 17.9% | 6.1% |
| `stones_adamw_960_v6` | 0.50 | 80.9% | 14.1% | 24.1% | 13.1% | 4.5% |

**Mejor de este dataset (P≥80% y R≥50%, si existe):** `stones_adamw_960_v6` a conf 0.25 (P 56.3%, R 46.1%).

## Dataset v1.1.0 (actual)

- data.yaml: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\pruebas modelos\stones\stonesV2.v2-stones_new_v1.1.0.yolov8\data.yaml`
- imgsz típico: 512

### Punto de operación

| Modelo | Opt. | lr0 | ep | imgsz | conf | P | R | F1 | mAP50 | objetivo | prod |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| `stones_newv11_adamw_lr0010_e60` | AdamW | 0.001 | 60 | 512 | 0.50 | 81.8% | 63.9% | 71.8% | 58.8% | True | sí |
| `stones_newv11_sgd_lr003_e130` | SGD | 0.003 | 130 | 512 | 0.45 | 81.7% | 58.0% | 67.8% | 51.0% | True |  |
| `stones_newv11_sgd_lr003_e160` | SGD | 0.003 | 160 | 512 | 0.45 | 81.5% | 57.4% | 67.4% | 51.3% | True |  |
| `stones_newv11_adamw_lr0010_final_e160` | AdamW | 0.001 | 160 | 512 | 0.25 | 81.4% | 56.9% | 67.0% | 52.3% | True |  |
| `stones_newv11_adamw_lr0010_e160` | AdamW | 0.001 | 160 | 512 | 0.25 | 78.5% | 62.7% | 69.7% | 56.0% | False |  |
| `stones_newv11_yolov8m_adamw_e60` | AdamW | 0.001 | 60 | 512 | 0.25 | 54.1% | 53.7% | 53.9% | 56.8% | False |  |
| `stones_newv11_yolov8m_adamw_e120` | AdamW | 0.001 | 120 | 512 | 0.25 | 73.6% | 52.7% | 61.4% | 48.1% | False |  |

### Todos los umbrales

| Modelo | conf | P | R | F1 | mAP50 | mAP50-95 |
|---|---:|---:|---:|---:|---:|---:|
| `stones_newv11_adamw_lr0010_e60` | 0.25 | 78.3% | 68.6% | 73.2% | 71.4% | 24.5% |
| `stones_newv11_adamw_lr0010_e60` | 0.35 | 78.3% | 68.6% | 73.2% | 67.9% | 23.6% |
| `stones_newv11_adamw_lr0010_e60` | 0.45 | 78.6% | 67.5% | 72.6% | 62.0% | 22.0% |
| `stones_newv11_adamw_lr0010_e60` | 0.50 | 81.8% | 63.9% | 71.8% | 58.8% | 21.0% |
| `stones_newv11_sgd_lr003_e130` | 0.25 | 72.5% | 68.5% | 70.5% | 61.5% | 22.9% |
| `stones_newv11_sgd_lr003_e130` | 0.35 | 76.1% | 63.9% | 69.5% | 55.7% | 21.4% |
| `stones_newv11_sgd_lr003_e130` | 0.45 | 81.7% | 58.0% | 67.8% | 51.0% | 20.1% |
| `stones_newv11_sgd_lr003_e130` | 0.50 | 83.0% | 55.0% | 66.2% | 49.3% | 19.5% |
| `stones_newv11_sgd_lr003_e160` | 0.25 | 73.8% | 68.0% | 70.8% | 62.8% | 22.2% |
| `stones_newv11_sgd_lr003_e160` | 0.35 | 74.7% | 66.3% | 70.2% | 58.4% | 21.0% |
| `stones_newv11_sgd_lr003_e160` | 0.45 | 81.5% | 57.4% | 67.4% | 51.3% | 19.0% |
| `stones_newv11_sgd_lr003_e160` | 0.50 | 84.1% | 53.3% | 65.2% | 48.0% | 18.1% |
| `stones_newv11_adamw_lr0010_final_e160` | 0.25 | 81.4% | 56.9% | 67.0% | 52.3% | 20.5% |
| `stones_newv11_adamw_lr0010_final_e160` | 0.35 | 84.0% | 49.7% | 62.5% | 45.6% | 18.3% |
| `stones_newv11_adamw_lr0010_final_e160` | 0.45 | 85.5% | 42.0% | 56.3% | 39.7% | 15.8% |
| `stones_newv11_adamw_lr0010_final_e160` | 0.50 | 90.1% | 37.9% | 53.3% | 35.3% | 14.5% |
| `stones_newv11_adamw_lr0010_e160` | 0.25 | 78.5% | 62.7% | 69.7% | 56.0% | 19.8% |
| `stones_newv11_adamw_lr0010_e160` | 0.35 | 85.6% | 49.1% | 62.4% | 45.5% | 16.7% |
| `stones_newv11_adamw_lr0010_e160` | 0.45 | 88.8% | 42.0% | 57.0% | 39.3% | 14.4% |
| `stones_newv11_adamw_lr0010_e160` | 0.50 | 89.2% | 39.1% | 54.3% | 36.6% | 13.3% |
| `stones_newv11_yolov8m_adamw_e60` | 0.25 | 54.1% | 53.7% | 53.9% | 56.8% | 23.1% |
| `stones_newv11_yolov8m_adamw_e60` | 0.35 | 54.1% | 53.7% | 53.9% | 54.9% | 22.6% |
| `stones_newv11_yolov8m_adamw_e60` | 0.45 | 54.1% | 53.7% | 53.9% | 53.9% | 22.2% |
| `stones_newv11_yolov8m_adamw_e60` | 0.50 | 54.1% | 53.7% | 53.9% | 52.4% | 21.8% |
| `stones_newv11_yolov8m_adamw_e120` | 0.25 | 73.6% | 52.7% | 61.4% | 48.1% | 18.7% |
| `stones_newv11_yolov8m_adamw_e120` | 0.35 | 84.9% | 43.2% | 57.3% | 40.9% | 16.1% |
| `stones_newv11_yolov8m_adamw_e120` | 0.45 | 89.7% | 30.8% | 45.8% | 29.6% | 11.9% |
| `stones_newv11_yolov8m_adamw_e120` | 0.50 | 95.5% | 24.9% | 39.4% | 24.0% | 9.8% |

**Mejor de este dataset (P≥80% y R≥50%, si existe):** `stones_newv11_adamw_lr0010_e60` a conf 0.50 (P 81.8%, R 63.9%).

## Dataset v1.0.0

- data.yaml: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\pruebas modelos\stones\stonesV2.v1-stones_new_v1.0.0.yolov8\data.yaml`
- imgsz típico: 512

### Punto de operación

| Modelo | Opt. | lr0 | ep | imgsz | conf | P | R | F1 | mAP50 | objetivo | prod |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| `stones_newv1_sgd_lr003_e130` | SGD | 0.003 | 130 | 512 | 0.35 | 81.1% | 60.7% | 69.5% | 54.3% | True |  |
| `stones_newv1_e160` | SGD | 0.01 | 160 | 512 | 0.35 | 80.0% | 58.9% | 67.8% | 54.2% | True |  |

### Todos los umbrales

| Modelo | conf | P | R | F1 | mAP50 | mAP50-95 |
|---|---:|---:|---:|---:|---:|---:|
| `stones_newv1_sgd_lr003_e130` | 0.25 | 77.1% | 64.1% | 70.0% | 59.0% | 22.0% |
| `stones_newv1_sgd_lr003_e130` | 0.35 | 81.1% | 60.7% | 69.5% | 54.3% | 20.5% |
| `stones_newv1_sgd_lr003_e130` | 0.45 | 82.1% | 53.4% | 64.7% | 48.5% | 18.7% |
| `stones_newv1_sgd_lr003_e130` | 0.50 | 82.0% | 44.8% | 57.9% | 41.1% | 16.2% |
| `stones_newv1_e160` | 0.25 | 72.8% | 67.5% | 70.1% | 61.0% | 22.9% |
| `stones_newv1_e160` | 0.35 | 80.0% | 58.9% | 67.8% | 54.2% | 20.9% |
| `stones_newv1_e160` | 0.45 | 82.8% | 50.3% | 62.6% | 47.8% | 18.6% |
| `stones_newv1_e160` | 0.50 | 89.3% | 46.0% | 60.7% | 44.4% | 17.0% |

**Mejor de este dataset (P≥80% y R≥50%, si existe):** `stones_newv1_sgd_lr003_e130` a conf 0.35 (P 81.1%, R 60.7%).

## Dataset v3

- data.yaml: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\pruebas modelos\stones\Agrovisionapi-stones.v3-stonesv1.1.1.yolov8\data.yaml`
- imgsz típico: 640

### Punto de operación

| Modelo | Opt. | lr0 | ep | imgsz | conf | P | R | F1 | mAP50 | objetivo | prod |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|---|
| `stones_v3_120e_gpu` | auto | 0.01 | 120 | 640 | 0.25 | 46.1% | 22.9% | 30.6% | 15.3% | False |  |

### Todos los umbrales

| Modelo | conf | P | R | F1 | mAP50 | mAP50-95 |
|---|---:|---:|---:|---:|---:|---:|
| `stones_v3_120e_gpu` | 0.25 | 46.1% | 22.9% | 30.6% | 15.3% | 4.6% |
| `stones_v3_120e_gpu` | 0.35 | 57.3% | 16.7% | 25.9% | 12.2% | 3.7% |
| `stones_v3_120e_gpu` | 0.45 | 69.3% | 10.9% | 18.9% | 8.3% | 2.7% |
| `stones_v3_120e_gpu` | 0.50 | 72.6% | 7.8% | 14.1% | 6.2% | 2.1% |

**Mejor de este dataset (P≥80% y R≥50%, si existe):** `stones_v3_120e_gpu` a conf 0.25 (P 46.1%, R 22.9%).

## Omitidos

- `stones_grid010`: dataset no encontrado: C:\Users\User\Desktop\orto\AgrovisionApi\models\stones\Agrovisionapi-stones.v2-stones.yolov8\data.yaml

## Cómo leer este informe

- Las imágenes de Ultralytics **no** son estas métricas; salen a ~conf 0.001.
- El número que importa para la app es P/R al **conf de operación**.
- `results.csv` del entrenamiento también usa un umbral muy bajo; no lo compares con esta tabla.

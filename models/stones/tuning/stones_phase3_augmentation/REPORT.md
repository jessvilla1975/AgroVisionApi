# Informe de optimización Stones — Fase 3

- Generado: 2026-09-26T04:21:30
- Precisión objetivo: 80%
- Recall mínimo: 40%
- Test utilizado: no

| Etapa | Experimento | MixUp | HSV H/S/V | conf | IoU NMS | P | R | F1 | mAP50 | mAP50-95 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | phase2_adamw_960 | 0.00 | 0.015/0.70/0.40 | 0.15 | 0.60 | 57.15% | 51.32% | 54.08% | 44.83% | 13.27% |
| augmentation | mixup005_960 | 0.05 | 0.015/0.70/0.40 | 0.15 | 0.60 | 52.21% | 50.67% | 51.43% | 44.10% | 13.41% |
| augmentation | mixup010_960 | 0.10 | 0.015/0.70/0.40 | 0.15 | 0.50 | 53.55% | 48.35% | 50.82% | 41.29% | 12.38% |
| augmentation | hsv_moderate_960 | 0.00 | 0.005/0.40/0.50 | 0.15 | 0.50 | 52.26% | 51.48% | 51.87% | 39.73% | 12.13% |
| augmentation | mixup005_hsv_960 | 0.05 | 0.005/0.40/0.50 | 0.25 | 0.50 | 55.61% | 48.14% | 51.61% | 37.92% | 11.37% |

## Ganador de la fase 3

- Experimento: `phase2_adamw_960`
- Pesos: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\models\stones\tuning\stones_phase2_controlled\runs\resolution_adamw_lr0003_960\weights\best.pt`
- Precisión: 57.15%
- Recall: 51.32%
- F1: 54.08%

El conjunto test continúa reservado para el modelo final.

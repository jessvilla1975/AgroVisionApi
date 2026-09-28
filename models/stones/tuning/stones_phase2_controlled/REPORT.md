# Informe de optimización Stones — Fase 2

- Generado: 2026-09-25T22:56:47
- Precisión objetivo: 80%
- Recall mínimo: 40%
- Test utilizado: no

| Etapa | Experimento | Opt. | imgsz | cls | conf | IoU NMS | P | R | F1 | mAP50 | mAP50-95 |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| baseline | baseline_adamw_lr0003_640 | AdamW | 640 | 0.50 | 0.25 | 0.70 | 54.46% | 47.27% | 50.61% | 40.30% | 12.15% |
| baseline | baseline_sgd_lr003_640 | SGD | 640 | 0.50 | 0.25 | 0.70 | 49.25% | 51.27% | 50.24% | 37.92% | 11.23% |
| resolution | resolution_sgd_lr003_960 | SGD | 960 | 0.50 | 0.15 | 0.60 | 52.84% | 50.94% | 51.87% | 41.34% | 12.76% |
| resolution | resolution_adamw_lr0003_960 | AdamW | 960 | 0.50 | 0.15 | 0.60 | 57.15% | 51.32% | 54.08% | 44.83% | 13.27% |
| cls | cls_adamw_lr0003_960_cls08 | AdamW | 960 | 0.80 | 0.15 | 0.50 | 55.07% | 51.97% | 53.48% | 43.62% | 13.30% |
| cls | cls_adamw_lr0003_960_cls10 | AdamW | 960 | 1.00 | 0.15 | 0.50 | 53.37% | 49.42% | 51.32% | 41.41% | 12.62% |

## Ganador del screening

- Experimento: `resolution_adamw_lr0003_960`
- Pesos: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\models\stones\tuning\stones_phase2_controlled\runs\resolution_adamw_lr0003_960\weights\best.pt`
- Precisión: 57.15%
- Recall: 51.32%
- Confianza: 0.15
- IoU NMS: 0.60

El ganador aún debe reentrenarse a convergencia y evaluarse una sola vez en test.

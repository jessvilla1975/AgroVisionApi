# Informe optimizadores Stones newv1.1

- Generado: 2026-09-29T09:05:18
- Precisión objetivo: 80%
- Recall mínimo: 50%
- Épocas: 60
- Test utilizado: no
- Augmentación fija: mosaic=1.0, scale=0.5, translate=0.1, flipud=0.5
- Variable: optimizer × lr0

| Ensayo | Opt. | lr0 | conf | P | R | F1 | mAP50 | mAP50-95 | objetivo |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| baseline_sgd_lr003 | SGD | 0.003 | 0.45 | 81.67% | 57.99% | 67.82% | 50.97% | 20.06% | True |
| sgd_lr006 | SGD | 0.006 | 0.45 | 81.67% | 57.99% | 67.82% | 52.16% | 18.95% | True |
| sgd_lr010 | SGD | 0.01 | 0.45 | 81.08% | 53.25% | 64.29% | 49.15% | 19.04% | True |
| adam_lr0003 | Adam | 0.0003 | 0.45 | 81.45% | 59.76% | 68.94% | 52.91% | 20.09% | True |
| adam_lr0007 | Adam | 0.0007 | 0.25 | 69.28% | 66.72% | 67.97% | 57.17% | 22.71% | False |
| adam_lr0010 | Adam | 0.001 | 0.35 | 70.30% | 68.64% | 69.46% | 59.35% | 21.23% | False |
| adamw_lr0003 | AdamW | 0.0003 | 0.45 | 81.30% | 59.17% | 68.49% | 54.05% | 20.83% | True |
| adamw_lr0007 | AdamW | 0.0007 | 0.25 | 65.29% | 65.68% | 65.49% | 56.14% | 21.07% | False |
| adamw_lr0010 | AdamW | 0.001 | 0.50 | 81.82% | 63.91% | 71.76% | 58.78% | 20.98% | True |

## Ganador

- Ensayo: `adamw_lr0010`
- Precisión: 81.82%
- Recall: 63.91%
- Pesos: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\models\stones\tuning\stones_newv11_optimizers\runs\adamw_lr0010`

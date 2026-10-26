# Informe gridsearch SGD Stones newv1

- Generado: 2026-09-29T01:54:47
- Precisión objetivo: 80%
- Recall mínimo: 50%
- Test utilizado: no
- Augmentación fija: mosaic=1.0, scale=0.5, translate=0.1, flipud=0.5

| Ensayo | Opt. | lr0 | conf | P | R | F1 | mAP50 | mAP50-95 | objetivo |
|---|---|---:|---:|---:|---:|---:|---:|---:|---|
| sgd_lr003 | SGD | 0.003 | 0.35 | 81.15% | 60.74% | 69.47% | 54.28% | 20.54% | True |
| sgd_lr006 | SGD | 0.006 | 0.45 | 83.96% | 54.60% | 66.17% | 49.36% | 18.47% | True |
| sgd_lr010 | SGD | 0.01 | 0.15 | 68.32% | 65.03% | 66.63% | 60.19% | 23.12% | False |

## Ganador

- Ensayo: `sgd_lr003`
- Precisión: 81.15%
- Recall: 60.74%
- Pesos: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\models\stones\tuning\stones_newv1_sgd\runs\sgd_lr003`

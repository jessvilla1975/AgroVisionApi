# Informe ajustes pequeños Stones newv1

- Generado: 2026-09-29T07:22:34
- Precisión objetivo: 80%
- Recall mínimo: 50%
- Épocas: 130
- Test utilizado: no
- Fijos: SGD lr0=0.003, imgsz=512, mosaic=1.0 salvo el ensayo que lo cambia
- Variable: un hiperparámetro por ensayo

| Ensayo | Cambio | conf | P | R | F1 | mAP50 | mAP50-95 | objetivo |
|---|---|---:|---:|---:|---:|---:|---:|---|
| baseline | ninguno (ganador actual) | 0.35 | 81.15% | 60.74% | 69.47% | 54.28% | 20.54% | True |
| cls_08 | cls=0.8 | 0.25 | 69.28% | 70.55% | 69.91% | 61.08% | 22.89% | False |
| mosaic_07 | mosaic=0.7 | 0.55 | 82.08% | 53.37% | 64.68% | 49.09% | 19.23% | True |
| scale_03 | scale=0.3 | 0.25 | 71.43% | 64.42% | 67.74% | 56.59% | 21.91% | False |
| mixup_005 | mixup=0.05 | 0.45 | 80.17% | 57.06% | 66.67% | 50.82% | 20.54% | True |
| hsv_mild | HSV h=0.005 s=0.4 v=0.5 | 0.45 | 80.33% | 60.12% | 68.77% | 52.32% | 18.88% | True |
| wd_001 | weight_decay=0.001 | 0.25 | 67.86% | 69.94% | 68.88% | 59.82% | 22.41% | False |

## Ganador

- Ensayo: `baseline`
- Cambio: ninguno (ganador actual)
- Precisión: 81.15%
- Recall: 60.74%
- Pesos: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\models\stones\runs\stones_newv1_sgd_lr003_e130`

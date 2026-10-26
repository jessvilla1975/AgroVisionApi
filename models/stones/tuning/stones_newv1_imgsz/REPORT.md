# Informe imgsz Stones newv1

- Generado: 2026-09-29T05:53:33
- Precisión objetivo: 80%
- Recall mínimo: 50%
- Test utilizado: no
- Fijos: SGD lr0=0.003, mosaic=1.0, scale=0.5, flipud=0.5
- Variable: solo imgsz

| Ensayo | imgsz | batch | conf | P | R | F1 | mAP50 | mAP50-95 | objetivo |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| baseline_512 | 512 | 16 | 0.35 | 81.15% | 60.74% | 69.47% | 54.28% | 20.54% | True |
| imgsz_640 | 640 | 8 | 0.50 | 82.35% | 51.53% | 63.40% | 47.08% | 18.63% | True |
| imgsz_960 | 960 | 8 | 0.15 | 68.12% | 69.94% | 69.02% | 62.85% | 24.64% | False |

## Ganador

- Ensayo: `baseline_512`
- imgsz: 512
- Precisión: 81.15%
- Recall: 60.74%
- Pesos: `C:\Users\User\Desktop\Archivos\orto\AgrovisionApi\models\stones\runs\stones_newv1_sgd_lr003_e130`

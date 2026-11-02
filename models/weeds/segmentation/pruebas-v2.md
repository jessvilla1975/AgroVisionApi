# Pruebas del dataset v2

Dataset: `agrovisionapi-weeds-segmentation v2.v1i.yolov8`. 108 imágenes de entrenamiento, 8 de validación, 35 malezas en validación, teselas de 512 px, una clase (`weeds`). Modelo base: `yolov8s-seg`. Batch 8.

Las métricas son de máscara. En las pruebas de 30 épocas es el mejor checkpoint del `results.csv`. En las de 200 épocas es la validación de `best.pt`.

## Entrenamientos de 200 épocas

| Modelo | Optimizador | Precisión | Recall | mAP50 | mAP50-95 |
|---|---|---|---|---|---|
| weeds_seg_v10 | SGD, lr 0,001 | 0,37 | 0,41 | 0,32 | 0,11 |
| weeds-seg-test-50-data | AdamW, lr 0,0007 | 0,38 | 0,40 | 0,33 | 0,14 |

v10 usó la combinatoria de `weeds_seg_v5`: sin descenso coseno, mosaico 1, escala 0,5, sin rotación ni copy-paste.

`weeds-seg-test-50-data` usó la combinatoria `small`: descenso coseno, mosaico 0,25, `close_mosaic` 15, escala 0,1, traslación 0,05, rotación 0, copy-paste 0,3, weight decay 0,001, momentum 0,9.

## Optimizadores, 30 épocas

| Ensayo | Optimizador | lr0 | Precisión | Recall | mAP50 | mAP50-95 |
|---|---|---|---|---|---|---|
| adamw_lr0007 | AdamW | 0,0007 | 0,46 | 0,34 | 0,33 | 0,15 |
| adam_lr0003 | Adam | 0,0003 | 0,44 | 0,26 | 0,34 | 0,15 |
| sgd_lr010 | SGD | 0,01 | 0,43 | 0,40 | 0,33 | 0,11 |
| adamw_lr0010 | AdamW | 0,001 | 0,29 | 0,43 | 0,33 | 0,13 |
| adamw_lr0003 | AdamW | 0,0003 | 0,31 | 0,36 | 0,30 | 0,13 |
| adam_lr0007 | Adam | 0,0007 | 0,37 | 0,34 | 0,29 | 0,14 |
| adam_lr0010 | Adam | 0,001 | 0,28 | 0,40 | 0,28 | 0,11 |
| sgd_lr006 | SGD | 0,006 | 0,32 | 0,33 | 0,19 | 0,08 |
| sgd_lr003 | SGD | 0,003 | 0,23 | 0,20 | 0,15 | 0,06 |

El mejor de esta tanda fue AdamW con lr 0,0007.

## Combinaciones con AdamW lr 0,0007, 30 épocas

| Prueba | Cambio | Precisión | Recall | mAP50 | mAP50-95 |
|---|---|---|---|---|---|
| small | mosaico 0,25, escala 0,1, copy-paste 0,3, sin rotación | 0,51 | 0,37 | 0,37 | 0,16 |
| aug_v5 | aumento de datos de v5 | 0,39 | 0,57 | 0,39 | 0,12 |
| nocos | sin descenso coseno | 0,44 | 0,29 | 0,33 | 0,14 |
| wd010 | weight decay 0,01 | 0,39 | 0,38 | 0,30 | 0,13 |
| wd0001 | weight decay 0,0001 | 0,31 | 0,43 | 0,29 | 0,13 |
| mom95 | momentum 0,95, weight decay 0,0005 | 0,37 | 0,34 | 0,25 | 0,10 |

`small` fue la mejor combinación. Al repetirla 200 épocas, la precisión de 0,51 no se sostuvo: `best.pt` se guarda por mAP y salió de la época 34, con precisión 0,38.

## Modelo final: weeds-seg-test-50-data

Validación de `best.pt` sobre 8 imágenes y 35 malezas. El checkpoint es el de la época 34. Pesos: `models/weeds/segmentation/runs/weeds-seg-test-50-data/weights/best.pt`.

| | Precisión | Recall | mAP50 | mAP50-95 |
|---|---|---|---|---|
| Caja | 0,413 | 0,429 | 0,371 | 0,157 |
| Máscara | 0,384 | 0,400 | 0,334 | 0,144 |

Inferencia: 0,2 ms de preproceso, 3,4 ms de inferencia y 2,4 ms de postproceso por imagen.

# Valores ya utilizados en segmentación de malezas

Dataset: `agrovisionapi-weeds-segmentation.v5-malezas-segv.1.1.2.yolov8`.
Modelo base: `yolov8s-seg.pt`. Las métricas de máscara son las del `best.pt`.

## Entrenamientos de 120 épocas

| Versión | Optimizador | lr0 | momentum | weight decay | coseno | imgsz | batch | Épocas útiles | Precisión | Recall | mAP50 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| weeds_seg_v5 | SGD | 0,001 | 0,937 | 0,0005 | no | 960 | 8 | 120 (patience 100) | 0,25 | 0,28 | 0,18 |
| weeds_seg_v6 | SGD | 0,01 | 0,937 | 0,0005 | no | 512 | 16 | paró en 58, mejor en 18 | 0,26 | 0,26 | 0,16 |
| weeds_seg_v7 | Adam | 0,0007 | 0,90 | 0,0005 | sí | 512 | 16 | 120 | 0,22 | 0,26 | 0,15 |

Aumento de datos de v5: mosaico 1,0, `close_mosaic` 10, escala 0,5, traslación 0,1, rotación 0, copy-paste 0, `flipud` 0, `fliplr` 0,5.

Aumento de datos de v6: mosaico 0,5, `close_mosaic` 20, escala 0,2, traslación 0,1, rotación 0, copy-paste 0, `flipud` 0,5, `fliplr` 0,5.

Aumento de datos de v7: mosaico 0,5, `close_mosaic` 5, escala 0,3, traslación 0,08, rotación 10, copy-paste 0,1, `flipud` 0,5, `fliplr` 0,5, calentamiento 2 épocas.

## Búsqueda de optimizadores, 30 épocas

Imágenes de 512 y batch 16. El JSON completo está en `trials.json`.

| Ensayo | Optimizador | lr0 | momentum | weight decay | coseno | Precisión | Recall | mAP50 |
|---|---|---|---|---|---|---|---|---|
| sgd_lr003 | SGD | 0,003 | 0,90 | 0,0005 | sí | 0,23 | 0,24 | 0,15 |
| sgd_lr006 | SGD | 0,006 | 0,937 | 0,0005 | sí | 0,25 | 0,25 | 0,15 |
| sgd_lr010 | SGD | 0,01 | 0,937 | 0,0005 | no | 0,22 | 0,25 | 0,14 |
| adam_lr0003 | Adam | 0,0003 | 0,90 | 0,0005 | sí | 0,24 | 0,26 | 0,14 |
| adam_lr0007 | Adam | 0,0007 | 0,90 | 0,0005 | sí | 0,31 | 0,28 | 0,18 |
| adam_lr0010 | Adam | 0,001 | 0,90 | 0,001 | no | 0,27 | 0,27 | 0,18 |
| adamw_lr0003 | AdamW | 0,0003 | 0,90 | 0,001 | sí | 0,26 | 0,24 | 0,16 |
| adamw_lr0007 | AdamW | 0,0007 | 0,90 | 0,001 | sí | 0,30 | 0,26 | 0,18 |
| adamw_lr0010 | AdamW | 0,001 | 0,90 | 0,001 | no | 0,26 | 0,27 | 0,16 |

## Corrida weeds_seg_v8

SGD, lr0 0,002, momentum 0,95, weight decay 0,0001, descenso coseno, 120 épocas, imágenes 512, batch 16. Aumento de datos igual al de `adam_lr0007`.

Resultado de `best.pt`: precisión 0,25, recall 0,27, mAP50 0,18. Quedó por debajo de v5 (0,25, 0,28 y 0,18).

## Tres combinatorias SGD pendientes

Dataset v5, `yolov8s-seg`, 120 épocas, imágenes 512, batch 16. Aún no se entrenan.

| | lr0 | momentum | weight decay | coseno | mosaico | close_mosaic | escala | traslación | rotación | copy-paste | flipud |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 0,001 | 0,937 | 0,0005 | no | 0,25 | 15 | 0,1 | 0,05 | 0 | 0,3 | 0,5 |

## Corrida weeds_seg_v9

Combinatoria 1. SGD, lr0 0,001, momentum 0,937, weight decay 0,0005, sin descenso coseno, 120 épocas, imágenes 512, batch 16, `fliplr` 0,5, calentamiento 3 épocas. Mosaico 0,25, `close_mosaic` 15, escala 0,1, traslación 0,05, rotación 0, copy-paste 0,3, `flipud` 0,5.

Resultado de `best.pt`: precisión 0,24, recall 0,27, mAP50 0,17. Quedó por debajo de v5 (0,25, 0,28 y 0,18).
| 2 | 0,004 | 0,90 | 0,0005 | sí | 0,75 | 10 | 0,4 | 0,1 | 5 | 0,05 | 0,5 |
| 3 | 0,0015 | 0,98 | 0,00005 | sí | 0,3 | 20 | 0,15 | 0,05 | 0 | 0,2 | 0,5 |

# Combinatorias de los modelos de segmentación de malezas

Modelo base: `yolov8s-seg.pt`. Los valores salen del `args.yaml` de cada corrida.

## Optimizador

| Versión | Optimizador | lr0 | momentum | weight decay | coseno | Épocas | patience | imgsz | batch | Calentamiento |
|---|---|---|---|---|---|---|---|---|---|---|
| v1 | SGD | 0,001 | 0,937 | 0,0005 | no | 120 | 100 | 960 | 8 | 3 |
| v3 | auto | 0,01 | 0,937 | 0,0005 | no | 120 | 0 | 512 | 8 | 3 |
| v5 | SGD | 0,001 | 0,937 | 0,0005 | no | 120 | 100 | 960 | 8 | 3 |
| v6 | SGD | 0,01 | 0,937 | 0,0005 | no | 120 | 40 | 512 | 16 | 3 |
| v7 | Adam | 0,0007 | 0,90 | 0,0005 | sí | 120 | 0 | 512 | 16 | 2 |
| v8 | SGD | 0,002 | 0,95 | 0,0001 | sí | 120 | 0 | 512 | 16 | 2 |
| v9 | SGD | 0,001 | 0,937 | 0,0005 | no | 120 | 0 | 512 | 16 | 3 |

v1 y v5 comparten la misma combinatoria. En v3, `optimizer: auto` hizo que Ultralytics eligiera AdamW y una tasa distinta de 0,01. v6 estaba pedida a 120 épocas y se detuvo en la 58 por `patience` 40.

## Aumento de datos

| Versión | Mosaico | close_mosaic | Escala | Traslación | Rotación | copy-paste | flipud | fliplr |
|---|---|---|---|---|---|---|---|---|
| v1 | 1,0 | 10 | 0,5 | 0,1 | 0 | 0 | 0 | 0,5 |
| v3 | 1,0 | 10 | 0,5 | 0,1 | 0 | 0 | 0 | 0,5 |
| v5 | 1,0 | 10 | 0,5 | 0,1 | 0 | 0 | 0 | 0,5 |
| v6 | 0,5 | 20 | 0,2 | 0,1 | 0 | 0 | 0,5 | 0,5 |
| v7 | 0,5 | 5 | 0,3 | 0,08 | 10 | 0,1 | 0,5 | 0,5 |
| v8 | 0,5 | 5 | 0,3 | 0,08 | 10 | 0,1 | 0,5 | 0,5 |
| v9 | 0,25 | 15 | 0,1 | 0,05 | 0 | 0,3 | 0,5 | 0,5 |

`lrf` es 0,01 en todas.

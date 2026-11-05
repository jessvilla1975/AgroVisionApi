# Detección de estrés en caña: etiquetado, preprocesado y resultados del modelo v125

Texto para explicar el procedimiento con el que se marcaron las plantas con estrés, por qué el entrenamiento usó esta configuración y qué métricas quedaron en `stress_v125_yolov8m_adamw_e120`.

El modelo es YOLOv8 mediano, de detección. Hay una sola clase, `stress`. La etiqueta es un rectángulo alrededor de la mata o del grupo de hojas con estrés. No se usaron polígonos ni una máscara del suelo.

## 1. De qué imagen se parte

La entrada es un ortomosaico RGB tomado con dron. El mosaico se corta en recortes (`tile_rXXX_cYYY`). Cada recorte es una fotografía a nadir: hileras de caña y, entre ellas, el surco de suelo.

En esa foto el síntoma y el suelo se parecen. La hoja con estrés se ve amarilla o seca. El surco también es pardo, ocre o amarillento. Si se etiqueta mirando el recorte crudo, es fácil encerrar suelo y dejar pasar hoja que apenas amarillea. Por eso, antes de marcar, cada recorte pasa por un preprocesado de color y por dos ayudas visuales: quitar el surco y realzar el amarillo.

## 2. Realce del amarillo en la imagen RGB

La imagen no tiene un canal amarillo aparte. El amarillo de la hoja es una mezcla de rojo y verde alto, con poco azul. Para hacerlo evidente se convierte el recorte de BGR a HSV y se ajustan los tres componentes, después de un control de luz. Esa es la receta de color del estrés:

| Ajuste | Valor | Qué hace |
|---|---:|---|
| Exposición | 0.95 | Multiplica los píxeles por 0.95. Baja un poco la luz para que el amarillo no se queme a blanco. |
| Contraste | 25 | Separa cada canal del gris medio con un factor de 1.25. La hoja clara se aleja del verde oscuro y del suelo. |
| Saturación | 170% | Multiplica el canal S de HSV por 1.70. Un amarillo pálido pasa a un amarillo vivo y se distingue de la caña verde. |
| Intensidad | 108% | Multiplica el canal V (brillo) por 1.08. Recupera luz sin borrar el color que acababa de subir la saturación. |
| Matiz | −4° | En OpenCV el tono va de 0 a 180 (cada unidad son 2°). Se restan 2 unidades. El verde amarillento se corre un poco hacia el amarillo. El cambio es chico a propósito: la caña sana no se tiñe de otro color. |

El orden es exposición, contraste y después tono, saturación y brillo. El resultado sigue siendo una fotografía RGB. La caña se ve verde intensa y la hoja estresada, más amarilla. Esa fotografía es la que se usa para dibujar la caja y la que después ve el modelo.

## 3. Cómo se quitaron los surcos

Quitar el surco no es un umbral de Otsu ni una máscara de “todo lo que no es verde”. Esos criterios borran también la hoja seca, porque esa hoja tiene poco verde y un color cercano al del suelo. El criterio es geométrico: el surco es lo que corre entre las hileras, no cualquier píxel pardo.

Sobre la imagen ya ajustada de color se hace lo siguiente.

1. Se calcula el exceso de verde, ExG = 2G − R − B, con R, G y B divididos entre R + G + B. La caña sana da valores altos. Con eso se arma un mapa suave de la hilera.
2. Se busca la dirección del cultivo. El mapa se reduce a 160×160 píxeles y se prueba una rotación cada 2°, de 0° a 180°. Se elige el ángulo en el que, al dejar las hileras horizontales, el promedio de cada franja varía más. Ahí las hileras quedan en bandas y el surco queda entre bandas.
3. Se difumina a lo largo de la hilera. Así la banda de caña sigue continua aunque falte una mata o la hoja esté amarilla y ya no aporte verde.
4. Se mira el perfil perpendicular a la hilera. Las filas de caña son los valores altos y el surco, los bajos. El corte queda entre el percentil 28 y el percentil 72 de ese perfil. Si la imagen no tiene hileras claras, no se borra nada.
5. Lo que queda fuera de la banda de caña se marca como surco, con dos excepciones. No se toca el borde gris del mosaico, que no es suelo ni cultivo. Tampoco se toca la hoja que está sobre la hilera: verde con ExG alto, o amarilla con tono de OpenCV entre 8 y 42, saturación de al menos 45 y brillo de al menos 70.
6. En la vista de etiquetado, esos píxeles de surco se pintan de negro. La hilera, verde o amarilla, se deja como está.

El negro es una ayuda para no encerrar el suelo dentro de la caja. La etiqueta que se guarda es el rectángulo de la planta, en coordenadas del recorte.

## 4. Vista de realce para confirmar la hoja seca

Además del ajuste HSV, la pantalla de estrés tiene una vista que confirma el síntoma. No sustituye la fotografía: sirve para decidir si un manchón entra en la caja.

Esa vista puntúa cada píxel con cuatro condiciones a la vez:

- el tono cae en el amarillo o el naranja de la hoja seca;
- el ExG es bajo, así que no es caña verde;
- el píxel es claro, no una sombra;
- el color está saturado, no es un pardo lavado de suelo.

Donde las cuatro coinciden, el píxel se pinta amarillo intenso. El resto, sobre todo la caña sana, queda oscuro. Así se ve la hoja seca separada del cultivo y del surco que ya se pintó de negro.

## 5. Cómo quedó el etiquetado

Cada planta o grupo con estrés se marcó con un rectángulo de la clase `stress`, en formato YOLO: `0 centro_x centro_y ancho alto`, con valores entre 0 y 1. Se partió del conjunto Roboflow `agrovisionapi-sickplants 2.v3-stressv1.0.5.yolov8`.

Ese conjunto se corrigió con un modelo anterior, `stress_v105_yolov8m_adamw_e120`. En su revisión, varios rectángulos salían como falso positivo. Al mirarlos sobre la imagen realzada, eran estrés que la etiqueta original no tenía. Se recuperaron con confianza 0.45 e intersección sobre unión de 0.50. Si la caja nueva ya pisaba una etiqueta existente, no se duplicó.

Quedaron 394 cajas nuevas en 145 imágenes. El dataset resultante se llama `pruebas`:

| Parte | Imágenes | Etiquetas | Cajas nuevas | Estrés que el modelo anterior aún no veía |
|---|---:|---:|---:|---:|
| Entrenamiento | 199 | 1484 | 374 | 418 |
| Validación | 9 | 21 | 7 | 0 |
| Prueba | 10 | 45 | 13 | 0 |

Las copias aumentadas del mismo recorte (el sufijo `.rf.` de Roboflow) se dejaron en la misma parte. Así la misma mata no queda a la vez en entrenamiento y en validación.

Validación y prueba se armaron con los grupos de recortes en los que, después de aceptar esas cajas, ya no quedaba estrés sin marcar. Los recortes difíciles se quedaron en el entrenamiento. Por eso el mAP de validación describe ese subconjunto, de 9 imágenes, y no un sorteo de todo el lote. El número que corresponde a fotos que el entrenamiento no vio es el de prueba, y esas 10 fotos también son de los grupos limpios. Conviene decirlo así: la validación no es una muestra aleatoria de las hileras difíciles.

## 6. Por qué se usaron estos hiperparámetros

El entrenamiento parte de los pesos de YOLOv8m y corre 120 épocas completas. La paciencia está en 0: no se corta al primer estancamiento, porque la mejor época no es la última. El peso que se usa es `best.pt`, el de la época 27, no el de la época 120.

La configuración de v125 es esta.

| Parámetro                  | Valor             | Motivo                                                                                                                              |
| -------------------------- | ----------------: | ----------------------------------------------------------------------------------------------------------------------------------- |
| Tamaño de imagen           | 640               | A 512 píxeles la hoja amarilla pequeña se perdía. 640 conserva ese detalle en el recorte del dron.                                  |
| Batch                      | 4                 | Es el lote que cabe en la GPU con imágenes de 640.                                                                                  |
| Optimizador                | AdamW             | Corrige los pesos con un paso estable al afinar un modelo ya preentrenado.                                                          |
| lr0                        | 0.001             | Paso inicial moderado. Un valor más alto mueve demasiado una clase definida por el color.                                           |
| lrf                        | 0.01              | Al final el paso baja al 1% del inicial.                                                                                            |
| Cosine LR y warmup         | activos, 3 épocas | El paso sube suave al inicio y baja en curva. Evita un arranque brusco y un corte seco al final.                                    |
| Weight decay               | 0.0005            | Penaliza pesos extremos para que el modelo no memorice los 199 recortes.                                                            |
| Mosaic                     | 1.0               | Durante casi todo el entrenamiento junta cuatro recortes. La mata aparece a distintas escalas y posiciones.                         |
| Cerrar mosaic              | 10                | Las últimas 10 épocas usan la foto completa, sin el collage. Ahí se afinan las cajas y bajan los falsos positivos.                  |
| Scale                      | 0.25              | Zoom corto. Con 0.5 las cajas quedaban flojas. Con 0.3 el modelo se ponía preciso y dejaba de ver plantas. 0.25 sostiene el recall. |
| HSV H                      | 0                 | El entrenamiento no cambia el tono. Si se rota el color, el amarillo del estrés deja de ser una señal fija.                         |
| HSV S                      | 0.5               | Varía un poco la saturación, como entre una toma lavada y una toma viva. No llega al 0.7 de defecto, que apagaba el síntoma.        |
| HSV V                      | 0.4               | Varía el brillo para sol, sombra y exposición del dron.                                                                             |
| Erasing                    | 0                 | Un borrado aleatorio puede quitar justo el parche amarillo, que a veces es la única evidencia de la caja.                           |
| Flip vertical y horizontal | 0.5               | En una foto a nadir no hay arriba ni abajo. Voltear no cambia lo que es una mata.                                                   |
| Rotación                   | 0°                | La hilera ya tiene una orientación. No se agregó giro extra.                                                                        |
| Traslación                 | 0.1               | Desplaza hasta un 10% para que la planta no salga siempre al centro.                                                                |
| Semilla                    | 42                | Misma semilla y mismos datos permiten repetir el entrenamiento.                                                                     |
| Workers                    | 0                 | En Windows, más de un proceso de carga cuelga o duplica el entrenamiento.                                                           |

Esos valores salieron de comparar corridas sobre el mismo `pruebas`. Subir el color y borrar parches hacía caer el recall. Bajar el zoom a 0.2 y pasar a 640 recuperó plantas vistas, y también falsos positivos. Cerrar el mosaico solo en las últimas épocas, manteniendo el zoom en 0.2 y el tono fijo, es el punto en el que precisión y recall suben juntos. La época 27 de esta corrida es ese punto. De la época 50 en adelante el modelo se vuelve más exigente: en la 120 la precisión baja a 0.689, el recall a 0.619 y el mAP50 a 0.750. Por eso no se entrega el peso de la última época.

## 7. Resultados de v125

Las cifras de abajo son las de `best.pt`, época 27, medidas otra vez al cerrar el entrenamiento. Precisión y recall están en el umbral de confianza que equilibra los dos. El mAP50 integra todos los umbrales y cuenta una caja como acierto si cubre al menos la mitad de la etiqueta. El mAP50-95 pide, además, que la caja quede ajustada a la planta.

| Conjunto | Imágenes | Precisión | Recall | mAP50 | mAP50-95 |
|---|---:|---:|---:|---:|---:|
| Validación | 9 | 0.860 | 0.880 | 0.950 | 0.595 |
| Prueba | 10 | 0.731 | 0.711 | 0.757 | 0.369 |

En validación, de lo que el modelo marca, el 86% es estrés, y encuentra el 88% del estrés etiquetado. El mAP50 de 0.950 dice que, en esas 9 fotos, casi toda la curva de precisión y recall se sostiene. El mAP50-95 de 0.595 indica que las cajas cubren la planta, aunque no con el ajuste fino de un contorno.

En prueba, con fotos que no entraron al entrenamiento, la precisión es 0.731, el recall 0.711 y el mAP50 0.757. El mAP50-95 baja a 0.369: en fotos nuevas la caja coincide en la mata, y el borde queda menos ceñido. Este es el resultado para citar cuando se hable de recortes no vistos.

Sobre el mismo dataset, las corridas anteriores movían una métrica a costa de la otra. v125 es la primera en la que la validación queda equilibrada (precisión 0.860 y recall 0.880) y la prueba mantiene precisión alta y sube el recall frente a la corrida de solo zoom 0.2.

| Corrida | Qué se había cambiado | Precisión val. | Recall val. | mAP50 val. | Precisión prueba | Recall prueba | mAP50 prueba |
|---|---|---:|---:|---:|---:|---:|---:|
| v122 | 640 px y zoom 0.2 | 0.763 | 0.905 | 0.877 | 0.737 | 0.622 | 0.758 |
| v123 | zoom 0.3 y mosaico cerrado 10 épocas | 0.983 | 0.667 | 0.876 | 0.592 | 0.667 | 0.726 |
| v124 | zoom 0.25, mosaico siempre activo | 0.910 | 0.762 | 0.904 | 0.694 | 0.622 | 0.702 |
| v125 | zoom 0.2, mosaico cerrado 10 épocas, tono fijo | 0.860 | 0.880 | 0.950 | 0.731 | 0.711 | 0.757 |

Lectura corta de esa tabla: v122 veía muchas plantas y marcaba de más. v123 casi no se equivocaba en las 9 fotos fáciles y dejaba de ver una de cada tres. v124 quedó en medio en validación y perdió en prueba. v125 junta el zoom que devuelve el recall con el cierre de mosaico que ajusta las cajas, y en prueba el recall pasa de 0.622 a 0.711 sin soltar la precisión.

## 8. Qué se puede afirmar

Se puede afirmar que el estrés se etiquetó sobre recortes RGB del ortomosaico, con el amarillo foliar realzado por saturación, brillo y un giro de tono de −4°, y con el surco entre hileras enmascarado en la vista de marcado para no confundirlo con la hoja seca. La etiqueta es un rectángulo de una sola clase. El modelo v125, pesado en la época 27, alcanza en prueba una precisión de 0.731, un recall de 0.711 y un mAP50 de 0.757.

Conviene no presentar el mAP50 de 0.950 como el desempeño en cualquier hilera del lote. Esa cifra es la validación de 9 recortes elegidos porque el estrés ya quedaba bien marcado. El desempeño en recortes no usados para entrenar es el de la columna de prueba.

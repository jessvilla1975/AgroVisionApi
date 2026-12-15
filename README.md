# AgroVision

Aplicación web para analizar ortomosaicos RGB georreferenciados de cultivos de caña de azúcar. El GeoTIFF se carga, se divide en teselas, se preprocesa y un modelo YOLO detecta piedras, malezas o zonas de estrés. Las detecciones se dibujan sobre el mapa y se pueden exportar en el ortomosaico etiquetado.

AgroVision no genera el ortomosaico: el vuelo y la fotogrametría se hacen por fuera. La aplicación recibe el GeoTIFF ya terminado.

## Demo

Video del recorrido por la aplicación: [demo de AgroVision](https://drive.google.com/drive/u/0/folders/17EaCrIdYWWcFQU8LQ2Hx_QRbPosFbv9_).

## Datasets

Los modelos se entrenaron con estos conjuntos de datos, publicados en Roboflow Universe:

| Clase | Dataset |
|---|---|
| Piedras | [StonesMulticlases 2](https://universe.roboflow.com/pruebas-ua2g9/stonesmulticlases-2-qr1jm) |
| Malezas | [WeedsSmall](https://universe.roboflow.com/pruebas-ua2g9/weedssmall) |
| Estrés (posibles plagas) | [AgroVisionApi SickPlants 2](https://universe.roboflow.com/pruebas-ua2g9/agrovisionapi-sickplants-2-b9abz) |

## Pantallas

| Pantalla | Función |
|---|---|
| Dashboard | Resumen de detecciones, confianza y mejor modelo de cada clase |
| Proyectos | Creación del lote y carga del GeoTIFF |
| Preprocesamiento | Ajuste de luz y color de las teselas según la clase a detectar |
| Detección | Ejecución del modelo, polígonos sobre el mapa y descarga del ortomosaico etiquetado |
| Entrenar modelo | Entrenamiento YOLO con un dataset propio |
| Resultados de modelos | Métricas, curvas y revisión de etiquetas de cada entrenamiento |
| Evolución de modelos | Seguimiento del entrenamiento en curso: épocas, métricas y uso de hardware |

Usuario inicial: `admin` / `admin`. Se recomienda cambiar la contraseña después del primer ingreso.

## Requisitos

- [Node.js](https://nodejs.org/) 18 o superior
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) en ejecución (PostgreSQL local)
- Python 3.12 con las librerías de `requirements.txt` (preprocesamiento, detección y entrenamiento)
- Token público de [Mapbox](https://account.mapbox.com/access-tokens/)

La detección usa la GPU si el entorno de Python tiene CUDA. Si `TRAINING_PYTHON` no está definido, el entrenamiento usa el entorno `weeds-gpu` de Miniconda (`C:\Users\<usuario>\miniconda3\envs\weeds-gpu\python.exe`).

## Instalación local

Dependencias de Node, desde la raíz del repositorio:

```bash
cd server
npm install
cd ../client
npm install
```

Dependencias de Python, desde la raíz:

```bash
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
pip install -r requirements.txt
```

Sin GPU basta con `pip install -r requirements.txt`; PyTorch usa la CPU.

Archivos de entorno:

```bash
copy client\.env.example client\.env
copy server\.env.example server\.env
```

En `client/.env`, reemplazar `pk.tu_token_aqui` por el token de Mapbox. Si la aplicación se abre desde la IP de la red local, agregar esa URL en las restricciones del token. Mapbox no acepta direcciones IP en esa lista, así que para una IP pública las restricciones deben quedar vacías.

Los pesos `.pt` no están en el repositorio. Para detectar se necesitan, como mínimo, estas carpetas con `weights/best.pt` y `results.csv`:

```text
models/stones/runs/<version>/
models/weeds/runs/<version>/
models/stress/runs/<version>/
```

La pantalla Detección solo lista las versiones que tienen ambos archivos.

## Ejecución local

Ejecutar `iniciar_agrovision.bat`. El script levanta PostgreSQL con `docker-compose.local.yml`, inicia el API en el puerto 4000 y Vite en el puerto 3000, y abre el navegador en `http://<ip-local>:3000`.

`docker compose up` sin parámetros construye la imagen de producción (API y cliente en el puerto 8080), por lo que no se usa para desarrollo local.

Arranque manual:

```bash
docker compose -f docker-compose.local.yml up -d postgres
```

```bash
cd server
node index.js
```

```bash
cd client
npm run dev
```

La aplicación queda en `http://localhost:3000`.

PostgreSQL: puerto 5432, base `agrovision`, usuario `agrovision_user`, contraseña `agrovision_pass`. El usuario `admin` se crea en el primer arranque.

## Uso

1. Ingresar con `admin` / `admin`.
2. En **Proyectos**, escribir un nombre y pulsar `+`.
3. Arrastrar un GeoTIFF georreferenciado. El panel muestra el avance de la carga y el mapa se acerca al lote cuando el ortomosaico queda ubicado.
4. En **Preprocesamiento**, elegir el pipeline de la clase (Piedras, Malezas o Estrés) y ejecutarlo.
5. En **Detección**, elegir el modelo y la versión, y ejecutar. Los polígonos aparecen sobre el ortomosaico y desde ahí se descarga el GeoTIFF etiquetado.
6. En **Dashboard** se consultan los lotes procesados, con filtro por proyecto o por clase.
7. **Entrenar modelo**, **Resultados de modelos** y **Evolución de modelos** permiten crear nuevas versiones y revisar su mAP50, precisión y recall.

Cada clase puede manejarse en un proyecto distinto, cargando el mismo GeoTIFF y preprocesándolo con el pipeline correspondiente.

Los proyectos locales se guardan en `datasets/<nombre>/`, carpeta que no se sube a Git.

## Entrenamiento por terminal

`scripts/train_model.py` hace lo mismo que la pantalla **Entrenar modelo** y registra la versión en el catálogo. La ruta del dataset es obligatoria y debe contener `data.yaml`.

```powershell
python scripts/train_model.py stones "C:\ruta\al\dataset" --epochs 120
python scripts/train_model.py weeds "C:\ruta\al\dataset" --task segmentation --epochs 120
python scripts/train_model.py stress "C:\ruta\al\dataset" --version stress_v2 --epochs 120
```

Valores por defecto: GPU `0` si CUDA está disponible, `batch=16` e imágenes de 640 px. Los modelos de detección se guardan en `models/<modelo>/runs/<versión>` y los de segmentación en `models/<modelo>/segmentation/runs/<versión>`.

## Despliegue en producción (VM)

`docker-compose.yml` construye la aplicación completa: el cliente compilado se sirve junto con el API en el puerto 8080. Los modelos se montan desde `./models` y los proyectos se guardan en el volumen `datasets`.

En la raíz del repositorio, crear un archivo `.env` con el token que Vite incluye en la compilación:

```text
VITE_MAPBOX_TOKEN=pk.tu_token_aqui
```

Construir y levantar:

```bash
sudo docker compose up -d --build
```

Verificación:

```bash
curl -s http://localhost:8080/api/health
```

La respuesta esperada es `{"ok":true}`. La interfaz queda disponible en `http://<ip-externa>:8080`.

La arquitectura por capas está descrita en [ARCHITECTURE.md](ARCHITECTURE.md).

## Pruebas

```bash
cd server && npm test
cd client && npm test
```

## Licencia

Uso privado.

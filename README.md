# AgroVision

Aplicación web para analizar ortomosaicos RGB de caña de azúcar que ya vienen georreferenciados. El GeoTIFF se sube, se parte en teselas, se preprocesa y un modelo YOLO marca piedras, malezas o estrés. Los hallazgos se dibujan sobre el mapa y se pueden exportar en el ortomosaico etiquetado.

AgroVision no genera el ortomosaico. El vuelo y la fotogrametría se hacen fuera de esta aplicación. Aquí entra el GeoTIFF terminado.

## Demo

El recorrido de la aplicación está en este video: [demo de AgroVision](https://drive.google.com/drive/u/0/folders/17EaCrIdYWWcFQU8LQ2Hx_QRbPosFbv9_).

## Qué hace cada pantalla

| Pantalla | Para qué sirve |
|---|---|
| Dashboard | Resume detecciones, confianza y el mejor modelo de cada tipo |
| Proyectos | Crea el lote y sube el GeoTIFF. El mapa se acerca cuando el ortomosaico ya está colocado |
| Preprocesamiento | Ajusta luz y color de las teselas según la clase que se va a detectar |
| Detección | Ejecuta el modelo, muestra los polígonos en el mapa y descarga el ortomosaico etiquetado |
| Entrenar modelo | Lanza un entrenamiento YOLO con un dataset propio |
| Resultados de modelos | Compara métricas, curvas y la revisión de etiquetas de cada entrenamiento |
| Evolución de modelos | Sigue el entrenamiento en curso: épocas, métricas y uso de hardware |

El ingreso es `admin` / `admin`. Cámbialo después del primer uso real.

## Requisitos

- [Node.js](https://nodejs.org/) 18 o superior
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) en ejecución, para PostgreSQL en local
- Python 3.12 con las librerías de `requirements.txt`, para preprocesar, detectar y entrenar en la máquina local
- Un token público de [Mapbox](https://account.mapbox.com/access-tokens/)

En local, la detección usa la GPU si el Python elegido tiene CUDA. El entrenamiento busca solo el entorno `weeds-gpu` de Miniconda (`C:\Users\<usuario>\miniconda3\envs\weeds-gpu\python.exe`) cuando `TRAINING_PYTHON` no está definido.

## Instalación local

Desde la raíz del repositorio:

```bash
cd server
npm install
cd ../client
npm install
```

Python, desde la raíz:

```bash
pip install torch torchvision --index-url https://download.pytorch.org/whl/cu128
pip install -r requirements.txt
```

Sin GPU, basta con `pip install -r requirements.txt`. PyTorch usará la CPU.

Copia los ejemplos de entorno y completa el token:

```bash
copy client\.env.example client\.env
copy server\.env.example server\.env
```

En `client/.env` reemplaza `pk.tu_token_aqui` por el token de Mapbox. Vite solo lee `client/.env`. Si abres la aplicación por la IP de la red local, agrega esa URL en las restricciones del token. Mapbox no acepta direcciones IP en esa lista: para una IP pública, deja las restricciones vacías.

Los pesos `.pt` no viajan con el repositorio. Para detectar hacen falta, como mínimo, estas carpetas con `weights/best.pt` y `results.csv`:

```text
models/stones/runs/<version>/
models/weeds/runs/<version>/
models/stress/runs/<version>/
```

El selector de la pantalla Detección muestra las versiones que tienen ambos archivos.

## Arranque local

Doble clic en `iniciar_agrovision.bat`.

El script levanta solo PostgreSQL con `docker-compose.local.yml`, abre el API en el puerto 4000, abre Vite en el puerto 3000 y lanza el navegador en `http://<ip-local>:3000`.

No uses `docker compose up` a secas en la PC. `docker-compose.yml` construye la imagen de producción, con el cliente compilado y el API en el puerto 8080.

Para arrancar a mano:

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

Abre `http://localhost:3000`.

PostgreSQL queda en el puerto 5432, base `agrovision`, usuario `agrovision_user`, contraseña `agrovision_pass`. El primer arranque crea el usuario `admin`.

## Uso

1. Entra con `admin` / `admin`.
2. En **Proyectos**, escribe un nombre y pulsa `+`.
3. Arrastra un GeoTIFF georreferenciado. La barra del panel sigue la subida. Cuando el mapa llega al lote y la imagen todavía no está, aparece **Ubicando el ortomosaico en el mapa**. El acercamiento empieza cuando el ortomosaico ya está colocado.
4. En **Preprocesamiento**, elige el pipeline de la clase (Piedras, Malezas o Estrés) y ejecútalo. Las teselas quedan listas para el modelo.
5. En **Detección**, elige el modelo y la versión, y ejecuta. Los polígonos aparecen sobre el ortomosaico. Desde ahí se descarga el GeoTIFF etiquetado.
6. **Dashboard** reúne los lotes ya procesados. Se puede filtrar por proyecto o por clase.
7. **Entrenar modelo**, **Resultados de modelos** y **Evolución de modelos** sirven para crear una versión nueva y revisar su mAP50, precisión y recall.

Cada clase puede vivir en su propio proyecto. El mismo GeoTIFF se vuelve a subir y se preprocesa con el pipeline de esa clase.

Los proyectos locales se guardan en `datasets/<nombre>/`. Esa carpeta no se sube a Git.

## Entrenar desde la terminal

La pantalla **Entrenar modelo** cubre el caso habitual. El script `scripts/train_model.py` hace lo mismo e instala la versión en el catálogo. La ruta del dataset es obligatoria y tiene que contener `data.yaml`.

```powershell
python scripts/train_model.py stones "C:\ruta\al\dataset" --epochs 120
python scripts/train_model.py weeds "C:\ruta\al\dataset" --task segmentation --epochs 120
python scripts/train_model.py stress "C:\ruta\al\dataset" --version stress_v2 --epochs 120
```

Por defecto usa la GPU `0` si CUDA está disponible, `batch=16` e imágenes de 640 px. Una detección queda en `models/<modelo>/runs/<versión>` y una segmentación en `models/<modelo>/segmentation/runs/<versión>`.

## Producción en una VM

`docker-compose.yml` construye la aplicación completa. El cliente queda compilado dentro de la imagen y se sirve junto con el API en el puerto 8080. Los modelos se montan desde `./models` y los proyectos van al volumen `datasets`.

En la raíz del clon, crea un `.env` con el token que Vite hornea durante la construcción:

```text
VITE_MAPBOX_TOKEN=pk.tu_token_aqui
```

Luego:

```bash
sudo docker compose up -d --build
```

Comprueba `curl -s http://localhost:8080/api/health`. Tiene que responder `{"ok":true}`. La interfaz queda en `http://<ip-externa>:8080`.

Un `git pull` no actualiza la interfaz. Los cambios de código entran con otro `sudo docker compose up -d --build`. La capa de PyTorch se reutiliza si `requirements.txt` no cambió.

La IP externa de la VM cambia al apagarla. Mapbox no permite anotar una IP en las restricciones del token. Si el mapa sale en blanco, deja vacía la lista de URLs permitidas de ese token y recarga con Ctrl+F5.

## Estructura

```text
client/                 React + Vite
server/                 API Express, WebSocket y casos de uso
datasets/               Proyectos locales. No se versiona
models/                 Entrenamientos YOLO. Los .pt no se versionan
scripts/                Entrenamiento y utilidades por terminal
docker-compose.local.yml    Solo PostgreSQL, para la PC
docker-compose.yml          Aplicación de producción
requirements.txt            Python de detección, preproceso y entrenamiento
iniciar_agrovision.bat      Arranque local en Windows
```

La arquitectura por capas está en [ARCHITECTURE.md](ARCHITECTURE.md).

## Pruebas

```bash
cd server && npm test
cd client && npm test
```

## Licencia

Uso privado.

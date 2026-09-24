# AgroVision

Interfaz web para procesamiento de ortomosaicos. Permite subir fotos aéreas de drones, visualizar sus posiciones GPS en un mapa interactivo, ejecutar el procesamiento fotogramétrico y descargar los resultados.

## Características

- **Gestión de proyectos**: crear y seleccionar proyectos independientes
- **Carga de fotos**: drag & drop o selección de archivos con extracción automática de coordenadas GPS del EXIF
- **Mapa interactivo**: posición de cada foto sobre mapa satelital Mapbox GL ([Mapbox](https://www.mapbox.com/))
- **Procesamiento fotogramétrico**: ejecución del contenedor Docker con parámetros configurados
- **Progreso en tiempo real**: barra de progreso con porcentaje, etapa actual y logs del proceso via WebSocket
- **Vista previa de resultados**: galería de imágenes de estadísticas (overlap, matchgraph, topview, etc.) con lightbox
- **Archivos generados**: monitoreo en tiempo real de los archivos que se van creando durante el procesamiento
- **Descargas**: ortomosaico (.tif), DSM, DTM y reporte PDF

## Requisitos previos

- [Node.js](https://nodejs.org/) v18 o superior
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) instalado y corriendo
- Imagen Docker de procesamiento (por defecto `agrovision-local:v1.0.0`). Construirla desde el repo ODM del equipo o cargarla localmente. Opcional: variable de entorno `ODM_DOCKER_IMAGE` para usar otro nombre/tag.
- PostgreSQL vía Docker Compose (incluido en este repo)

## Estructura del proyecto

```
AgroVision/
├── client/                  # Frontend React + Vite
│   ├── src/
│   │   ├── components/      # Componentes de la interfaz
│   │   │   ├── Header.jsx
│   │   │   ├── ProjectSelector.jsx
│   │   │   ├── PhotoUpload.jsx
│   │   │   ├── MapView.jsx
│   │   │   ├── ProcessControl.jsx
│   │   │   ├── LogViewer.jsx
│   │   │   ├── StatsGallery.jsx
│   │   │   ├── FilesPanel.jsx
│   │   │   ├── DownloadPanel.jsx
│   │   │   └── ImageLightbox.jsx
│   │   ├── hooks/
│   │   │   └── useWebSocket.js
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
├── server/                  # Backend Node.js + Express
│   ├── index.js
│   └── package.json
├── datasets/                # Proyectos (no se sube al repo)
│   └── <nombre_proyecto>/
│       ├── images/          # Fotos del dron
│       ├── odm_orthophoto/  # Ortomosaico generado
│       ├── odm_dem/         # DSM y DTM
│       ├── odm_report/      # Reporte PDF
│       └── opensfm/         # Reconstrucción y estadísticas
├── .gitignore
└── README.md
```

## Instalación

1. Clonar el repositorio:
   ```bash
   git clone <url-del-repositorio>
   cd AgroVision
   ```

2. Instalar dependencias del servidor:
   ```bash
   cd server
   npm install
   ```

3. Instalar dependencias del cliente:
   ```bash
   cd ../client
   npm install
   ```

4. Crear la carpeta de datasets (si no existe):
   ```bash
   mkdir ../datasets
   ```

## Uso

### Iniciar la aplicación

#### Opción rápida (recomendada en Windows)

Haz doble clic en:

```bash
iniciar_agrovision.bat
```

Este ejecutable:
- Levanta PostgreSQL con Docker Compose
- Abre backend y frontend en ventanas separadas
- Abre el navegador automáticamente en `http://<tu-ip-local>:3000`

#### Opción manual

Abrir tres terminales en la raíz del proyecto:

**Terminal 1 - Base de datos PostgreSQL (Docker):**
```bash
docker compose up -d
```

Esto levanta una instancia de PostgreSQL con:
- Base de datos: `agrovision`
- Usuario: `agrovision_user`
- Password: `agrovision_pass`
- Puerto: `5432`

Además se crea automáticamente el usuario inicial de login:
- Usuario: `admin`
- Password: `admin`

**Terminal 2 - Backend (puerto 4000):**
```bash
cd server
node index.js
```

**Terminal 3 - Frontend (puerto 3000):**
```bash
cd client
npx vite
```

Abrir el navegador en **http://localhost:3000**

Primero aparecerá la pantalla de login. Ingresar con `admin/admin`.

### Entrenar e instalar modelos YOLO

El comando `scripts/train_model.py` entrena e instala automáticamente una
versión en el catálogo de AgroVision. Acepta `stones` (o `stone`), `weeds` y
`stress`; si no se indica `--version`, genera una versión con fecha y hora.

```powershell
python scripts/train_model.py stones "C:\ruta\exacta\al\dataset" --epochs 120
python scripts/train_model.py weeds "C:\ruta\exacta\al\dataset" --task segmentation --epochs 120
python scripts/train_model.py stress "C:\ruta\exacta\al\dataset" --version stress_v2 --epochs 120
```

La ruta del dataset es obligatoria. El comando nunca selecciona automáticamente
otra carpeta: utiliza únicamente el directorio indicado, que debe contener
`data.yaml`.

Por defecto usa la GPU `0` cuando CUDA está disponible, `batch=16` e
imágenes de 640 px. Las opciones pueden ajustarse, por ejemplo:

```powershell
python scripts/train_model.py stones "C:\ruta\exacta\al\dataset" --batch 8 --imgsz 1024 --device 0
```

Las versiones de detección quedan en `models/<modelo>/runs/<versión>` y las
de segmentación en `models/<modelo>/segmentation/runs/<versión>`. El selector
de modelos las descubre automáticamente.

### Flujo de trabajo

1. **Crear proyecto**: escribir un nombre y presionar `+` en el panel lateral
2. **Subir fotos**: arrastrar las imágenes JPG del dron al área de carga (deben contener datos GPS en el EXIF)
3. **Verificar posiciones**: las fotos aparecen como puntos en el mapa; hacer clic en cada punto para ver detalles
4. **Procesar**: presionar "Procesar Ortomosaico" y esperar a que Docker termine el proceso
5. **Monitorear**: observar el progreso en la barra, los logs en la consola y las imágenes de estadísticas a medida que se generan
6. **Descargar**: una vez completado, descargar el ortomosaico, DSM, DTM o el reporte desde el panel de descargas

### Parámetros de procesamiento

En la pantalla **Generar ortomosaico** puedes elegir la calidad antes de pulsar procesar. El backend usa `POST /api/projects/:id/process` con JSON `{ "quality": "alta" | "media" | "rapida" }` y, por si el body no llega, el mismo valor en query: `?quality=rapida`.

| Preset | Argumentos ODM principales | Notas |
|--------|---------------------------|--------|
| **Alta** | `--dsm --dtm`, orto 2 cm/px, `high` / `high` | Máximo detalle; más lento. |
| **Media** | `--dsm --dtm`, orto 5 cm/px, `medium` / `medium` | Equilibrado. |
| **Rápida** | solo `--fast-orthophoto` | Igual en espíritu a la prueba manual ODM; el resto queda por defecto del motor (no fuerza DSM/resolución en la línea de comandos). |

Ejemplo de comando para calidad **alta** (la imagen Docker es configurable con `ODM_DOCKER_IMAGE`):

```bash
docker run --rm \
  -v "<ruta_datasets>:/datasets" \
  agrovision-local:v1.0.0 \
  --project-path /datasets <nombre_proyecto> \
  --dsm --dtm \
  --orthophoto-resolution 2 \
  --pc-quality high \
  --feature-quality high
```

Opcional: `GET /api/process/quality-presets` devuelve la lista de `{ id, label }` para la UI o integraciones.
## Tecnologías

| Componente | Tecnología |
|------------|------------|
| Frontend | React 18, Vite, Mapbox GL JS, react-map-gl |
| Backend | Node.js, Express, WebSocket (ws) |
| Procesamiento | Motor fotogramétrico via Docker |
| Extracción EXIF | exif-parser |
| Monitoreo de archivos | chokidar |
| Mapas base | Mapbox (requiere `VITE_MAPBOX_TOKEN` en el cliente) |

## Notas

- Docker Desktop debe estar en ejecución antes de iniciar un procesamiento
- El tiempo de procesamiento depende de la cantidad de fotos y los recursos del equipo (puede tardar desde minutos hasta horas)
- Las fotos deben tener datos GPS embebidos en el EXIF para que se visualicen en el mapa
- Los archivos generados (ortomosaicos, nubes de puntos, modelos 3D) pueden ocupar varios GB por proyecto

## Licencia

Este proyecto es de uso privado.

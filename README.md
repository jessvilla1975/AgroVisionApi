# AgroVisionApi

Sistema de deteccion de piedras en cultivos de cana de azucar con API en FastAPI, frontend en React y modelo YOLO entrenado localmente.

## Objetivo

Esta aplicacion integra un flujo completo de:

- autenticacion basica para pruebas internas,
- carga de imagen desde interfaz web,
- inferencia con modelo YOLO de piedras,
- visualizacion y descarga de imagen anotada,
- retorno estructurado de detecciones (clase, confianza y coordenadas).

## Stack tecnico

- Backend: FastAPI + Uvicorn
- Frontend: React + Vite
- Vision por computadora: Ultralytics YOLO
- Lenguaje principal: Python 3.13

## Estructura del repositorio

```text
AgrovisionApi/
  backend/
    main.py
    auth.py
    detection.py
    schemas.py
  frontend/
    src/
      App.jsx
      api.js
      styles.css
    package.json
  data/
    uploads/
    outputs/
  models/
    stones/
      Agrovisionapi-stones.v2-stones.yolov8/
      runs/
  iniciar_agrovisionapi.bat
  iniciar_agrovisionapi.ps1
  requirements.txt
  README.md
```

## Requisitos

- Windows 10/11
- Python 3.13
- Node.js 18 o superior
- npm

Para entrenamiento e inferencia acelerada se recomienda GPU NVIDIA con CUDA.

## Configuracion local

### 1) Clonar el repositorio

```bash
git clone git@github.com:jessvilla1975/AgroVisionApi.git
cd AgroVisionApi
```

### 2) Crear y activar entorno virtual

```bash
python -m venv .venv
```

PowerShell:

```bash
.\.venv\Scripts\Activate.ps1
```

CMD:

```bash
.\.venv\Scripts\activate.bat
```

### 3) Instalar dependencias de Python

```bash
pip install --upgrade pip
pip install -r requirements.txt
```

### 4) Instalar dependencias del frontend

```bash
cd frontend
npm install
cd ..
```

## Ejecucion del sistema

### Opcion A: inicio automatico (Windows)

- `iniciar_agrovisionapi.bat`
- `iniciar_agrovisionapi.ps1`

Ambos scripts levantan backend y frontend para uso local.

### Opcion B: inicio manual

Terminal 1 (backend):

```bash
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

Terminal 2 (frontend):

```bash
cd frontend
npm run dev
```

URLs locales:

- Frontend: `http://localhost:3000`
- Backend: `http://localhost:8000`
- Swagger: `http://localhost:8000/docs`

## Modelo de deteccion

El backend carga el modelo entrenado desde:

`models/stones/runs/stones_v1/weights/best.pt`

Si el archivo no existe, el endpoint de prediccion responde error `500` indicando la ruta faltante.

## Credenciales de prueba

- Usuario: `admin`
- Contrasena: `admin`

## Endpoints disponibles

- `GET /health`
- `POST /auth/login`
- `GET /auth/me` (requiere `Authorization: Bearer <token>`)
- `GET /ui/navigation` (requiere `Authorization: Bearer <token>`)
- `POST /pipeline/stones/predict` (requiere token + archivo multipart)

## Ejemplo de uso API (PowerShell)

### Login

```bash
$body = @{ username = "admin"; password = "admin" } | ConvertTo-Json
$login = Invoke-RestMethod -Uri "http://localhost:8000/auth/login" -Method POST -ContentType "application/json" -Body $body
$token = $login.access_token
```

### Prediccion

```bash
$headers = @{ Authorization = "Bearer $token" }
Invoke-RestMethod -Uri "http://localhost:8000/pipeline/stones/predict?conf=0.25" -Method POST -Headers $headers -Form @{ file = Get-Item "C:\ruta\imagen.jpg" }
```

## Formato de respuesta de prediccion

La respuesta incluye:

- `filename`
- `total_detections`
- `detections[]` con `cls_id`, `cls_name`, `confidence` y `bbox` (`x1`, `y1`, `x2`, `y2`)
- `annotated_image_url` para visualizar o descargar el resultado anotado

## Dataset y entrenamiento

El dataset de piedras se encuentra en:

`models/stones/Agrovisionapi-stones.v2-stones.yolov8/`

Entrenamiento base de referencia:

```bash
python -c "from ultralytics import YOLO; model=YOLO('yolov8s.pt'); model.train(data=r'C:/Users/User/Desktop/orto/AgrovisionApi/models/stones/Agrovisionapi-stones.v2-stones.yolov8/data.yaml', epochs=120, imgsz=960, batch=8, device=0, workers=4, project=r'C:/Users/User/Desktop/orto/AgrovisionApi/models/stones/runs', name='stones_v1')"
```

Validacion del modelo:

```bash
python -c "from ultralytics import YOLO; model=YOLO(r'C:/Users/User/Desktop/orto/AgrovisionApi/models/stones/runs/stones_v1/weights/best.pt'); model.val(data=r'C:/Users/User/Desktop/orto/AgrovisionApi/models/stones/Agrovisionapi-stones.v2-stones.yolov8/data.yaml', device=0)"
```



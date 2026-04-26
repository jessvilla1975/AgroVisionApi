# AgroVisionApi

Flujo de entrenamiento/inferencia para deteccion de objetos en cultivos de cana de azucar.


## Requisitos

- Windows 10/11 (tambien funciona en Linux con cambios minimos de rutas)
- Python 3.13
- GPU NVIDIA con CUDA (recomendado para entrenamiento)
- Git

## Estructura del proyecto

```text
AgrovisionApi/
  models/
    stones/
      Agrovisionapi-stones.v2-stones.yolov8/
      runs/
  README.md
  requirements.txt
```

## Instalacion

1. Clonar repositorio:

```bash
git clone git@github.com:jessvilla1975/AgroVisionApi.git
cd AgroVisionApi
```

2. Crear entorno virtual:

```bash
python -m venv .venv
```

3. Activar entorno:

- PowerShell:

```bash
.\.venv\Scripts\Activate.ps1
```

- CMD:

```bash
.\.venv\Scripts\activate.bat
```

4. Instalar dependencias:

```bash
pip install --upgrade pip
pip install -r requirements.txt
```

## Dataset (Roboflow YOLOv8)

Para entrenamiento con Ultralytics YOLO, usar export de Roboflow en formato `YOLOv8`.

El archivo `data.yaml` debe apuntar asi:

```yaml
train: train/images
val: valid/images
test: test/images
nc: 2
names: ['stones', 'weeds']
```

## Entrenamiento

Comando recomendado inicial (GPU):

```bash
python -c "from ultralytics import YOLO; model=YOLO('yolov8s.pt'); model.train(data=r'C:/ruta/a/data.yaml', epochs=120, imgsz=960, batch=8, device=0, workers=4, project=r'C:/ruta/a/runs', name='stones_v1')"
```

Ejemplo con la estructura actual:

```bash
python -c "from ultralytics import YOLO; model=YOLO('yolov8s.pt'); model.train(data=r'C:/Users/User/Desktop/orto/AgrovisionApi/models/stones/Agrovisionapi-stones.v2-stones.yolov8/data.yaml', epochs=120, imgsz=960, batch=8, device=0, workers=4, project=r'C:/Users/User/Desktop/orto/AgrovisionApi/models/stones/runs', name='stones_v1')"
```

## Validacion

```bash
python -c "from ultralytics import YOLO; model=YOLO(r'C:/Users/User/Desktop/orto/AgrovisionApi/models/stones/runs/stones_v1/weights/best.pt'); model.val(data=r'C:/Users/User/Desktop/orto/AgrovisionApi/models/stones/Agrovisionapi-stones.v2-stones.yolov8/data.yaml', device=0)"
```

## Inferencia

```bash
python -c "from ultralytics import YOLO; model=YOLO(r'C:/Users/User/Desktop/orto/AgrovisionApi/models/stones/runs/stones_v1/weights/best.pt'); model.predict(source=r'C:/ruta/a/imagenes', conf=0.25, save=True, project=r'C:/ruta/salidas', name='predict_stones')"
```

## Backend base para la app web

Se incluye un backend con FastAPI en `backend/` para soportar:

- Login inicial (usuario demo)
- Datos para navbar/sidebar
- Carga de imagen y deteccion de piedras con el modelo entrenado

### Ejecutar backend

```bash
uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

### Frontend React

```bash
cd frontend
npm install
npm run dev
```

Frontend: `http://localhost:3000`  
Backend: `http://localhost:8000`

### Arranque con un doble clic (Windows)

- Archivo: `iniciar_agrovisionapi.bat`
- También disponible: `iniciar_agrovisionapi.ps1`

Este ejecutable inicia backend y frontend automaticamente para correr la app completa en localhost.

### Credenciales demo

- Usuario: `admin`
- Password: `admin`

### Endpoints principales

- `GET /health`
- `POST /auth/login`
- `GET /auth/me` (Bearer token)
- `GET /ui/navigation` (Bearer token)
- `POST /pipeline/stones/predict` (Bearer token + archivo multipart)

### Ejemplo rapido (PowerShell)

1. Login:

```bash
$body = @{ username = "admin"; password = "admin" } | ConvertTo-Json
$login = Invoke-RestMethod -Uri "http://localhost:8000/auth/login" -Method POST -ContentType "application/json" -Body $body
$token = $login.access_token
```

2. Prediccion de una imagen:

```bash
$headers = @{ Authorization = "Bearer $token" }
Invoke-RestMethod -Uri "http://localhost:8000/pipeline/stones/predict?conf=0.25" -Method POST -Headers $headers -Form @{ file = Get-Item "C:\ruta\imagen.jpg" }
```

## Buenas practicas de versionado

- No subir:
  - entornos virtuales (`.venv*`)
  - pesos de modelos (`*.pt`)
  - resultados de entrenamiento (`runs/`)
  - datasets pesados (`models/**/images`, `models/**/labels`)
- Subir solo:
  - codigo fuente
  - scripts
  - configuraciones (`data.yaml` y docs)

## Roadmap sugerido

1. Separar datasets por tarea: piedras, malezas, plagas.
2. Entrenar un modelo por clase y luego unificar en dataset multiclase final.
3. Exponer endpoints API para:
   - carga de imagen
   - inferencia
   - devolucion de cajas y clases en JSON
4. Integrar frontend reutilizando estilos de AgrovisionOrto.

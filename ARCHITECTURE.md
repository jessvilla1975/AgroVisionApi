# Arquitectura

AgroVision separa reglas de negocio, casos de uso, adaptadores técnicos y entrega HTTP/UI.
La regla de dependencias es siempre la misma: **interfaces e infraestructura apuntan a aplicación; aplicación apunta a dominio; el dominio no conoce Express, React, PostgreSQL ni el sistema de archivos**.

Diagramas PlantUML en [`docs/architecture.puml`](docs/architecture.puml):

1. Visión hexagonal (cliente, puertos HTTP/WS, capas y sistemas externos).
2. Backend por capas y bounded contexts.
3. Frontend: shell, features, adapters HTTP y `shared`.
4. Secuencia de preprocesamiento (HTTP + WebSocket + logs en disco).

Para verlos: extensión PlantUML en el editor, o `plantuml docs/architecture.puml`. El archivo contiene cuatro diagramas (`newpage` implícito con varios `@startuml`).

## Backend (`server/`)

`server/index.js` solo carga configuración, crea el contenedor y arranca HTTP. No contiene pipelines.

```
server/
  index.js                          composición
  src/config/                       env, rutas, definiciones de modelos
  src/domain/                       reglas puras
  src/application/                  casos de uso (puertos)
  src/infrastructure/               adaptadores (FS, Docker, Python, WS, PG)
  src/interfaces/http/              routers Express delgados
  src/bootstrap/                    createContainer + createApp
```

### Capas

| Capa | Responsabilidad | Ejemplos |
|---|---|---|
| **Dominio** | Invariantes sin I/O | `ProjectName`, `Credentials`, `DetectionModelSelection`, `OdmQuality`, `TileSpec`, `PreprocessSettings`, `ProcessLogEntry` |
| **Aplicación** | Orquestación contra puertos | autenticar, catálogo de proyectos, teselado, preproceso, ODM, detección, exportar overlay, reemplazar ortomosaico, borrar proyecto, persistir logs |
| **Infraestructura** | Detalle técnico | `DatasetLayout`, `PythonRuntime`, `DockerOdmRunner`, `PythonPreprocessRunner`, `DetectionProcessRunner`, `DetectionOverlayExporter`, `FileSystem*Repository`, `WebSocketEventBus`, `JobSupervisor` |
| **Interfaces HTTP** | Traducir request/response | routers que llaman `useCase.execute(...)` y `sendFile` |

Los logs de proceso se persisten en `logs/<origen>/<proyecto>.log` mediante `RecordProcessLog`. No se exponen en la interfaz de usuario.

Rutas HTTP públicas se mantienen (`/api/auth`, `/api/projects`, `/api/detection`, `/api/process`). El CWD de datasets sigue siendo `path.resolve('../datasets')` salvo `DATASETS_PATH`.

## Frontend (`client/src/`)

El cliente se organiza por **features** (sliced por bounded context) y **shared** para lo transversal.

```
client/src/
  app/                 shell, sesión de workspace, navegación
  features/
    auth/              login + API
    dashboard/         KPIs
    projects/          catálogo, carga de GeoTIFF, sidebar
    preprocessing/     polígonos y pipeline de contraste
    detection/         modelos, piedras, despoblación
    historial/         métricas y recomendaciones
    photogrammetry/    paneles ODM legacy (no montados en el menú actual)
  shared/
    config/            API_BASE_URL, websocketUrl
    http/              cliente HTTP único
    realtime/          WebSocket
    map/               token Mapbox
    ui/                Header, mapa, lightbox, select
```

Las pantallas **no construyen URLs ni hacen `fetch`**. Eso vive en `features/*/api/*`, que usan `shared/http/client`.

`App.jsx` compone autenticación (`useAuth`) y sesión de proyecto (`useWorkspaceSession`). El estado de preprocess y overlay llega por WebSocket y se reparte a las vistas.

## Pruebas

```bash
cd server && npm test
cd client && npm test
```

Backend: `node:test`. Frontend: Vitest, jsdom y React Testing Library.

# Pruebas unitarias de AgroVision

Última corrida registrada: 16 de noviembre de 2026. Las 83 pruebas pasaron. No hubo fallos, errores, pruebas pendientes ni pruebas omitidas.

| Capa | Herramienta | Archivos | Pruebas | Pasaron | Fallaron | Duración |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| Frontend | Vitest 2.1.9 (entorno jsdom) | 14 | 35 | 35 | 0 | 3,514 s |
| Backend | `node:test` (Node.js) | 6 | 48 | 48 | 0 | 0,489 s |
| Total |  | 20 | 83 | 83 | 0 |  |

Vitest cuenta 30 suites en su JSON porque cada bloque `describe` suma como suite. En el backend, el informe TAP deja las suites en 0: Node no las agrupa. El JUnit del servidor sí las agrupa en los 6 archivos.

Para repetirlas:

```bash
cd client && npm test && npm run report
cd server && npm test && npm run report
```

## Dónde está el informe de cada herramienta

| Informe | Ruta |
| --- | --- |
| Frontend, JSON de Vitest (totales, duración y estado de cada prueba) | `client/reports/results.json` |
| Frontend, JUnit | `client/reports/junit.xml` |
| Frontend, visor HTML | `client/reports/junit.html` |
| Backend, TAP (`# tests 48`, `# pass 48`, `# fail 0`) | `server/reports/tap.txt` |
| Backend, JUnit | `server/reports/junit.xml` |
| Backend, visor HTML | `server/reports/junit.html` |

El visor se abre en Chrome o Edge. Si se regenera con `npx xunit-viewer` a secas, la lista de pruebas aprobadas queda oculta. `npm run report` vuelve a generarlo y deja visibles las que pasaron.

## Frontend

35 pruebas, 14 archivos, 0 fallos. Tiempo del JUnit: 3,514 s.

### Navegación y sesión

`src/app/AppShell.test.jsx` (1)

- AppShell cambia de pantalla y cierra la sesión.

`src/shared/ui/Header.test.jsx` (1)

- Header muestra la conexión y alterna el modo claro.

`src/features/auth/components/LoginPage.test.jsx` (2)

- Envía el formulario y muestra el error de ingreso.
- Bloquea el botón mientras entra.

`src/features/auth/hooks/useAuth.test.jsx` (3)

- Recupera la sesión guardada y descarta un valor ilegible.
- Guarda el usuario al entrar y lo borra al salir.
- Muestra el error del servidor sin cambiar de sesión.

### Proyectos, preprocesamiento y detección

`src/features/projects/components/OrthophotoUpload.test.jsx` (2)

- Acepta un único archivo GeoTIFF.
- Ignora archivos que no son TIFF y muestra el progreso.

`src/features/preprocessing/components/PreprocessPanel.test.jsx` (2)

- Guarda la receta de cada clase.
- Cambia la exposición al elegir estrés y envía ese pipeline.

`src/features/detection/api/assetUrls.test.js` (2)

- Codifica el proyecto, la corrida y el nombre de la tesela.
- Trata un ortomosaico ausente como lote sin límites.

`src/features/detection/utils/detectionGeo.test.js` (3)

- Convierte píxeles a coordenadas geográficas.
- Convierte máscaras y cajas sin mezclar representaciones.
- Crea una leyenda única por clase.

### Dashboard, historial y evolución de modelos

`src/features/dashboard/api/dashboardApi.test.js` (5)

- Agrupa por clase, reparte la confianza y no repite teselas.
- Devuelve ceros cuando el lote no tiene detecciones.
- Elige el mejor mAP50 de detección y conserva la segmentación si no hay otra.
- Une proyectos y modelos, y deja vacío un lote cuya detección falla.
- Sigue mostrando los lotes si el catálogo de modelos no responde.

`src/features/historial/historialData.test.js` (3)

- Pide el ortomosaico antes de detectar.
- Clasifica piedras y despoblación por umbral.
- Lee el total de piedras y el porcentaje de despoblación.

`src/features/modelResults/components/trainingMetrics.test.js` (3)

- Nombra la corrida por versión o por dataset cuando hay gemelas.
- Lee validación o prueba y calcula el cambio.
- Pinta cada muestra de la leyenda con un color distinto.

### Cliente HTTP, API y mapa

`src/shared/http/client.test.js` (4)

- Lee el mensaje de error del API.
- Envía JSON y consulta con GET.
- `headOk` responde falso si el servidor no contesta.
- Recupera el nombre del GeoTIFF y descarga el archivo.

`src/shared/config/api.test.js` (2)

- Arma la ruta aunque el camino no empiece con barra.
- Abre el WebSocket en el puerto del API durante el desarrollo.

`src/shared/map/mapboxConfig.test.js` (2)

- Quita comillas del token y no arma un estilo si falta.
- Usa satélite en proyectos y calles en el mapa base.

## Backend

48 pruebas, 6 archivos, 0 fallos. El TAP cierra con `# pass 48`, `# fail 0`, `# skipped 0` y `# duration_ms 489.0135`. El JUnit agrupa el mismo resultado en 0,533 s.

### Dominio

`server/test/domain.test.js` (7)

- `DetectionModelSelection` acepta una selección válida.
- `DetectionModelSelection` rechaza rutas y tareas desconocidas.
- `ProjectName` normaliza nombres y bloquea traversal.
- `AuthenticateUser` depende del puerto de usuarios y valida credenciales.
- `resolveOdmQuality` valida presets y usa alta por defecto.
- `TileSpec` normaliza tamaño y formato.
- `buildPreprocessSettings` fija jpeg por defecto y pasos de piedras.

### Flujo del proyecto

`server/test/projectFlow.test.js` (19)

- `Credentials` exige usuario y contraseña.
- `ProjectName` limita la longitud y rechaza rutas.
- `ProcessLogEntry` normaliza nivel y proyecto.
- `buildPreprocessSettings` conserva el color de malezas y fuerza los pasos de piedras.
- `summarizeRun` usa las métricas de máscara y descarta un csv vacío.
- `parseSimpleYaml` y `parseReviewCsv` ignoran filas sin imagen.
- `ProjectCatalog` valida el nombre antes de tocar el repositorio.
- `DetectionModelCatalog` resuelve etiqueta y color solo con una selección válida.
- `RecordProcessLog` no persiste un mensaje vacío.
- `GetModelRunDetail` responde 404 cuando la corrida no existe.
- `SplitProjectTiles` normaliza tamaño y formato antes de partir el lote.
- `EnsureProjectPolygons` no vuelve a teselar si los polígonos ya existen.
- `StartOdmProcess` no arranca el proceso si la calidad no existe.
- `ReplaceOrthophoto` exige un GeoTIFF.
- `sendDomainError` distingue una regla de negocio de un fallo interno.
- El ingreso acepta admin, rechaza la clave y no filtra un fallo de base de datos.
- Las definiciones de modelo apuntan a piedras, malezas, estrés y personalizados.
- `DatasetLayout` prefiere el GeoTIFF original y nombra la nube de puntos.
- `removeDirRobust` borra una carpeta temporal del lote.

### Repositorios

`server/test/repositories.test.js` (6)

- `FileSystemModelRepository` descubre y resuelve pesos `best.pt`.
- `FileSystemProjectRepository` informa ortomosaico y teselas.
- `FileSystemProjectRepository` renombra la carpeta del proyecto.
- `FileSystemProcessLogRepository` persiste entradas por origen y proyecto.
- `DatasetLayout` resuelve el ortomosaico original si existe.
- `ModelDetectionStore` lee piedras y despoblación sin I/O en el router.

### Entrenamiento

`server/test/customTraining.test.js` (8)

- `parseRoboflowYaml` lee `names` en lista y splits.
- `classifyLabelLine` distingue caja de polígono.
- `normalizeTrainingConfig` valida la carpeta y acota parámetros.
- `buildRunName` y `estimateEta`.
- `inspectRoboflowDataset` cuenta imágenes y sugiere bounding box.
- `inspectRoboflowDataset` sugiere segmentación si las etiquetas son polígonos.
- `inspectRoboflowDataset` entiende `../train/images` de Roboflow.
- `inspectRoboflowDataset` falla si no hay `data.yaml`.

### Resultados de modelos

`server/test/modelResults.test.js` (3)

- `summarizeRun` elige la época con el mismo criterio que `best.pt`.
- `parseReviewCsv` resume aciertos, no vistas y falsos.
- `FileSystemModelResults` lista entrenamientos y no sale de la carpeta.

### Ejecución

`server/test/runtime.test.js` (5)

- `consumeJsonLines` separa mensajes completos y conserva el resto.
- `PythonRuntime` explica el error de un proceso y no lanza un shell.
- `JobSupervisor` sabe cuándo hay una detección viva y la detiene.
- `WebSocketEventBus` solo envía a los clientes abiertos.
- `cpuPercent` mide el uso entre dos muestras.

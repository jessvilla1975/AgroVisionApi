# Arquitectura

## Backend

El servidor aplica una arquitectura hexagonal incremental bajo `server/src`:

- `domain`: reglas puras de autenticación, proyectos y selección de modelos.
- `application`: casos de uso que dependen de puertos, no de Express, PostgreSQL o el sistema de archivos.
- `infrastructure`: adaptadores de PostgreSQL y repositorios del sistema de archivos.
- `interfaces/http`: routers de Express que traducen HTTP a casos de uso.
- `bootstrap`: composición e inyección de dependencias.

Regla de dependencias: `interfaces/infrastructure -> application -> domain`. El dominio no importa frameworks.

`server/index.js` permanece como punto de composición y contiene temporalmente adaptadores del pipeline heredado
(teselado, preprocesamiento y procesos Python). Las funcionalidades activas de autenticación, catálogo de proyectos
y catálogo de modelos ya atraviesan los puertos hexagonales.

## Frontend

El cliente se organiza por funcionalidad:

- `features/projects`: carga de GeoTIFF, vista de proyectos y acceso a API.
- `features/detection`: API, eventos WebSocket, transformación geográfica y vista de detección.
- `features/preprocessing`: composición del flujo de preprocesamiento.
- `shared`: configuración reutilizable sin conocimiento de una funcionalidad concreta.
- `components`: componentes visuales reutilizables existentes.

Las llamadas HTTP y la conversión píxel/coordenada no viven en los componentes de presentación.

## Pruebas

```bash
cd server && npm test
cd client && npm test
```

Backend usa `node:test`; frontend usa Vitest, jsdom y React Testing Library.

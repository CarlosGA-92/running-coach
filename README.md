# Running Coach

Aplicación web personal para planificar y registrar entrenamientos de carrera. Está construida como una PWA ligera, con almacenamiento local y sincronización cloud opcional.

## Estado y alcance
El repositorio contiene la aplicación cliente, un Cloudflare Worker para integraciones y sincronización, y documentación. La rama principal es la referencia de la versión publicada; el estado desplegado del Worker debe verificarse por separado y no se deduce del contenido del repositorio.

## Funcionalidades
- Calendario y planificación de sesiones.
- Sesiones estructuradas por bloques y objetivos.
- Registro e importación de actividades, con integración Strava.
- Evaluación post-entrenamiento y adaptación del plan.
- Registro de peso y métricas de progreso.
- Rutas, favoritos y asociación con actividades.
- Integración opcional con Intervals.icu y coach asistido.
- Persistencia local, exportación/importación y sincronización cloud mediante Worker y D1.

Consulta [funcionalidades y arquitectura](docs/application-features.md) y [arquitectura](docs/architecture.md).

## Componentes principales
- `index.html`, `style.css`, `app.js`, `core.js`: aplicación web.
- `sync.js`: sincronización de estado.
- `sw.js`, `manifest.webmanifest`: PWA y caché offline.
- `worker.js`: API/puente para Strava, sincronización y servicios asociados.
- `GUIA.md`: guía de uso.
- `docs/`: documentación técnica, seguridad, operaciones y hoja de ruta.

## Uso
Abre la aplicación publicada en el navegador compatible y, si lo deseas, instálala como aplicación web. La guía de usuario explica las funciones generales y las copias de seguridad. Las integraciones externas requieren una configuración previa del propietario en sus respectivas plataformas; no compartas credenciales en el repositorio ni en conversaciones.

## Desarrollo
El proyecto es JavaScript sin un sistema de paquetes npm en el estado actual del repositorio. No hay todavía un conjunto de pruebas automatizadas ni una configuración reproducible de desarrollo local. La incorporación de esas capacidades está planificada y debe preservar la app existente.

Validación sintáctica básica (si Node.js está disponible):
```sh
node --check core.js
node --check app.js
node --check sync.js
node --check worker.js
node --check sw.js
```

No ejecutes estos comandos contra credenciales ni datos reales. Para trabajo técnico, lee primero [AGENTS.md](AGENTS.md).

## Seguridad y privacidad
Este repositorio es público. No añadas datos personales, entrenamientos reales, peso, rutas GPS, coordenadas, tokens, secretos, dumps ni exports. Usa datos sintéticos en ejemplos y pruebas. Consulta [seguridad](docs/security.md), [base de datos](docs/database.md) y [copias de seguridad](docs/backup-and-restore.md).

## Gobernanza de cambios
Trabaja en ramas y Pull Requests. No integres en `main`, despliegues en producción, modifiques D1 de producción, cambies permisos, ejecutes acciones destructivas ni generes costes sin aprobación explícita.

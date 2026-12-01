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

## Desarrollo y pruebas
Requisitos: Node.js 22 o superior y npm. No se requiere Cloudflare, D1, Strava ni credenciales para ejecutar las comprobaciones locales.

```sh
npm install
npm run check:syntax
npm run lint
npm run test:unit
npm run check:pwa
npm run check:secrets
npx playwright install chromium
npm run test:e2e
```

- `lint`: ESLint sobre scripts, tests y configuración de Playwright (no sobre la aplicación existente para evitar una refactorización fuera de alcance).
- `check:syntax`: analiza sintácticamente los JavaScript de cliente y Worker.
- `test:unit`: ejecuta pruebas Node.js sobre lógica pura de `core.js`.
- `check:pwa`: comprueba que los scripts y estilos locales declarados en HTML estén en el precache del Service Worker y que sus versiones coincidan. Actualmente puede emitir un aviso por el desajuste histórico v91/v90; no cambia los recursos.
- `check:secrets`: escanea heurísticamente el historial Git accesible. No imprime valores; ante una coincidencia, detiene el proceso.
- `test:e2e`: ejecuta Playwright sobre un servidor estático local y toma capturas de escritorio/móvil. Son pruebas visuales de humo, no comparación pixel a pixel con snapshots aprobados.

Para ejecutar todas las comprobaciones básicas: `npm test`. La suite E2E se ejecuta por separado mediante `npm run test:e2e`.

## CI
El workflow `.github/workflows/quality.yml` valida Pull Requests dirigidos a `main`. Tiene permisos de solo lectura, no recibe secretos y no despliega. Comprueba sintaxis, tests unitarios, consistencia PWA, secretos en historial y Playwright en Chromium. Los informes/capturas se conservan como artefactos durante 7 días.

## Seguridad y privacidad
Este repositorio es público. No añadas datos personales, entrenamientos reales, peso, rutas GPS, coordenadas, tokens, secretos, dumps ni exports. Usa datos sintéticos en ejemplos y pruebas. Consulta [seguridad](docs/security.md), [base de datos](docs/database.md) y [copias de seguridad](docs/backup-and-restore.md).

## Gobernanza de cambios
Trabaja en ramas y Pull Requests. No integres en `main`, despliegues en producción, modifiques D1 de producción, cambies permisos, ejecutes acciones destructivas ni generes costes sin aprobación explícita. Lee primero [AGENTS.md](AGENTS.md).

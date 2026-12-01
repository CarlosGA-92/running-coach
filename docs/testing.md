# Pruebas y calidad

## Requisitos
- Node.js 22 o superior.
- npm.
- Para E2E: Chromium instalado mediante Playwright.

No se requieren credenciales, Cloudflare, D1 ni conexiones reales a Strava o Intervals.icu.

## Comandos
```sh
npm ci
npm run check:syntax
npm run lint
npm run test:unit
npm run check:pwa
npm run check:secrets
npx playwright install chromium
npm run test:e2e
```

`npm test` ejecuta sintaxis, pruebas unitarias y comprobación PWA. `npm ci` instala exactamente el árbol de dependencias de `package-lock.json` (lockfile v3); no ejecutar `npm install` en CI. ESLint, la detección de secretos y E2E se ejecutan como pasos independientes en CI.

## Análisis estático

ESLint está fijado como dependencia de desarrollo y se aplica a los scripts, tests y configuración de Playwright añadidos en esta fase. No se aplica a `app.js`, `core.js`, `sync.js` ni `worker.js` para evitar que una fase de infraestructura introduzca una limpieza masiva o cambios en la lógica existente.

## Cobertura unitaria actual
Las pruebas usan Node.js Test Runner y cargan directamente `core.js`, que exporta la lógica de dominio sin DOM. Se cubren:
- Conversiones de ritmo/velocidad y formatos de tiempo/distancia.
- Aritmética de fechas y semana.
- Bloques, repeticiones, duración y distancia.
- Creación de sesiones y generación de un plan de mantenimiento.
- Estadísticas de peso con datos sintéticos.

Los datos de ejemplo están en `tests/fixtures/synthetic-state.json`; no corresponden a una persona ni a actividades reales.

## Pruebas Playwright
`playwright.config.cjs` inicia un servidor estático local en el puerto 4173. Las pruebas actuales:
- Arranque limpio y renderizado de la app.
- Navegación por Inicio, Calendario, Entrenar, Progreso y Coach.
- Comprobación de anchura/overflow en móvil (390 × 844).
- Humo visual en escritorio (1440 × 900) y móvil mediante capturas adjuntas al informe.

No se conectan integraciones externas ni se cargan datos personales. Las capturas son artefactos de diagnóstico, no snapshots pixel-perfect; no hay todavía baseline visual aprobada ni pruebas en un iPhone físico.

## Comprobación PWA
`scripts/check-pwa-versions.cjs` compara scripts y hojas de estilo locales declarados en `index.html` con los recursos precargados por `sw.js`. Detecta ausencia de recursos y discrepancias en el parámetro `v`.

En el código actual, el HTML referencia `core.js`, `app.js` y `sync.js` con versión `v=91`, mientras el Service Worker precarga `v=90`. El script lo reporta como **aviso informativo**, para que CI pueda seguir proporcionando resultados útiles sin modificar el comportamiento PWA durante esta fase. La corrección y las pruebas de instalación/actualización/offline quedan pendientes de una fase específica.

## Detección heurística de secretos
`scripts/check-secrets.cjs` inspecciona el historial accesible de Git (todos los commits alcanzables en el checkout) buscando patrones conocidos de tokens, claves privadas y valores asignados a variables de credenciales. Si detecta una coincidencia, falla sin imprimir el contenido; muestra solo commit y archivo.

Es una defensa adicional, no un sustituto de un escáner especializado. Puede producir falsos positivos y no detecta todos los formatos, secretos fragmentados/cifrados ni objetos no alcanzables.

## GitHub Actions
El workflow `.github/workflows/quality.yml` se ejecuta en Pull Requests hacia `main`:
1. Checkout con historial completo para el escaneo.
2. Node.js 22 e instalación de dependencias de desarrollo fijadas en `package.json`.
3. Sintaxis, tests unitarios, PWA y secretos.
4. Instalación de Chromium y tests Playwright.
5. Publicación de informe/capturas como artefactos de 7 días.

Permisos: `contents: read`. No usa secretos, no ejecuta SQL, no contacta con producción y no despliega. El workflow no sustituye la aprobación humana para integrar PRs.

## Publicación GitHub Pages / Jekyll
`_config.yml` excluye de la publicación los tests, scripts, documentación técnica, dependencias npm, package files, configuraciones de pruebas, `AGENTS.md`, `worker.js`, migraciones y configuración backend. `worker.js` no se carga desde el frontend: el cliente usa la URL remota del Worker configurada por el usuario.

La compilación de Jekyll se ha ejecutado en GitHub Actions y la allowlist comprobó que `_site` contiene solo `index.html`, `style.css`, `core.js`, `app.js`, `sync.js`, `sw.js`, `manifest.webmanifest` e iconos 180/192/512.

## Cómo interpretar resultados
- **Fallo de sintaxis/unitarios/E2E:** revisar el test y el código implicado; no corregir automáticamente la lógica deportiva fuera de una fase autorizada.
- **Aviso PWA v91/v90:** problema conocido preexistente. Documentar hasta que se autorice su corrección.
- **Posible secreto:** no copiar el valor a logs, chat ni issues. Identificar el servicio y archivo/commit de forma segura, detener la publicación y rotar la credencial si es real.
- **Fallo de instalación/browser:** revisar compatibilidad de Playwright/Chromium y repetir en el mismo runner antes de atribuirlo a la app.

## Límites
- No se prueba integración real con Strava, Intervals, Cloudflare Worker o D1.
- No se hacen pruebas de restauración, webhooks ni sincronización cloud en esta fase.
- No se prueba instalación PWA real en iOS.
- No se comparan capturas contra un baseline visual previamente aprobado.
- La ejecución local no se ha podido realizar desde el conector GitHub; los resultados de ejecución autoritativos serán los de GitHub Actions una vez abierto el PR.


## Fase 3 — pruebas ampliadas de PWA y regresión
- El checker PWA ahora es bloqueante: `npm run check:pwa` falla ante versiones duplicadas, recursos esenciales fuera del precache, registro del Service Worker sin `updateViaCache: none` o limpieza de caches ajenos/datos locales.
- El Service Worker usa `CACHE_VERSION` como fuente única de versión de caché; el HTML no duplica versiones en query strings.
- E2E usa solo `127.0.0.1` y endpoints `/__test__` del servidor local. Los tests bloquean peticiones HTTPS externas.
- La suite cubre navegación, viewport móvil, registro de peso, registro manual de carrera, valoración de sensaciones, instalación/prerrequisitos de PWA, offline, reconexión, actualización de Service Worker y conservación del estado guardado.
- Las pruebas visuales comparan la navegación de escritorio y móvil con PNG de referencia versionados en el repositorio. No actualizar snapshots automáticamente en CI.
- La actualización de Service Worker elimina exclusivamente caches anteriores con prefijo `rca-static-` y el cache legado conocido `rca-v90`; conserva caches de otras aplicaciones y nunca manipula localStorage ni IndexedDB.


## Resultados Fase 3 — GitHub Actions
Ejecución final #46642414817: `npm ci` correcto; sintaxis y ESLint correctos; 10/10 pruebas unitarias; checker PWA bloqueante correcto; escaneo heurístico sin coincidencias; Playwright Chromium 9/9. Artefacto `playwright-report` disponible durante 7 días. La suite cubre instalación/prerrequisitos de manifest y Service Worker, offline/reconexión, actualización y conservación del almacenamiento local, registro de peso, carrera manual y sensaciones, navegación móvil/escritorio y dos capturas de referencia.

### Comprobaciones pendientes en iPhone físico (Safari/iOS)
1. Después de una futura integración/publicación, abrir la URL en Safari y usar Compartir → Añadir a pantalla de inicio.
2. Abrir desde el icono y confirmar que funciona en modo standalone.
3. Con la app ya abierta al menos una vez, activar modo avión y comprobar que la interfaz y recursos principales cargan; desactivarlo y confirmar reconexión.
4. Antes de comprobar una actualización real, exportar una copia local desde Ajustes. Tras publicar una nueva versión, abrir de nuevo la PWA y comprobar que carreras, pesajes, perfil y calendario siguen presentes.
5. Confirmar que Safari no conserva una versión antigua tras cerrar y volver a abrir la PWA.

Estas comprobaciones no se han realizado desde Chromium ni se deben considerar aprobadas hasta ejecutarlas en un iPhone. No es necesario conectar Strava ni D1 para ellas.

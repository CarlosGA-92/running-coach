# Pruebas y calidad

## Requisitos
- Node.js 22 o superior.
- npm.
- Para E2E: Chromium y WebKit instalados mediante Playwright.

No se requieren credenciales, Cloudflare, D1 ni conexiones reales a Strava o Intervals.icu.

## Comandos
```sh
npm ci
npm run check:syntax
npm run lint
npm run test:unit
npm run test:worker
npm run check:pwa
npm run check:secrets
npx playwright install chromium webkit
npm run test:e2e
```

`npm test` ejecuta sintaxis, pruebas unitarias, pruebas simuladas del Worker y comprobación PWA. `npm run test:worker` importa `worker.js` como módulo y simula `fetch`, D1 y Workers AI; nunca usa servicios reales. `npm ci` instala exactamente el árbol de dependencias de `package-lock.json` (lockfile v3); no ejecutar `npm install` en CI. ESLint, la detección de secretos y E2E se ejecutan como pasos independientes en CI.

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
`playwright.config.cjs` inicia un servidor estático local en el puerto 4173 y ejecuta los flujos funcionales principales en Chromium y WebKit:
- Arranque limpio y renderizado de la app.
- Navegación por Inicio, Calendario, Entrenar, Progreso y Coach.
- Comprobación de anchura/overflow en móvil (390 × 844).
- Registro sintético de peso y carrera manual con valoración de sensaciones.
- En Chromium: instalación/prerrequisitos PWA, offline/reconexión, actualización de Service Worker, persistencia de datos y preservación de caches ajenos.
- En Chromium: dos snapshots de navegación (escritorio y móvil). WebKit no ejecuta esos snapshots ni los tests específicos del ciclo de Service Worker para evitar duplicar cobertura no portable; sí ejecuta los flujos funcionales.

No se conectan integraciones externas ni se cargan datos personales. Los snapshots aprobados cubren la navegación, no todas las pantallas ni la interfaz completa.

## Comprobación PWA

`sw.js` contiene front matter Jekyll y define `CACHE_VERSION` mediante `{{ site.github.build_revision }}`. GitHub Pages sustituye ese valor por el SHA del commit de publicación. La clave `rca-static-<SHA>` y los parámetros `?v=<SHA>` de los recursos locales cambian automáticamente en cada commit; no hay que incrementar una versión manual. El registro usa `updateViaCache: 'none'` para evitar que la caché HTTP retrase la comprobación del script del Service Worker.

El checker bloqueante verifica que:
- El Service Worker usa la variable de build revision y no un literal manual.
- Los scripts y CSS del HTML están en el precache.
- Los recursos esenciales están declarados.
- La caché se nombra a partir de la revisión y el registro usa `updateViaCache: none`.
- El Service Worker no toca localStorage/IndexedDB y solo elimina caches con prefijo propio más el nombre legado conocido.

La limpieza de caches antiguas ocurre después de que la nueva caché se haya instalado correctamente. HTML y recursos estáticos usan network-first con fallback a la caché de Running Coach, para evitar servir JavaScript antiguo junto a HTML nuevo. No se eliminan caches de otras aplicaciones ni datos de usuario. Las respuestas API/OAuth no se cachean.
 
## Detección heurística de secretos
`scripts/check-secrets.cjs` inspecciona el historial accesible de Git (todos los commits alcanzables en el checkout) buscando patrones conocidos de tokens, claves privadas y valores asignados a variables de credenciales. Si detecta una coincidencia, falla sin imprimir el contenido; muestra solo commit y archivo.

Es una defensa adicional, no un sustituto de un escáner especializado. Puede producir falsos positivos y no detecta todos los formatos, secretos fragmentados/cifrados ni objetos no alcanzables. El historial de los tests del Worker contiene 14 valores sintéticos de prueba que coinciden con patrones de tokens; el script permite exclusivamente esos valores exactos y solo en `tests/worker/worker-security.test.cjs`. Cualquier otro valor, ruta o formato sigue siendo bloqueante.

## GitHub Actions
El workflow `.github/workflows/quality.yml` se ejecuta en Pull Requests hacia `main`:
1. Checkout con historial completo para el escaneo.
2. Node.js 22 e instalación de dependencias de desarrollo fijadas en `package.json`.
3. Sintaxis, tests unitarios, PWA y secretos.
4. Instalación de Chromium y WebKit y tests Playwright.
5. Generación de vista previa estática aislada y publicación del preview e informe como artefactos de 7 días.

Permisos: `contents: read`. No usa secretos, no ejecuta SQL, no contacta con producción y no despliega. El workflow no sustituye la aprobación humana para integrar PRs.

## Publicación GitHub Pages / Jekyll
`_config.yml` excluye de la publicación los tests, scripts, documentación técnica, dependencias npm, package files, configuraciones de pruebas, `AGENTS.md`, `worker.js`, migraciones y configuración backend. `worker.js` no se carga desde el frontend: el cliente usa la URL remota del Worker configurada por el usuario.

La compilación de Jekyll se ha ejecutado en GitHub Actions y la allowlist comprobó que `_site` contiene solo `index.html`, `style.css`, `core.js`, `app.js`, `sync.js`, `sw.js`, `manifest.webmanifest` e iconos 180/192/512.

## Cómo interpretar resultados
- **Fallo de sintaxis/unitarios/E2E:** revisar el test y el código implicado; no corregir automáticamente la lógica deportiva fuera de una fase autorizada.
- **Fallo PWA:** revisar la variable `site.github.build_revision`, el front matter de `sw.js` y la alineación entre HTML y precache.
- **Posible secreto:** no copiar el valor a logs, chat ni issues. Identificar el servicio y archivo/commit de forma segura, detener la publicación y rotar la credencial si es real.
- **Fallo de instalación/browser:** revisar compatibilidad de Playwright/Chromium y repetir en el mismo runner antes de atribuirlo a la app.

## Límites
- No se prueba integración real con Strava, Intervals, Cloudflare Worker o D1.
- No se hacen pruebas de restauración, webhooks ni sincronización cloud en esta fase.
- No se prueba instalación PWA real en iOS.
- Los snapshots de navegación comparan contra baselines versionadas para Chromium/Linux; no cubren la interfaz completa.
- La ejecución local no se ha podido realizar desde el conector GitHub; los resultados de ejecución autoritativos serán los de GitHub Actions una vez abierto el PR.


## Fase 3 — pruebas ampliadas de PWA y regresión
- El checker PWA es bloqueante: `npm run check:pwa` falla si falta el SHA automático de Pages, si hay recursos HTML fuera del precache, si el registro no usa `updateViaCache: none` o si el Service Worker toca almacenamiento local o amplía la limpieza de caches.
- `CACHE_VERSION` se sustituye en publicación por `site.github.build_revision`; no hay contador manual. El HTML y el Service Worker comparten el mismo SHA automático; las query strings de recursos no contienen contadores manuales.
- E2E usa solo `127.0.0.1` y endpoints `/__test__` del servidor local. Los tests bloquean peticiones HTTPS externas.
- La suite cubre navegación, viewport móvil, registro de peso, registro manual de carrera, valoración de sensaciones, instalación/prerrequisitos de PWA, offline, reconexión, actualización de Service Worker y conservación del estado guardado.
- Las pruebas visuales comparan la navegación de escritorio y móvil con PNG de referencia versionados en el repositorio. No actualizar snapshots automáticamente en CI.
- La actualización de Service Worker elimina exclusivamente caches anteriores con prefijo `rca-static-` y el cache legado conocido `rca-v90`; conserva caches de otras aplicaciones y nunca manipula localStorage ni IndexedDB.


## Resultados Fase 3 — GitHub Actions
Ejecución anterior #46642414817: `npm ci` correcto; sintaxis y ESLint correctos; 10/10 pruebas unitarias; checker PWA bloqueante correcto; escaneo heurístico sin coincidencias; Playwright Chromium 9/9. Esta ejecución antecede al versionado automático por SHA y a la incorporación de WebKit; consultar el último run del PR #3 para el resultado vigente.

### Comprobaciones pendientes en iPhone físico (Safari/iOS)
1. **No elimines la PWA ni la vuelvas a instalar.** Mantén el icono y los datos actuales.
2. Con conexión, abre Running Coach desde el icono ya instalado y espera a que cargue. Cierra completamente la PWA y vuelve a abrirla una vez para forzar la comprobación del Service Worker.
3. Comprueba en la app que siguen presentes carreras, pesajes, perfil, calendario y ajustes de sincronización.
4. Activa modo avión, cierra y vuelve a abrir la PWA. Comprueba que la interfaz y recursos principales cargan; después desactiva modo avión y confirma que vuelve la conexión.
5. Si parece seguir una versión antigua, cierra la PWA por completo, abre Safari en la misma URL, espera a que actualice y vuelve a abrir el icono. No borres datos de sitios web ni desinstales la PWA como primer recurso.

Estas comprobaciones no se han realizado desde Chromium ni se deben considerar aprobadas hasta ejecutarlas en un iPhone. No es necesario conectar Strava ni D1 para ellas.


## Vista previa aislada de un PR

El workflow genera el artefacto `running-coach-pr-preview` con los diez recursos públicos de la PWA y el SHA de la revisión de PR inyectado en `sw.js`. No publica a GitHub Pages ni modifica producción. Para probarlo manualmente:
1. Descarga y descomprime el artefacto desde la ejecución de GitHub Actions del PR.
2. En la carpeta descomprimida, ejecuta `python -m http.server 8000`.
3. Abre `http://localhost:8000` en el navegador. El origen localhost permite probar el Service Worker.
4. Elimina la carpeta local al terminar; no es necesario tocar la PWA ya instalada.

La vista previa utiliza un origen local distinto de GitHub Pages, por lo que su almacenamiento y caches están aislados de la instalación de producción.

### Ejecución final de Fase 3 — 1 de diciembre de 2026
Workflow #46649454909: **correcto**.
- `npm ci`, sintaxis JavaScript, ESLint, 10/10 unitarias, checker PWA bloqueante y escaneo heurístico de secretos: correctos.
- Playwright: **14/14**. Chromium 9/9 (incluye actualización automática, asset obsoleto, offline/reconexión, persistencia local, preservación de cache ajena y dos snapshots); WebKit 5/5 (flujos funcionales principales).
- Vista previa aislada: 10 archivos, revisión renderizada `23a49411974f5ef1b071b3b89b495fc9b3dc66e1`, sin publicación en Pages.
- [Descargar vista previa aislada](https://github.com/CarlosGA-92/running-coach/actions/runs/46649454909/artifacts/15488658324)
- [Informe Playwright](https://github.com/CarlosGA-92/running-coach/actions/runs/46649454909/artifacts/15488533489)
- [Ejecución CI](https://github.com/CarlosGA-92/running-coach/actions/runs/46649454909)

## Fase 4 — seguridad Worker, CSP y XSS (rama independiente)
- npm run test:worker ejecuta pruebas Node sobre el Worker importado como módulo ESM, con fetch, D1 y AI simulados. No usa tokens, Strava, Intervals, Cloudflare ni D1 reales.
- Casos cubiertos: firma/alteración de OAuth state, cookie __Host- HttpOnly/SameSite=Lax, retorno limitado al origen, callback manual con CSP nonce, renovación válida y rechazo de origen/token inválido, allowlist del proxy Strava, verificación del atleta, rate limit de Coach IA y cabeceras CORS/seguridad.
- Webhook V4: fixture D1 sintético y token cifrado de prueba; confirma que un borrado solo se aplica cuando Strava devuelve 404, elimina la carrera vinculada y conserva la sesión planificada.
- Playwright incluye prueba de que la CSP propuesta permite arranque y navegación sin violaciones, y una prueba de payload HTML sintético en título/notas/ID que no debe crear elementos ejecutables.
- La CSP se aplica solo en la rama de preparación. connect-src https: se mantiene amplio por la URL configurable del Worker; estrecharlo requiere confirmar el origen real usado por la PWA.
- No se hacen migraciones D1 ni cambios de Cloudflare. El Worker no se despliega desde esta fase.



## Fase 4 — pruebas de seguridad y compatibilidad del Worker

`npm run test:worker` cubre 19 escenarios sintéticos:
- OAuth: firma HMAC, retorno same-origin, binding del nonce a cookie HttpOnly/Secure/SameSite=Lax, rechazo de state sin cookie o manipulado y limpieza al completar.
- Refresh: rechazo de origen/token inválido, contrato de respuesta y límite de body incluso cuando la petición llega como stream sin `Content-Length`.
- Proxy Strava: perfil, lista de actividades, detalle de actividad y streams GPS; origen, bearer, atleta permitido, allowlist de parámetros y rechazo de detalles de otro atleta.
- Compatibilidad: lectura de estado D1 multidispositivo, biblioteca de rutas, Coach IA y publicación de sesiones Run en Intervals.icu con respuestas simuladas.
- Rate limit, webhook V4 con D1/token cifrado sintéticos y preflight CORS/cabeceras.
- Playwright comprueba que la CSP propuesta permite el arranque y navegación y que payloads HTML sintéticos no generan elementos ejecutables.

CI #46656067481 completado correctamente: 19/19 pruebas Worker, 18/18 Playwright (Chromium 11/11 y WebKit 7/7), 10/10 unitarias, syntax, ESLint, PWA checker y secret scan. Los tests no demuestran compatibilidad con el Worker desplegado ni con servicios reales.

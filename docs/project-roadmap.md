# Running Coach — seguimiento del proyecto

> Documento de continuidad. Actualizarlo al cerrar cada fase y cada decisión técnica relevante. No incluir datos deportivos personales, credenciales, rutas GPS ni identificadores privados.

## Objetivo del proyecto
Convertir Running Coach en una aplicación personal fiable y mantenible, con automatización cloud suficiente para que el trabajo habitual consista en definir necesidades, aprobar propuestas reservadas y validar resultados. Evitar infraestructura empresarial, costes recurrentes y cambios innecesarios en funciones o diseño.

## Reglas de gobierno
- La aprobación de una fase cubre todas las tareas internas de esa fase; no se pide permiso por archivo.
- Requieren aprobación explícita: integrar en `main`, desplegar producción, modificar D1 de producción, cambiar permisos, operaciones destructivas y acciones con coste.
- Ramas y Pull Requests para cambios.
- No usar datos reales en repo público, tests o logs.
- Preservar datos históricos y compatibilidad.
- Consultar `AGENTS.md` antes de trabajar.

## Estado de fases
| Fase | Estado | Alcance / resultado |
|---|---|---|
| Auditoría inicial | Completada | Inspección estática de arquitectura, cliente, Worker, PWA, D1 inferida, GitHub y Pages. |
| Fase 1 — documentación y gobierno | Integrada | PR #1 integrado mediante squash en `main` (commit `c3c6578`). Documentación y reglas de gobierno publicadas. |
| Fase 2 — base de calidad | Integrada | PR #2 integrado mediante squash en commit `07aa9d8`. `npm ci`, 10/10 unitarias, 3/3 E2E, Jekyll y allowlist de Pages verificados. Pages deployment #46641164881 completado con éxito. |
| Fase 3 — protección PWA y pruebas | Integrada y publicada | PR #3 integrado en `333dd9597d7deb728376bb06270475f8e81335a4`. Pages build + deploy #46649747699 completado con éxito para ese SHA. CI 10/10 unitarias y 14/14 Playwright (Chromium 9/9, WebKit 5/5). iPhone físico pendiente. |
| Fase 4 — seguridad del Worker | Implementación y CI completados; revisión pendiente | `security/phase-4-worker-hardening`; PR #4 abierto en borrador, head `eca60d3c8aa35f358a9abebebd097e187834d103`. CI #46656627427 verde: 10 unitarias, 19 Worker simuladas, 18 Playwright (Chromium 11, WebKit 7), checker PWA y secret scan. No integrado. |
| Acceso Cloudflare / paridad de producción | Bloqueo previo a cualquier cambio backend | No hay conexión Cloudflare de solo lectura disponible en este entorno. Código desplegado no verificado; preparar acceso mínimo Workers Scripts Read, comparación SHA-256 y recuperación antes de cambios. |
| Fase 5 — D1 y migraciones | Pendiente | Obtener esquema real en solo lectura, definir baseline y migraciones locales/staging; producción solo con aprobación explícita. |
| Fase 6 — despliegue controlado | Pendiente | Pipeline Pages/Worker con staging y aprobación manual para producción; sin despliegue automático no aprobado. |
| Fase 7 — operación y recuperación | Pendiente | Verificar backups/Time Travel, documentar recuperación y health/version endpoint. Cualquier coste requiere aprobación. |

## Decisiones técnicas adoptadas
1. Mantener la arquitectura simple: GitHub Pages + Worker + D1; no introducir servicios adicionales sin necesidad.
2. Node.js Test Runner para pruebas unitarias sin framework adicional.
3. Playwright fijado como dependencia de desarrollo para E2E y capturas visuales de humo.
4. GitHub Actions solo para PR, con `contents: read`, sin secretos, sin SQL y sin despliegues.
5. Escaneo heurístico del historial completo alcanzable en checkout; nunca imprimir valores detectados.
6. Comprobación PWA bloqueante: el SHA `site.github.build_revision` de Jekyll identifica automáticamente cada versión publicada; sin contador manual.
7. `package-lock.json` generado por `npm install --package-lock-only` en GitHub Actions (Node 22), recuperado del artefacto temporal e incorporado al repositorio. CI usa `npm ci --ignore-scripts --no-audit --no-fund`.
8. No se dispone de ejecución de navegador/Node local desde el conector GitHub; los resultados reales de ejecución deben proceder de GitHub Actions.
9. Producción, Cloudflare y D1 permanecen fuera del alcance.

## Hallazgos técnicos conocidos
- El desajuste histórico de versiones `v91`/`v90` quedó superado: `sw.js` usa la revisión Git de Pages como versión automática de caché y `updateViaCache: none` fuerza la comprobación de script.
- El service worker anterior usaba network-first genérico y borraba todas las caches del origen; sustituido en Fase 3 por precache versionado, fallback offline y limpieza acotada.
- El esquema D1 documentado sigue siendo inferido del SQL del Worker, no un esquema verificado.
- No se ha podido comparar el Worker de producción con el código del repositorio: la conexión Cloudflare aún no está disponible. No asumir que worker.js de main sea el script desplegado.
- Fase 4 ha preparado correcciones y pruebas simuladas para refresh, OAuth/state, XSS, CSP, autorización, límites de petición, rate limiting y V4. Su CI está verde; la integración real con servicios no se ha probado.
- La compatibilidad estática del frontend de Pages con el contrato del Worker de main y el candidato de Fase 4 está revisada; no equivale a verificar el Worker activo de Cloudflare.

## Tareas futuras prioritarias
- [x] Obtener resultados de GitHub Actions del PR #2: workflow verde, 10/10 unitarias y 3/3 Playwright.
- [x] Añadir `_config.yml` con exclusiones Jekyll explícitas y validar `_site` en GitHub Actions.
- [x] Generar `package-lock.json` auténtico en GitHub Actions y validar `npm ci`.
- [x] Resolver el versionado PWA automático y añadir pruebas de actualización, offline, persistencia y caches ajenos.
- [x] CI Chromium + WebKit y revisión final del PR #3: 14/14 E2E, 10/10 unitarias, lint, sintaxis, checker PWA y secret scan correctos.
- [ ] Ampliar E2E a edición de sesión, registro de actividad, evaluación, peso y export/import con fixtures sintéticos.
- [x] Auditoría estática de endpoints sensibles del Worker y puntos de inserción HTML.
- [ ] Ejecutar CI de Fase 4 y revisar compatibilidad de Strava, rutas, estado multidispositivo, Intervals y Coach.
- [ ] Obtener esquema D1 real mediante acceso de solo lectura autorizado.
- [ ] Definir baseline/migraciones sin alterar datos existentes.
- [ ] Definir staging y flujo de despliegue protegido.
- [ ] Verificar opciones de backup sin coste antes de proponer servicios adicionales.

## Registro de actividad
### 2026-12-01 — Fase 1 integrada
- PR #1: https://github.com/CarlosGA-92/running-coach/pull/1
- Squash merge en `main`, commit `c3c65788c86fddc7cdd89e622bc33eb2ee3b6430`.
- GitHub Actions detectó el commit y activó Pages build/deployment. Run #46637264369 completado con éxito; GitHub reportó la URL publicada. La comprobación HTTP directa desde este entorno no fue posible por limitación de conectividad.
- No se modificó Cloudflare ni D1.

### 2026-12-01 — Fase 2 en curso
- Rama: `test/phase-2-quality-automation`, basada en `main` tras PR #1.
- Se añadieron tests unitarios, fixture sintético, servidor local de pruebas, Playwright, scripts de sintaxis/PWA/secretos y workflow `quality.yml`.
- Ningún archivo de lógica funcional, estilos, HTML ni Worker ha sido modificado.
- Workflow #46638334783 (commit `99a93052841d11a29d337e4476939d4a81c07e46`) completado con éxito. Sintaxis: 5/5 archivos JS correctos; ESLint: correcto; unit tests: 10/10; Playwright Chromium: 3/3; escaneo heurístico: sin coincidencias.
- Desajuste histórico `v91`/`v90` de `core.js`, `app.js` y `sync.js`: resuelto en Fase 3. La versión común actual es `v92` y el checker PWA ahora bloquea CI ante inconsistencias.

## Cómo continuar en otra conversación
1. Lee `AGENTS.md`.
2. Lee este documento completo.
3. Comprueba el estado del PR y los workflows antes de editar.
4. Retoma la primera tarea pendiente, sin repetir fases completadas ni asumir que producción ha cambiado.
5. Pide aprobación solo para las acciones reservadas.


### 2026-12-01 — Bloqueos de Fase 2 resueltos mediante GitHub Actions
- `package-lock.json` generado con `npm install --package-lock-only` en runner GitHub Actions con Node.js 22; lockfileVersion 3, 91 entradas de paquetes. Artefacto temporal `phase2-package-lock` subido correctamente (run #46640667075) y contenido recuperado desde logs para incorporarlo mediante GitHub API. No se concedió `contents: write` al workflow.
- `.github/workflows/quality.yml` cambiado a `npm ci --ignore-scripts --no-audit --no-fund`.
- `_config.yml` creado para excluir tests, scripts, docs, dependencias, package files, configuraciones de test, documentación interna, worker.js, migraciones y configuración backend. El frontend no carga `worker.js` como recurso local; las llamadas al backend usan la URL remota configurable.
- Compilación Jekyll real correcta en runner Ubuntu; la comprobación allowlist confirmó que `_site` contiene únicamente `index.html`, `style.css`, `core.js`, `app.js`, `sync.js`, `sw.js`, `manifest.webmanifest` e iconos 180/192/512. No se publicaron archivos técnicos.
- Workflow temporal `.github/workflows/temporary-lock-and-jekyll.yml` eliminado después de las comprobaciones.
- Run Jekyll: #46640667075 completado con éxito. CI con npm ci: #46640673071; sintaxis, ESLint, unit tests, checker PWA y escaneo heurístico ya pasaron; Chromium/E2E todavía en ejecución al actualizar este registro.
- No se tocaron archivos funcionales de la aplicación ni se realizaron conexiones a Strava, Cloudflare o D1.


### 2026-12-01 — Fase 2 integrada y Fase 3 iniciada
- PR #2 integrado mediante squash: commit `07aa9d89ba58c71dc45374367a65c7c24afba025`.
- Workflow final #46640903526: `npm ci` correcto; sintaxis 5/5, ESLint correcto, unitarias 10/10, comprobación PWA de Fase 2 y escaneo heurístico correctos, Playwright Chromium 3/3. El checker PWA anterior era informativo; la Fase 3 lo convierte en bloqueante.
- Jekyll/allowlist run #46640667075 correcto; Pages deployment #46641164881 completado con éxito.
- Fase 3 en rama `pwa/phase-3-offline-resilience`, basada en el merge de Fase 2. Primeros cambios: retirar query strings duplicadas de `index.html`, `CACHE_VERSION` único `v92`, Service Worker que elimina solo caches `rca-static-*` anteriores y el legado conocido `rca-v90`, conserva caches ajenos y no toca localStorage/IndexedDB, registro `updateViaCache: none`, checker PWA bloqueante y servidor de tests con simulación local de actualización.
- Tests añadidos: registro de peso, carrera manual y sensaciones, instalación/prerrequisitos PWA, offline/recuperación, actualización con conservación del estado local y dos regresiones visuales de navegación.
- No se conectan servicios reales ni se toca Cloudflare/D1. Falta validar el comportamiento real en iPhone.


## Propuesta de protección de `main` (documentación; no aplicada)
- Exigir Pull Request para cualquier cambio en `main`.
- Exigir que el check `Static, unit, PWA and secret checks` termine correctamente antes de permitir el merge.
- Exigir que la rama esté actualizada con `main` antes de integrar, para evitar validar una base obsoleta.
- Bloquear force-push y borrado de `main`.
- No exigir un número mínimo de aprobaciones mientras el repositorio tenga un único mantenedor; mantener la aprobación explícita del usuario como regla operativa.
- No activar todavía reglas, branch protection, rulesets ni cambios de permisos. Aplicación reservada a aprobación explícita.

### 2026-12-01 — Fase 3, validación automatizada
- PR #3: https://github.com/CarlosGA-92/running-coach/pull/3 (abierto, no integrado).
- Workflow #46642414817 completado con éxito: `npm ci`, sintaxis, ESLint, 10/10 unitarias, checker PWA bloqueante, escaneo heurístico y Playwright Chromium 9/9. Incluye offline/reconexión, actualización de Service Worker con conservación de datos, registro de peso, carrera manual/sensaciones y dos regresiones visuales.
- Baselines visuales PNG: `tests/e2e/app.spec.cjs-snapshots/navigation-desktop-linux.png` y `navigation-mobile-linux.png`.
- Primer intento E2E de actualización falló por el estado compartido del simulador de versión entre reintentos y por usar un marcador dentro del objeto de dominio. Se aisló la versión inicial por test y se verificó la persistencia con una clave local de test separada, además de comprobar los pesos reales sintéticos. La ejecución final quedó 9/9.
- Pendiente exclusivamente la validación física en iPhone/Safari tras una futura publicación: instalación Añadir a pantalla de inicio, apertura standalone, offline/reconexión y conservación de estado al actualizar. Antes de probar actualización en el dispositivo real, exportar una copia de seguridad local.
- La propuesta de protección de `main` está documentada, pero no se ha aplicado ninguna regla ni cambio de permisos.
- No se ha modificado Cloudflare, D1, secretos ni conexiones reales de Strava/Intervals. El PR #3 no se ha integrado.

- Última ejecución tras los cambios del Service Worker: #46642789440, éxito. Resultado: 10/10 unitarias y 9/9 E2E; comprobador PWA, ESLint, sintaxis y escaneo heurístico correctos.


### 2026-12-01 — Revisión final de Fase 3 y ampliación solicitada
- Se detectó que el primer diseño de Fase 3 todavía dependía de incrementar manualmente `CACHE_VERSION`; no se integró en ese estado.
- Corrección en curso en `pwa/phase-3-offline-resilience`: `sw.js` usa `site.github.build_revision` de Jekyll como clave de caché. Cada commit publicado genera una clave SHA distinta automáticamente; no requiere intervención manual. El registro mantiene `updateViaCache: 'none'`.
- El servidor de pruebas local simula la sustitución del SHA y permite verificar una actualización real de Service Worker, sin servicios externos.
- Playwright incorpora proyecto WebKit para flujos funcionales principales; los tests de actualización/offline de Service Worker y los snapshots visuales específicos de Chromium se ejecutan en Chromium.
- Se añade un artefacto estático aislado `running-coach-pr-preview` con los recursos de la PWA y el SHA de PR resuelto. No se publica en Pages ni comparte almacenamiento/caches con la PWA instalada.
- Pendiente ejecutar CI completo y revisar el resultado antes de integrar PR #3. La integración está autorizada por el usuario condicionada a estas comprobaciones.
- Tras publicar, las pruebas en el iPhone se harán sobre la PWA existente; no se debe eliminar ni reinstalar. Se comprobarán apertura, versión actualizada, datos locales, offline y reconexión. La exportación de seguridad ya ha sido confirmada por el usuario.
- Fase 4 autorizada en rama independiente. Prohibido desplegar Worker o alterar Cloudflare/D1/secretos/configuración de producción. Antes de cualquier futuro despliegue backend se exige comparar `worker.js` del repo con el código desplegado y definir rollback verificable.

### 2026-12-01 — Resultado final de validación Fase 3
- PR #3: `pwa/phase-3-offline-resilience`, head `e18cb070e76c8b26118d0cf1de2720857ee56748`. CI #46649012418 verde: 10/10 unitarias, 14/14 Playwright (Chromium 9/9, WebKit 5/5), sintaxis, ESLint, checker PWA bloqueante y secret scan correctos.
- El versionado se deriva del mismo `site.github.build_revision` para `CACHE_VERSION` y query strings `?v=` de HTML/CSS/JS/manifest/iconos. No hay contadores manuales. `updateViaCache: 'none'` fuerza la actualización del script.
- Los recursos estáticos son network-first con fallback a cache propia; test sintético demuestra que un `app.js` antiguo no prevalece sobre la red. Offline y reconexión también verificados.
- Prueba de actualización: nueva caché instalada, caché anterior `rca-static-*` y legado `rca-v90` eliminados, cache ajena y su contenido conservados, localStorage/peso sintético intactos.
- Preview aislado de 10 archivos generado con SHA `23a49411974f5ef1b071b3b89b495fc9b3dc66e1`; artefacto disponible siete días. No se publicó ni modificó Pages/Worker.
- PR #3 queda listo para integración autorizada. Tras merge, comprobar build/deploy de GitHub Pages y contenido servido de `index.html`/`sw.js` antes de pedir la validación en iPhone.
- Fase 4: iniciar rama independiente tras integrar Fase 3. No desplegar Worker; antes de cualquier despliegue backend se exige comprobar paridad exacta del código desplegado en Cloudflare con `worker.js` y validar recuperación/rollback.

### 2026-12-01 — Fase 3 integrada; Fase 4 en preparación
- PR #3 integrado mediante squash en main, merge commit 333dd9597d7deb728376bb06270475f8e81335a4.
- Último CI del PR #3: #46649454909, correcto. npm ci, sintaxis, ESLint, checker PWA bloqueante y secret scan correctos; unitarias 10/10; Playwright 14/14 sin reintentos (Chromium 9/9, WebKit 5/5).
- Preview aislado de 10 recursos disponible en el artefacto de CI. No comparte almacenamiento ni caches con la PWA instalada.
- **Publicación live de GitHub Pages no confirmada de forma independiente**: el entorno de revisión no ha podido consultar el deployment ni recuperar la URL pública. El código está integrado en main, pero no se afirma que la versión nueva ya esté servida. No borrar ni reinstalar la PWA del iPhone. Antes de probar actualización en el dispositivo, confirmar que Pages sirve el SHA nuevo.
- No se ha realizado todavía ninguna prueba física en iPhone/Safari.
- Fase 4 en rama security/phase-4-worker-hardening, basada en el merge de Fase 3. Hallazgos prioritarios y cambios preparados:
  - HMAC + nonce + caducidad para OAuth state, vinculado a cookie __Host- HttpOnly/SameSite=Lax; return limitado al origen de la app.
  - /refresh limitado a origen, método, tamaño y formato; respuestas no-store.
  - Proxy /api limitado a los endpoints usados por la app, atleta autorizado, query allowlist y rate limiting.
  - Verificación centralizada de atleta con caché efímera de identidad; límites por ruta/IP y timeout de upstream.
  - Cabeceras de seguridad y CSP con nonce para callback manual; propuesta CSP para Pages incluida en rama.
  - Escapado de atributos/textos derivados del estado y eliminación de handler inline; pruebas XSS sintéticas.
  - Webhook V4 verifica pertenencia de actividades y confirma 404 en Strava antes de procesar borrados; token de acceso efímero en memoria, deduplicación y retry acotado de refresh concurrente.
  - Tests de Worker con fetch/DB/AI simulados; sin Strava, Intervals, Worker ni D1 reales.
- No se han aplicado migraciones D1, no se han cambiado bindings/secrets/rutas/permisos y no se ha desplegado ningún Worker.
- Puerta de despliegue backend: obtener el script actualmente desplegado en Cloudflare, comparar SHA-256 con worker.js, reconciliar diferencias, registrar Version ID y validar el procedimiento de rollback documentado. Sin esa comprobación no se autoriza despliegue.



### 2026-12-01 — Reanudación y preparación Fase 4
- Verificación de GitHub: `main` contiene la integración de Fase 3 en `333dd9597d7deb728376bb06270475f8e81335a4`. No repetir merge. El estado live de Pages posterior al commit no se pudo confirmar con las herramientas disponibles.
- Se reutiliza la rama existente `security/phase-4-worker-hardening` (no se crea otra rama). La rama `security/phase-4-worker-audit` está idéntica a `main` y no contiene trabajo adicional.
- Corrección OAuth adicional: nonce aleatorio firmado HMAC queda vinculado a cookie host-only `__Host-rca_oauth` HttpOnly, Secure y SameSite=Lax; callback valida y limpia la cookie. Evita aceptar un state firmado generado en otro navegador.
- Los ocho puntos de lectura JSON del Worker ahora limitan el stream mientras se consume, incluso si falta `Content-Length`. Se añadió test sintético de body chunked excesivo.
- Suite Worker ampliada a 19 pruebas simuladas. Añadidos contratos de lectura de estado D1, biblioteca de rutas, Coach IA e Intervals.icu, además de OAuth, refresh, proxy Strava, rate limit, webhook y CORS.
- Documentación de auditoría y pruebas actualizada. CI de esta rama aún pendiente de ejecutar; no afirmar resultados hasta que el PR dispare GitHub Actions.
- No se ha accedido a Cloudflare, no se ha comparado ni descargado el Worker desplegado, no se ha modificado D1, bindings, secretos, permisos ni producción. El procedimiento de paridad SHA-256 y recuperación sigue siendo requisito previo a cualquier despliegue backend.


### 2026-12-01 — PR #4 de Fase 4 y compatibilidad Strava
- PR #4 abierto en borrador: https://github.com/CarlosGA-92/running-coach/pull/4. No integrado.
- Se comprobó el uso real de `stravaFetch()` en `app.js`: además de lista y streams, la PWA solicita perfil de atleta y detalle de actividad. La allowlist del proxy se amplió a esos cuatro recursos; el detalle se comprueba contra el atleta autorizado.
- Se añadieron tests para streams GPS, rechazo de streams no permitidos y borrado de sesiones en Intervals.icu. Suite Worker: 18 tests simulados.
- CI final #46656067481 sobre el head `c49ca4dd9ec095e0aff38316327004cd61fb71ed`: correcto. 10/10 unitarias, 19/19 Worker simuladas, 18/18 Playwright (Chromium 11/11 y WebKit 7/7), checker PWA y secret scan correctos. Preview aislado y reporte Playwright subidos como artefactos.
- PR #5 de auditoría inicial quedó cerrado sin integrar; no afecta a main. PR #4 es el único PR activo de hardening.

### 2026-12-01 — Resultado final CI de Fase 4
- PR #4 sigue en borrador y sin integrar: https://github.com/CarlosGA-92/running-coach/pull/4
- CI #46656067481: correcto. 10/10 unitarias; 19/19 Worker con fetch/D1/OAuth/Strava/AI simulados; 18/18 Playwright, con Chromium 11/11 y WebKit 7/7; syntax, ESLint, PWA checker y secret scan correctos.
- Artefacto de preview Pages-equivalent (estático, aislado y sin Worker real): https://github.com/CarlosGA-92/running-coach/actions/runs/46656067481/artifacts/15491329596
- Reporte Playwright: https://github.com/CarlosGA-92/running-coach/actions/runs/46656067481/artifacts/15491459377
- El preview no es un deployment público. No comparte almacenamiento con la PWA instalada ni usa datos reales.
- WebKit cubre navegación, CSP/XSS, viewport, arranque limpio, peso y registro manual. Las pruebas específicas de Service Worker/offline y las capturas visuales siguen ejecutándose en Chromium; la validación física en Safari/iPhone continúa pendiente.
- PR #4 no se ha fusionado; no se ha desplegado ningún Worker ni modificado Cloudflare/D1.


### 2026-12-01 — Confirmación de publicación Fase 3 y cierre de CI Fase 4
- GitHub Pages publicó correctamente el commit de Fase 3 `333dd9597d7deb728376bb06270475f8e81335a4`: run #46649747699, build Jekyll y deploy ambos completados con éxito. La PWA existente puede actualizarse sin desinstalarla.
- PR #4 permanece abierto en borrador, sin integrar: https://github.com/CarlosGA-92/running-coach/pull/4. Head actual `eca60d3c8aa35f358a9abebebd097e187834d103`, mergeable según GitHub.
- CI del head exacto #46656627427: sintaxis, ESLint, 10/10 unitarias, 19/19 Worker simuladas, checker PWA, escaneo heurístico y Playwright 18/18 (Chromium 11/11; WebKit 7/7). Preview estático aislado y reporte Playwright subidos como artefactos.
- Preview: https://github.com/CarlosGA-92/running-coach/actions/runs/46656627427/artifacts/15491943953. Reporte: https://github.com/CarlosGA-92/running-coach/actions/runs/46656627427/artifacts/15492497274. Ambos artefactos expiran el 8 de diciembre de 2026.
- Compatibilidad estática: el frontend publicado utiliza `/auth`, `/callback`, `/refresh`, `/api/*`, `/background/*`, `/state`, `/routes`, `/routes/link`, `/intervals/workout`, `/intervals/delete` y `/coach`. Los mismos grupos de rutas existen en `worker.js` de `main` y en el candidato Fase 4. La allowlist del proxy candidato cubre perfil, lista, detalle y streams; OAuth devuelve el paquete de tokens esperado por el frontend y `/refresh` conserva `refresh_token` como contrato.
- Límite importante: no hay acceso de solo lectura a Cloudflare en este entorno. No se ha verificado el contenido real del Worker activo ni sus bindings/configuración. Por tanto, la compatibilidad con el Worker actual de producción no puede certificarse todavía. Tampoco se ha probado el candidato contra Strava, Intervals.icu, Coach IA ni D1 reales.
- Antes de poner PR #4 listo para revisión final/integración backend: establecer conexión Cloudflare estrictamente de solo lectura, obtener script exacto de cada Worker, comparar SHA-256 y reconciliar divergencias; revisar nombres de bindings/configuración sin exponer valores; validar plan de rollback y backup. No usar integraciones de administración amplia para esta tarea.
- No se ha desplegado ningún Worker, modificado D1, secretos, bindings, rutas ni permisos. No se ha aplicado CSP en Pages.
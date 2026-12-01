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
| Fase 3 — protección PWA y pruebas | CI verde; lista para integrar PR #3 | Versionado automático por SHA de Pages en HTML y SW, network-first para evitar mezclas, limpieza acotada de caches, datos preservados, E2E Chromium + WebKit 14/14 y preview aislado. Integración autorizada; iPhone físico pendiente tras publicar. |
| Fase 4 — seguridad del Worker | Autorizada; preparación tras Fase 3 | Rama independiente. Auditoría OAuth/state/refresh, autenticación/autorización, interpolación HTML/XSS, CSP, abuso de endpoints y pruebas simuladas. No desplegar Worker ni cambiar producción. |
| Fase 5 — D1 y migraciones | Pendiente | Obtener esquema real en solo lectura, definir baseline y migraciones locales/staging; producción solo con aprobación explícita. |
| Fase 6 — despliegue controlado | Pendiente | Pipeline Pages/Worker con staging y aprobación manual para producción; sin despliegue automático no aprobado. |
| Fase 7 — operación y recuperación | Pendiente | Verificar backups/Time Travel, documentar recuperación y health/version endpoint. Cualquier coste requiere aprobación. |

## Decisiones técnicas adoptadas
1. Mantener la arquitectura simple: GitHub Pages + Worker + D1; no introducir servicios adicionales sin necesidad.
2. Node.js Test Runner para pruebas unitarias sin framework adicional.
3. Playwright fijado como dependencia de desarrollo para E2E y capturas visuales de humo.
4. GitHub Actions solo para PR, con `contents: read`, sin secretos, sin SQL y sin despliegues.
5. Escaneo heurístico de toda la ascendencia de la revisión comprobada (incluidas líneas eliminadas), sin mezclar ramas remotas ajenas; nunca imprimir valores detectados.
6. Comprobación PWA bloqueante: el SHA `site.github.build_revision` de Jekyll identifica automáticamente cada versión publicada; sin contador manual.
7. `package-lock.json` generado por `npm install --package-lock-only` en GitHub Actions (Node 22), recuperado del artefacto temporal e incorporado al repositorio. CI usa `npm ci --ignore-scripts --no-audit --no-fund`.
8. No se dispone de ejecución de navegador/Node local desde el conector GitHub; los resultados reales de ejecución deben proceder de GitHub Actions.
9. Producción, Cloudflare y D1 permanecen fuera del alcance.

## Hallazgos técnicos conocidos
- El desajuste histórico de versiones `v91`/`v90` quedó superado: `sw.js` usa la revisión Git de Pages como versión automática de caché y `updateViaCache: none` fuerza la comprobación de script.
- El service worker anterior usaba network-first genérico y borraba todas las caches del origen; sustituido en Fase 3 por precache versionado, fallback offline y limpieza acotada.
- El esquema D1 documentado sigue siendo inferido del SQL del Worker, no un esquema verificado.
- No se pudo comparar el Worker de producción con el código del repositorio.
- Riesgos pendientes de seguridad: refresh endpoint, XSS/interpolaciones, CSP/headers, rate limiting y nonce OAuth.

## Tareas futuras prioritarias
- [x] Obtener resultados de GitHub Actions del PR #2: workflow verde, 10/10 unitarias y 3/3 Playwright.
- [x] Añadir `_config.yml` con exclusiones Jekyll explícitas y validar `_site` en GitHub Actions.
- [x] Generar `package-lock.json` auténtico en GitHub Actions y validar `npm ci`.
- [x] Resolver el versionado PWA automático y añadir pruebas de actualización, offline, persistencia y caches ajenos.
- [x] CI Chromium + WebKit y revisión final del PR #3: 14/14 E2E, 10/10 unitarias, lint, sintaxis, checker PWA y secret scan correctos.
- [ ] Ampliar E2E a edición de sesión, registro de actividad, evaluación, peso y export/import con fixtures sintéticos.
- [ ] Revisar endpoints sensibles del Worker y los puntos de inserción HTML.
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

### 2026-12-01 — Preparación de auditoría Cloudflare read-only
- Rama independiente: security/cloudflare-readonly-audit. No integra PR #4 ni modifica main.
- Preparados workflow manual (workflow_dispatch, sin pull_request/push/schedule), entorno protegido cloudflare-readonly-audit, permiso GitHub contents:read y runner efímero.
- El job solo se ejecuta desde la rama de auditoría y fija la revisión de PR #4 que compara. No concede token a workflows de PR.
- Script Python consulta Workers conocidos, código remoto, deployments/versions, compatibility date/flags y nombres/tipos de bindings. El código remoto solo se mantiene en memoria para SHA-256 y comparación; no se guarda en archivos, artefactos ni logs.
- El resumen público omite código, IDs de recursos, valores de variables, secretos, D1 y datos deportivos.
- Token Cloudflare pendiente: Account / Workers Scripts / Read, limitado a la cuenta. Se almacenará manualmente como secreto del entorno; Account ID como variable del entorno.
- Entorno GitHub y secret aún no creados. No se ha conectado con Cloudflare, no se han consultado datos de producción, no se han cambiado permisos ni se ha ejecutado el workflow.
- PR de preparación pendiente de revisión; no integrar hasta revisar la protección y la lógica del workflow.


- Ajuste de mínimo privilegio: el auditor ya no enumera el inventario completo de Workers. Consulta directamente solo cool-base-171a y running-coach-mcp, para permitir token granular por Worker.
- Permisos Cloudflare recomendados según el modelo granular vigente: Content Read-Only + Metadata Read-Only, limitados a esos Workers individuales. No se usa un permiso amplio de cuenta ni se concede D1/KV/Routes.
- La ejecución sigue pendiente de revisión e integración aprobada del PR de preparación; no se ha creado token ni se ha consultado Cloudflare.


- Condición de ejecución reforzada antes de integrar: workflow_dispatch exclusivamente y job solo cuando github.ref sea refs/heads/main. El entorno protegido debe permitir únicamente main; las ramas de desarrollo quedan excluidas del acceso al secreto.


### 2026-12-01 — Primera auditoría Cloudflare de solo lectura completada
- PR #6 integrado en `main` mediante squash: commit `79eee74678c5e8bc79aae217d1e3dd05a7ab85c7`. GitHub Pages deployment #46668347442 completado con éxito.
- Workflow manual #46699375934: ejecución `workflow_dispatch` desde `main`, entorno protegido aprobado, job y todos sus pasos completados con `success`. No hubo operaciones de escritura Cloudflare.
- Hallazgos comunicados por el usuario desde el resumen privado de Actions: `cool-base-171a` versión 18, SHA-256 distinto de `main` y PR #4; `running-coach-mcp` versión 6, sin contraparte localizada en el repositorio.
- El resumen `GITHUB_STEP_SUMMARY` no está disponible en los logs consultables por la integración GitHub; los hallazgos de versión/hash anteriores proceden del usuario, no de una lectura independiente del resumen.
- Comparación estática GitHub: `worker.js` de `main` tiene 655 líneas / 47.743 caracteres; el `worker.js` fijado de PR #4 tiene 972 líneas / 63.204 caracteres. No son equivalentes: PR #4 contiene cambios funcionales/de seguridad sustanciales (diff GitHub: 462 adiciones y 145 eliminaciones en `worker.js`). PR #4 sigue sin integrar.
- El SHA-256 remoto distinto no demuestra por sí solo si hay diferencias funcionales o de empaquetado. El auditor actual compara bytes de la respuesta remota con `worker.js`; falta una segunda inspección que obtenga el contenido por el endpoint de descarga original y compare contenido de script, normalización de saltos de línea y, si aplica, artefacto de build equivalente. No declarar paridad ni equivalencia hasta completar esa comparación.
- No se ha creado una copia privada del script desplegado: la auditoría actual mantiene el contenido solo en memoria y lo descarta. La copia privada cifrada y su verificación siguen pendientes; no se publicará código ni backup en este repositorio público, logs o artefactos.
- No se ha localizado fuente MCP en el árbol completo de `main` (solo aparece `worker.js` como fuente Worker); la búsqueda de código MCP en este repositorio no devolvió resultados. `running-coach-mcp` continúa sin fuente identificada.
- La recuperación propuesta para `cool-base-171a` se ancla a versión 18 solo como candidato comunicado por el usuario. Antes de usar rollback hay que recuperar del informe privado el Version ID exacto, comprobar que la versión 18 está disponible y confirmar qué deployment está activo. Rollback no revierte D1 ni KV.
- Seguridad: el log de Actions muestra el Account ID como variable de entorno; no es un secreto API, pero debe enmascararse en la siguiente revisión del workflow para reducir exposición de metadatos. El token sí aparece enmascarado.
- Siguiente trabajo read-only: mejorar la auditoría para comparar ambas representaciones de script y producir un informe mínimo de hashes/tamaños/normalización; recuperar bindings solo por nombre/tipo y configuración no sensible; localizar el repositorio/fuente original MCP; diseñar backup privado cifrado fuera de GitHub.
- Futura fase de despliegue: workflow independiente, manual-only, desde `main`, entorno protegido y aprobación por ejecución; Wrangler fijado a versión; token de escritura separado y de mínimo privilegio, almacenado solo en entorno de despliegue. Primero staging/preview aislado, validación funcional, backup privado, rollback probado; producción solo con autorización explícita. No conceder permisos de escritura ahora.
- Restricciones vigentes: PR #4 permanece abierto y sin integrar; ningún Worker desplegado; sin acceso ni cambios en D1, KV, bindings, secretos, permisos o configuración Cloudflare.


### 2026-12-01 — Detalle de metadatos de producción recibido
- El resumen completo confirma `cool-base-171a` en versión 18 (100% del deployment activo), creada el 2026-11-30 mediante `quick_editor`; compatibility date `2026-11-16`, sin flags. Versión 17 es la anterior inmediata y fue creada el mismo día.
- El Worker principal declara bindings: `AI` (ai), `DB` (d1), `APP_ORIGIN`, `ALLOWED_STRAVA_ATHLETE_ID`, `INTERVALS_ATHLETE_ID`, `STRAVA_CLIENT_ID` (plain_text), y `INTERVALS_API_KEY`, `STRAVA_CLIENT_SECRET`, `STRAVA_TOKEN_ENCRYPTION_KEY`, `STRAVA_WEBHOOK_VERIFY_TOKEN` (secret_text). No se han leído valores.
- `running-coach-mcp` está en versión 6 (100% del deployment activo), creada el 2026-11-25 mediante Wrangler; compatibility date `2026-10-27`, flag `global_fetch_strictly_public`.
- El MCP declara bindings: `DB` (d1), `OAUTH_KV` y `PRIVATE_KV` (kv_namespace), `ALLOWED_STRAVA_ATHLETE_ID` y `MCP_BASE_URL` (plain_text), `MCP_OWNER_PASSWORD` (secret_text). No se han leído valores.
- Los Version ID y Deployment ID exactos se conservan en el informe de auditoría facilitado por el usuario; no se copian al repositorio público. La versión 18 queda identificada como candidata a recuperación, no como rollback ejecutado ni como backup probado.
- Cloudflare documenta dos GET diferentes: `GET .../scripts/{name}/content/v2` (contenido del script) y `GET .../scripts/{name}` (descarga del script original, no JSON-encoded). El siguiente cambio del auditor compara ambas respuestas, sus hashes y equivalencia tras normalizar únicamente finales de línea CRLF/CR a LF, sin persistir ni imprimir código.
- Esta comparación adicional permite detectar diferencias de representación/serialización, pero no declara equivalencia semántica. Si los bytes normalizados siguen siendo distintos, hará falta inspección privada del contenido para clasificar cambios funcionales frente a empaquetado.
- No se ha creado una copia privada cifrada. Debe realizarse fuera de este repositorio público y sin subir el contenido a GitHub Actions artifacts o logs.
- La búsqueda de repositorios instalados de GitHub con término `mcp` no encontró otro repositorio accesible. La fuente MCP original sigue sin localizarse; se requiere identificar el repositorio/cuenta donde se desarrolló o confirmar que solo existe la versión desplegada.


### 2026-12-01 — Segunda auditoría Cloudflare: comparación de representaciones
- Workflow manual #46703175867 completado con éxito tras aprobación del entorno `cloudflare-readonly-audit`. Commit auditado: `e18f4bbad56ddc72650322bdd568d2afbc5834d2`. Alcance de solo lectura; sin consultas a D1/KV, valores de secretos o persistencia del código remoto.
- `cool-base-171a`: deployment activo `3e6e5ef5-c60f-4020-a8bd-bc364fe98e34`, versión 18 (100%), origen `quick_editor`, creado 2026-11-30. Version ID activo `0536f9fb-2735-498d-87c1-64a17375d77c`.
- El endpoint `content/v2` devolvió 48.091 bytes y la descarga original 48.024 bytes. Sus hashes son distintos; también difieren después de normalizar CRLF/CR a LF. Ninguna representación coincide byte a byte con `main/worker.js` ni con el `worker.js` fijado de PR #4, ni coincide con este último tras normalización.
- Conclusión limitada: la divergencia no se explica únicamente por finales de línea. No se puede clasificar todavía como cambio funcional, empaquetado o serialización sin inspección privada del contenido. No declarar equivalencia ni desplegar ninguna versión.
- `running-coach-mcp`: deployment activo `ba65fed4-1223-4e6d-8e54-cc99f70645a1`, versión 6 (100%), origen `wrangler`, creado 2026-11-25. Version ID activo `1c8fc2ab-8a4c-41c6-aaa1-6b274192b217`.
- El MCP devuelve 4.761.259 bytes en `content/v2` y 4.761.193 bytes en la descarga original. Los hashes también difieren tras normalización. No existe contraparte local en `main` ni en PR #4; la fuente original del MCP sigue sin localizarse.
- Los dos Workers conservan compatibility dates, flags y bindings documentados en el informe entregado por el usuario. Solo se conservaron nombres y tipos; no se leyeron valores.
- No se guardó ni publicó código de producción, no se creó backup y no se cambió Cloudflare. Los identificadores y hashes completos permanecen en el resumen privado de Actions/conversación, no se replican en la documentación pública.
- La auditoría confirma que no debe hacerse un deploy ni un rollback sobre la base de los repositorios actuales. La versión 18 es un punto de recuperación candidato, no un backup restaurado/verificado.
- Próximos pasos seguros: localizar la fuente original del MCP; preparar el repositorio privado canónico aprobado para backend y recuperación; definir transferencia privada y cifrada de los dos artefactos de producción, sin Git público, Actions artifacts o logs; verificar hashes/recuperación y reconstruir una fuente legible antes de proponer cualquier despliegue. Mantener el repositorio público limitado al frontend, Pages, tests y orquestación.
- PR #4 permanece abierto y sin integrar. No se han modificado Workers, D1, KV, permisos, secretos ni configuración de Cloudflare.

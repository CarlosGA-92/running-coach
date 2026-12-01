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
| Fase 2 — base de calidad | PR abierto · CI verde | Rama `test/phase-2-quality-automation`, PR #2 abierto. Último workflow #46638334783 completado con éxito: sintaxis, ESLint, 10/10 unit tests, escaneo heurístico y 3/3 pruebas Playwright. |
| Fase 3 — protección PWA y pruebas | Pendiente | Corregir desajuste de caché y añadir pruebas de instalación/actualización/offline, baselines visuales y más flujos E2E. No cambiar lógica deportiva. |
| Fase 4 — seguridad del Worker | Pendiente | Revisar OAuth, refresh, rate limiting, XSS, CSP, webhooks y privacidad GPS; cambios incrementales y pruebas. |
| Fase 5 — D1 y migraciones | Pendiente | Obtener esquema real en solo lectura, definir baseline y migraciones locales/staging; producción solo con aprobación explícita. |
| Fase 6 — despliegue controlado | Pendiente | Pipeline Pages/Worker con staging y aprobación manual para producción; sin despliegue automático no aprobado. |
| Fase 7 — operación y recuperación | Pendiente | Verificar backups/Time Travel, documentar recuperación y health/version endpoint. Cualquier coste requiere aprobación. |

## Decisiones técnicas adoptadas
1. Mantener la arquitectura simple: GitHub Pages + Worker + D1; no introducir servicios adicionales sin necesidad.
2. Node.js Test Runner para pruebas unitarias sin framework adicional.
3. Playwright fijado como dependencia de desarrollo para E2E y capturas visuales de humo.
4. GitHub Actions solo para PR, con `contents: read`, sin secretos, sin SQL y sin despliegues.
5. Escaneo heurístico del historial completo alcanzable en checkout; nunca imprimir valores detectados.
6. Comprobación PWA informativa durante la fase 2: detecta desajustes pero no modifica archivos ni hace fallar CI por el problema conocido.
7. No se incluye package-lock porque no ha sido posible generarlo y validarlo con npm en el entorno de herramientas; CI usa versión exacta fijada en package.json y npm install. Añadir lockfile reproducible en una fase de entorno local/CI si se puede generar y comprobar.
8. No se dispone de ejecución de navegador/Node local desde el conector GitHub; los resultados reales de ejecución deben proceder de GitHub Actions.
9. Producción, Cloudflare y D1 permanecen fuera del alcance.

## Hallazgos técnicos conocidos
- El HTML carga `core.js`, `app.js` y `sync.js` con `v=91`; el Service Worker precarga `v=90`. El script de comprobación debe detectarlo.
- El service worker usa estrategia network-first y limpia caches anteriores al activar. No se corrige en Fase 2.
- El esquema D1 documentado sigue siendo inferido del SQL del Worker, no un esquema verificado.
- No se pudo comparar el Worker de producción con el código del repositorio.
- Riesgos pendientes de seguridad: refresh endpoint, XSS/interpolaciones, CSP/headers, rate limiting y nonce OAuth.

## Tareas futuras prioritarias
- [x] Obtener resultados de GitHub Actions del PR #2: workflow verde, 10/10 unitarias y 3/3 Playwright.
- [ ] Documentar errores funcionales existentes sin modificar lógica deportiva.
- [ ] Generar y validar package-lock si el entorno CI permite hacerlo de forma reproducible.
- [ ] Resolver en Fase 3 el versionado de recursos PWA, instalación/actualización/offline y snapshots visuales.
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
- El checker PWA informa tres desajustes: `core.js`, `app.js` y `sync.js` están en v91 en HTML y v90 en precache. El control es informativo y CI sigue verde; no se corrige por restricción expresa.

## Cómo continuar en otra conversación
1. Lee `AGENTS.md`.
2. Lee este documento completo.
3. Comprueba el estado del PR y los workflows antes de editar.
4. Retoma la primera tarea pendiente, sin repetir fases completadas ni asumir que producción ha cambiado.
5. Pide aprobación solo para las acciones reservadas.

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
| Auditoría inicial | Completada | Inspección estática de arquitectura, cliente, Worker, PWA, D1 inferida, GitHub y despliegue Pages. Sin cambios productivos. |
| Fase 1 — documentación y gobierno | PR abierto | Documentación y reglas creadas en la rama `docs/phase-1-project-foundation`; PR #1 abierto para revisión. Pendiente de integración aprobada. |
| Fase 2 — base de calidad | Pendiente | Añadir validación sintáctica, tests unitarios mínimos y CI de PR sin secretos. No tocar producción. |
| Fase 3 — protección PWA y pruebas | Pendiente | Resolver desajuste de caché con pruebas offline/update; añadir E2E y visuales sintéticos. Evitar cambios de diseño. |
| Fase 4 — seguridad del Worker | Pendiente | Revisar OAuth, refresh, rate limiting, XSS, CSP, webhooks y privacidad GPS; cambios incrementales y pruebas. |
| Fase 5 — D1 y migraciones | Pendiente | Obtener esquema real en solo lectura, definir baseline y migraciones locales/staging; producción solo con aprobación explícita. |
| Fase 6 — despliegue controlado | Pendiente | Pipeline Pages/Worker con staging y aprobación manual para producción; sin despliegue automático no aprobado. |
| Fase 7 — operación y recuperación | Pendiente | Verificar backups/Time Travel, documentar recuperación y health/version endpoint. Cualquier coste requiere aprobación. |

## Decisiones técnicas adoptadas
1. Mantener la arquitectura simple: GitHub Pages + Worker + D1; no introducir servicios adicionales sin necesidad.
2. GitHub Actions es el candidato para CI y control de despliegue, pero aún no se ha añadido ningún workflow.
3. Validación de PR sin secretos y con permisos mínimos.
4. Producción separada de pruebas/staging; D1 de producción nunca en CI.
5. Migraciones versionadas, aditivas y probadas en local/staging.
6. No automatizar el despliegue productivo sin aprobación manual.
7. Mantener la app y su diseño sin cambios durante las fases documentales/infraestructura salvo correcciones autorizadas.
8. Datos sintéticos únicamente en el repositorio público.
9. No se dispone de conexión directa a Cloudflare desde las herramientas actuales; no afirmar estado del Worker desplegado.

## Hallazgos técnicos que guían el trabajo
- No había README, AGENTS, package.json, lockfile, tests, migrations SQL ni config Wrangler en el árbol auditado.
- Pages tuvo un despliegue automático de GitHub asociado a `main`; el workflow gestionado por GitHub no está versionado en el repo.
- El HTML carga scripts con query v91 y el service worker precarga v90; revisar el flujo offline/actualización.
- Tablas D1 y columnas documentadas en `database.md` son inferidas del SQL del Worker, no un esquema verificado.
- No se pudo comparar el Worker de producción con el código del repositorio.
- Riesgos pendientes de seguridad: refresh endpoint, XSS/interpolaciones, CSP/headers, rate limiting y nonce OAuth.
- Revisión heurística de revisiones históricas de archivos principales no encontró patrones conocidos de secretos; no equivale a un escaneo especializado exhaustivo.

## Tareas futuras prioritarias
- [ ] Revisar este PR y decidir si se integra en `main`.
- [ ] Crear CI mínimo de PR: `node --check`, tests y escaneo de secretos; permisos mínimos y sin secretos.
- [ ] Resolver el versionado de assets/service worker con test de instalación y actualización offline.
- [ ] Añadir tests unitarios para `core.js` y fixtures sintéticos.
- [ ] Revisar endpoints sensibles del Worker y los puntos de inserción HTML.
- [ ] Obtener esquema D1 real mediante acceso de solo lectura autorizado.
- [ ] Definir baseline/migraciones sin alterar datos existentes.
- [ ] Definir staging y flujo de despliegue protegido.
- [ ] Verificar opciones de backup sin coste antes de proponer servicios adicionales.

## Registro de actividad
### 2026-12-01 — Fase 1
- Rama de trabajo prevista: `docs/phase-1-project-foundation`.
- Base: `main` en el commit existente al inicio de la fase.
- Alcance: documentación y gobierno únicamente.
- Prohibido en esta fase: merge, Cloudflare, D1, despliegues y cambios de permisos.
- Revisión histórica: se inspeccionaron 27 commits visibles y versiones de worker.js, app.js, sync.js, GUIA.md e INSTRUCCIONES.txt mediante patrones heurísticos; no se detectaron coincidencias. Alcance y limitaciones en `security.md`.
- PR creado: https://github.com/CarlosGA-92/running-coach/pull/1. La fase documental está presentada; la integración sigue pendiente de aprobación explícita.

## Cómo continuar en otra conversación
1. Lee `AGENTS.md`.
2. Lee este documento completo.
3. Comprueba el estado del PR y la rama antes de editar.
4. Retoma la primera tarea pendiente, sin repetir fases completadas ni asumir que producción ha cambiado.
5. Pide aprobación solo para las acciones reservadas.

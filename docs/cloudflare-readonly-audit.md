# Auditoría Cloudflare de solo lectura

## Objetivo y límites

Este procedimiento inspecciona únicamente los Workers de Running Coach. No despliega, edita ni elimina Workers; no modifica bindings, variables, secretos, rutas, KV ni D1. No consulta valores de secretos ni de variables.

El workflow:
- Solo se puede iniciar manualmente (workflow_dispatch) desde main.
- No tiene disparador pull_request, push, schedule ni workflow_call.
- Exige el entorno protegido de GitHub cloudflare-readonly-audit.
- Verifica que el código de comparación de PR #4 sea exactamente el commit revisado 3df427a1d6010b17ea0f0ea8851d69613256a640.
- Usa contents: read y un runner efímero.
- Descarga el código Cloudflare solo en memoria, calcula SHA-256 y lo descarta. No crea archivos, artefactos ni backups.
- El resumen público incluye únicamente nombres de Worker conocidos, hashes, versiones/despliegues y nombres/tipos de bindings. No incluye código, IDs de recursos de bindings, valores de variables, secretos, rutas GPS ni datos deportivos.

## Workers esperados

| Worker | Correspondencia local |
|---|---|
| cool-base-171a | worker.js en main y en el commit revisado de PR #4 |
| running-coach-mcp | Sin archivo fuente independiente localizado en el repositorio; se informa versión/hash y metadatos, sin afirmar equivalencia |

El script consulta directamente solo esos dos nombres; no enumera el inventario de Workers de la cuenta. Un 404 se registra como "no encontrado o no autorizado". Cualquier ajuste de la lista requiere revisión del código.

## Token Cloudflare

Crear un API Token personalizado con:
- Roles granulares: Content Read-Only + Metadata Read-Only, limitados a los dos Workers indicados.
- Recurso: Include → Specific account → cuenta que contiene Running Coach.
- Sin permisos Workers Scripts Edit/Write, Workers Routes, D1, KV, Secrets, Account Settings ni permisos globales.
- No usar Global API Key.

El token debe guardarse exclusivamente como secreto del entorno GitHub cloudflare-readonly-audit, con nombre CF_API_TOKEN. El Account ID se configura como variable del mismo entorno con nombre CF_ACCOUNT_ID, no como código.

## Preparación manual de GitHub (antes de crear/guardar el token)

1. Abrir Settings → Environments → New environment.
2. Nombre exacto: cloudflare-readonly-audit.
3. En Deployment branches and tags, seleccionar Selected branches and tags y permitir únicamente main.
4. Activar Required reviewers y añadir la cuenta mantenedora. Si la interfaz permite impedir autoaprobación, dejarlo desactivado solo si no existe un segundo revisor disponible; mantener la aprobación manual del deployment como barrera.
5. Guardar el entorno. No añadir todavía secretos.
6. Revisar el PR de preparación antes de almacenar cualquier token.
7. Tras aprobar el código y confirmar que el entorno restringe la rama exacta, añadir CF_ACCOUNT_ID en Environment variables y CF_API_TOKEN en Environment secrets. No usar Repository secrets.

## Ejecución

1. Abrir Actions → Cloudflare read-only audit.
2. Elegir Run workflow y seleccionar main.
3. Confirmar que GitHub solicita aprobación del entorno antes de ejecutar el job.
4. Tras la aprobación, revisar únicamente el resumen de auditoría. No descargar ni adjuntar archivos de ejecución.
5. Si un Worker no coincide byte a byte con GitHub, no desplegar ni intentar reconciliar automáticamente. Investigar primero el origen de la diferencia.

## Recuperación

La auditoría no genera backups porque no debe persistir código de producción en el repositorio público ni en artefactos de Actions. Antes de cualquier cambio futuro en Cloudflare, crear una copia privada cifrada fuera de GitHub con el script activo exacto, SHA-256, Version ID, Deployment ID y fecha. Comprobar el rollback a una versión conocida como buena desde Cloudflare Versions/Deployments.

Un rollback del Worker no revierte D1 ni KV. Cualquier backup/restauración de D1 es independiente y requerirá permisos, procedimiento y aprobación separados. No se concede acceso D1 en esta fase.

## Seguridad operativa

- No copiar el token en ChatGPT, PR, issue, commit, log ni archivo.
- No activar el workflow desde otra rama.
- No conceder acceso de escritura para resolver errores de lectura.
- Revocar inmediatamente el token si se expone o deja de ser necesario.
- No integrar PR #4 ni desplegar Worker como parte de esta preparación.


## Resultado de la primera ejecución (2026-12-01)
- Workflow #46699375934 finalizado con éxito desde `main`, tras aprobación del entorno protegido. Job #142828296075 y todos sus pasos completados.
- Según el resumen privado consultado por el usuario: `cool-base-171a` versión 18 con SHA-256 distinto de `main` y PR #4; `running-coach-mcp` versión 6 sin contraparte identificada en el repositorio.
- El informe JSON de `GITHUB_STEP_SUMMARY` no está expuesto en los logs consultables por la integración GitHub. No se deben reconstruir ni inventar hashes, IDs de versión/despliegue o bindings que no se han recuperado.
- Un SHA diferente no permite distinguir por sí solo entre cambios de código, empaquetado, saltos de línea o un artefacto de build distinto. La comparación actual es una comparación byte a byte de la respuesta del endpoint `content/v2`; no es una comparación semántica. Antes de certificar paridad, ejecutar una segunda lectura con el endpoint de descarga original y comparar ambos contenidos en memoria, además de normalizar solo diferencias no funcionales justificadas.
- El contenido desplegado no se ha guardado como archivo ni como artefacto. La copia privada cifrada sigue pendiente y debe realizarse fuera del repositorio público y de GitHub Actions artifacts/logs.
- El Account ID apareció en el log como variable de entorno. No es el API token, que sí quedó enmascarado; enmascarar también CF_ACCOUNT_ID en el siguiente ajuste del workflow.
- PR #4 continúa abierto y sin integrar. No se ha desplegado ningún Worker ni se ha accedido a D1/KV.

## Próxima fase propuesta: reconciliación y despliegue controlado
1. Completar la comparación read-only y verificar metadatos exactos de la versión/deployment activo.
2. Obtener la copia privada cifrada del Worker activo y validar su hash/restaurabilidad; conservarla fuera de GitHub público.
3. Identificar la fuente original del Worker MCP o documentar que solo existe una fuente desplegada.
4. Crear un workflow independiente de despliegue, manual-only, main-only, con environment protegido y aprobación por ejecución; usar Wrangler fijado y un token de escritura distinto del token read-only.
5. Validar primero en staging/preview aislado. No desplegar producción hasta que haya PR revisado, backup y rollback verificables, pruebas aprobadas y autorización explícita.
6. No incluir migraciones ni escrituras D1/KV en el pipeline de Worker. Esas operaciones requieren una fase y autorización separadas.


## Metadatos de despliegue recibidos del informe privado
- `cool-base-171a`: versión 18 al 100%, deployment creado 2026-11-30 por `quick_editor`; compatibility date `2026-11-16`, sin flags. Version 17 es la anterior inmediata. La versión 18 es candidata de rollback; no se ha ejecutado rollback ni se ha probado restauración.
- Bindings del Worker principal (solo nombres/tipos): `AI: ai`, `DB: d1`, `APP_ORIGIN: plain_text`, `ALLOWED_STRAVA_ATHLETE_ID: plain_text`, `INTERVALS_ATHLETE_ID: plain_text`, `STRAVA_CLIENT_ID: plain_text`, `INTERVALS_API_KEY: secret_text`, `STRAVA_CLIENT_SECRET: secret_text`, `STRAVA_TOKEN_ENCRYPTION_KEY: secret_text`, `STRAVA_WEBHOOK_VERIFY_TOKEN: secret_text`. Ningún valor fue consultado.
- `running-coach-mcp`: versión 6 al 100%, deployment creado 2026-11-25 por Wrangler; compatibility date `2026-10-27`, flag `global_fetch_strictly_public`.
- Bindings MCP (solo nombres/tipos): `DB: d1`, `OAUTH_KV: kv_namespace`, `PRIVATE_KV: kv_namespace`, `ALLOWED_STRAVA_ATHLETE_ID: plain_text`, `MCP_BASE_URL: plain_text`, `MCP_OWNER_PASSWORD: secret_text`. Ningún valor fue consultado.
- El informe privado contiene los identificadores exactos de las versiones y deployments. Se omiten aquí para no publicar más metadatos de producción de los necesarios.

## Comparación de representaciones del script
Cloudflare documenta:
- `GET /accounts/{account_id}/workers/scripts/{script_name}/content/v2`: contenido del script.
- `GET /accounts/{account_id}/workers/scripts/{script_name}`: descarga del script original, no JSON-encoded.
El siguiente auditor read-only consultará ambas rutas, calculará hashes y tamaños en memoria y comparará bytes y finales de línea normalizados (CRLF/CR → LF) con `main` y PR #4. No guardará ni imprimirá el contenido. La normalización de finales de línea no basta para probar equivalencia semántica; cualquier otra diferencia requiere revisión privada.

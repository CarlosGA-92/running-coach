# Auditoría Cloudflare de solo lectura

## Objetivo y límites

Este procedimiento inspecciona únicamente los Workers de Running Coach. No despliega, edita ni elimina Workers; no modifica bindings, variables, secretos, rutas, KV ni D1. No consulta valores de secretos ni de variables.

El workflow:
- Solo se puede iniciar manualmente (workflow_dispatch) desde la rama security/cloudflare-readonly-audit.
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
3. En Deployment branches and tags, seleccionar Selected branches and tags y permitir únicamente security/cloudflare-readonly-audit.
4. Activar Required reviewers y añadir la cuenta mantenedora. Si la interfaz permite impedir autoaprobación, dejarlo desactivado solo si no existe un segundo revisor disponible; mantener la aprobación manual del deployment como barrera.
5. Guardar el entorno. No añadir todavía secretos.
6. Revisar el PR de preparación antes de almacenar cualquier token.
7. Tras aprobar el código y confirmar que el entorno restringe la rama exacta, añadir CF_ACCOUNT_ID en Environment variables y CF_API_TOKEN en Environment secrets. No usar Repository secrets.

## Ejecución

1. Abrir Actions → Cloudflare read-only audit.
2. Elegir Run workflow y seleccionar security/cloudflare-readonly-audit.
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

# Procedimiento de despliegue y recuperación del Worker

**Regla de bloqueo:** no desplegar ningún cambio backend hasta demostrar que el `worker.js` de GitHub corresponde al código actualmente desplegado en Cloudflare y que existe un destino de rollback verificable.

## Antes de preparar un despliegue

1. En Cloudflare, identificar el Worker exacto que atiende `cool-base-171a.cga-492.workers.dev` y `running-coach-mcp.cga-492.workers.dev` (si son Workers distintos, auditar cada uno por separado).
2. Obtener una copia exacta del script desplegado y su Version ID/Deployment ID. Guardar esa copia en un almacenamiento privado fuera del repositorio público.
3. Calcular SHA-256 del script desplegado y de `worker.js` en el commit candidato. Si no coinciden, **parar**: comparar y reconciliar las diferencias antes de continuar. No sobrescribir una versión desplegada desconocida.
4. Registrar metadatos de despliegue: nombre del Worker, rutas/domains, compatibility date, versión activa, bindings y nombres de variables. Registrar solo nombres; nunca copiar valores de secretos a GitHub, logs o documentación.
5. Confirmar que D1 está en el estado esperado y que no hay migraciones pendientes. Esta Fase 4 no propone cambios de esquema; si una fase futura necesita D1, exigir export/backup y plan de reversión independiente.
6. Revisar los tests sintéticos y el diff del Worker. Validar OAuth, refresh, Strava, Intervals, Coach, rutas y background sync sin usar tokens reales en CI.
7. Solo tras aprobación explícita, cargar una nueva versión de Worker y desplegarla. Si Cloudflare permite gradual deployment para ese Worker, comenzar con tráfico reducido y aumentar tras comprobar errores y latencia.

## Recuperación

1. Si aparecen errores, detener el avance de tráfico y anotar el Version ID candidato y el anterior.
2. Desde Cloudflare Dashboard → Workers & Pages → Worker → Deployments/Versions, seleccionar la última versión conocida como buena y ejecutar el rollback. Alternativamente, usar `wrangler rollback <VERSION_ID>` con credenciales autorizadas.
3. Verificar el nuevo deployment activo y ejecutar únicamente comprobaciones de lectura seguras: `/health`, respuesta OPTIONS/CORS y una consulta no destructiva que no modifique estado ni sincronice datos.
4. Confirmar desde la PWA que el Worker vuelve a responder y que OAuth/Strava, rutas, Intervals y Coach no muestran errores. No borrar tokens locales ni datos de usuario como método de recuperación.
5. Si se aplicó una migración D1, el rollback del Worker **no revierte D1**. Aplicar solo el procedimiento de recuperación D1 previamente probado; no improvisar un restore ni ejecutar SQL destructivo.
6. Conservar logs técnicos mínimos, sin tokens, cuerpos de petición, rutas GPS, nombres ni IDs de actividades. Registrar el incidente y la versión restaurada.

## Qué no debe hacerse

- No asumir que `worker.js` de `main` coincide con Cloudflare sin comparar el contenido desplegado.
- No desplegar directamente desde una rama de pruebas.
- No cambiar bindings, secrets, rutas, D1 o permisos durante una corrección de código sin autorización separada.
- No guardar copias del Worker desplegado ni exportaciones D1 en el repositorio público.
- No usar el rollback del Worker como sustituto de un plan de recuperación D1.

## Referencias oficiales

- [Cloudflare Workers Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/): el rollback crea un nuevo deployment que activa la versión seleccionada.
- [Cloudflare Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/): límites aproximados y aplicados por ubicación; no equivalen a un contador global estricto.
- [Get Worker Script Content API](https://developers.cloudflare.com/api/resources/workers/subresources/scripts/subresources/content/methods/get/): descarga de solo lectura del contenido del script.
- [Wrangler Workers commands](https://developers.cloudflare.com/workers/wrangler/commands/workers/): lista de versiones, deployments y rollback.

## Estado actual

- No se ha accedido a Cloudflare ni se ha consultado el código desplegado.
- No se ha desplegado, subido como nueva versión ni cambiado ningún binding/secret/ruta.
- Este procedimiento queda como puerta obligatoria para cualquier despliegue backend futuro.

## Conexión segura de solo lectura (paso prioritario)

La primera conexión debe permitir únicamente inspeccionar el script y metadatos de despliegue. No debe poder desplegar, editar scripts, alterar bindings, consultar valores secretos ni escribir en D1.

1. Preferencia: usar una integración oficial de Cloudflare con permiso de lectura acotado al Account y al recurso Workers Scripts.
2. Si se usa API Token, crearlo en Cloudflare con **Workers Scripts:Read** únicamente y limitarlo a la cuenta que contiene Running Coach. No usar Global API Key ni un token de edición/administración.
3. No pegar el token en ChatGPT, GitHub, PR, documentación ni terminal compartida. Guardarlo en el gestor de contraseñas y, si se ejecuta localmente, cargarlo en una variable de entorno de esa sesión.
4. No guardar el token como GitHub Secret para esta primera auditoría: la comparación inicial debe ser manual/solo lectura, sin habilitar workflows con acceso a Cloudflare.
5. Si el proveedor de integración requiere permisos de escritura, gestión general de cuenta, SSH o control de servidores, no instalarlo para esta tarea. La conexión no debe ampliar el alcance más allá de leer Workers Scripts y metadatos mínimos.
6. Si no puede obtenerse un permiso realmente read-only, detenerse y solicitar una alternativa; no sustituirlo por un token más potente.

En el entorno actual no hay un conector Cloudflare directo disponible. La integración SentinelX localizada durante la búsqueda ofrece capacidades mucho más amplias de administración de hosts y servicios; no se instala ni se recomienda para esta auditoría por exceso de privilegios. Hasta disponer de una vía read-only adecuada, el código desplegado permanece sin verificar.

## Backup mínimo previo a cualquier cambio

- Descargar y conservar fuera del repositorio público el script activo exacto de cada Worker, su Version ID, Deployment ID, timestamp y SHA-256.
- Exportar/respaldar D1 por un procedimiento independiente y verificar que el archivo de backup se puede leer/restaurar en entorno aislado. No se requiere backup D1 para la auditoría estática ni para comparar scripts.
- Registrar nombres de bindings, dominios, compatibility date y configuración no secreta. No registrar valores de secrets.
- Identificar la última versión buena y confirmar que Cloudflare permite seleccionarla para rollback. El backup del script no sustituye al rollback versionado.
- Guardar un manifiesto de recuperación privado con SHA, Worker name, versión buena, binding names y procedimiento. Nunca subirlo al repo público.
- La recuperación del Worker no revierte D1, KV ni otros datos; mantenerlos fuera del alcance de rollback del código.

## Descarga y comparación exacta del script desplegado

Cloudflare ofrece un endpoint de solo lectura que devuelve el contenido del Worker, sin JSON envolvente:

- GET /accounts/{account_id}/workers/scripts/{script_name}/content/v2
- Requiere un API Token con permiso Workers Scripts Read (no usar Global API Key).

Ejemplo PowerShell en un equipo autorizado. Los valores se guardan en variables de entorno de la sesión; nunca en el repositorio ni en el historial del script:

\`\`\`powershell
$headers = @{ Authorization = "Bearer $env:CF_API_TOKEN" }
$remote = Join-Path $env:TEMP "running-coach-worker-cloudflare.js"
$uri = "https://api.cloudflare.com/client/v4/accounts/$env:CF_ACCOUNT_ID/workers/scripts/$env:CF_WORKER_NAME/content/v2"

Invoke-WebRequest -Uri $uri -Headers $headers -OutFile $remote
Get-FileHash .\worker.js -Algorithm SHA256
Get-FileHash $remote -Algorithm SHA256
\`\`\`

Si los SHA-256 coinciden, queda demostrada la identidad byte a byte del script. Si no coinciden, no desplegar: comparar el archivo privado con el commit candidato y documentar las diferencias. No asumir equivalencia por tener endpoints o nombres parecidos. Si el script desplegado está empaquetado/minificado, reconciliar primero el proceso de build para comparar el artefacto equivalente.

Para registrar el estado de versiones/despliegues (sin modificar nada):

\`\`\`powershell
npx wrangler deployments list --name $env:CF_WORKER_NAME --json
npx wrangler versions list --name $env:CF_WORKER_NAME
\`\`\`

## Carga no activa y rollback

- wrangler versions upload sube una versión que no se despliega inmediatamente. No equivale a probarla con el tráfico de producción; cualquier preview requiere un destino aislado y bindings/datos de prueba.
- Para recuperación, usar el Version ID bueno que se registró antes del cambio:

\`\`\`powershell
npx wrangler rollback <VERSION_ID_BUENO> --name $env:CF_WORKER_NAME --message "Rollback Running Coach"
\`\`\`

El rollback crea un nuevo deployment que activa la versión seleccionada al 100% en las rutas y dominios del Worker. No revierte D1, KV ni otros recursos; cualquier cambio de esquema/datos requiere un procedimiento independiente y compatible hacia atrás.

No se ejecutó ninguno de estos comandos en esta fase. Se documentan como procedimiento futuro, sujeto a autorización explícita.


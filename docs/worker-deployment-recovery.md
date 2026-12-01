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

## Estado actual

- No se ha accedido a Cloudflare ni se ha consultado el código desplegado.
- No se ha desplegado, subido como nueva versión ni cambiado ningún binding/secret/ruta.
- Este procedimiento queda como puerta obligatoria para cualquier despliegue backend futuro.
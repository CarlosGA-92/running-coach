# Auditoría de seguridad del Worker — Fase 4

**Estado:** auditoría estática inicial y preparación de correcciones en rama independiente. No desplegado.
**Alcance revisado:** `worker.js`, rutas OAuth/Strava, `/refresh`, `/api`, `/routes`, `/state`, `/coach`, `/intervals`, sincronización V4 y sinks HTML de `app.js`/`sync.js`.

## Condición previa obligatoria

Esta auditoría parte del `worker.js` de GitHub. No se ha podido comprobar si coincide byte a byte con el Worker que está actualmente desplegado en Cloudflare. Antes de cualquier despliegue habrá que obtener la versión desplegada, calcular su SHA-256 y reconciliar cualquier diferencia. No tratar este informe como autorización para desplegar.

## Riesgos identificados

| Prioridad | Área | Hallazgo | Corrección preparada/propuesta |
|---|---|---|---|
| Alta | OAuth / CSRF | Un `state` firmado con HMAC y nonce aleatorio evita la manipulación, pero por sí solo no vincula el callback al navegador que inició el flujo. | `state` HMAC con nonce ligado a cookie `__Host-rca_oauth` (HttpOnly, Secure, SameSite=Lax), caducidad de 15 minutos, destino limitado a `APP_ORIGIN` y limpieza de cookie al volver. No requiere secreto nuevo ni D1. |
| Alta | Proxy Strava | `/api/athlete`, `/api/athlete/activities` y `/api/activities/{id}` no exigen `Origin` ni comprueban `ALLOWED_STRAVA_ATHLETE_ID`; solo la ruta de streams GPS lo hace. | Exigir origen, bearer válido y atleta autorizado. Permitir explícitamente perfil, lista, detalle y streams usados por la PWA; validar query params/paginación y comprobar que el detalle pertenece al atleta autorizado. |
| Alta | Renovación de tokens | `/refresh` no comprueba `Origin`, tamaño ni forma del `refresh_token`; devuelve el nuevo access/refresh token. | Solo POST desde `APP_ORIGIN`, body limitado, token con formato/longitud razonables, respuesta `no-store` y errores normalizados. Mantener exactamente el contrato esperado por la app. |
| Alta | Abuso / cuotas | `/coach`, `/intervals`, `/api`, `/refresh`, `/routes` y `/state` no tienen límites de frecuencia explícitos. Las llamadas pueden consumir cuota de Strava/Intervals o recursos de Workers AI. | Límite local por atleta/ruta como protección de ráfagas y soporte opcional de `env.RATE_LIMITER`. Umbrales generosos; no bloquear sincronizaciones normales. El límite local es best-effort por isolate, no una defensa global. |
| Media | Datos sensibles en caché | El helper JSON general no fija `Cache-Control: no-store`; algunas respuestas incluyen estado, rutas o resultados de operaciones. | Añadir `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` y `Referrer-Policy: no-referrer` a respuestas JSON/errores y callback. |
| Media | CSP / página manual | La página manual de OAuth devuelve HTML con `onclick` inline y sin CSP ni `Referrer-Policy`. El código empaquetado usa base64url, por lo que el valor actual no permite inyectar HTML, pero falta defensa en profundidad. | Eliminar el handler inline, usar script con nonce aleatorio y CSP restrictiva en esa respuesta. Propuesta CSP para GitHub Pages documentada aparte; no activar una política global sin validar Leaflet, mapas y Worker URL. |
| Media | XSS en HTML de la app | `app.js` y `sync.js` usan `esc()` en la mayoría de los campos dinámicos. Se han detectado atributos HTML donde fechas/IDs derivados del estado se interpolan sin escapar (por ejemplo, `f.date` y varios `data-id`). El estado puede proceder de almacenamiento local o nube. | Escapar todos los valores dinámicos en atributos y texto antes de construir HTML. Retirar el `oninput` inline del control RPE y sustituirlo por un listener delegado compatible con CSP. Añadir prueba E2E con payload sintético. |
| Media | Webhook V4 | El evento valida `owner_id`, pero no se verifica que la actividad descargada pertenezca realmente a ese atleta antes de incorporarla al estado. Además, `v4ProcessEvent` retorna para cualquier `aspect_type` distinto de `create`, por lo que su rama de borrado es inalcanzable; el receptor deja los borrados para revisión manual. | Verificar `detail.athlete.id` antes de guardar. Para borrados, comprobar el estado de la actividad en Strava antes de eliminar del estado local/nube; no confiar solo en el POST recibido. Evitar registrar IDs de actividad en logs. |
| Media | Límites de body / upstream | Los límites basados solo en `Content-Length` no protegen solicitudes chunked o sin longitud declarada. | `readTextLimited()` lee el stream y corta al superar el máximo en webhook, background, rutas, estado, Coach, Intervals y refresh. Las llamadas externas sensibles tienen timeout y errores normalizados. |
| Media | Refresh V4 concurrente | `v4Tokens` usa compare-and-swap para no sobrescribir un refresh token rotado, pero una carrera concurrente puede devolver `STRAVA_REFRESH_RACE_RETRY` sin reintentar. | Mantener el compare-and-swap y añadir deduplicación/reintento acotado sin guardar tokens en logs ni alterar el esquema. Probar concurrencia con mocks. |

## Revisión de XSS

- `app.js` usa `esc()` para títulos, notas, nombres de rutas y mensajes principales. `sync.js` también escapa el contenido dinámico en sus `innerHTML`/`insertAdjacentHTML`.
- Se corrigieron los atributos con datos de estado no escapados y se retiró el handler inline de RPE. Los sinks HTML restantes usan escapado antes de interpolar contenido no confiable.
- El paquete OAuth manual se codifica con base64url antes de insertarse en un `textarea`; no se observó interpolación HTML directa de tokens.
- Las pruebas de fase 4 usan cadenas como `"><img src=x onerror=...>` en datos sintéticos y comprueba que no se crea ningún elemento ejecutable.

## Compatibilidad que no se debe romper

- Mantener las rutas públicas y contratos de respuesta que usa la PWA: `/auth`, `/callback`, `/refresh`, `/api/*`, `/routes`, `/routes/link`, `/state`, `/coach`, `/intervals/*` y `/background/*`.
- No cambiar scopes OAuth, nombres de bindings ni formato del estado compartido sin una prueba de migración.
- No introducir una migración D1 en esta fase; las correcciones propuestas usan el esquema existente.
- Mantener sincronización Strava, rutas GPS, Intervals.icu, Coach IA y dispositivos. Las pruebas usan fetch/DB/AI simulados.
- Ningún token real, secreto, GPS real ni dato personal se usa en tests o se añade al repositorio.

## Límite de rate limiting

El mapa local por isolate solo frena ráfagas dentro de esa instancia. Para una protección de borde más consistente se deja soporte opcional para el Rate Limiting API de Workers; Cloudflare indica que sus contadores son aproximados y se aplican por ubicación. No se configura ningún binding ni regla en Cloudflare desde esta fase.

## Estado

- [x] Revisión estática inicial de Worker, OAuth, endpoints, logs y sinks HTML.
- [x] Implementar correcciones en la rama independiente.
- [x] Añadir pruebas de Worker con fetch/DB/AI simulados; CI final #46656627427: 19/19 correctas.
- [x] Añadir CSP propuesta a index.html en la rama y prueba Playwright de compatibilidad; CI final 18/18 E2E (Chromium 11/11, WebKit 7/7).
- [ ] Antes de cualquier despliegue: habilitar acceso Cloudflare de solo lectura, verificar paridad con cada Worker desplegado y ejecutar el procedimiento de backup/recuperación.

Fuentes de diseño: [Cloudflare Workers Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/) y [Workers Rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/).

## Cambios implementados en security/phase-4-worker-hardening
- OAuth: state HMAC con nonce ligado a cookie `__Host-rca_oauth` HttpOnly/Secure/SameSite=Lax; caducidad y retorno same-origin; callback consume/limpia cookie, valida state y acota código; página manual con CSP nonce.
- Refresh: solo POST desde APP_ORIGIN, body limitado durante lectura del stream (también sin Content-Length), token validado, rate limit y respuestas no-store.
- Proxy Strava: allowlist de los cuatro recursos que consume la app (perfil, lista, detalle y streams), origen, bearer, atleta permitido, query allowlist, verificación de propiedad en detalle, timeouts y límites de frecuencia.
- Verificación de identidad reutilizable con caché efímera por hash del token; reduce llamadas repetidas a /athlete sin persistir tokens.
- Límites de body aplicados durante lectura en los ocho puntos de entrada que aceptan JSON. Rate limiting local por IP/atleta/ruta y soporte opcional de RATE_LIMITER; no se ha configurado binding en Cloudflare y el fallback local no es global.
- Webhook V4: validación de owner/object/event, create verifica atleta; delete solo elimina si Strava confirma 404. Refresh token V4 con caché efímera por isolate, deduplicación y un reintento tras rotación concurrente.
- Cabeceras no-store, nosniff, Referrer-Policy, X-Frame-Options y CSP por defecto restrictiva en respuestas del Worker.
- app.js escapa atributos y texto de estado, elimina handler inline; index.html lleva CSP meta en esta rama.
- 19 pruebas de Worker con fetch/DB/AI simulados: OAuth y cookie, refresh, proxy Strava, lectura y guardado de estado multidispositivo, biblioteca de rutas, Coach IA, publicación Intervals, rate limit, webhook y CORS. CI #46656067481: 19/19 correctas; Playwright 18/18 (Chromium 11, WebKit 7).
- Sin cambios de esquema D1, secretos, bindings, rutas, permisos ni despliegue.


## Compatibilidad del frontend publicado

Revisión estática realizada contra el frontend de `main` (publicado en Pages) y los dos archivos `worker.js` disponibles en GitHub (`main` y rama Fase 4):

| Contrato consumido por el frontend | Worker main | Worker Fase 4 | Observación |
|---|---|---|---|
| `/auth`, `/callback` | Presente | Presente | El candidato mantiene retorno `manual` o same-origin y el paquete `strava=` esperado; añade state ligado a cookie. |
| `/refresh` POST con `refresh_token` | Presente | Presente | El candidato añade validación estricta de Origin/body y rate limit. El navegador envía Origin en la petición cross-origin. |
| `/api/athlete`, `/api/athlete/activities`, `/api/activities/{id}`, `/api/activities/{id}/streams` | Presente | Presente | Allowlist explícita del candidato; valida atleta y propiedad del detalle. |
| `/background/*` | Presente | Presente | Se mantienen enable/disable/status/retry/refresh usados por V4. |
| `/state`, `/routes`, `/routes/link`, `/intervals/workout`, `/intervals/delete`, `/coach` | Presente | Presente | Se mantienen métodos/rutas de aplicación; pruebas simuladas cubren contratos principales. |

Resultado: no se detecta incompatibilidad de rutas entre el frontend publicado y el Worker candidato al comparar los fuentes de GitHub. Esto no es una prueba de integración en vivo. El script activo de Cloudflare sigue sin estar disponible para comparar; no se puede certificar compatibilidad con el Worker que atiende producción hasta obtenerlo en modo solo lectura.

## Estado CI actual

- Run #46656627427 sobre el head exacto del PR #4 `eca60d3c8aa35f358a9abebebd097e187834d103`: éxito.
- 10/10 unitarias; 19/19 pruebas Worker simuladas; 18/18 Playwright (Chromium 11/11, WebKit 7/7); sintaxis, ESLint, checker PWA y escaneo heurístico correctos.
- Preview estático aislado: artefacto `15491943953`; reporte Playwright: `15492497274`.
- No se ha probado ningún servicio real ni se ha desplegado el Worker.
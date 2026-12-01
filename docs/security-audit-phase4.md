# Fase 4 — auditoría de seguridad del Worker

Estado: auditoría estática inicial y plan de pruebas aisladas. No se ha modificado `worker.js`, ni se ha accedido a Cloudflare, D1, secretos o servicios reales.

## Criterio de trabajo

La aplicación es personal: priorizar controles pequeños y verificables que no cambien los contratos de Strava, rutas GPS, sincronización D1, Intervals.icu o Coach IA. Todo test debe sustituir `fetch`, D1 y Workers AI por dobles locales y datos sintéticos. Ningún cambio del Worker podrá proponerse para despliegue hasta comprobar que el archivo del repositorio coincide byte a byte con el código desplegado y exista un procedimiento de recuperación.

## Hallazgos priorizados

### P1 — OAuth `state` no es un nonce anti-CSRF

- `GET /auth` coloca el parámetro `return` directamente en `state`.
- `GET /callback` trata ese valor como URL de retorno y solo comprueba que su origen sea `APP_ORIGIN`; no valida un estado aleatorio, ligado al navegador, con caducidad y uso único.
- La comprobación de origen evita redirecciones a dominios externos, pero no evita por sí sola login CSRF ni la asociación de una autorización iniciada por otra sesión.
- Solución proporcionada: estado opaco aleatorio, de un solo uso y corta caducidad, ligado a la URL de retorno permitida. KV puede servir para guardar el nonce si se confirma que el binding está configurado; no asumir su existencia. Mantener el modo manual mediante un flujo compatible, sin exponer un cambio hasta verificar cómo lo usa el cliente.

### P1 — `POST /refresh` no autentica al llamante

- El endpoint acepta un `refresh_token` del cuerpo y devuelve `access_token`, el nuevo `refresh_token` y `expires_at`.
- No exige `Origin`, identidad de atleta, clave de dispositivo ni otro mecanismo de autorización.
- Aunque el secreto de cliente permanezca en Cloudflare, el endpoint es un servicio público de intercambio/rotación de refresh tokens y puede facilitar abuso o rotación accidental de tokens.
- Solución: retirar el endpoint legado solo después de comprobar en `sync.js` y en producción qué versiones de cliente lo utilizan; preferir una transición compatible y autenticación de dispositivo/atleta. No bloquear la renovación actual hasta demostrar que el cliente ya no depende de este contrato.

### P1 — La ruta general `/api/*` permite proxy de datos Strava con cualquier bearer válido

- Las rutas permitidas incluyen `/athlete`, `/athlete/activities` y `/activities/{id}`; para estas rutas no se valida `Origin` ni que el atleta sea `ALLOWED_STRAVA_ATHLETE_ID`.
- La serie GPS sí valida origen y atleta. Las otras rutas dependen del bearer presentado, por lo que un token válido de otra cuenta puede usar el Worker como proxy de lectura.
- Solución: validar identidad y limitar las rutas generales al atleta configurado, preservando los endpoints que realmente consume la aplicación. Confirmar primero el contrato del cliente y los flujos de rutas.

### P1 — Webhook de Strava no tiene autenticación criptográfica del POST

- El GET de verificación compara `hub.verify_token`, pero el POST confía en `subscription_id` y `owner_id`, valores que no deben considerarse secretos.
- El detalle de actividad se descarga con el token almacenado, pero `v4ProcessEvent` no verifica que `detail.athlete.id` coincida con el atleta permitido.
- Un POST falsificado podría provocar trabajo y, si el ID de actividad fuese accesible con la credencial almacenada, intentar introducir datos en el estado compartido.
- Solución: validar estrictamente la forma del evento y comprobar la propiedad del detalle de actividad antes de modificar D1; mantener idempotencia y ACK durable. No cambiar la semántica del webhook hasta probar con fixtures.

### P2 — Protección frente a abuso y límites

- Hay límites de tamaño en varias rutas, pero no existe una política común de rate limiting o límites de concurrencia por endpoint.
- `/coach`, `/refresh` y las comprobaciones de identidad pueden generar llamadas a servicios externos. El límite de texto de Coach existe, pero se aplica después de leer el cuerpo.
- Solución mínima: límites de cuerpo antes y durante lectura, respuestas 429 coherentes y rate limiting en Cloudflare si hay un binding/servicio ya disponible. Evitar añadir Durable Objects u otra infraestructura para una app de un usuario sin evidencia de abuso.

### P2 — XSS por interpolación HTML

- `app.js` construye vistas mediante plantillas HTML. La presencia de una función `esc` no garantiza que todos los datos dinámicos se escapen en todos los contextos.
- Revisar por separado texto HTML, atributos, URLs, CSS y JavaScript inline. El escape HTML no sirve para todos esos contextos.
- Solución preferida: `textContent`/DOM APIs para texto; escape contextual para atributos; validar esquemas de URL; no interpolar datos del usuario en scripts o estilos. Añadir tests con cadenas sintéticas como `<img src=x onerror=alert(1)>` sin usar payloads activos en producción.

### P2 — CSP y cabeceras

- La aplicación contiene manejadores inline y estilos inline, por lo que una CSP estricta basada únicamente en `'self'` probablemente rompería partes de la UI.
- Propuesta gradual: primero inventariar scripts/estilos inline y orígenes reales; después probar una política en modo `Report-Only`, con nonce/hash si es viable, sin bloquear Strava, Intervals.icu, Workers AI ni los recursos de GitHub Pages.
- No activar CSP restrictiva en producción durante esta fase.

### P2 — Métodos, CORS y autorización

- El Worker responde a OPTIONS con cabeceras CORS fijas. El navegador rechazará un origen distinto si no coincide con APP_ORIGIN, pero CORS no sustituye autenticación.
- Revisar cada ruta y método con una matriz explícita: origen, bearer, atleta, dispositivo, tamaño, método y servicio externo.
- Añadir `Cache-Control: no-store` de forma consistente a respuestas que puedan contener datos personales o tokens.

## Observaciones de implementación que requieren prueba

- En `v4ProcessEvent` aparece una comprobación temprana que retorna cuando `aspect_type !== 'create'`; por ello, el bloque posterior que contempla `delete` es inalcanzable. Actualmente el receptor de webhook trata los eventos delete como revisión manual y no los elimina automáticamente del estado.
- La renovación V4 rota refresh tokens y usa compare-and-swap en D1. La carrera concurrente puede producir un error de reintento; hay que probarla con un D1 simulado antes de cambiarla.
- La ruta de alta V4 guarda la credencial cifrada antes de completar el registro de webhook; si falla el alta, conserva la credencial y devuelve 409 para permitir revisión/reintento. Debe conservarse ese comportamiento o mejorarse con una transición reversible.

## Plan de remediación seguro

1. Confirmar dependencias del cliente (`sync.js`) para cada endpoint antes de modificar contratos.
2. Obtener una copia de solo lectura del Worker desplegado y comparar SHA-256 con `worker.js` del commit de referencia. Hoy no existe acceso a Cloudflare desde este entorno; la paridad sigue sin verificar.
3. Preparar tests con fetch simulado, D1 falso y Workers AI falso; prohibir por defecto cualquier URL externa real.
4. Corregir primero autorización de proxy y validación de webhook, después OAuth state y renovación; introducir cambios pequeños y probar Strava, GPS, Intervals y Coach con contratos simulados.
5. Preparar procedimiento de recuperación: conservar el script exacto desplegado y su SHA, configuración/bindings/secret names (nunca valores), migraciones aplicadas, versión anterior y pasos de rollback. Verificar el plan antes de cualquier publicación.
6. Mantener CSP en Report-Only hasta tener inventario y validar todas las integraciones.

## Fuera de alcance

No se ha desplegado Worker, cambiado D1, rotado secretos, modificado configuración de Cloudflare, ni ejecutado peticiones reales a Strava, Intervals.icu o Workers AI. Esta auditoría es estática; no equivale a una prueba de penetración ni confirma el estado del Worker en producción.

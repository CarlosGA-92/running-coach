# Persistencia y D1

## Modelo de datos a alto nivel
El cliente mantiene estado local y puede sincronizar parte de ese estado a través del Worker. El código de backend contiene consultas a las siguientes tablas D1. Los nombres y columnas que siguen se han inferido de las consultas SQL del Worker; **no constituyen un esquema verificado de producción**.

| Tabla | Propósito inferido | Columnas observadas en consultas |
|---|---|---|
| `running_coach_state` | Estado compartido y revisión | `athlete_id`, `revision`, `data_json`, `updated_at` |
| `rc_v4_credentials` | Refresh token cifrado | `athlete_id`, `refresh_cipher`, `updated_at` |
| `rc_v4_devices` | Dispositivos autorizados | `device_hash`, `athlete_id`, `created_at` |
| `rc_v4_events` | Cola/idempotencia de eventos | `event_key`, `object_id`, `aspect_type`, `owner_id`, `status`, `received_at`, `last_error`, `processed_at` |
| `rc_v4_config` | Configuración interna | `key`, `value` |
| `rc_routes` | Biblioteca de rutas | `route_id`, `athlete_id`, `name`, `kind`, `favorite`, `distance_m`, `ascent_m`, `geometry_json`, `created_at` |
| `rc_route_links` | Asociación ruta/actividad | `athlete_id`, `strava_id`, `route_id`, `created_at` |

No se han verificado tipos, índices, claves primarias/foráneas, restricciones, triggers ni migraciones aplicadas.

## Estado actual de migraciones
No existe directorio de migraciones SQL ni configuración Wrangler versionada en el repositorio auditado. No se ha ejecutado SQL ni consultado el esquema de producción durante esta fase.

## Política de cambios
- No ejecutar SQL de escritura contra producción sin aprobación explícita.
- Obtener primero el esquema real mediante un método de solo lectura y autorizado.
- No reconstruir tablas ni columnas basándose únicamente en esta documentación inferida.
- Introducir migraciones versionadas, aditivas y compatibles hacia atrás.
- Probar localmente y en D1 de staging con datos sintéticos.
- Separar la aplicación de migraciones del despliegue de código.
- Hacer backup verificable antes de cualquier migración productiva autorizada.
- No ejecutar migraciones destructivas ni reescrituras masivas sin una aprobación específica.

## Orden recomendado
1. Obtener y revisar el esquema real sin modificarlo.
2. Crear una línea base de migraciones que refleje el estado existente sin recrear ni alterar datos.
3. Probar nuevas migraciones en entorno local y staging.
4. Verificar compatibilidad de versiones cliente/Worker.
5. Solicitar aprobación explícita para la migración de producción y documentar el plan de recuperación.

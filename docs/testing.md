# Estrategia de pruebas

## Estado actual
El repositorio auditado no contiene `package.json`, lockfile, suite de tests ni configuración Playwright. No se han ejecutado pruebas funcionales automatizadas en esta fase documental.

## Estrategia incremental
### 1. Comprobaciones baratas
- Validación sintáctica con `node --check` para los archivos JavaScript.
- Revisión de diffs, búsqueda de secretos y análisis estático ligero.
- Validación de enlaces y formato de documentación.

### 2. Pruebas unitarias
Priorizar funciones puras de `core.js`: fechas, ritmos, cálculos, generación de bloques y transformaciones. Usar fechas fijas y datos sintéticos.

### 3. Pruebas de integración
- Estado local y migración de estructuras de datos antiguas.
- Sincronización, revisiones y conflictos.
- Worker con D1 local o de staging.
- Mocks de Strava e Intervals.icu.
- Webhooks duplicados, reintentos y eventos no soportados.
- Exportación/importación con fixtures sintéticos.

### 4. Pruebas end-to-end
Cubrir calendario, edición de sesiones, registro de actividad, evaluación, peso, gráficas, rutas, favoritos y sincronización. No usar datos de una cuenta real.

### 5. PWA y visual
- Instalación/actualización y primera apertura offline.
- Caché consistente entre HTML y service worker.
- Viewports desktop y móvil.
- Capturas de referencia solo con datos sintéticos.
- No cambiar estilos o diseño durante la corrección de infraestructura salvo que sea necesario y esté aprobado.

## Datos de prueba y seguridad
- Fixtures ficticios; no copiar actividades, perfiles, rutas o identificadores reales.
- Mockear Strava, Intervals.icu, Cloudflare y Workers AI.
- No conectar tests a D1 de producción.
- No registrar tokens, GPS, payloads personales ni credenciales.
- No exponer secretos en logs o artefactos.

## CI recomendado
Un workflow de PR con permisos mínimos que ejecute comprobaciones estáticas y tests. Los jobs de PR no reciben secretos. El despliegue y las migraciones quedan fuera de CI de PR y protegidos por aprobaciones independientes.

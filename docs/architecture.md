# Arquitectura actual

## Visión general
Running Coach es una aplicación personal web/PWA. Su arquitectura busca mantener una experiencia ligera y evitar servicios o capas innecesarias.

```text
Navegador / PWA
  ├─ index.html + style.css
  ├─ core.js       lógica de dominio y utilidades
  ├─ app.js        interfaz y estado local
  ├─ sync.js       sincronización y control de revisiones
  └─ sw.js         caché/offline
        │ HTTPS (opcional)
        ▼
Cloudflare Worker
  ├─ OAuth / API de Strava
  ├─ sincronización cloud
  ├─ endpoints de rutas y dispositivos
  ├─ integraciones opcionales
  └─ Cloudflare D1 (estado compartido y tablas auxiliares)
        │
        ├─ Strava
        ├─ Intervals.icu (opcional)
        └─ Workers AI (opcional)
```

## Componentes del cliente
- `core.js`: lógica de fechas, ritmos, planificación y funciones de dominio desacopladas del DOM.
- `app.js`: interfaz, calendario, sesiones, historial, métricas, rutas, preferencias y estado local.
- `sync.js`: sincronización cloud del estado compartido, revisiones y gestión de conflictos.
- `sw.js`: service worker con caché para acceso offline.
- `manifest.webmanifest`: metadatos de instalación PWA.
- `style.css`: estilos de la aplicación.

## Backend
`worker.js` implementa un Worker HTTP que actúa como backend ligero y puente de integraciones. Usa bindings/variables de entorno para servicios externos y D1. La configuración desplegada debe comprobarse en Cloudflare; el código del repositorio no acredita por sí solo qué versión está activa.

## Persistencia
- El navegador conserva estado local y preferencias.
- Parte del estado se sincroniza a través del Worker y D1.
- Las credenciales OAuth se gestionan separadamente del estado de entrenamiento sincronizado.
- Los datos de rutas y relaciones con actividades se almacenan en tablas auxiliares.
- Exportar/importar desde la app es un mecanismo adicional de portabilidad, no sustituye un backup operativo de D1.

## Integraciones
Strava proporciona actividades y OAuth. Intervals.icu y Workers AI son integraciones opcionales. Los servicios externos deben simularse en pruebas; nunca usar tokens reales ni cuentas personales en CI.

## Despliegue
El cliente se publica mediante GitHub Pages. El repositorio ha tenido despliegue Pages asociado a cambios en `main`; el workflow visible puede ser gestionado por GitHub y no estar versionado en este repositorio. El Worker se despliega por separado en Cloudflare. No hay en este repositorio una configuración Wrangler reproducible ni un pipeline de Worker versionado en el estado auditado.

## Limitaciones verificadas
- No existe `package.json`, lockfile, suite de tests ni configuración Wrangler en el árbol auditado.
- El esquema D1 exacto y los bindings activos no se pueden verificar desde el repositorio.
- No se ha comparado el código del Worker desplegado con el código de Git.
- El service worker usa referencias de caché v90 mientras el HTML carga scripts v91; existe un posible desajuste en una primera apertura offline o una actualización.
- No hay endpoint de versión/health útil en el Worker principal verificado durante la auditoría.

## Principio de evolución
Preferir cambios pequeños, reversibles y compatibles. No migrar a una arquitectura de microservicios ni añadir infraestructura gestionada si una solución sencilla en GitHub Actions, Pages y Workers resuelve la necesidad.

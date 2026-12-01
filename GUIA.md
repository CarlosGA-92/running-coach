# Running Coach — guía de uso

Running Coach es una aplicación web personal para planificar entrenamientos, registrar actividades y consultar la evolución. Puede utilizarse desde el navegador y, en dispositivos compatibles, instalarse como aplicación web (PWA).

Esta guía describe el uso general. La configuración técnica de GitHub Pages, Cloudflare Worker, Strava y D1 se documenta por separado en la carpeta `docs/`.

## Empezar
1. Abre la dirección de la aplicación en un navegador compatible.
2. En iPhone/iPad, abre la página con Safari, usa **Compartir → Añadir a pantalla de inicio** y abre después la aplicación desde su icono.
3. Revisa tus preferencias y objetivos antes de generar o adaptar un plan.
4. Familiarízate con el calendario y con el detalle de cada sesión.

La instalación PWA y el almacenamiento del navegador no implican que los datos estén automáticamente disponibles en todos los dispositivos. La sincronización cloud debe estar configurada para la instancia correspondiente.

## Planificación y sesiones
- Consulta las sesiones en el calendario.
- Abre una sesión para revisar sus bloques, duración, ritmo u objetivo.
- Usa las opciones de edición para adaptar el plan cuando sea necesario.
- Revisa las propuestas de adaptación antes de aceptarlas.
- Evita cambios bruscos de carga y adapta el entrenamiento a tus sensaciones.

## Registrar y revisar actividades
Las actividades pueden incorporarse mediante las integraciones disponibles o mediante las opciones de registro de la aplicación. La disponibilidad de cada dato depende de la fuente y de la configuración.

Tras una actividad, revisa el resumen y registra las sensaciones cuando la aplicación lo solicite. Las propuestas automáticas son orientativas y deben valorarse antes de aplicarlas.

## Progreso, peso y rutas
La aplicación dispone de vistas de progreso, métricas y registro de peso. También incluye funciones de rutas, favoritos y asociación con actividades cuando están disponibles.

Las rutas GPS y los datos de ubicación son privados. No compartas capturas, exports o enlaces que puedan revelar domicilios, ubicaciones habituales o recorridos personales.

## Integraciones
Strava, Intervals.icu y los servicios cloud requieren configuración técnica. Si una integración no aparece conectada o deja de funcionar, comprueba primero su configuración y el estado del servicio. No pegues client secrets, tokens ni claves API en chats, issues o repositorios.

## Copias de seguridad
Utiliza la opción de exportación de la aplicación periódicamente y guarda el archivo en una ubicación privada y protegida. No lo subas a GitHub ni lo adjuntes a incidencias públicas.

La exportación del cliente no garantiza que incluya todos los datos almacenados en D1. Consulta [copias de seguridad y recuperación](docs/backup-and-restore.md).

## Privacidad
Running Coach puede manejar datos de actividad, peso y rutas. Protege el dispositivo y las copias exportadas. No publiques datos reales en capturas, logs o documentación.

## Ayuda técnica
- [README](README.md)
- [Arquitectura](docs/architecture.md)
- [Funcionalidades](docs/application-features.md)
- [Seguridad y privacidad](docs/security.md)
- [Persistencia y D1](docs/database.md)
- [Despliegue](docs/deployment.md)
- [Pruebas](docs/testing.md)
- [Copias de seguridad](docs/backup-and-restore.md)
- [Seguimiento y hoja de ruta](docs/project-roadmap.md)

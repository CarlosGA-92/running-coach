# Funcionalidades de la aplicación

Documento de referencia funcional derivado de la inspección estática del código del repositorio. No contiene datos reales de usuario.

## Planificación y calendario
- Vista de calendario y planificación de sesiones.
- Objetivos y planes de entrenamiento.
- Sesiones estructuradas en bloques, repeticiones, calentamiento y enfriamiento.
- Edición y adaptación de sesiones, disponibilidad y actividades complementarias.
- Evaluaciones y propuestas de adaptación que requieren decisión del usuario.

## Registro y progreso
- Historial de actividades importadas y registradas.
- Parciales y métricas de carrera cuando están disponibles en la fuente.
- Valoración post-entrenamiento y registro de sensaciones.
- Registro de peso y gráficas.
- Métricas agregadas y estimaciones de rendimiento cuando hay información suficiente.

## Rutas
- Visualización de rutas GPS y perfil de elevación.
- Biblioteca de rutas y favoritos.
- Asociación de rutas con actividades.

Las rutas GPS pueden revelar ubicaciones personales. No se incluyen rutas, coordenadas ni capturas reales en el repositorio.

## Integraciones
- Strava OAuth e importación de actividades.
- Intervals.icu para enviar o retirar sesiones creadas por la aplicación.
- Workers AI/coach cuando el binding está configurado, con alternativas basadas en reglas.
- Sincronización cloud opcional a través del Worker y D1.

## Persistencia y portabilidad
- Estado principal almacenado localmente en el navegador.
- Sincronización cloud de un subconjunto del estado, con revisiones y gestión de conflictos.
- Exportación e importación de copias desde la aplicación.
- Los tokens y conversaciones no forman parte del estado compartido descrito por el código revisado.

## No asumir
La presencia de código de integración no garantiza que el servicio esté configurado, disponible o actualizado en producción. Tampoco implica que se hayan validado todos los flujos en un dispositivo físico o con cuentas reales. Verifica cada integración antes de describirla como operativa.

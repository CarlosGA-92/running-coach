# AGENTS.md — reglas de trabajo de Running Coach

## Propósito y criterio general
Running Coach es una aplicación personal. Prioriza fiabilidad, seguridad proporcionada, automatización y simplicidad. No diseñes una plataforma empresarial, no añadas servicios de pago ni complejidad operativa sin una necesidad demostrada. Conserva las funcionalidades y el comportamiento actuales; durante fases de infraestructura evita cambios visuales o deportivos.

## Autonomía dentro de una fase autorizada
- Una aprobación de fase autoriza al agente a completar el conjunto de tareas descrito para esa fase, incluidos cambios relacionados en varios archivos, commits y pruebas.
- No solicites aprobación por cada archivo o modificación individual que esté claramente dentro del alcance autorizado.
- Si aparece una decisión fuera del alcance, un coste, un riesgo nuevo o una operación reservada, detente en ese punto, explica el impacto y solicita aprobación.
- Trabaja en una rama independiente y presenta los cambios mediante Pull Request. No integres el PR en `main` sin aprobación explícita.
- Mantén el seguimiento del proyecto actualizado para que otra conversación pueda continuar sin reconstruir el contexto.

## Acciones que siempre requieren aprobación explícita
1. Integrar cambios en `main` (merge, squash, rebase o push directo).
2. Desplegar o modificar servicios en producción, incluidos Pages y Cloudflare Workers.
3. Ejecutar SQL, migraciones, restauraciones, cambios de esquema o cualquier escritura en D1 de producción.
4. Cambiar permisos, visibilidad, protección de ramas, reglas de repositorio, accesos, secretos o miembros.
5. Operaciones destructivas o difícilmente reversibles, incluida la eliminación de datos, recursos, ramas o backups.
6. Activar servicios, planes, almacenamiento o automatizaciones que puedan generar costes.
7. Cualquier acción que pueda poner en riesgo datos históricos, credenciales, privacidad o disponibilidad.

La autorización para una fase no implica autorización para ninguna de estas acciones reservadas.

## Protección técnica de producción
- Trata producción como solo lectura por defecto.
- No incluyas credenciales de producción en jobs de PR, pruebas, fixtures, logs o artefactos.
- No permitas que workflows disparados desde forks o código no confiable reciban secretos.
- Los workflows de validación deben tener permisos mínimos y explícitos; por defecto, solo lectura de contenido.
- Separa validación, staging y despliegue. Los tests no deben apuntar a D1 de producción ni a APIs reales de terceros.
- El despliegue de producción debe quedar detrás de un entorno protegido y una aprobación manual independiente.
- Las migraciones de producción deben ser un proceso separado del despliegue de código y requerir aprobación explícita.
- No añadas un workflow que despliegue automáticamente a producción al hacer push o abrir un PR.
- Evita credenciales de larga duración. Usa secretos del proveedor y permisos mínimos; nunca los solicites en el chat.
- No ejecutes comandos SQL de escritura, `wrangler deploy`, `wrangler d1 migrations apply` ni equivalentes sin aprobación específica.
- Antes de cualquier operación autorizada sobre producción, confirma el destino, el alcance, el backup y el procedimiento de recuperación.

## Datos y privacidad en un repositorio público
- No escribas datos personales, perfil, peso, entrenamientos reales, historiales, IDs de atleta, rutas GPS, coordenadas, tokens, secretos ni URLs privadas en documentación, tests, fixtures, capturas o logs.
- Usa exclusivamente datos sintéticos, claramente identificados como tales.
- No imprimas valores de secretos encontrados. Informa solo de archivo, commit y tipo de hallazgo, sin revelar el valor.
- No subas exports de la aplicación, dumps D1, archivos de configuración locales, bases de datos ni datos reales.
- No registres cabeceras Authorization, tokens OAuth, cuerpos sensibles, geometrías GPS ni payloads personales.
- No almacenes secretos en el repositorio ni en artefactos públicos. Mantén archivos locales/secretos fuera de Git.

## Cambios de código y datos
- Preserva las funciones existentes y la compatibilidad con los datos ya guardados.
- No borres, reinicies ni migres datos históricos sin aprobación explícita.
- Los cambios de esquema deben ser incrementales, compatibles hacia atrás y versionados. Nunca infieras el esquema de producción y apliques SQL sin verificarlo.
- Las pruebas de migración se realizan en bases locales o de staging con datos sintéticos.
- No cambies la interfaz, estilos, calendario, sesiones ni lógica de entrenamiento durante tareas de infraestructura salvo que el alcance aprobado lo incluya.
- No añadas dependencias si la plataforma nativa o una solución más simple es suficiente.

## Flujo de trabajo
1. Lee este archivo y `docs/project-roadmap.md`.
2. Inspecciona el estado actual de la rama y los cambios existentes.
3. Resume el alcance y las decisiones técnicas relevantes. Si está cubierto por una fase aprobada, continúa sin pedir aprobación por archivo.
4. Crea/usa una rama de trabajo y realiza cambios pequeños y trazables.
5. Ejecuta las comprobaciones pertinentes y distingue claramente lo ejecutado de lo pendiente.
6. Actualiza documentación y seguimiento.
7. Abre o actualiza un PR contra `main`; no lo integres.
8. Presenta resumen, archivos, pruebas, riesgos, limitaciones y decisiones pendientes.

## Calidad y pruebas
- No afirmes que una prueba se ha ejecutado si no se ha ejecutado.
- No simules resultados de CI, navegador real, iPhone, Strava o Cloudflare.
- Usa `node --check` para validación sintáctica de JavaScript cuando esté disponible.
- Usa fixtures sintéticos y mocks para Strava, Intervals.icu y servicios cloud.
- Añade pruebas automatizadas antes de modificar comportamiento sensible.
- Las pruebas visuales deben detectar regresiones sin introducir cambios de diseño no solicitados.
- Fija versiones de acciones/dependencias cuando sea razonable y evita permisos amplios.
- No añadas costes recurrentes sin autorización.

## Seguridad de cambios y revisión del historial
- Antes de publicar cambios, revisa los archivos añadidos y el diff para evitar datos privados.
- Cuando se solicite una revisión de secretos, examina el historial Git accesible, no solo el árbol actual. No muestres valores; si hay un secreto real o probable, detén la publicación y recomienda revocarlo/rotarlo por un canal seguro.
- Un escaneo heurístico negativo no demuestra ausencia total de secretos. Documenta alcance, patrones y limitaciones.
- No reescribas el historial público ni elimines commits como respuesta automática a un posible secreto: requiere un plan de contención y aprobación.

## Comunicación
- Sé directo y honesto. Diferencia hechos verificados, inferencias y propuestas.
- Si no hay acceso a Cloudflare, D1, dispositivos o servicios externos, indícalo.
- Mantén `docs/project-roadmap.md` como fuente de continuidad del proyecto.

## Reglas específicas de la PWA
- El versionado de recursos HTML y caché del Service Worker deriva de `site.github.build_revision`; los recursos locales del HTML usan `?v={{ site.github.build_revision }}` y `CACHE_VERSION` usa el mismo valor. No escribir SHA ni contadores manuales.
- `CACHE_VERSION` debe derivarse automáticamente de `site.github.build_revision` en Jekyll; no mantener contadores manuales. Cada commit publicado crea una clave de caché nueva y fuerza una instalación completa y atómica.
- El Service Worker solo administra caches con el prefijo propio de Running Coach. Nunca borres caches ajenos.
- La activación/actualización del Service Worker no debe leer, borrar, migrar ni sobrescribir `localStorage` o IndexedDB. El estado deportivo local debe sobrevivir a cualquier actualización de recursos.
- No cachees respuestas de APIs, OAuth ni servicios externos. La caché offline se limita a recursos estáticos y navegación de la aplicación.
- Sirve HTML y recursos estáticos con estrategia network-first y fallback a la caché propia: evita mezclar HTML nuevo con JavaScript/CSS obsoletos durante una actualización.
- Los tests de actualización/offline deben usar el servidor local de pruebas, datos sintéticos y endpoints de simulación. No conectar Strava, Intervals.icu, Worker ni D1 reales.
- Los baselines visuales solo se actualizan de forma deliberada; no regenerarlos automáticamente en CI de validación.
- La validación en Chromium no sustituye la comprobación física de instalación y actualización en Safari/iOS.

## Reglas específicas del Worker y backend
- Nunca desplegar un Worker ni cambiar Cloudflare bindings, secrets, routes, D1 o permisos sin autorización explícita y separada.
- Antes de cualquier despliegue backend, obtener el script actualmente desplegado en Cloudflare, comparar su SHA-256 con worker.js del commit candidato y detenerse si existe cualquier diferencia no reconciliada.
- Exigir copia privada de la versión desplegada, Version ID conocido, health checks y procedimiento de rollback verificado. Un rollback del Worker no revierte D1.
- Las pruebas del Worker deben simular fetch, D1, OAuth, Strava, Intervals y AI. Nunca usar tokens, atletas, actividades, rutas GPS ni cuentas reales en CI.
- No registrar tokens, cuerpos de petición, nombres ni IDs de actividades. Los errores y logs deben ser genéricos y no incluir secretos.
- No introducir migraciones D1, nuevos secretos o bindings como parte de una corrección de código sin revisión y autorización específicas.
- Los límites locales por isolate son best-effort; no describirlos como rate limiting global. Un binding Cloudflare opcional requiere configuración separada y aprobación.
- Cualquier CSP debe probarse con Playwright y validar mapas, Service Worker, OAuth, Worker configurable, Intervals y Coach antes de integrarse.


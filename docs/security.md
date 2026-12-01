# Seguridad y privacidad

## Modelo de uso
La aplicación es de uso personal y el repositorio es público. El objetivo es seguridad razonable sin una infraestructura empresarial. Los datos deportivos, las rutas GPS y las credenciales se consideran información privada.

## Datos que nunca deben publicarse
- Tokens OAuth, client secrets, API keys, claves de cifrado y cabeceras de autorización.
- Datos personales, perfil, peso, entrenamientos reales o IDs de atleta.
- Coordenadas, geometrías GPS, rutas habituales o direcciones.
- Exports JSON, dumps de D1, copias de seguridad, logs o capturas con información real.

Usa fixtures sintéticos. No incluyas valores reales ni siquiera parcialmente en documentación, tests, logs o artefactos de CI.

## Controles observados en el código
- Las credenciales de servicios se esperan como variables/bindings del Worker.
- El estado sincronizado excluye los tokens de Strava y las conversaciones según el código revisado.
- El flujo V4 cifra refresh tokens almacenados en D1.
- Hay control de revisión para evitar sobrescrituras cloud obsoletas.
- Hay comprobaciones de identidad/propiedad en algunos endpoints de actividades y rutas.

Estos controles no sustituyen una auditoría de seguridad ni una verificación del entorno desplegado.

## Riesgos pendientes de revisión
1. El endpoint de renovación de tokens debe revisarse para limitar abuso, validar el contexto de la petición, limitar tamaño y frecuencia, y asegurar el flujo de rotación.
2. Los tokens de Strava en almacenamiento local son accesibles a scripts ejecutados en el mismo origen; reducir exposición y prevenir XSS es importante.
3. El cliente usa `innerHTML` y `insertAdjacentHTML` en múltiples puntos. Debe revisarse cada interpolación y reforzarse el escape/contexto de salida.
4. Revisar CSP y cabeceras compatibles con Pages, Worker, Leaflet y mapas.
5. Añadir rate limiting proporcionado a endpoints sensibles y protección frente a abuso.
6. El state OAuth debe incluir un nonce aleatorio de un solo uso y validación de retorno.
7. Revisar la privacidad de datos GPS y la retención de rutas.
8. La rama de tratamiento de eventos Strava delete requiere pruebas/revisión; el flujo actual deriva ciertos eventos a revisión manual. No cambiar el comportamiento sin tests y preservar historial.

## Protección del repositorio y CI
- Permisos mínimos por workflow y acciones fijadas a SHA cuando sea razonable.
- No exponer secretos a workflows de forks o PR no confiables.
- No usar `pull_request_target` para ejecutar código de PR no confiable con secretos.
- Escaneo de secretos en el árbol y el historial antes de publicar.
- No mostrar nunca el valor de un secreto detectado. Si se detecta un secreto real, detener publicación, identificar el commit/archivo sin reproducir el valor y recomendar revocación/rotación.
- Evitar subir logs y artefactos con datos reales.

## Revisión inicial del historial Git
Se revisaron los metadatos de los 27 commits visibles en la rama principal y el contenido de las revisiones históricas accesibles de `worker.js` (2 versiones), `app.js` (18) y `sync.js` (7). Para `GUIA.md` e `INSTRUCCIONES.txt` se identificaron sus commits históricos, pero en esta pasada solo se inspeccionó el contenido actual, no todas sus versiones anteriores. Se aplicaron patrones heurísticos para secretos comunes (client secrets/API keys, bearer y refresh tokens, claves privadas y formatos conocidos de tokens).

**Resultado:** no se encontraron coincidencias con esos patrones en las revisiones examinadas.

**Limitación:** no equivale a GitHub Secret Scanning ni a un análisis exhaustivo de todos los blobs binarios, todos los objetos Git inaccesibles, todas las versiones históricas de todos los archivos, formatos no reconocidos o secretos codificados/fragmentados. No se ha ejecutado un escáner especializado del historial completo. No se muestran valores porque no se encontró ninguno; si futuras revisiones detectan alguno, nunca debe copiarse a documentación o chat.

## Respuesta ante exposición
Si aparece una credencial real o probable:
1. Detén la publicación del cambio.
2. Identifica el servicio y el commit/archivo, sin imprimir el valor.
3. Revoca/rota la credencial desde el proveedor.
4. Evalúa accesos y actividad del servicio.
5. Decide, con aprobación, si hace falta limpiar el historial público. Borrar el valor del último commit no invalida una credencial expuesta.

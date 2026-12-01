# Publicación y despliegue

## Cliente web
El cliente se publica en GitHub Pages. En el estado auditado, GitHub Pages había realizado un despliegue automático asociado a un cambio en `main`; el workflow que lo gestiona puede ser dinámico y no aparecer como archivo YAML en el repositorio.

## Cloudflare Worker
El Worker se despliega por separado en Cloudflare. El repositorio contiene `worker.js`, pero no incluye una configuración Wrangler ni un workflow reproducible para publicar el Worker. El estado desplegado no se ha comparado con el contenido de Git durante esta auditoría.

## Principios de despliegue
- No modificar producción durante trabajo ordinario en ramas/PR.
- Mantener pruebas separadas del despliegue.
- Evitar dos sistemas de despliegue concurrentes para el mismo Worker.
- Preferir GitHub Actions como control de flujo si se automatiza, manteniendo el despliegue de producción protegido por aprobación manual.
- No exponer secretos en PR, forks, logs ni artefactos.
- No permitir que el workflow de validación despliegue producción.
- Usar permisos mínimos y entornos protegidos.
- Separar cambios de código y migraciones D1.

## Pipeline objetivo, proporcionado
1. Pull Request: validaciones estáticas y pruebas sin secretos.
2. Merge aprobado a `main`: publicar Pages solo cuando las comprobaciones pasen.
3. Worker: construir/verificar y preparar despliegue en staging.
4. Producción Worker: acción manual desde un entorno protegido, con aprobación explícita.
5. D1: flujo separado, manual y autorizado, nunca ejecutado automáticamente por un despliegue de Worker.

No crear un workflow que despliegue a producción al hacer push sin aprobación. La incorporación de workflows y la migración del mecanismo actual de Pages deben ser fases posteriores, probadas antes de sustituir el comportamiento vigente.

## Requisitos para el futuro
- Identificador de versión/commit visible en un endpoint de diagnóstico sin exponer secretos.
- Comparación entre commit y despliegue real.
- Registro de resultado, versión desplegada y procedimiento de rollback.
- Staging aislado de producción y datos sintéticos.
- Credenciales de despliegue con permisos mínimos y almacenadas en GitHub Environments/Secrets o proveedor equivalente.
- Ningún secreto de producción en jobs de PR.

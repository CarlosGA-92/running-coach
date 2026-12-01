# Copias de seguridad y recuperación

## Dos tipos de datos
1. Datos locales del navegador: la aplicación ofrece exportación/importación desde sus ajustes. El usuario debe guardar el export en un lugar privado y protegido.
2. Datos cloud: el Worker utiliza D1 para estado compartido y tablas auxiliares. La exportación de la aplicación no equivale a un backup completo de D1.

## Reglas
- No subir exports, dumps D1, datos personales ni rutas GPS al repositorio público.
- No adjuntar copias reales a PR, issues, documentación, tests o logs.
- Cifrar cualquier copia externa y controlar su acceso.
- No crear almacenamiento adicional o automatizaciones con coste sin aprobación.
- Antes de una operación destructiva o migración productiva, comprobar que existe una copia recuperable.
- Probar restauraciones únicamente en una base aislada, nunca sobre producción durante una prueba.

## D1
Cloudflare ofrece mecanismos de recuperación/Time Travel sujetos al plan y a la configuración del proveedor. Deben verificarse en la cuenta antes de depender de ellos. Una restauración puede sobrescribir el estado actual y es una operación destructiva; requiere aprobación explícita.

Una exportación independiente puede aportar una segunda capa, pero su almacenamiento, cifrado, retención y coste deben decidirse antes de activarla. Algunas operaciones de exportación pueden afectar temporalmente a la disponibilidad de la base; comprobar la documentación vigente del proveedor.

## Procedimiento futuro
1. Identificar con precisión la base y el entorno.
2. Confirmar fecha, alcance y método de backup.
3. Verificar integridad y capacidad de restauración.
4. Solicitar aprobación explícita para la acción productiva.
5. Ejecutar y registrar el resultado sin incluir datos sensibles.
6. Validar la aplicación y documentar cualquier desviación.

No se ha creado ni restaurado ningún backup durante la Fase 1.

# Política CSP propuesta

**Estado:** incorporada solo en la rama de preparación Fase 4; no publicada en GitHub Pages.

## Política aplicada en la rama

`index.html` contiene una CSP meta probada con Playwright:

```http
default-src 'self';
script-src 'self' https://unpkg.com;
style-src 'self' 'unsafe-inline' https://unpkg.com;
img-src 'self' data: blob: https://tile.openstreetmap.org https://unpkg.com;
connect-src 'self' https:;
font-src 'self' data: https://unpkg.com;
manifest-src 'self';
worker-src 'self';
frame-src 'none';
object-src 'none';
base-uri 'self';
form-action 'self' https://www.strava.com
```

## Por qué mantiene compatibilidad

- `script-src`: permite los scripts locales y Leaflet desde unpkg. Se ha eliminado el handler inline de RPE para no necesitar `unsafe-inline` en scripts.
- `style-src`: conserva `unsafe-inline` porque la app y Leaflet usan estilos inline/atributos de estilo. No permite scripts inline.
- `img-src`: permite tiles de OpenStreetMap, iconos Leaflet de unpkg, imágenes locales, `data:` y `blob:`.
- `connect-src`: `https:` es deliberadamente amplio porque el Worker puede estar en un dominio `workers.dev` o un dominio propio configurable. Antes de endurecerlo más hay que confirmar todos los orígenes reales usados por el usuario.
- `worker-src`: permite el Service Worker de la misma aplicación.
- `form-action`: mantiene permitido el origen de Strava para flujos de autorización.
- `object-src`, `frame-src` y `base-uri` reducen superficies que la aplicación no necesita.

## Límites de GitHub Pages

GitHub Pages no permite definir cabeceras HTTP personalizadas desde un archivo `_headers`. Por eso la política de la web está en un elemento meta. `frame-ancestors` no se puede aplicar mediante CSP meta; para esa defensa hace falta una cabecera en el hosting/CDN. El Worker sí devuelve `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'` en sus respuestas, y una CSP con nonce en la página manual OAuth.

## Validación

- Playwright comprueba que la app arranca y navega por Calendario sin eventos `securitypolicyviolation`.
- Playwright inyecta un payload HTML sintético en títulos, notas e IDs del estado local y verifica que no se crea un elemento `img` ejecutable.
- La política no se debe estrechar más hasta probar mapas GPS, descarga de datos, OAuth, Worker configurable, Intervals.icu y Coach IA en navegador real.

## Próximo endurecimiento posible

1. Sustituir `connect-src https:` por los orígenes exactos una vez confirmado el Worker URL configurado.
2. Eliminar gradualmente estilos inline y sustituir `style-src 'unsafe-inline'` por nonces/hashes o clases CSS.
3. Añadir `frame-ancestors 'none'` como cabecera en un hosting que permita cabeceras, si se cambia la plataforma.
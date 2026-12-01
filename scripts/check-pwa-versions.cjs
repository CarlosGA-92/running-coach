const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const sw = fs.readFileSync('sw.js', 'utf8');
const swCode = sw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
const errors = [];

const resources = [
  ...[...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m => m[1]),
  ...[...html.matchAll(/<link[^>]+rel=["'](?:stylesheet|manifest|apple-touch-icon|icon)["'][^>]+href=["']([^"']+)["']/gi)].map(m => m[1])
];
const filesBlock = sw.match(/const FILES = \[([\s\S]*?)\];/);
const cacheVersion = sw.match(/const CACHE_VERSION = ['"]([^'"]+)['"]/);
const cachePrefix = sw.match(/const CACHE_PREFIX = ['"]([^'"]+)['"]/);

if (!cacheVersion) errors.push('Falta CACHE_VERSION en sw.js');
if (!/^---\s*\n---\s*\n/.test(sw)) errors.push('sw.js debe tener front matter para que Jekyll procese el SHA de publicación');
if (!sw.includes("'{{ site.github.build_revision }}'")) errors.push('CACHE_VERSION debe derivarse automáticamente de site.github.build_revision');
if (cacheVersion && cacheVersion[1] !== '{{ site.github.build_revision }}') errors.push('No se permite una versión manual fija: usar site.github.build_revision');
if (!cachePrefix) errors.push('Falta CACHE_PREFIX en sw.js');
if (!filesBlock) errors.push('No se encuentra el precache FILES en sw.js');

const cached = filesBlock
  ? [...filesBlock[1].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1])
  : [];

for (const src of resources) {
  const url = new URL(src, 'https://running-coach.invalid/');
  if (url.searchParams.get('v') !== '{{ site.github.build_revision }}') {
    errors.push(src + ': el versionado debe usar el mismo site.github.build_revision que el Service Worker');
  }
  if (!cached.some(file => new URL(file, 'https://running-coach.invalid/').pathname === url.pathname)) {
    errors.push(src + ': recurso del frontend ausente en el precache');
  }
}

const required = [
  './', './index.html', './style.css', './core.js', './app.js', './sync.js',
  './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'
];
for (const file of required) {
  if (!cached.includes(file)) errors.push(file + ': recurso esencial ausente del precache');
}

if (!/const CACHE_NAME = CACHE_PREFIX \+ CACHE_VERSION/.test(swCode)) {
  errors.push('El nombre del cache debe derivarse de CACHE_PREFIX + CACHE_VERSION');
}
if (!/const response = await fetch\(request\)/.test(swCode) ||
    !/const cached = await cache\.match\(request, \{ ignoreSearch: true \}\)/.test(swCode)) {
  errors.push('Los recursos estáticos deben usar network-first y fallback a la caché propia');
}
if (!/register\s*\(\s*['"]sw\.js['"]\s*,\s*\{\s*updateViaCache:\s*['"]none['"]\s*\}\s*\)/.test(app)) {
  errors.push('El registro del Service Worker debe usar updateViaCache: none');
}
if (/\b(localStorage|indexedDB)\b/i.test(swCode)) {
  errors.push('El Service Worker no debe leer, borrar ni modificar el almacenamiento de datos del usuario');
}
if (!/name\.startsWith\(CACHE_PREFIX\) && name !== CACHE_NAME/.test(swCode) || !/LEGACY_CACHE_NAMES\.has\(name\)/.test(swCode)) {
  errors.push('La limpieza de caches debe limitarse a versiones anteriores y al cache legado conocido de Running Coach');
}

if (errors.length) {
  process.stderr.write('[ERROR] Inconsistencias PWA:\n' + errors.map(x => ' - ' + x).join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('[OK] Versión PWA automática desde site.github.build_revision; recursos HTML/precache alineados; limpieza limitada a caches propios; almacenamiento local fuera del Service Worker.\\n');

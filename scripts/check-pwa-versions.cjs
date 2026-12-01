const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const app = fs.readFileSync('app.js', 'utf8');
const sw = fs.readFileSync('sw.js', 'utf8');
const errors = [];

const resources = [
  ...[...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m => m[1]),
  ...[...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/gi)].map(m => m[1])
];
const filesBlock = sw.match(/const FILES = \[([\s\S]*?)\];/);
const cacheVersion = sw.match(/const CACHE_VERSION = ['"]([^'"]+)['"]/);
const cachePrefix = sw.match(/const CACHE_PREFIX = ['"]([^'"]+)['"]/);

if (!cacheVersion) errors.push('Falta una única versión CACHE_VERSION en sw.js');
if (!cachePrefix) errors.push('Falta CACHE_PREFIX en sw.js');
if (!filesBlock) errors.push('No se encuentra el precache FILES en sw.js');

const cached = filesBlock
  ? [...filesBlock[1].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1])
  : [];

for (const src of resources) {
  const url = new URL(src, 'https://running-coach.invalid/');
  if (url.searchParams.has('v')) errors.push(src + ': elimina el versionado duplicado del HTML');
  if (!cached.some(file => new URL(file, 'https://running-coach.invalid/').pathname === url.pathname)) {
    errors.push(src + ': recurso del frontend ausente en el precache');
  }
}

if (!/const CACHE_NAME = CACHE_PREFIX \+ CACHE_VERSION/.test(sw)) {
  errors.push('El nombre del cache debe derivarse de CACHE_PREFIX + CACHE_VERSION');
}
if (!/register\s*\(\s*['"]sw\.js['"]\s*,\s*\{\s*updateViaCache:\s*['"]none['"]\s*\}\s*\)/.test(app)) {
  errors.push('El registro del Service Worker debe usar updateViaCache: none');
}
if (/localStorage|indexedDB|caches\.delete\(.*(?!CACHE_PREFIX)/i.test(sw)) {
  errors.push('El Service Worker no debe modificar almacenamiento de datos del usuario ni borrar caches ajenos');
}
if (!/name\.startsWith\(CACHE_PREFIX\)/.test(sw)) {
  errors.push('La limpieza de caches debe limitarse al prefijo de Running Coach');
}

if (errors.length) {
  process.stderr.write('[ERROR] Inconsistencias PWA:\n' + errors.map(x => ' - ' + x).join('\n') + '\n');
  process.exit(1);
}
process.stdout.write('[OK] Versión PWA común ' + cacheVersion[1] + '; recursos HTML/precache alineados; limpieza limitada a caches propios; almacenamiento local fuera del Service Worker.\n');

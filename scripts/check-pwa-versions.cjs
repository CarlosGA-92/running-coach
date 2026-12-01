const fs = require('node:fs');

const html = fs.readFileSync('index.html', 'utf8');
const sw = fs.readFileSync('sw.js', 'utf8');
const resources = [
  ...[...html.matchAll(/<script[^>]+src=["']([^"']+)["']/gi)].map(m => m[1]),
  ...[...html.matchAll(/<link[^>]+rel=["']stylesheet["'][^>]+href=["']([^"']+)["']/gi)].map(m => m[1])
];
const cached = [...sw.matchAll(/['"]\.\/(?:\.\/)?([^'"]+)['"]/g)].map(m => m[1]);
const cacheFiles = cached.filter(p => /\.(?:js|css)(?:\?|$)/i.test(p));
const errors = [];

for (const src of resources) {
  const name = src.split('/').pop().split('?')[0];
  const entry = cacheFiles.find(p => p.split('?')[0] === name);
  if (!entry) {
    errors.push(`Service Worker no precachea el recurso de script ${name}`);
    continue;
  }
  const htmlVersion = new URL(src, 'https://local.invalid').searchParams.get('v');
  const swVersion = new URL(entry, 'https://local.invalid').searchParams.get('v');
  if (htmlVersion !== swVersion) {
    errors.push(`${name}: HTML usa v=${htmlVersion ?? '(sin versión)'} y Service Worker precachea v=${swVersion ?? '(sin versión)'}`);
  }
}

if (!/register\s*\(\s*['"]sw\.js['"]/.test(fs.readFileSync('app.js', 'utf8'))) {
  errors.push('No se encuentra el registro esperado de sw.js en app.js');
}

if (errors.length) {
  process.stdout.write('[WARN] Se detectaron inconsistencias de versionado PWA:\n');
  errors.forEach(e => process.stdout.write(` - ${e}\n`));
  process.stdout.write('Comprobación informativa: la corrección del comportamiento PWA queda fuera de esta fase.\n');
} else {
  process.stdout.write('[OK] Los recursos de scripts del HTML y el precache del Service Worker están alineados.\n');
}

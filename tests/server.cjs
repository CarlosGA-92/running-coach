const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json'
};

// Solo para pruebas locales: permite simular una nueva versión de sw.js.
let serviceWorkerVersion = null;

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/__test__/health' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end('online');
    return;
  }
  if (pathname === '/__test__/sw-version' && req.method === 'POST') {
    const version = url.searchParams.get('version') || '';
    if (!/^v[0-9]+$/.test(version)) {
      res.writeHead(400).end('Invalid version'); return;
    }
    serviceWorkerVersion = version;
    res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
    return;
  }

  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const target = path.resolve(root, relative);
  if (!target.startsWith(root + path.sep) && target !== root) {
    res.writeHead(403).end('Forbidden'); return;
  }

  fs.readFile(target, (error, file) => {
    if (error) { res.writeHead(404).end('Not found'); return; }
    let data = file;
    if (pathname === '/sw.js' && serviceWorkerVersion) {
      data = Buffer.from(file.toString('utf8').replace(
        /const CACHE_VERSION = ['"]v[0-9]+['"]/,
        "const CACHE_VERSION = '" + serviceWorkerVersion + "'"
      ));
    }
    res.writeHead(200, {
      'Content-Type': mime[path.extname(target)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(data);
  });
}).listen(4173, '127.0.0.1');

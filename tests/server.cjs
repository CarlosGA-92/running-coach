const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const mime = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json'
};

// Solo para pruebas locales: simula el SHA que Jekyll inyecta en sw.js.
let buildRevision = 'a'.repeat(40);

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/__test__/health' && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end('online');
    return;
  }
  if (pathname === '/__test__/build-revision' && req.method === 'POST') {
    const revision = url.searchParams.get('sha') || '';
    if (!/^[a-f0-9]{40}$/i.test(revision)) {
      res.writeHead(400).end('Invalid build revision'); return;
    }
    buildRevision = revision;
    res.writeHead(204, { 'Cache-Control': 'no-store' }).end();
    return;
  }

  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\\/+/, '');
  const target = path.resolve(root, relative);
  if (!target.startsWith(root + path.sep) && target !== root) {
    res.writeHead(403).end('Forbidden'); return;
  }

  fs.readFile(target, (error, file) => {
    if (error) { res.writeHead(404).end('Not found'); return; }
    let data = file;
    if (pathname === '/sw.js') {
      data = Buffer.from(file.toString('utf8')
        .replace(/^---\\s*\\n---\\s*\\n/, '')
        .replace(/const CACHE_VERSION = ['"]\\{\\{\\s*site\\.github\\.build_revision\\s*\\}\\}['"]/, "const CACHE_VERSION = '" + buildRevision + "'"));
    }
    res.writeHead(200, {
      'Content-Type': mime[path.extname(target)] || 'application/octet-stream',
      'Cache-Control': 'no-store'
    });
    res.end(data);
  });
}).listen(4173, '127.0.0.1');

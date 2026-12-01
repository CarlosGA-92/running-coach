const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Request, Response, Headers, URLSearchParams, TextEncoder, TextDecoder, btoa, atob } = globalThis;

// Carga el Worker en un contexto Node aislado. Solo el fetch simulado se inyecta;
// ningún test tiene salida de red ni bindings reales de Cloudflare.
function loadWorker(fetchMock) {
  const source = fs.readFileSync(path.join(__dirname, '../../worker.js'), 'utf8')
    .replace(/^export default\s*\{/, 'return {');
  const factory = new Function(
    'fetch', 'crypto', 'URL', 'URLSearchParams', 'Request', 'Response', 'Headers',
    'TextEncoder', 'TextDecoder', 'btoa', 'atob', 'console',
    source
  );
  return factory(
    fetchMock, globalThis.crypto, URL, URLSearchParams, Request, Response, Headers,
    TextEncoder, TextDecoder, btoa, atob, { warn() {}, error() {}, log() {} }
  );
}

function context() {
  return { waitUntil(promise) { Promise.resolve(promise).catch(() => {}); } };
}

const envBase = {
  APP_ORIGIN: 'https://carlosga-92.github.io',
  ALLOWED_STRAVA_ATHLETE_ID: '123456'
};

test('Worker: rechaza origen ajeno antes de consultar rutas o D1', async () => {
  let calls = 0;
  const worker = loadWorker(async () => { calls++; throw new Error('red prohibida'); });
  const response = await worker.fetch(new Request('https://worker.test/routes', {
    headers: { Origin: 'https://attacker.invalid' }
  }), { ...envBase, DB: {} }, context());
  assert.equal(response.status, 403);
  assert.equal(calls, 0);
});

test('Worker: /state exige origen permitido y bearer antes de tocar D1', async () => {
  let calls = 0;
  const worker = loadWorker(async () => { calls++; throw new Error('red prohibida'); });
  const response = await worker.fetch(new Request('https://worker.test/state', {
    method: 'GET', headers: { Origin: envBase.APP_ORIGIN }
  }), { ...envBase, DB: { prepare() { throw new Error('D1 no debe ejecutarse'); } } }, context());
  assert.equal(response.status, 401);
  assert.equal(calls, 0);
});

test('Worker: proxy Strava rechaza rutas fuera de la lista permitida', async () => {
  let calls = 0;
  const worker = loadWorker(async () => { calls++; throw new Error('red prohibida'); });
  const response = await worker.fetch(new Request('https://worker.test/api/athlete/zones', {
    headers: { Authorization: 'Bearer synthetic-token-123' }
  }), envBase, context());
  assert.equal(response.status, 403);
  assert.equal(calls, 0);
});

test('Worker: proxy GPS exige origen y atleta configurados antes de llamar a Strava', async () => {
  let calls = 0;
  const worker = loadWorker(async () => { calls++; throw new Error('red prohibida'); });
  const noOrigin = await worker.fetch(new Request('https://worker.test/api/activities/123/streams?keys=latlng', {
    headers: { Authorization: 'Bearer synthetic-token-123' }
  }), envBase, context());
  assert.equal(noOrigin.status, 403);
  assert.equal(calls, 0);

  const noAthlete = await worker.fetch(new Request('https://worker.test/api/activities/123/streams?keys=latlng', {
    headers: { Origin: envBase.APP_ORIGIN, Authorization: 'Bearer synthetic-token-123' }
  }), { APP_ORIGIN: envBase.APP_ORIGIN }, context());
  assert.equal(noAthlete.status, 503);
  assert.equal(calls, 0);
});

test('Worker: escritura en Intervals exige origen permitido antes de autenticar servicios', async () => {
  let calls = 0;
  const worker = loadWorker(async () => { calls++; throw new Error('red prohibida'); });
  const response = await worker.fetch(new Request('https://worker.test/intervals/workout', {
    method: 'POST',
    headers: { Origin: 'https://attacker.invalid', Authorization: 'Bearer synthetic-token-123' },
    body: JSON.stringify({})
  }), envBase, context());
  assert.equal(response.status, 403);
  assert.equal(calls, 0);
});

test('Worker: Coach IA exige origen y bearer antes de procesar contexto', async () => {
  let calls = 0;
  const worker = loadWorker(async () => { calls++; throw new Error('red prohibida'); });
  const response = await worker.fetch(new Request('https://worker.test/coach', {
    method: 'POST',
    headers: { Origin: envBase.APP_ORIGIN, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'prueba sintética', context: {} })
  }), { ...envBase, AI: { run() { throw new Error('IA no debe ejecutarse'); } } }, context());
  assert.equal(response.status, 401);
  assert.equal(calls, 0);
});

test.todo('OAuth: sustituir state=URL por nonce aleatorio de un solo uso antes de cerrar P1');
test.todo('Refresh: retirar o proteger /refresh tras confirmar que ningún cliente publicado depende del contrato legado');
test.todo('Proxy: exigir identidad ALLOWED_STRAVA_ATHLETE_ID también en /api/athlete, /api/athlete/activities y /api/activities/{id}');
test.todo('Webhook: comprobar que la actividad descargada pertenece al atleta autorizado antes de persistirla');
test.todo('Rate limiting: definir y probar límites por endpoint sin introducir una dependencia de pago');

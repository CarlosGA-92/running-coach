const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { webcrypto } = require('node:crypto');

if (!globalThis.crypto) globalThis.crypto = webcrypto;

const APP_ORIGIN = 'https://app.example';
let workerPromise;

async function getWorker() {
  if (!workerPromise) {
    const source = await fs.readFile(path.join(__dirname, '../../worker.js'), 'utf8');
    const dataUrl = 'data:text/javascript;base64,' + Buffer.from(source).toString('base64');
    workerPromise = import(dataUrl).then(module => module.default);
  }
  return workerPromise;
}

function makeEnv(extra = {}) {
  return {
    APP_ORIGIN,
    STRAVA_CLIENT_ID: 'synthetic-client-id',
    STRAVA_CLIENT_SECRET: 'test-secret-123',
    ALLOWED_STRAVA_ATHLETE_ID: '12345',
    ...extra
  };
}

async function call(pathname, init = {}, extraEnv = {}, ctx = { waitUntil: () => {} }) {
  const worker = await getWorker();
  const request = new globalThis.Request('https://worker.example' + pathname, init);
  return worker.fetch(request, makeEnv(extraEnv), ctx);
}

async function withFetch(mock, action) {
  const original = globalThis.fetch;
  globalThis.fetch = mock;
  try {
    return await action();
  } finally {
    globalThis.fetch = original;
  }
}

function jsonResponse(value, status = 200) {
  return new globalThis.Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });
}

function oauthCookie(response) {
  const header = response.headers.get('Set-Cookie') || '';
  const match = /__Host-rca_oauth=([^;]+)/.exec(header);
  assert.ok(match, 'OAuth start must set a host-only state cookie');
  return '__Host-rca_oauth=' + match[1];
}

test('OAuth firma state, limita return al origen de la app y rechaza state manipulado', async () => {
  await withFetch(async () => { throw new Error('No debe llamar a servicios externos'); }, async () => {
    const external = await call('/auth?return=' + encodeURIComponent('https://evil.example/'), {
      headers: { 'CF-Connecting-IP': 'oauth-test-external' }
    });
    assert.equal(external.status, 403);

    const started = await call('/auth?return=' + encodeURIComponent(APP_ORIGIN + '/settings'), {
      headers: { 'CF-Connecting-IP': 'oauth-test-state' }
    });
    assert.equal(started.status, 302);
    const authorize = new URL(started.headers.get('Location'));
    assert.equal(authorize.origin, 'https://www.strava.com');
    const state = authorize.searchParams.get('state');
    assert.ok(state && state.includes('.'));
    const setCookie = started.headers.get('Set-Cookie') || '';
    assert.match(setCookie, /^__Host-rca_oauth=[A-Za-z0-9_-]+; Path=\/; Max-Age=900; HttpOnly; Secure; SameSite=Lax$/);

    const cookie = oauthCookie(started);
    const noCookie = await call('/callback?code=synthetic-code&state=' + encodeURIComponent(state));
    assert.equal(noCookie.status, 400);
    const parts = state.split('.');
    const signature = (parts[1][0] === 'A' ? 'B' : 'A') + parts[1].slice(1);
    const tampered = parts[0] + '.' + signature;
    const rejected = await call('/callback?code=synthetic-code&state=' + encodeURIComponent(tampered), {
      headers: { Cookie: cookie.split(';')[0] }
    });
    assert.equal(rejected.status, 400);
  });
});

test('callback OAuth rechaza state firmado si falta la cookie del navegador', async () => {
  const started = await call('/auth?return=' + encodeURIComponent(APP_ORIGIN + '/settings'), {
    headers: { 'CF-Connecting-IP': 'oauth-test-cookie-binding' }
  });
  const state = new URL(started.headers.get('Location')).searchParams.get('state');
  const response = await call('/callback?code=synthetic-code&state=' + encodeURIComponent(state));
  assert.equal(response.status, 400);
  assert.match((await response.json()).error, /no vinculado a este navegador/);
});

test('callback OAuth normal vuelve al mismo origen y entrega el paquete en el fragmento', async () => {
  await withFetch(async url => {
    assert.equal(String(url), 'https://www.strava.com/oauth/token');
    return jsonResponse({
      access_token: 'synthetic-access-token',
      refresh_token: 'refresh-token',
      expires_at: 1999999999
    });
  }, async () => {
    const returnTo = APP_ORIGIN + '/settings?from=oauth#old';
    const started = await call('/auth?return=' + encodeURIComponent(returnTo), {
      headers: { 'CF-Connecting-IP': 'oauth-test-normal' }
    });
    const state = new URL(started.headers.get('Location')).searchParams.get('state');
    const cookie = started.headers.get('Set-Cookie').split(';')[0];
    const response = await call('/callback?code=synthetic-code&state=' + encodeURIComponent(state), {
      headers: { Cookie: cookie }
    });
    assert.equal(response.status, 302);
    assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
    const target = new URL(response.headers.get('Location'));
    assert.equal(target.origin, APP_ORIGIN);
    assert.equal(target.pathname, '/settings');
    assert.equal(target.searchParams.get('from'), 'oauth');
    assert.match(target.hash, /^#strava=/);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.match(response.headers.get('Set-Cookie') || '', /Max-Age=0/);
  });
});

test('callback OAuth manual devuelve CSP nonce y no usa handlers inline', async () => {
  await withFetch(async url => {
    assert.equal(String(url), 'https://www.strava.com/oauth/token');
    return jsonResponse({
      access_token: 'synthetic-access-token',
      refresh_token: 'refresh-token',
      expires_at: 1999999999
    });
  }, async () => {
    const started = await call('/auth?return=manual', {
      headers: { 'CF-Connecting-IP': 'oauth-test-manual' }
    });
    const state = new URL(started.headers.get('Location')).searchParams.get('state');
    const cookie = started.headers.get('Set-Cookie').split(';')[0];
    const response = await call('/callback?code=synthetic-code&state=' + encodeURIComponent(state), {
      headers: { Cookie: cookie }
    });
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Set-Cookie'), /Max-Age=0/);
    const policy = response.headers.get('Content-Security-Policy') || '';
    assert.match(policy, /script-src 'nonce-[A-Za-z0-9_-]+'/);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.match(response.headers.get('Set-Cookie') || '', /Max-Age=0/);
    const html = await response.text();
    assert.match(html, /<script nonce=/);
    assert.doesNotMatch(html, /\sonclick\s*=/i);
    assert.match(html, /<textarea id="c"/);
    assert.doesNotMatch(html, /synthetic-access-token|synthetic-refresh-token/);
  });
});

test('refresh rechaza origen cruzado y token malformado antes de contactar con Strava', async () => {
  await withFetch(async () => { throw new Error('No debe llamar a Strava'); }, async () => {
    const wrongOrigin = await call('/refresh', {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: 'refresh-token' })
    });
    assert.equal(wrongOrigin.status, 403);

    const badToken = await call('/refresh', {
      method: 'POST',
      headers: { Origin: APP_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: 'short' })
    });
    assert.equal(badToken.status, 400);
  });
});

test('limita el tamaño real del body aunque no exista Content-Length', async () => {
  const stream = new globalThis.ReadableStream({
    start(controller) {
      controller.enqueue(new globalThis.TextEncoder().encode('x'.repeat(5000)));
      controller.close();
    }
  });
  const response = await call('/refresh', {
    method: 'POST',
    headers: { Origin: APP_ORIGIN, 'Content-Type': 'application/json' },
    body: stream,
    duplex: 'half'
  });
  assert.equal(response.status, 413);
  assert.match((await response.json()).error, /demasiado grande/);
});

test('refresh válido conserva el contrato de tokens y devuelve no-store', async () => {
  await withFetch(async url => {
    assert.equal(String(url), 'https://www.strava.com/oauth/token');
    return jsonResponse({
      access_token: 'synthetic-new-access-token',
      refresh_token: 'new-refresh-token',
      expires_at: 1999999999
    });
  }, async () => {
    const response = await call('/refresh', {
      method: 'POST',
      headers: { Origin: APP_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: 'old-refresh-token' })
    });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await response.json(), {
      access_token: 'synthetic-new-access-token',
      refresh_token: 'new-refresh-token',
      expires_at: 1999999999
    });
  });
});

test('proxy Strava rechaza origen no permitido sin consultar upstream', async () => {
  await withFetch(async () => { throw new Error('No debe consultar Strava'); }, async () => {
    const response = await call('/api/athlete/activities?page=1&per_page=100', {
      headers: {
        Origin: 'https://evil.example',
        Authorization: 'Bearer token-123456'
      }
    });
    assert.equal(response.status, 403);
  });
});

test('proxy Strava verifica atleta, allowlist de paths y parámetros y responde no-store', async () => {
  let activityRequests = 0;
  await withFetch(async url => {
    const target = String(url);
    if (target === 'https://www.strava.com/api/v3/athlete') return jsonResponse({ id: 12345, username: 'synthetic-runner' });
    if (target === 'https://www.strava.com/api/v3/activities/987654')
      return jsonResponse({ id: 987654, athlete: { id: 12345 }, name: 'Carrera sintética' });
    if (target === 'https://www.strava.com/api/v3/activities/999999')
      return jsonResponse({ id: 999999, athlete: { id: 99999 }, name: 'Actividad ajena' });
    if (target.startsWith('https://www.strava.com/api/v3/athlete/activities?')) {
      activityRequests++;
      return jsonResponse([{ id: 987654, sport_type: 'Run' }]);
    }
    throw new Error('Upstream inesperado: ' + target);
  }, async () => {
    const headers = {
      Origin: APP_ORIGIN,
      Authorization: 'Bearer token-valid-123456'
    };
    const response = await call('/api/athlete/activities?page=1&per_page=100', { headers });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
    assert.deepEqual(await response.json(), [{ id: 987654, sport_type: 'Run' }]);
    assert.equal(activityRequests, 1);

    const profile = await call('/api/athlete', { headers });
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).id, 12345);

    const detail = await call('/api/activities/987654', { headers });
    assert.equal(detail.status, 200);
    assert.equal((await detail.json()).athlete.id, 12345);

    const foreignDetail = await call('/api/activities/999999', { headers });
    assert.equal(foreignDetail.status, 403);

    const badQuery = await call('/api/athlete/activities?page=1&per_page=100&all=true', { headers });
    assert.equal(badQuery.status, 400);
    const badProfileQuery = await call('/api/athlete?all=true', { headers });
    assert.equal(badProfileQuery.status, 400);
    const badPath = await call('/api/athlete/123', { headers });
    assert.equal(badPath.status, 403);
    assert.equal(activityRequests, 1);
  });
});

test('proxy Strava conserva la descarga de streams GPS de las rutas', async () => {
  let streamCalls = 0;
  await withFetch(async url => {
    const target = String(url);
    if (target === 'https://www.strava.com/api/v3/athlete') return jsonResponse({ id: 12345 });
    if (target === 'https://www.strava.com/api/v3/activities/987654/streams?keys=latlng,altitude,distance,grade_smooth,time&key_by_type=true') {
      streamCalls++;
      return jsonResponse({
        latlng: { data: [[40.1, -3.7], [40.2, -3.8]] },
        altitude: { data: [650, 655] },
        distance: { data: [0, 1000] },
        grade_smooth: { data: [0, 0.5] },
        time: { data: [0, 300] }
      });
    }
    throw new Error('Upstream inesperado: ' + target);
  }, async () => {
    const headers = {
      Origin: APP_ORIGIN,
      Authorization: 'Bearer gps-route-token',
      'CF-Connecting-IP': 'gps-stream-test'
    };
    const response = await call('/api/activities/987654/streams?keys=latlng,altitude,distance,grade_smooth,time&key_by_type=true', { headers });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).latlng.data, [[40.1, -3.7], [40.2, -3.8]]);
    assert.equal(streamCalls, 1);

    const forbidden = await call('/api/activities/987654/streams?keys=latlng,heartrate&key_by_type=true', { headers });
    assert.equal(forbidden.status, 400);
    assert.equal(streamCalls, 1);
  });
});

test('proxy Strava no permite una cuenta distinta a la autorizada', async () => {
  await withFetch(async () => jsonResponse({ id: 99999 }), async () => {
    const response = await call('/api/athlete/activities?page=1&per_page=100', {
      headers: {
        Origin: APP_ORIGIN,
        Authorization: 'Bearer token-other-account'
      }
    });
    assert.equal(response.status, 403);
  });
});

test('sincronización multidispositivo conserva el contrato de lectura de estado', async () => {
  const state = {
    v: 1, profile: {}, goal: {}, goals: [], workouts: [{ id: 'synthetic-workout' }],
    runs: [{ id: 'synthetic-run' }], extras: [], weights: [], unavailable: [], notes: []
  };
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          assert.match(sql, /SELECT revision, data_json, updated_at FROM running_coach_state/);
          assert.deepEqual(args, ['12345']);
          return { first: async () => ({
            revision: 7, data_json: JSON.stringify(state), updated_at: '2026-12-01T10:00:00.000Z'
          }) };
        }
      };
    }
  };
  await withFetch(async url => {
    assert.equal(String(url), 'https://www.strava.com/api/v3/athlete');
    return jsonResponse({ id: 12345 });
  }, async () => {
    const response = await call('/state', {
      headers: {
        Origin: APP_ORIGIN,
        Authorization: 'Bearer state-token-123456',
        'CF-Connecting-IP': 'state-success-test'
      }
    }, { DB: db });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.exists, true);
    assert.equal(result.revision, 7);
    assert.deepEqual(result.state, state);
  });
});

test('sincronización multidispositivo conserva el contrato de guardado con control de revisión', async () => {
  const state = {
    v: 1, profile: {}, goal: {}, goals: [], workouts: [{ id: 'synthetic-workout' }],
    runs: [{ id: 'synthetic-run' }], extras: [], weights: [], unavailable: [], notes: []
  };
  let savedArgs;
  const db = {
    prepare(sql) {
      if (sql.includes('SELECT revision FROM running_coach_state')) {
        return { bind: () => ({ first: async () => ({ revision: 7 }) }) };
      }
      assert.match(sql, /UPDATE running_coach_state SET data_json=\?,revision=revision\+1/);
      return {
        bind(...args) {
          savedArgs = args;
          return { run: async () => ({ meta: { changes: 1 } }) };
        }
      };
    }
  };
  await withFetch(async url => {
    assert.equal(String(url), 'https://www.strava.com/api/v3/athlete');
    return jsonResponse({ id: 12345 });
  }, async () => {
    const response = await call('/state', {
      method: 'PUT',
      headers: {
        Origin: APP_ORIGIN,
        Authorization: 'Bearer state-write-token',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': 'state-write-test'
      },
      body: JSON.stringify({ state, expectedRevision: 7 })
    }, { DB: db });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.ok, true);
    assert.equal(result.revision, 8);
    assert.deepEqual(JSON.parse(savedArgs[0]), state);
    assert.equal(savedArgs[2], '12345');
    assert.equal(savedArgs[3], 7);
  });
});

test('biblioteca de rutas conserva el contrato de lectura y filtra por atleta', async () => {
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          if (sql.includes('FROM rc_routes')) {
            assert.deepEqual(args, ['12345']);
            return { all: async () => ({ results: [{
              route_id: 'route_synthetic_01', name: 'Ruta de prueba', kind: 'circular',
              favorite: 1, distance_m: 5200, ascent_m: 45,
              geometry_json: JSON.stringify([[40.1, -3.7], [40.2, -3.8]]),
              created_at: '2026-12-01T10:00:00.000Z'
            }] }) };
          }
          assert.match(sql, /FROM rc_route_links/);
          assert.deepEqual(args, ['12345']);
          return { all: async () => ({ results: [{ strava_id: '987654', route_id: 'route_synthetic_01' }] }) };
        }
      };
    }
  };
  await withFetch(async url => {
    assert.equal(String(url), 'https://www.strava.com/api/v3/athlete');
    return jsonResponse({ id: 12345 });
  }, async () => {
    const response = await call('/routes', {
      headers: {
        Origin: APP_ORIGIN,
        Authorization: 'Bearer routes-token-123456',
        'CF-Connecting-IP': 'routes-success-test'
      }
    }, { DB: db });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.ok, true);
    assert.equal(result.routes[0].name, 'Ruta de prueba');
    assert.deepEqual(result.routes[0].geometry, [[40.1, -3.7], [40.2, -3.8]]);
    assert.equal(result.links[0].strava_id, '987654');
  });
});

test('Coach IA mantiene el contrato de respuesta con el binding simulado', async () => {
  let aiCalls = 0;
  await withFetch(async url => {
    assert.equal(String(url), 'https://www.strava.com/api/v3/athlete');
    return jsonResponse({ id: 12345 });
  }, async () => {
    const response = await call('/coach', {
      method: 'POST',
      headers: {
        Origin: APP_ORIGIN,
        Authorization: 'Bearer coach-success-token',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': 'coach-success-test'
      },
      body: JSON.stringify({ message: 'Pregunta sintética', context: { recentRuns: [] }, history: [] })
    }, {
      AI: { run: async (_model, input) => {
        aiCalls++;
        assert.ok(input.messages.some(m => m.content.includes('Pregunta sintética')));
        return { response: 'Respuesta simulada del Coach.' };
      } }
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { reply: 'Respuesta simulada del Coach.' });
    assert.equal(aiCalls, 1);
  });
});

test('Intervals.icu conserva el contrato de publicación de una sesión Run', async () => {
  let sentPayload;
  let deletePayload;
  await withFetch(async (url, init = {}) => {
    const target = String(url);
    if (target === 'https://www.strava.com/api/v3/athlete') return jsonResponse({ id: 12345 });
    assert.ok(init.signal, 'Intervals debe tener timeout');
    assert.match(init.headers.Authorization, /^Basic /);
    if (target === 'https://intervals.icu/api/v1/athlete/i12345/events/bulk?upsert=true') {
      assert.equal(init.method, 'POST');
      sentPayload = JSON.parse(init.body);
      return jsonResponse([{
        id: 456, external_id: 'running-coach-session01',
        start_date_local: '2026-12-02T00:00:00', name: 'Rodaje sintético',
        workout_doc: { steps: [{}] }
      }]);
    }
    if (target === 'https://intervals.icu/api/v1/athlete/i12345/events/bulk-delete') {
      assert.equal(init.method, 'PUT');
      deletePayload = JSON.parse(init.body);
      return jsonResponse({ deleted: 1 });
    }
    throw new Error('Upstream inesperado: ' + target);
  }, async () => {
    const response = await call('/intervals/workout', {
      method: 'POST',
      headers: {
        Origin: APP_ORIGIN,
        Authorization: 'Bearer intervals-token',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': 'intervals-success-test'
      },
      body: JSON.stringify({
        id: 'session01', date: '2026-12-02', title: 'Rodaje sintético',
        items: [{ t: 'b', kind: 'carrera', min: 30, kmh: 9 }]
      })
    }, { INTERVALS_API_KEY: 'icu-key-123', INTERVALS_ATHLETE_ID: 'i12345' });
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.equal(result.id, 456);
    assert.equal(result.structured, true);
    assert.equal(sentPayload[0].external_id, 'running-coach-session01');
    assert.equal(sentPayload[0].type, 'Run');

    const deleted = await call('/intervals/delete', {
      method: 'POST',
      headers: {
        Origin: APP_ORIGIN,
        Authorization: 'Bearer intervals-token',
        'Content-Type': 'application/json',
        'CF-Connecting-IP': 'intervals-delete-test'
      },
      body: JSON.stringify({ ids: ['session01'] })
    }, { INTERVALS_API_KEY: 'icu-key-123', INTERVALS_ATHLETE_ID: 'i12345' });
    assert.equal(deleted.status, 200);
    assert.deepEqual(await deleted.json(), { ok: true, result: { deleted: 1 } });
    assert.deepEqual(deletePayload, [{ external_id: 'running-coach-session01' }]);
  });
});

test('rate limiter detiene Coach IA antes de ejecutar el servicio', async () => {
  let aiCalls = 0;
  await withFetch(async () => jsonResponse({ id: 12345 }), async () => {
    const response = await call('/coach', {
      method: 'POST',
      headers: {
        Origin: APP_ORIGIN,
        Authorization: 'Bearer coach-token-123456',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ message: 'synthetic request' })
    }, {
      RATE_LIMITER: { limit: async () => ({ success: false }) },
      AI: { run: async () => { aiCalls++; return { response: 'no' }; } }
    });
    assert.equal(response.status, 429);
    assert.equal(response.headers.get('Retry-After'), '60');
    assert.equal(aiCalls, 0);
  });
});

test('webhook de borrado elimina solo tras confirmar 404 en Strava y conserva el plan', async () => {
  const keyBytes = new Uint8Array(32).fill(7);
  const keyString = Buffer.from(keyBytes).toString('base64');
  const cryptoKey = await globalThis.crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv }, cryptoKey, new globalThis.TextEncoder().encode('synthetic-v4-refresh-token')
  ));
  let refreshCipher = Buffer.from(iv).toString('base64') + '.' + Buffer.from(encrypted).toString('base64');
  let state = {
    runs: [{ id: 'v4s_987', stravaId: 987 }],
    extras: [],
    workouts: [{ id: 'planned-1', runId: 'v4s_987', title: 'Rodaje sintético' }]
  };
  let eventStatus = null;
  const db = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            first: async () => {
              if (sql.includes('SELECT value FROM rc_v4_config')) return { value: '77' };
              if (sql.includes('SELECT refresh_cipher FROM rc_v4_credentials')) return { refresh_cipher: refreshCipher };
              if (sql.includes('SELECT revision,data_json FROM running_coach_state'))
                return { revision: 1, data_json: JSON.stringify(state) };
              return null;
            },
            run: async () => {
              if (sql.includes('UPDATE rc_v4_credentials')) {
                refreshCipher = args[0];
                return { meta: { changes: 1 } };
              }
              if (sql.includes('UPDATE running_coach_state')) {
                state = JSON.parse(args[0]);
                return { meta: { changes: 1 } };
              }
              if (sql.includes('UPDATE rc_v4_events SET status')) {
                eventStatus = args[0];
                return { meta: { changes: 1 } };
              }
              return { meta: { changes: 1 } };
            }
          };
        }
      };
    }
  };
  const pending = [];
  await withFetch(async url => {
    const target = String(url);
    if (target === 'https://www.strava.com/oauth/token')
      return jsonResponse({ access_token: 'synthetic-v4-access', refresh_token: 'v4-rotated', expires_at: 1999999999 });
    if (target === 'https://www.strava.com/api/v3/activities/987')
      return new globalThis.Response(null, { status: 404 });
    throw new Error('Upstream inesperado: ' + target);
  }, async () => {
    const response = await call('/webhook/strava', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription_id: 77, owner_id: 12345, object_type: 'activity',
        aspect_type: 'delete', object_id: 987, event_time: 1700000000
      })
    }, { DB: db, STRAVA_TOKEN_ENCRYPTION_KEY: keyString }, {
      waitUntil: promise => pending.push(promise)
    });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    await Promise.all(pending);
    assert.equal(eventStatus, 'saved');
    assert.deepEqual(state.runs, []);
    assert.deepEqual(state.extras, []);
    assert.equal(state.workouts[0].runId, null);
    assert.equal(state.workouts[0].title, 'Rodaje sintético');
  });
});

test('preflight conserva CORS y cabeceras de seguridad', async () => {
  const response = await call('/api/athlete/activities', {
    method: 'OPTIONS',
    headers: { Origin: APP_ORIGIN, 'Access-Control-Request-Method': 'GET' }
  });
  assert.equal(response.status, 204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'), APP_ORIGIN);
  assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
});

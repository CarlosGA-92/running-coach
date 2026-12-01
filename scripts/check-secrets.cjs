const { spawnSync } = require('node:child_process');

const patterns = [
  /(?:STRAVA_CLIENT_SECRET|INTERVALS_API_KEY|STRAVA_TOKEN_ENCRYPTION_KEY|STRAVA_WEBHOOK_VERIFY_TOKEN)\s*[:=]\s*["']?[A-Za-z0-9._~+/-]{16,}/i,
  /Bearer\s+[A-Za-z0-9._~-]{20,}/i,
  /refresh_token["']?\s*:\s*["'][A-Za-z0-9._~-]{20,}/i,
  /\bgh[pousr]_[A-Za-z0-9]{30,}\b/,
  /\bAIza[0-9A-Za-z_-]{30,}\b/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/
];

const knownSyntheticTestFixtures = new Set(["synthetic-state-token-123456","synthetic-routes-token-123456","synthetic-coach-success-token","synthetic-intervals-token","synthetic-intervals-key","synthetic-v4-rotated","synthetic-refresh-token","synthetic-new-refresh-token","synthetic-old-refresh-token","synthetic-client-secret","synthetic-token-123456","synthetic-token-valid-123456","synthetic-token-other-account","synthetic-coach-token-123456","keyString"]);
const syntheticFixturePatterns = [
  /(?:STRAVA_CLIENT_SECRET|INTERVALS_API_KEY|STRAVA_TOKEN_ENCRYPTION_KEY|STRAVA_WEBHOOK_VERIFY_TOKEN)\s*[:=]\s*["']?([A-Za-z0-9._~+/-]{16,})/ig,
  /Bearer\s+([A-Za-z0-9._~-]{20,})/ig,
  /refresh_token["']?\s*:\s*["']([A-Za-z0-9._~-]{20,})/ig
];

function isKnownSyntheticTestFixture(file, content) {
  if (file !== 'tests/worker/worker-security.test.cjs') return false;
  const values = syntheticFixturePatterns.flatMap(pattern =>
    [...content.matchAll(pattern)].map(match => match[1])
  );
  return values.length > 0 && values.every(value => knownSyntheticTestFixtures.has(value));
}

// Git patch history covers both added and later-deleted lines without printing their contents.
const result = spawnSync('git', ['log', '--all', '--format=COMMIT%x20%H', '--no-ext-diff', '--unified=0', '--', '.'], {
  encoding: 'utf8',
  maxBuffer: 50 * 1024 * 1024
});

if (result.error || result.status !== 0) {
  process.stderr.write('No se pudo leer el historial Git; escaneo cancelado.\n');
  process.exit(2);
}

let commit = '';
let file = '';
const hits = new Set();

for (const line of result.stdout.split('\n')) {
  if (line.startsWith('COMMIT ')) {
    commit = line.slice(7, 19);
    file = '';
    continue;
  }
  if (line.startsWith('+++ b/')) {
    file = line.slice(6);
    continue;
  }
  if (line.startsWith('--- ') || !/^[+-]/.test(line)) continue;
  const content = line.slice(1);
  if (patterns.some(pattern => pattern.test(content)) && !isKnownSyntheticTestFixture(file, content)) {
    hits.add(`${commit}:${file || '(archivo no identificado)'}`);
  }
}

if (hits.size) {
  process.stderr.write(`[ERROR] Posibles secretos detectados en ${hits.size} combinación(es) de commit/archivo. No se muestran valores.\n`);
  for (const hit of hits) process.stderr.write(` - ${hit}\n`);
  process.stderr.write('Revisa el hallazgo de forma segura y rota cualquier credencial real antes de continuar.\n');
  process.exit(1);
}

process.stdout.write('[OK] Sin coincidencias heurísticas en las líneas modificadas del historial Git accesible.\n');
process.stdout.write('Este escaneo no sustituye un servicio especializado ni garantiza detectar todos los secretos.\n');

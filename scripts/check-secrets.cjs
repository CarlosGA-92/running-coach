const { spawnSync } = require('node:child_process');

const patterns = [
  '(STRAVA_CLIENT_SECRET|INTERVALS_API_KEY|STRAVA_TOKEN_ENCRYPTION_KEY|STRAVA_WEBHOOK_VERIFY_TOKEN)[[:space:]]*[:=][[:space:]]*["\x27]?[A-Za-z0-9._~+/-]{16,}',
  'Bearer[[:space:]]+[A-Za-z0-9._~-]{20,}',
  'refresh_token["\x27]?[[:space:]]*:[[:space:]]*["\x27][A-Za-z0-9._~-]{20,}',
  'gh[pousr]_[A-Za-z0-9]{30,}',
  'AIza[0-9A-Za-z_-]{30,}',
  '-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----'
];
const commits = spawnSync('git', ['rev-list', '--all'], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
if (commits.status !== 0) {
  process.stderr.write('No se pudo leer el historial Git; escaneo cancelado.\n');
  process.exit(2);
}

const hits = new Map();
for (const commit of commits.stdout.trim().split(/\s+/).filter(Boolean)) {
  for (const pattern of patterns) {
    const result = spawnSync('git', ['grep', '-I', '-n', '-E', pattern, commit, '--', '.'], {
      encoding: 'utf8', maxBuffer: 10 * 1024 * 1024
    });
    if (result.status === 0 && result.stdout) {
      for (const line of result.stdout.split('\n').filter(Boolean)) {
        const parts = line.split(':');
        const path = parts.length > 1 ? parts[1] : '(ruta no disponible)';
        hits.set(`${commit.slice(0, 12)}:${path}`, true);
      }
    } else if (result.status > 1) {
      process.stderr.write('El escaneo del historial no pudo completarse. No se muestran contenidos.\n');
      process.exit(2);
    }
  }
}

if (hits.size) {
  process.stderr.write(`[ERROR] Posibles secretos detectados en ${hits.size} combinación(es) de commit/archivo. No se muestran valores.\n`);
  for (const hit of hits.keys()) process.stderr.write(` - ${hit}\n`);
  process.stderr.write('Revisa el hallazgo de forma segura y rota cualquier credencial real antes de continuar.\n');
  process.exit(1);
}

process.stdout.write(`[OK] Sin coincidencias heurísticas en ${commits.stdout.trim().split(/\s+/).filter(Boolean).length} commits accesibles.\n`);
process.stdout.write('Este escaneo no sustituye un servicio especializado ni garantiza detectar todos los secretos.\n');

const { spawnSync } = require('node:child_process');

const files = ['core.js', 'app.js', 'sync.js', 'worker.js', 'sw.js'];
let failed = false;

for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) {
    failed = true;
    process.stderr.write(`[ERROR] ${file}: ${(result.stderr || result.stdout || 'syntax check failed').trim()}\n`);
  } else {
    process.stdout.write(`[OK] ${file}\n`);
  }
}

if (failed) process.exitCode = 1;

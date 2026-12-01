const { spawnSync } = require('node:child_process');
const fs = require('node:fs');

const files = ['core.js', 'app.js', 'sync.js', 'worker.js', 'sw.js'];
let failed = false;

for (const file of files) {
  let args = ['--check', file];
  let options = { encoding: 'utf8' };

  if (file === 'sw.js') {
    // Comprobar el JavaScript que publica Jekyll, no el placeholder Liquid.
    const source = fs.readFileSync(file, 'utf8')
      .replace(/^---\s*\n---\s*\n/, '')
      .replace("'{{ site.github.build_revision }}'", "'" + 'a'.repeat(40) + "'");
    args = ['--check'];
    options = { encoding: 'utf8', input: source };
  }

  const result = spawnSync(process.execPath, args, options);
  if (result.status !== 0) {
    failed = true;
    process.stderr.write('[ERROR] ' + file + ': ' + (result.stderr || result.stdout || 'syntax check failed').trim() + '\n');
  } else {
    process.stdout.write('[OK] ' + file + '\n');
  }
}

if (failed) process.exitCode = 1;

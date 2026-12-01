const fs = require('node:fs');
const path = require('node:path');

const revision = process.env.GITHUB_SHA || '0'.repeat(40);
if (!/^[a-f0-9]{40}$/i.test(revision)) {
  throw new Error('GITHUB_SHA debe ser un SHA de 40 caracteres hexadecimales');
}

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'preview');
const files = [
  'index.html', 'style.css', 'core.js', 'app.js', 'sync.js',
  'sw.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'
];

fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });

for (const file of files) {
  let data = fs.readFileSync(path.join(root, file));
  if (file === 'sw.js') {
    const source = data.toString('utf8')
      .replace(/^---\\s*\\n---\\s*\\n/, '')
      .replace(/const CACHE_VERSION = ['"]\\{\\{\\s*site\\.github\\.build_revision\\s*\\}\\}['"]/, "const CACHE_VERSION = '" + revision + "'");
    if (source.includes('{{ site.github.build_revision }}')) {
      throw new Error('No se pudo resolver el SHA de publicación en sw.js');
    }
    data = Buffer.from(source);
  }
  fs.writeFileSync(path.join(output, file), data);
}

process.stdout.write('Vista previa aislada generada con revisión ' + revision + ' (' + files.length + ' archivos).\\n');

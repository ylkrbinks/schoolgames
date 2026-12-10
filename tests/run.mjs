// Lance tous les tests automatiques du projet, l'un après l'autre : npm test
import { spawnSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const dir = path.dirname(fileURLToPath(import.meta.url));
const files = fs.readdirSync(dir).filter((f) => /\.test\.(mjs|cjs|js)$/.test(f)).sort();
const only = process.argv.slice(2);
let bad = 0;
for (const f of files) {
  if (only.length && !only.some((o) => f.includes(o))) continue;
  console.log(`\n▶ ${f}`);
  const r = spawnSync(process.execPath, [path.join(dir, f)], { stdio: 'inherit', cwd: path.join(dir, '..') });
  if (r.status !== 0) bad++;
}
console.log(bad ? `\n${bad} fichier(s) de test en échec` : '\nTous les tests passent');
process.exit(bad ? 1 : 0);

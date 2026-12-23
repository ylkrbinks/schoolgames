// Défauts trouvés pendant l'audit des cartes, pour qu'ils ne reviennent pas. Usage : node tests/audit-cartes.test.mjs [id de carte]
import { execFile } from 'node:child_process';
import { readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MAPS, PLAYER, rayMap } from '../public/js/games/fps/shared.js';

const dir = mkdtempSync(join(tmpdir(), 'audit-')), todo = MAPS.filter((m) => !process.argv[2] || m.id === process.argv[2]);
let failed = 0;
const audit = (id) => new Promise((ok, ko) => {
  const f = join(dir, id + '.json');
  execFile(process.execPath, [new URL('../tools/audit-cartes.mjs', import.meta.url).pathname, id, '--sans-parties', '--json', f], { maxBuffer: 1e7 }, (e) => (e ? ko(e) : ok(JSON.parse(readFileSync(f)))));
});
async function check(map) {
  const a = await audit(map.id), F = map.spawns.ffa, bad = [];
  const want = (ok, msg) => { if (!ok) bad.push(msg); };
  want(a.acces.inaccessibles.length === 0 || a.acces.inaccessibles === 0, `endroits inaccessibles : ${JSON.stringify(a.acces.inaccessibles)}`);
  want(a.chemins >= 3, `${a.chemins} chemins séparés entre les camps (3 voulus)`);
  want(a.culsDeSac.pct <= 6, `${a.culsDeSac.pct} % de culs-de-sac (6 au plus)`);
  want(!a.equite.tirDepartADepart, 'on peut tirer d’un départ à l’autre');
  want(Math.abs(a.equite.centreA - a.equite.centreB) <= 1, `temps vers le centre ${a.equite.centreA} s contre ${a.equite.centreB} s`);
  for (const m of ['marche', 'saut', 'glissade']) want(a.parcours[m].pct >= 85, `${m} : ${a.parcours[m].pct} % de trajets réussis`);
  want(!a.parcours.pieges.length, `joueur coincé en ${a.parcours.pieges.join(' | ')}`);
  want(a.technique.trous === 0 && !a.technique.flottants.length && !a.technique.clignotent, `décor : ${JSON.stringify(a.technique)}`);
  want(a.tirs.p95 <= 20, `95 % des tirs jusqu’à ${a.tirs.p95} m (20 au plus)`);
  want(F.length >= 10, `${F.length} départs en chacun pour soi (10 voulus)`);
  F.forEach((p, i) => F.forEach((q, j) => {
    const L = Math.hypot(q[0] - p[0], q[2] - p[2]);
    if (i < j && rayMap(map, [p[0], PLAYER.eye, p[2]], [(q[0] - p[0]) / L, 0, (q[2] - p[2]) / L], L).t >= L) bad.push(`départs ${i} et ${j} en vue l’un de l’autre`);
  }));
  console.log(`${bad.length ? '✗' : '✓'} ${map.id}${bad.map((b) => '\n    ' + b).join('')}`);
  failed += bad.length;
}
await Promise.all([0, 1].map(async () => { while (todo.length) await check(todo.shift()); }));
rmSync(dir, { recursive: true });
process.exit(failed ? 1 : 0);

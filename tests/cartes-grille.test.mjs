// Cartes en grille de l'Arène (maps/grids.js) : on ne tire jamais de très loin et tout est accessible à pied.
import assert from 'node:assert/strict';
import { rayMap, MAPS, MODE_IDS, mapsForMode } from '../public/js/games/fps/shared.js';
import { GRID_MAPS } from '../public/js/games/fps/maps/grids.js';
import { ARCHIVED_MAPS } from '../public/js/games/fps/maps/archives.js';
import { navFor } from '../server/games/fps-nav.js';

for (const { id } of GRID_MAPS) {
  const m = MAPS.find((x) => x.id === id), nav = navFor(m), [x0, z0, x1, z1] = m.bounds, W = m.cell;
  const from = nav.nodeAt(m.spawns.a[0]), far = [], lost = [], floors = new Set();
  for (let z = z0 + W / 2; z < z1; z += W) for (let x = x0 + W / 2; x < x1; x += W) for (const y of [0, 1.2, 2.4]) {
    const under = rayMap(m, [x, y + 1.7, z], [0, -1, 0]);
    if (Math.abs(under.t - 1.7) > 0.05 || /crate|barrels/.test(under.m)) continue; // debout sur une caisse, on voit plus loin mais on est à découvert
    if (m.boxes.some((b) => x > b[0] && x < b[3] && z > b[2] && z < b[5] && b[1] < y + 1.7 && b[4] > y + 0.1)) continue; // dans un mur
    floors.add(y);
    if (!nav.path(from, nav.nodeAt([x, y, z]))) lost.push([x.toFixed(1), y, z.toFixed(1)]);
    for (let a = 0; a < 48; a++) far.push(rayMap(m, [x, y + 1.5, z], [Math.cos((a * Math.PI) / 24), 0, Math.sin((a * Math.PI) / 24)]).t);
  }
  far.sort((a, b) => a - b);
  const p95 = far[Math.floor(far.length * 0.95)], max = far.at(-1);
  console.log(`${id} : 95 % des lignes de tir sous ${p95.toFixed(0)} m, la plus longue ${max.toFixed(0)} m, ${floors.size} étages`);
  assert.deepEqual(lost, [], `${id} : endroits où l'on ne peut pas aller`);
  assert.ok(p95 <= 20 && max <= 40, `${id} : lignes de tir trop longues`);
  assert.ok(floors.size >= 2, `${id} : la carte doit avoir du relief`);
}

// Cartes archivées : hors du choix, mais toujours constructibles (prêtes à être remises).
assert.equal(ARCHIVED_MAPS.length, 6);
for (const m of ARCHIVED_MAPS) { assert.ok(m.boxes.length > 50 && m.spawns.ffa.length, m.id); assert.ok(!MAPS.some((x) => x.id === m.id), `${m.id} : archivée, donc pas proposée`); }
for (const mode of MODE_IDS) assert.ok(mapsForMode(mode).length >= 5, `${mode} : assez de cartes`);

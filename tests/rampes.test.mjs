// Rampes de l'Arène, sur toutes les cartes : on court droit vers le haut de chaque pente (vitesse de l'arme
// la plus lente et du couteau, avec et sans saut) et le joueur ne doit jamais être renvoyé en arrière d'un coup.
// Bug d'origine : en haut d'une pente qui bute sur un plateau (dépanneuse de la Ville), le joueur était
// replacé au pied de la pente, 4,5 m plus bas.
import assert from 'node:assert/strict';
import { MAPS, WEAPONS } from '../public/js/games/fps/shared.js';
import { createMover } from '../public/js/games/fps/move.js';
import { resetSim } from '../public/js/games/fps/netcode.js';

const speeds = [Math.min(...WEAPONS.map((w) => w.speed)), Math.max(...WEAPONS.map((w) => w.speed))];
const YAW = { '+x': -Math.PI / 2, '-x': Math.PI / 2, '+z': Math.PI, '-z': 0 };
let runs = 0;
const bad = [];
for (const map of MAPS) {
  const mv = createMover(map);
  for (const b of map.boxes.filter((o) => o[7])) {
    const ax = b[7][1] === 'x' ? 0 : 2, side = 2 - ax, sg = b[7][0] === '-' ? -1 : 1;
    for (const u of [0.25, 0.5, 0.75]) {
      const pos = [0, b[1] + 0.05, 0]; // au-dessus des sols fins (asphalte de 3 cm)
      pos[ax] = sg > 0 ? b[ax] - 1 : b[ax + 3] + 1;
      pos[side] = b[side] + (b[side + 3] - b[side]) * u;
      const st = { eyeOffset: 0 };
      resetSim(st, pos);
      mv.bind(st);
      if (mv.blockedAt(...pos)) continue; // départ dans un mur : couloir sans accès
      for (const wspeed of speeds) for (const jump of [false, true]) {
        resetSim(st, pos);
        const inp = { f: true, jump, canMove: true, alive: true, yaw: YAW[b[7]], wspeed, adsMove: 1, adsK: 0 };
        runs++;
        for (let i = 0; i < 150; i++) {
          const before = st.pos[ax];
          mv.step(st, inp);
          const back = (before - st.pos[ax]) * sg;
          if (back > 0.3) { bad.push(`${map.id} pente ${JSON.stringify(b.slice(0, 6))} : recul de ${back.toFixed(2)} m (vitesse ${wspeed}, saut ${jump})`); break; }
        }
      }
    }
  }
}
assert.ok(runs > 50, `trop peu de courses testées (${runs})`);
assert.deepEqual(bad, [], bad.slice(0, 5).join('\n'));
console.log(`rampes : ${runs} montées de pente sur ${MAPS.length} cartes, aucun recul brutal`);

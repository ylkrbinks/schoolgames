// Test automatique des collisions de l'Arène, sur toutes les cartes.
// On lâche un joueur à des milliers d'endroits au hasard (toujours la même suite : résultat reproductible),
// avec des vitesses de course, de glissade et des sauts, et on vérifie qu'il ne finit jamais :
//   - hors de la carte, - sous le sol, - à l'intérieur d'un bloc.
// Les fonctions de collision testées sont celles du jeu (extraites de public/js/games/fps.js).
// Lancement : node tests/collisions.test.mjs [nombre d'essais par carte, 4000 par défaut] [id de carte]
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { MAPS, PLAYER, rampTop } from '../public/js/games/fps/shared.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(ROOT, 'public/js/games/fps.js'), 'utf8').split('\n');
const start = src.findIndex((l) => l.includes('const bodyHeight = () =>'));
const end = src.findIndex((l, i) => i > start && l.includes('// Accélération « à la Quake »'));
if (start < 0 || end < 0) { console.log('collisions.test : fonctions de collision introuvables dans fps.js'); process.exit(1); }
const code = src.slice(start, end).join('\n');
const MOVE = { step: 0.55, gravity: 32, fastFall: 46 };
const EPS = 1e-4;
const BOUND_AXES = [[0, 0, 2], [2, 1, 3]];
const make = new Function('me', 'map', 'MOVE', 'EPS', 'PLAYER', 'rampTop', code + '\nreturn { overlaps, blockedAt, moveAxis, groundBelow, rampUnder };');

const TRIES = Number(process.argv[2]) || 4000;
const only = process.argv[3];
let seed = 12345;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
let failed = 0;

for (const map of MAPS) {
  if (only && map.id !== only) continue;
  const me = { pos: [0, 0, 0], vel: [0, 0, 0], crouch: false, grounded: true, eyeOffset: 0 };
  const C = make(me, map, MOVE, EPS, PLAYER, rampTop);
  const [bx0, bz0, bx1, bz1] = map.bounds;
  const fails = {};
  let trials = 0;
  for (let t = 0; t < TRIES; t++) {
    // départ sur le dessus d'un bloc tiré au hasard
    const b = map.boxes[Math.floor(rnd() * map.boxes.length)];
    const x = b[0] + rnd() * (b[3] - b[0]), z = b[2] + rnd() * (b[5] - b[2]);
    const y = (b[7] ? rampTop(b, x, z) : b[4]) + 0.001;
    if (x < bx0 + 0.5 || x > bx1 - 0.5 || z < bz0 + 0.5 || z > bz1 - 0.5) continue;
    me.crouch = rnd() < 0.3;
    if (C.blockedAt(x, y, z)) continue;
    trials++;
    me.pos = [x, y, z];
    const a = rnd() * Math.PI * 2, sp = 5 + rnd() * 21;
    me.vel = [Math.cos(a) * sp, rnd() < 0.5 ? 10.7 * (1 + rnd() * 0.5) : 0, Math.sin(a) * sp];
    me.grounded = true;
    for (let s = 0; s < 400; s++) {
      const dt = 1 / 60;
      const wasG = me.grounded;
      if (s % 37 === 0) {
        const a2 = rnd() * Math.PI * 2;
        me.vel[0] = Math.cos(a2) * sp; me.vel[2] = Math.sin(a2) * sp;
        if (me.grounded && rnd() < 0.5) me.vel[1] = 10.7;
      }
      const gy = MOVE.gravity + (!me.grounded && me.crouch ? MOVE.fastFall : 0);
      me.vel[1] -= gy * dt;
      C.moveAxis(0, me.vel[0] * dt, wasG);
      C.moveAxis(2, me.vel[2] * dt, wasG);
      const jumping = me.vel[1] > 0;
      me.grounded = false;
      C.moveAxis(1, (me.vel[1] + (gy * dt) / 2) * dt, false);
      if (!me.grounded && wasG && !jumping) { const g = C.groundBelow(MOVE.step); if (g > -Infinity) { me.pos[1] = g; me.vel[1] = 0; me.grounded = true; } }
      for (const [ax, lo, hi] of BOUND_AXES) {
        const mn = map.bounds[lo] + PLAYER.half, mx = map.bounds[hi] - PLAYER.half;
        if (me.pos[ax] < mn) me.pos[ax] = mn; else if (me.pos[ax] > mx) me.pos[ax] = mx;
      }
      const p = me.pos;
      let why = null;
      if (p[0] < bx0 || p[0] > bx1 || p[2] < bz0 || p[2] > bz1) why = 'hors de la carte';
      else if (p[1] < -3) why = 'sous le sol';
      else { const bb = C.blockedAt(p[0], p[1], p[2]); if (bb) why = 'dans un bloc ' + bb[6]; }
      if (why) { (fails[why] ||= []).push({ depart: [x, y, z].map((v) => +v.toFixed(2)), arrivee: p.map((v) => +v.toFixed(2)), pas: s }); break; }
    }
  }
  const n = Object.values(fails).reduce((k, v) => k + v.length, 0);
  failed += n;
  console.log(`${n ? '  ÉCHEC' : '  ok  '} ${map.id} : ${trials} essais, ${n} problème(s)`);
  for (const [k, v] of Object.entries(fails)) for (const f of v.slice(0, 3)) console.log(`         ${k} ${JSON.stringify(f)}`);
}
console.log(failed ? `collisions.test : ${failed} problème(s)` : 'collisions.test : tout est bon');
process.exit(failed ? 1 : 0);

// Ordinateurs de l'Arène (server/games/fps-bots.js), sur une horloge simulée :
//  1. un bot trouve un joueur immobile et l'élimine, à chaque niveau, avec les mêmes contrôles de tir que les humains ;
//  2. plus le niveau est haut, plus il élimine vite (temps moyen sur plusieurs essais) ;
//  3. le bot ne sort jamais de la carte, et les options du salon gardent une place pour un humain.
import assert from 'node:assert/strict';
import { FpsGame } from '../server/games/fps.js';
import { GAMES } from '../server/games/index.js';
import { MAPS } from '../public/js/games/fps/shared.js';

const realNow = Date.now;
let clock = realNow();
Date.now = () => clock;

function fakeRoom() {
  return {
    players: new Map([['h', { id: 'h' }]]), hostId: 'h',
    gsend() {}, gbroadcast() {}, nameOf: () => 'Humain', lookOf: () => ({}), teamOf: () => -1, endGame() {},
  };
}
// Un humain immobile ('h') contre un bot de niveau L sur la carte m : temps (s) avant l'élimination de l'humain.
function duel(L, m) {
  const g = new FpsGame(fakeRoom(), ['h'], { mode: 'ffa', map: String(m), bots: '1', niveau: String(L) });
  g.start();
  clearInterval(g.snapTimer); clearInterval(g.pingTimer); clearTimeout(g.roundTimer);
  g.phase = 'play';
  const h = g.players.get('h'), b = g.players.get('ordi1');
  for (const p of [h, b]) p.protectUntil = 0;
  const [x0, z0, x1, z1] = g.map.bounds;
  const t0 = clock;
  let out = 0;
  while (h.alive && clock - t0 < 90000) {
    clock += 50;
    g.snapshot();
    if (b.pos[0] < x0 - 0.01 || b.pos[0] > x1 + 0.01 || b.pos[2] < z0 - 0.01 || b.pos[2] > z1 + 0.01) out++;
  }
  g.destroy();
  return { t: h.alive ? Infinity : (clock - t0) / 1000, out, bot: b };
}

// Une élimination pendant l'échauffement passe par un chemin à part : elle ne doit pas faire tomber le serveur.
{
  const g = new FpsGame(fakeRoom(), ['h'], { mode: 'ffa', map: '0', bots: '1', niveau: '4' });
  g.start();
  assert.equal(g.phase, 'warmup');
  g.kill(g.players.get('h'), g.players.get('ordi1'), false);
  assert.equal(g.players.get('h').alive, false);
  g.destroy();
}

const maps = MAPS.map((m, i) => i);
const avg = {};
for (const L of [1, 2, 3, 4]) {
  const times = [];
  for (const m of maps) for (let k = 0; k < 2; k++) {
    const r = duel(L, m);
    assert.equal(r.out, 0, `niveau ${L}, carte ${m} : le bot sort de la carte`);
    assert.ok(r.bot.name.endsWith('(ordi)'));
    times.push(r.t);
  }
  const found = times.filter(Number.isFinite);
  assert.ok(found.length >= times.length * 0.75, `niveau ${L} : cible trouvée ${found.length}/${times.length} fois`);
  avg[L] = found.reduce((s, t) => s + t, 0) / found.length;
  console.log(`bots : niveau ${L}, cible éliminée ${found.length}/${times.length} fois, en ${avg[L].toFixed(1)} s en moyenne`);
}
assert.ok(avg[1] > avg[4], `le niveau facile (${avg[1].toFixed(1)} s) doit être plus lent que très difficile (${avg[4].toFixed(1)} s)`);

// Options du salon : en duel, un ordinateur au plus, et il reste toujours une place pour l'hôte.
const fps = GAMES.fps;
const duelOpts = fps.fixOptions({ mode: 'duel', map: '0', bots: '7', niveau: '2' }, 'mode');
assert.equal(duelOpts.bots, '1');
assert.deepEqual(fps.limits(duelOpts), { min: 1, max: 1 });
assert.deepEqual(fps.optionsFor(duelOpts).find((d) => d.key === 'bots').choices.map((c) => c[0]), ['0', '1']);
assert.equal(fps.fixOptions({ mode: 'ffa', map: '3', bots: '2', niveau: '1' }, 'bots').map, '3', 'changer les ordinateurs ne change pas la carte');
console.log('bots : options du salon (places, carte gardée) correctes');

Date.now = realNow;

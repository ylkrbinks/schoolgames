// Arène, arbitrage des tirs (server/games/fps.js, onMessage 'shot') : un tireur honnête n'est jamais refusé,
// un tricheur n'obtient rien. Vraie partie serveur, horloge simulée.
import assert from 'node:assert/strict';
import { FpsGame } from '../server/games/fps.js';
import { createMover, MOVE, FIXED_DT } from '../public/js/games/fps/move.js';
import { encode, decode, resetSim } from '../public/js/games/fps/netcode.js';
import { MAPS, WEAPONS } from '../public/js/games/fps/shared.js';

const realNow = Date.now;
let clock = 1e6;
Date.now = () => clock;
const W = Object.fromEntries(WEAPONS.map((w) => [w.id, w]));

// Duel h (tireur, classe cls) contre v ; sent : messages reçus par h.
function duel(cls = 0) {
  const sent = [];
  const room = {
    players: new Map([['h', { id: 'h' }], ['v', { id: 'v' }]]), hostId: 'h',
    gsend(id, m) { if (id === 'h') sent.push(m); }, gbroadcast() {}, nameOf: (id) => id, lookOf: () => ({}), teamOf: () => -1, endGame() {},
  };
  const g = new FpsGame(room, ['h', 'v'], { mode: 'ffa', map: '1' });
  g.start();
  clearInterval(g.snapTimer); clearInterval(g.pingTimer); clearTimeout(g.roundTimer); g.timers.forEach(clearTimeout);
  const h = g.players.get('h'), v = g.players.get('v');
  g.onMessage('h', { a: 'cls', c: cls }); // échauffement : tout de suite
  g.phase = 'play';
  h.protectUntil = v.protectUntil = 0;
  let n = 0;
  const cmd = (o = {}) => g.onMessage('h', { a: 'in', s: h.seq, c: [encode(++n, { yaw: 0, adsK: 0, canMove: true, ...o }, 0, o.w ?? h.weapon)] });
  const run = (ms, o) => { for (let t = 0; t < ms; t += 1000 / 60) { clock += 1000 / 60; cmd(o); } };
  const shot = (o = {}) => {
    const before = h.lastShotBy[o.w ?? h.weapon];
    g.onMessage('h', { a: 'shot', w: h.weapon, o: [h.pos[0], h.pos[1] + 1.6, h.pos[2]], d: [0, 0, -1], s: 1, c: 0, ...o });
    return h.lastShotBy[o.w ?? h.weapon] !== before; // tir accepté
  };
  return { g, h, v, sent, cmd, run, shot };
}

// ---------- cadence ----------
for (const [cls, id] of [[0, 'ar'], [1, 'smg']]) {
  const { run, shot, g } = duel(cls), w = W[id];
  run(1000);
  // Honnête à 60 images/s : tir à la première image après l'heure prévue, arrivée avec ± 20 ms de gigue.
  const t0 = clock, mag = w.mag;
  let ok = 0;
  for (let i = 0; i < mag; i++) { clock = Math.max(clock, t0 + Math.ceil((i * w.fireDelay) / (1000 / 60)) * (1000 / 60) + Math.random() * 20); ok += shot(); }
  assert.equal(ok, mag, `${id} : ${ok}/${mag} tirs honnêtes acceptés`);
  // Tricheur : un tir toutes les 5 ms pendant 2 s.
  clock += 5000;
  let cheat = 0;
  for (const end = clock + 2000; clock < end; clock += 5) cheat += shot();
  assert.ok(cheat <= Math.min(mag, 2000 / w.fireDelay + 3), `${id} : ${cheat} tirs acceptés en 2 s`);
  g.destroy();
  console.log(`cadence ${id} : ${ok}/${mag} tirs honnêtes, tricheur limité à ${cheat} tirs en 2 s`);
}
{ // couteau : taille et estoc enchaînés dans n'importe quel ordre (le coup part après le début du geste)
  const { run, shot, g } = duel();
  run(1000, { w: W.knife.index });
  let begin = clock, ok = 0;
  const seq = [0, 1, 0, 0, 1, 1, 0];
  for (const h of seq) {
    clock = begin + (h ? W.knife.attacks.stab : W.knife.attacks.slash).hitAt * 1000;
    ok += shot({ h });
    begin += h ? W.knife.heavyDelay : W.knife.fireDelay;
  }
  assert.equal(ok, seq.length, `couteau : ${ok}/${seq.length} coups honnêtes acceptés`);
  g.destroy();
}
{ // protection d'apparition : elle tombe au premier tir
  const { h, run, shot, g } = duel();
  run(1000);
  h.protectUntil = clock + 1000;
  shot();
  assert.equal(h.protectUntil, 0);
  g.destroy();
}

// ---------- vitesse en visée : celle annoncée par l'arme, une seule fois ----------
for (const w of WEAPONS.filter((x) => x.ads)) {
  const M = createMover(MAPS[1]), st = { eyeOffset: 0 };
  resetSim(st, MAPS[1].spawns.ffa[0].slice(0, 3));
  let top = 0;
  for (let i = 0; i < 60; i++) { M.step(st, decode(encode(i, { f: true, canMove: true, ads: true, adsK: 1, yaw: MAPS[1].spawns.ffa[0][3] }, 0, w.index)), FIXED_DT); top = Math.max(top, Math.hypot(st.vel[0], st.vel[2])); }
  const want = MOVE.speed * w.speed * w.ads.move;
  assert.ok(Math.abs(top - want) < 0.05, `${w.id} en visée : ${top.toFixed(2)} m/s au lieu de ${want.toFixed(2)}`);
}
Date.now = realNow;
console.log('arene-tirs.test : tout est bon');

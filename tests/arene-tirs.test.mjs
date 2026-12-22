// Arène, arbitrage des tirs (server/games/fps.js, onMessage 'shot') : un tireur honnête n'est jamais refusé,
// un tricheur n'obtient rien. Vraie partie serveur, horloge simulée.
import assert from 'node:assert/strict';
import { FpsGame } from '../server/games/fps.js';
import { createMover, MOVE, FIXED_DT } from '../public/js/games/fps/move.js';
import { encode, decode, resetSim } from '../public/js/games/fps/netcode.js';
import { MAPS, WEAPONS } from '../public/js/games/fps/shared.js';
import { damageAt, ttk } from '../public/js/games/fps/weapons.js';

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

// ---------- origine, dispersion ----------
{
  const { g, h, run, shot } = duel(2); // sniper
  let last = null;
  g.shoot = (p, o, dirs) => { last = { o, dir: dirs[0] }; };
  const angle = () => Math.acos(Math.min(1, -last.dir[2]));
  const deg = (r) => (r * 180) / Math.PI;
  run(1000);
  // Origine décalée (derrière un mur, au-dessus d'une caisse) : ignorée, le tir part toujours des yeux.
  shot({ o: [h.pos[0] + 1.8, h.pos[1] + 3, h.pos[2] - 1.8] });
  assert.deepEqual([last.o[0], last.o[2]], [h.pos[0], h.pos[2]]);
  assert.ok(last.o[1] <= h.pos[1] + 1.76);
  run(1000, { crouch: true });
  run(1500, { crouch: true });
  shot({ o: [h.pos[0], h.pos[1] + 1.6, h.pos[2]] });
  assert.ok(last.o[1] <= h.pos[1] + 1.11, 'accroupi, on ne tire pas depuis la hauteur debout');
  // Cône parfait annoncé sans viser : la balle part quand même dans le cône de la hanche.
  const spread = (o, k) => { let max = 0; for (let s = 1; s <= 40; s++) { h.freeAt = {}; h.mag = {}; run(17, o); shot({ s, c: 0, ...k }); max = Math.max(max, angle()); } return deg(max); };
  run(500);
  assert.ok(spread({}) > 5, 'sniper à la hanche : dispersion imposée');
  assert.ok(spread({ adsK: 1 }) < 0.05, 'sniper en visée : précision gardée');
  assert.ok(spread({ adsK: 1, jump: true }) > 2, 'sniper en sautant : dispersion imposée');
  // Messages mal formés : ignorés
  for (const bad of [{ o: [] }, { o: null }, { d: [1] }, { d: [0, 0, 0] }, { d: [0, 0, null] }]) { h.freeAt = {}; last = null; shot(bad); assert.equal(last, null); }
  g.destroy();
}

// ---------- dispersion de rafale : elle s'ouvre, le serveur la suit, un tricheur ne peut pas la cacher ----------
{
  const { g, run, shot } = duel(0);
  const cones = [];
  g.shoot = (p, o, dirs) => cones.push(Math.acos(Math.min(1, -dirs[0][2])));
  run(1000, { adsK: 1 });
  const burst = (s) => { cones.length = 0; for (let i = 0; i < 25; i++) { clock += W.ar.fireDelay; shot({ s: s + i, c: 0 }); } return cones; };
  let first = 0, late = 0;
  for (let k = 0; k < 12; k++) { run(3000, { adsK: 1 }); burst(k * 100); first = Math.max(first, ...cones.slice(0, 1)); late = Math.max(late, ...cones.slice(12)); }
  assert.ok(first <= W.ar.spreadRad.ads * 1.01, 'premier tir en visée : précis');
  assert.ok(late > W.ar.spreadRad.ads * 3, 'fin de rafale : dispersion imposée même si le tireur annonce 0');
  g.destroy();
}
{ // rôles : le pompe élimine à 5 m en visant même si un plomb rate, la mitraillette gagne de près, le fusil au-delà
  assert.ok(Math.round(damageAt(W.shotgun, 'body', 5) * 7) >= 100);
  assert.ok(ttk(W.smg, 'body', 10) < ttk(W.ar, 'body', 10) && ttk(W.smg, 'body', 35) > ttk(W.ar, 'body', 35));
}

// ---------- munitions ----------
for (const cls of [0, 1, 2, 3]) {
  const { g, h, run, shot } = duel(cls), w = WEAPONS[h.weapon], r = w.reload;
  g.shoot = () => {};
  run(1000);
  const empty = () => { let n = 0; for (let i = 0; i < w.mag; i++) { clock += w.fireDelay; n += shot(); } return n; };
  assert.equal(empty(), w.mag, `${w.id} : tout le chargeur part`);
  const auto = r.mode === 'mag'; // (pompe : une cartouche se remet entre deux tirs, comme pour un joueur honnête)
  if (auto) { clock += w.fireDelay; if (w.fireDelay < w.reloadMs - 250) assert.equal(shot(), false, `${w.id} : chargeur vide, tir refusé`); }
  // Rechargement honnête : le chargeur est plein de nouveau, même si l'arme a été rangée entre-temps.
  const full = auto ? w.reloadMs : (r.start + w.mag * r.time + r.end) * 1000;
  clock += full;
  assert.equal(empty(), w.mag, `${w.id} : chargeur plein après rechargement`);
  clock += full;
  run(600, { w: W.pistol.index });
  assert.ok(shot(), 'pistolet en main : il tire');
  run(w.drawMs + 120, { w: w.index });
  assert.equal(empty(), w.mag, `${w.id} : rechargée puis rangée, elle reste pleine`);
  g.destroy();
}
{
  const { g, run, shot, h } = duel(0);
  g.shoot = () => {};
  run(1000);
  // Tricheur sans rechargement : après chaque chargeur, il attend quand même le temps de recharger.
  let n = 0;
  for (const end = clock + 20000; clock < end; clock += W.ar.fireDelay) n += shot();
  assert.ok(n <= 30 * 5, `${n} tirs en 20 s`);
  // Arme pas en main, puis pas encore sortie.
  clock += 5000;
  assert.equal(shot({ w: W.pistol.index }), false, 'pistolet au dos : refusé');
  assert.equal(h.weapon, W.ar.index);
  run(60, { w: W.pistol.index });
  assert.equal(shot(), false, 'pistolet à peine sorti : refusé');
  run(400, { w: W.pistol.index });
  assert.ok(shot());
  g.destroy();
}
{ // se figer 3 s puis tout envoyer d'un coup : une demi-seconde de course au plus
  const { g, h, cmd, run } = duel(0);
  run(1000);
  const from = [...h.pos];
  clock += 3000;
  for (let i = 0; i < 180; i++) cmd({ f: true, yaw: Math.atan2(h.pos[0], h.pos[2]) });
  const d = Math.hypot(h.pos[0] - from[0], h.pos[2] - from[2]);
  assert.ok(d > 1 && d < 4.5, `bond de ${d.toFixed(1)} m`);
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

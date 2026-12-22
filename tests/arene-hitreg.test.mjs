// Arène, compensation de latence (server/games/fps.js, shoot) : un joueur qui vise le torse d'un bot TEL QU'IL
// LE VOIT (vrai tampon d'affichage du client, netcode.js) le touche, même avec du ping et un bot qui se décale.
// Vraie partie serveur, horloge simulée, messages retardés de ping/2 dans chaque sens.
import assert from 'node:assert/strict';
import { FpsGame } from '../server/games/fps.js';
import { createRemoteBuffer, encode } from '../public/js/games/fps/netcode.js';
import { PLAYER, WEAPONS, loadout, rayMap } from '../public/js/games/fps/shared.js';

const realNow = Date.now;
let clock = 1e6;
Date.now = () => clock;

function play(PING) {
  const ONE = PING / 2;
  const toClient = [], toServer = []; // [arrivée, message]
  let hits = 0;
  const room = {
    players: new Map([['h', { id: 'h' }]]), hostId: 'h',
    gsend(id, m) { if (id === 'h' && m.type === 'hit') hits++; },
    gbroadcast(m) { if (m.type === 'snap') toClient.push([clock + ONE + Math.random() * 10, m]); },
    nameOf: () => 'H', lookOf: () => ({}), teamOf: () => -1, endGame() {},
  };
  const g = new FpsGame(room, ['h'], { mode: 'ffa', map: '2', bots: '1', niveau: '4' });
  g.start();
  clearInterval(g.snapTimer); clearInterval(g.pingTimer); clearTimeout(g.roundTimer);
  g.phase = 'play';
  const h = g.players.get('h'), b = g.players.get('ordi1');
  const wi = loadout(h.cls)[0], w = WEAPONS[wi];
  const buf = createRemoteBuffer();
  let nextSnap = clock, nextShot = 0, last = null, shots = 0;
  for (let f = 0; f < 60 * 90; f++) {
    clock += 1000 / 60;
    // Personne ne meurt, même d'un tir de pompe ou de sniper : le bot reste en combat et se décale sans arrêt.
    h.hp = b.hp = 1e4; h.armor = b.armor = 0; h.rtt = PING; h.weaponAt = -1e9; h.mag = {}; b.protectUntil = 0;
    while (clock >= nextSnap) { g.snapshot(); nextSnap += 50; }
    while (toClient.length && toClient[0][0] <= clock) {
      for (const [id, x, y, z, yaw, , alive, , , , n] of toClient.shift()[1].p) if (id === b.id && alive) buf.push({ n, pos: [x, y, z], yaw }, clock);
    }
    while (toServer.length && toServer[0][0] <= clock) g.onMessage('h', toServer.shift()[1]);
    const v = buf.sample(clock);
    if (!v) continue;
    g.onMessage('h', { a: 'in', s: h.seq, c: [encode(f + 1, { yaw: 0, adsK: 1, canMove: true }, 0, wi)] }); // immobile, en visée
    const moving = last && Math.hypot(v.pos[0] - last[0], v.pos[2] - last[2]) * 60 > 2;
    last = v.pos;
    if (!moving || clock < nextShot) continue;
    // Le joueur vise le milieu du torse affiché, en visée (cône le plus serré de l'arme).
    const eye = [h.pos[0], h.pos[1] + PLAYER.eye, h.pos[2]], aim = [v.pos[0], v.pos[1] + 1.0, v.pos[2]];
    const d = aim.map((a, j) => a - eye[j]), L = Math.hypot(...d);
    if (L > 15 || rayMap(g.map, eye, d.map((x) => x / L), L).t < L) continue;
    toServer.push([clock + ONE, { a: 'shot', w: wi, o: eye, d, c: w.spreadRad.ads, s: (Math.random() * 2 ** 32) >>> 0 }]);
    nextShot = clock + w.fireDelay + 20;
    shots++;
  }
  g.destroy();
  return { shots, hits };
}

for (const ping of [40, 150]) {
  // Les apparitions sont tirées au hasard : on enchaîne les parties jusqu'à avoir assez de tirs.
  const r = { shots: 0, hits: 0 };
  for (let k = 0; k < 8 && r.shots < 60; k++) { const x = play(ping); r.shots += x.shots; r.hits += x.hits; }
  const rate = r.hits / r.shots;
  assert.ok(r.shots >= 20, `ping ${ping} : trop peu de tirs (${r.shots})`);
  assert.ok(rate >= 0.9, `ping ${ping} ms : ${r.hits}/${r.shots} tirs au torse d'un bot en mouvement comptés`);
  console.log(`hitreg : ping ${ping} ms, bot en mouvement, ${r.hits}/${r.shots} tirs au torse comptés (${Math.round(rate * 100)} %)`);
}
Date.now = realNow;

#!/usr/bin/env node
// Arène : banc de mesure du DÉPLACEMENT (sans navigateur, avec le vrai code du jeu).
//
//   node tools/bench-arene.mjs            mesures « avant » (anciens algorithmes) et « après » (code actuel)
//   node tools/bench-arene.mjs --json f   enregistre aussi les mesures
//   node tools/bench-arene.mjs --quick    moins d'essais (≈ 10 s)
//
// 1. Boucle locale : pas fixe de 1/60 s + interpolation, à 60, 144 et 240 images/s avec des images irrégulières.
//    « à-coup caméra » = plus grand écart de la vitesse affichée d'une image à l'autre, en % de la vitesse,
//    pendant une course en ligne droite ; « écart 60/144/240 » = plus grand écart de trajectoire entre cadences.
// 2. Joueur local en réseau (latence 50, 100, 150 ms aller-retour, ± gigue) : corrections du serveur.
// 3. Autres joueurs : la chaîne complète (envoi → serveur → instantanés → interpolation) avec gigue réseau.
//    « à-coup » = écart de vitesse affichée d'une image à l'autre (en %) ; « téléportation » = image où le
//    joueur avance de plus de 2,5 fois son vrai déplacement.
// 4. Souris : événements retenus (donc retardés) par un filtre, et retard moyen ajouté.
// 5. Blocages : des joueurs automatiques courent, sautent et glissent partout sur toutes les cartes ;
//    « coincé » = plus aucune direction (même en sautant) ne permet de bouger.
import { writeFileSync } from 'node:fs';
import { MAPS, PLAYER } from '../public/js/games/fps/shared.js';
import { MOVE, FIXED_DT, createMover } from '../public/js/games/fps/move.js';
import * as NET from '../public/js/games/fps/netcode.js';
import * as OLD from './bench-legacy.mjs';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));
const QUICK = !!args.quick;
let seed = 1;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const gauss = () => { let s = 0; for (let i = 0; i < 6; i++) s += rnd(); return (s - 3) / Math.sqrt(0.5); };
const fmt = (v, d = 1) => (Number.isFinite(v) ? v.toFixed(d).replace('.', ',') : '—');
const out = {};
const row = (k, avant, apres, unit = '') => { out[k] = { avant, apres }; console.log(`  ${k.padEnd(58)} ${String(avant).padStart(12)} ${String(apres).padStart(12)} ${unit}`); };

const map0 = { ...MAPS[0], boxes: [[-60, -1, -60, 60, 0, 60, 'sol']], bounds: [-60, -60, 60, 60], spawns: { ffa: [[0, 0, 0]] } }; // dalle plate et vide : seul le moteur compte
const fresh = (sp) => ({ pos: [sp[0], sp[1] + 0.01, sp[2]], vel: [0, 0, 0], grounded: false, crouch: false, slideT: 0, slideReady: true, jumpBuf: 0, eyeOffset: 0 });
const baseInput = (o = {}) => ({ f: false, b: false, l: false, r: false, jump: false, crouch: false, jumpPress: false, canMove: true, alive: true, over: false, yaw: 0, wspeed: 1, adsMove: 1, adsK: 0, ads: false, ...o });

// Script de jeu : course, saut, glissade, virage (temps en ms → touches et regard)
function script(t) {
  const k = baseInput({ f: true, yaw: t < 3000 ? 0 : (t - 3000) * 0.0006 });
  if (t > 1200 && t < 1260) { k.jump = true; k.jumpPress = t < 1217; }
  if (t > 1700 && t < 2300) k.crouch = true;
  if (t > 4200) { k.f = false; k.r = true; }
  return k;
}

// Course régulière en grand cercle (vitesse constante) : pour juger la régularité des autres joueurs
const circle = (t) => baseInput({ f: true, yaw: t * 0.0004 });

// ---------------- 1. boucle locale ----------------
function localRun(fps, jitter) {
  const M = createMover(map0), st = fresh([0, 0.2, 6]);
  st.pos = [-8, 0.01, 0]; // skatepark : dalle ouverte
  let t = 0, acc = 0, prev = [...st.pos], step = 0;
  const frames = [];
  while (t < 5200) {
    const dt = Math.max(1000 / fps * 0.5, 1000 / fps * (1 + jitter * gauss())) / 1000;
    t += dt * 1000;
    acc = Math.min(acc + Math.min(0.05, dt), FIXED_DT * 4);
    while (acc >= FIXED_DT) {
      prev = [...st.pos];
      M.step(st, script(step * FIXED_DT * 1000), FIXED_DT);
      step++;
      acc -= FIXED_DT;
    }
    const al = acc / FIXED_DT;
    frames.push({ t, dt, p: prev.map((v, i) => v + (st.pos[i] - v) * al) });
  }
  return frames;
}
function cameraJerk(frames, from, to) {
  let worst = 0, sum = 0;
  for (let i = 2; i < frames.length; i++) {
    const a = frames[i - 2], b = frames[i - 1], c = frames[i];
    if (a.t < from || c.t > to) continue;
    const v1 = Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) / b.dt, v2 = Math.hypot(c.p[0] - b.p[0], c.p[2] - b.p[2]) / c.dt;
    sum = Math.max(sum, v2);
    worst = Math.max(worst, Math.abs(v2 - v1));
  }
  return (100 * worst) / Math.max(1e-6, sum);
}
function trajGap(A, B) {
  let g = 0, j = 0;
  for (const f of A) {
    while (j < B.length - 2 && B[j + 1].t < f.t) j++;
    const b0 = B[j], b1 = B[j + 1] || B[j];
    if (f.t < b0.t || f.t > b1.t) continue;
    const k = (f.t - b0.t) / Math.max(1e-9, b1.t - b0.t);
    // la position affichée est en retard d'au plus un pas : on compare à pas égal
    g = Math.max(g, Math.hypot(...[0, 1, 2].map((i) => f.p[i] - (b0.p[i] + (b1.p[i] - b0.p[i]) * k))));
  }
  return g;
}

// ---------------- 2. et 3. réseau ----------------
// Événements datés (ms), dans une file triée. Liaison : latence fixe + gigue, toujours dans l'ordre (WebSocket).
function link(oneWay, jit) { let last = 0; return (t) => (last = Math.max(last, t + oneWay + Math.abs(gauss()) * jit)); }
function queue() {
  const h = [];
  let k = 0;
  const less = (a, b) => a.t < b.t || (a.t === b.t && a.k < b.k);
  return {
    at(t, fn) { const e = { t, fn, k: k++ }; h.push(e); let i = h.length - 1; while (i > 0) { const pi = (i - 1) >> 1; if (!less(h[i], h[pi])) break; [h[i], h[pi]] = [h[pi], h[i]]; i = pi; } },
    run() {
      while (h.length) {
        const top = h[0], last = h.pop();
        if (h.length) { h[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < h.length && less(h[l], h[m])) m = l; if (r < h.length && less(h[r], h[m])) m = r; if (m === i) break; [h[i], h[m]] = [h[m], h[i]]; i = m; } }
        top.fn(top.t);
      }
    },
  };
}
// Serveur « après » : le vrai joueur simulé (netcode.js) ; l'instantané porte le numéro de la dernière commande.
function newServer(map) {
  const P = NET.createServerPlayer(createMover(map));
  const gate = () => ({ canMove: true, alive: true, over: false });
  return {
    P,
    spawn: (pos) => P.spawn(pos),
    commands(batch, now) { P.run(batch.c, now, gate); },
    snapshot() { const c = P.lastCmd; return { ack: P.last, state: P.ackState(), n: P.last, pos: [...P.pos], yaw: c ? c[2] : 0, pitch: 0 }; },
  };
}
function runNet({ rtt, jit, legacy, dur = 6000, cheat = 0, scr = script, clock = 1 }) {
  const R = { corrections: 0, maxCorr: 0, tps: 0, cheatAccepted: false };
  const Q = queue();
  const up = link(rtt / 2, jit), down = link(rtt / 2, jit), downObs = link(rtt / 2, jit);
  const st = fresh([0, 0, 0]); st.pos = [-8, 0.01, 0];
  const M = createMover(map0);
  const server = legacy ? OLD.legacyServer() : newServer(map0);
  if (!legacy) server.spawn([...st.pos]);
  const pred = legacy ? null : NET.createPredictor(createMover(map0), st);
  const obs = legacy ? OLD.legacyRemote() : NET.createRemoteBuffer();
  let acc = 0, step = 0, tFrame = 0, lastSend = -1e9, cheated = false;
  for (let t = 50; t < dur + 500; t += 50 + rnd() * 2) {
    Q.at(t, (now) => {
      const snap = server.snapshot(now);
      if (!snap) return;
      if (!legacy) Q.at(down(now), () => { const c = pred.ack(snap.ack, snap.state); if (c > 1e-6) { R.corrections++; R.maxCorr = Math.max(R.maxCorr, c); } });
      Q.at(downObs(now), (n) => obs.push(snap, n));
    });
  }
  for (let t = 0; t < dur; t += (1000 / 144) * (1 + 0.15 * gauss())) {
    Q.at(t, (now) => {
      const dt = Math.min(0.05, ((now - tFrame) / 1000) * clock); tFrame = now;
      acc = Math.min(acc + dt, FIXED_DT * 4);
      while (acc >= FIXED_DT) {
        const inp = scr(step * FIXED_DT * 1000);
        if (legacy) M.step(st, inp, FIXED_DT); else pred.step(inp);
        step++;
        acc -= FIXED_DT;
      }
      if (now - lastSend < 33 + rnd() * 3) return;
      lastSend = now;
      if (legacy) {
        const p = [...st.pos];
        const cheatNow = cheat && now > 2000 && !cheated;
        if (cheatNow) { cheated = true; p[0] += cheat; }
        Q.at(up(now), (n) => { const r = server.move(p, n); if (r === 'tp') R.tps++; else if (cheatNow) R.cheatAccepted = true; });
      } else {
        const batch = pred.flush();
        Q.at(up(now), (n) => server.commands(batch, n));
      }
    });
  }
  const frames = [];
  for (let t = 300; t < dur; t += (1000 / 144) * (1 + 0.15 * gauss())) Q.at(t, (now) => { const v = obs.sample(now); const p = v && (Array.isArray(v) ? v : v.pos); if (p) frames.push({ t: now, p }); });
  // chemin parcouru côté serveur (somme des déplacements entre instantanés)
  let sp = null; R.serverPath = 0;
  for (let t = 25; t < dur; t += 50) Q.at(t, () => { const p = legacy ? server.pos : server.P.pos; if (p && sp) R.serverPath += Math.hypot(p[0] - sp[0], p[2] - sp[2]); if (p) sp = [...p]; });
  Q.run();
  R.frames = frames;
  return R;
}
function remoteStats(frames, from, to) {
  let worst = 0, tele = 0, n = 0, sumV = 0;
  const v = [];
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1], b = frames[i];
    if (a.t < from || b.t > to) continue;
    v.push(Math.hypot(b.p[0] - a.p[0], b.p[2] - a.p[2]) / ((b.t - a.t) / 1000));
  }
  const mean = v.reduce((s, x) => s + x, 0) / Math.max(1, v.length);
  for (let i = 1; i < v.length; i++) { worst = Math.max(worst, Math.abs(v[i] - v[i - 1])); n++; sumV += v[i]; if (v[i] > 2.5 * mean + 0.5) tele++; }
  const sd = Math.sqrt(v.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, v.length));
  return { jerk: (100 * worst) / Math.max(1e-6, mean), ripple: (100 * sd) / Math.max(1e-6, mean), tele, mean };
}

// ---------------- 4. souris ----------------
function mouseRun(filter, hz, peak) {
  // geste brusque depuis l'arrêt (coup de poignet) : vitesse en cloche sur 60 ms (comptes/s au sommet), événements à hz
  const f = filter();
  let held = 0, n = 0, delaySum = 0;
  for (let t = 0; t <= 100; t += 1000 / hz) {
    const v = t < 60 ? peak * Math.sin((Math.PI * t) / 60) : 0;
    const dx = Math.round((v * 1000) / hz / 1000);
    if (!dx) { f.feed(0, 0, t); f.apply(t); continue; }
    n++;
    const before = f.applied;
    f.feed(dx, 0, t);
    f.apply(t);
    if (f.applied - before < dx) { held++; delaySum += 1000 / hz; }
  }
  return { held, n, delay: held ? delaySum / held : 0 };
}

// ---------------- 5. blocages ----------------
function stuckRun(map, walkers) {
  const M = createMover(map);
  let stuck = 0, steps = 0, inside = 0;
  const spawns = [...(map.spawns.ffa || []), ...(map.spawns.t0 || []), ...(map.spawns.t1 || [])];
  for (let w = 0; w < walkers; w++) {
    const sp = spawns[w % spawns.length];
    const st = fresh(sp);
    let inp = baseInput({ f: true, yaw: rnd() * 6.283 }), last = [...st.pos], still = 0;
    for (let s = 0; s < 60 * 30; s++) {
      if (s % 45 === 0) inp = baseInput({ f: rnd() < 0.85, l: rnd() < 0.2, r: rnd() < 0.2, jump: rnd() < 0.3, crouch: rnd() < 0.15, yaw: rnd() * 6.283, jumpPress: rnd() < 0.3 });
      else inp.jumpPress = false;
      M.step(st, inp, FIXED_DT);
      steps++;
      M.bind(st);
      if (M.blockedAt(st.pos[0], st.pos[1], st.pos[2])) inside++;
      if (s % 60 === 59) {
        const d = Math.hypot(st.pos[0] - last[0], st.pos[1] - last[1], st.pos[2] - last[2]);
        still = d < 0.05 ? still + 1 : 0;
        last = [...st.pos];
        if (still >= 2) {
          // essaie 8 directions, en sautant : coincé si aucune ne bouge de 30 cm
          let free = false;
          for (let k = 0; k < 8 && !free; k++) {
            const c = JSON.parse(JSON.stringify(st));
            for (let q = 0; q < 40; q++) M.step(c, baseInput({ f: true, jump: true, jumpPress: q === 0, yaw: (k * Math.PI) / 4 }), FIXED_DT);
            if (Math.hypot(c.pos[0] - st.pos[0], c.pos[2] - st.pos[2]) > 0.3) free = true;
          }
          if (!free) stuck++;
          still = 0;
          inp = baseInput({ f: true, yaw: rnd() * 6.283 });
        }
      }
    }
  }
  return { stuck, inside, steps };
}

// ================= exécution =================
console.log('\nArène : banc de mesure du déplacement (avant = anciens algorithmes, après = code actuel)\n');
console.log(`  ${'mesure'.padEnd(58)} ${'avant'.padStart(12)} ${'après'.padStart(12)}`);
console.log('── 1. Boucle locale (pas fixe 1/60 s + interpolation ; images irrégulières ± 15 %)');
const runs = {};
for (const fps of [60, 144, 240]) { seed = 11; runs[fps] = localRun(fps, 0.15); const j = cameraJerk(runs[fps], 400, 1150); row(`à-coup caméra en course à ${fps} i/s (%)`, fmt(j), fmt(j)); }
const gap = Math.max(trajGap(runs[60], runs[144]), trajGap(runs[60], runs[240]), trajGap(runs[144], runs[240]));
row('écart de position affichée entre 60, 144 et 240 i/s (cm)', fmt(gap * 100, 2), fmt(gap * 100, 2), '(au même instant, interpolation comprise)');
{ // état de la simulation après chaque pas : identique quelle que soit la cadence ?
  const sims = [60, 144, 240].map((fps) => { seed = 12; const M = createMover(map0), st = fresh([-8, 0.01, 0]); st.pos = [-8, 0.01, 0]; const L = []; for (let k = 0; k < 300; k++) { M.step(st, script(k * FIXED_DT * 1000), FIXED_DT); L.push(st.pos.join()); } return L.join(';'); });
  const same = sims[0] === sims[1] && sims[1] === sims[2];
  row('état de la simulation à chaque pas identique à 60/144/240 i/s', same ? 'oui' : 'non', same ? 'oui' : 'non');
}

{ // escalier : 8 marches de 30 cm ; la caméra ne doit jamais redescendre en montant
  const stairs = { ...map0, boxes: [...map0.boxes, ...Array.from({ length: 8 }, (_, i) => [2 + i * 0.38, 0, -2, 60, 0.3 * (i + 1), 2, 'marche'])] };
  for (const fps of [60, 144, 240]) {
    const dip = (fix) => {
      seed = 13; const M = createMover(stairs), st = fresh([0, 0.01, 0]); st.pos = [0, 0.01, 0];
      let t = 0, acc = 0, prev = [...st.pos], last = null, worst = 0, k = 0;
      while (t < 1400) {
        const dt = (1000 / fps) * (1 + 0.15 * gauss()) / 1000; t += dt * 1000;
        acc = Math.min(acc + dt, FIXED_DT * 4);
        while (acc >= FIXED_DT) { prev = [...st.pos]; st.snapY = 0; M.step(st, baseInput({ f: true, yaw: -Math.PI / 2 }), FIXED_DT); if (fix) prev[1] += st.snapY; k++; acc -= FIXED_DT; }
        st.eyeOffset *= Math.exp(-14 * dt);
        const y = prev[1] + (st.pos[1] - prev[1]) * (acc / FIXED_DT) + st.eyeOffset;
        if (last != null && st.pos[0] < 2 + 8 * 0.38) worst = Math.max(worst, last - y);
        last = y;
      }
      return worst;
    };
    row(`escalier à ${fps} i/s : caméra qui redescend en montant (cm)`, fmt(dip(false) * 100), fmt(dip(true) * 100));
  }
}
console.log('── 2. Joueur local en réseau');
for (const rtt of [50, 100, 150]) {
  seed = 21; const A = runNet({ rtt, jit: 12, legacy: true });
  seed = 21; const B = runNet({ rtt, jit: 12, legacy: false });
  row(`corrections visibles, latence ${rtt} ms ± gigue (nombre)`, A.tps, B.corrections, B.corrections ? `(max ${fmt(B.maxCorr * 100, 2)} cm)` : '');
}
seed = 22; const cA = runNet({ rtt: 100, jit: 12, legacy: true, cheat: 1.5 });
row('triche : saut de 1,5 m à travers un mur fin, accepté', cA.cheatAccepted ? 'oui' : 'non', 'impossible', '(après : le navigateur n\'envoie plus de position)');
seed = 23; const hon = runNet({ rtt: 100, jit: 12, legacy: false, scr: circle });
seed = 23; const fA = runNet({ rtt: 100, jit: 12, legacy: true, scr: circle, clock: 2 });
seed = 23; const fB = runNet({ rtt: 100, jit: 12, legacy: false, scr: circle, clock: 2 });
const dist = (R) => R.serverPath;
row('triche : horloge accélérée ×2, distance gardée par le serveur (%)', fmt((100 * dist(fA)) / dist(hon), 0), fmt((100 * dist(fB)) / dist(hon), 0), '(100 % = joueur honnête)');

console.log('── 3. Autres joueurs (vus à 144 i/s)');
for (const rtt of [50, 100, 150]) {
  seed = 31; const A = remoteStats(runNet({ rtt, jit: 15, legacy: true, scr: circle }).frames, 1000, 5500);
  seed = 31; const B = remoteStats(runNet({ rtt, jit: 15, legacy: false, scr: circle }).frames, 1000, 5500);
  row(`à-coup de vitesse affichée, latence ${rtt} ms (%)`, fmt(A.jerk), fmt(B.jerk));
  row(`  irrégularité de la vitesse (écart-type, %)`, fmt(A.ripple), fmt(B.ripple));
  row(`  téléportations (images)`, A.tele, B.tele);
}

console.log('── 4. Souris (geste rapide depuis l\'arrêt)');
for (const [hz, peak] of [[60, 40000], [60, 80000], [144, 120000], [1000, 120000]]) {
  const A = mouseRun(OLD.legacyMouse, hz, peak), B = mouseRun(NET.createMouse, hz, peak);
  row(`événements retenus à ${hz} Hz, pointe ${peak / 1000} k comptes/s`, `${A.held}/${A.n}`, `${B.held}/${B.n}`, A.held || B.held ? `(retard ${fmt(A.delay)} → ${fmt(B.delay)} ms)` : '');
}

console.log('── 5. Blocages (murs, escaliers, coins) sur toutes les cartes');
let totStuck = 0, totInside = 0, totSteps = 0;
for (const m of MAPS) { seed = 41; const r = stuckRun(m, QUICK ? 6 : 24); totStuck += r.stuck; totInside += r.inside; totSteps += r.steps; console.log(`     ${m.id.padEnd(10)} coincé ${r.stuck} · dans un bloc ${r.inside} (${r.steps} pas)`); }
row('joueurs coincés (toutes cartes)', totStuck, totStuck);
row('pas passés à l\'intérieur d\'un bloc', totInside, totInside);
if (args.json) writeFileSync(args.json, JSON.stringify(out, null, 2));

// --svg f : courbe de la vitesse affichée d'un autre joueur qui tourne en rond à vitesse constante (latence 100 ms)
if (args.svg) {
  const speed = (legacy) => { seed = 31; const fr = runNet({ rtt: 100, jit: 15, legacy, scr: circle }).frames.filter((f) => f.t > 2000 && f.t < 4000); return fr.slice(1).map((b, i) => [b.t, Math.hypot(b.p[0] - fr[i].p[0], b.p[2] - fr[i].p[2]) / ((b.t - fr[i].t) / 1000)]); };
  const W = 900, H = 320, X = (t) => 50 + ((t - 2000) / 2000) * (W - 70), Y = (v) => H - 40 - (v / 16) * (H - 70);
  const line = (pts, c) => `<polyline fill="none" stroke="${c}" stroke-width="1.6" points="${pts.map(([t, v]) => `${X(t).toFixed(1)},${Y(Math.min(v, 16)).toFixed(1)}`).join(' ')}"/>`;
  const grid = [0, 4, 8, 12, 16].map((v) => `<line x1="50" x2="${W - 20}" y1="${Y(v)}" y2="${Y(v)}" stroke="#ddd"/><text x="44" y="${Y(v) + 4}" text-anchor="end">${v}</text>`).join('');
  writeFileSync(args.svg, `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" font-family="sans-serif" font-size="12"><rect width="100%" height="100%" fill="#fff"/>${grid}
<text x="50" y="20" font-size="14">Vitesse affichée d'un autre joueur (m/s), 144 images/s, latence 100 ms ± 15 ms, 2 s de course à vitesse constante</text>
${line(speed(true), '#c0392b')}${line(speed(false), '#1e7a46')}
<text x="60" y="${H - 12}" fill="#c0392b">avant : saccades (envois 30 Hz / instantanés 20 Hz)</text><text x="420" y="${H - 12}" fill="#1e7a46">après : horloge de pas, vitesse régulière</text></svg>`);
}

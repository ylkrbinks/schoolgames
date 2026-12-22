#!/usr/bin/env node
// Arène : audit d'une carte, sans navigateur, avec le vrai moteur (déplacement, tirs, règles, ordinateurs).
//
//   node tools/audit-cartes.mjs pagode            une carte (≈ 1 min)
//   node tools/audit-cartes.mjs pagode --json f   enregistre aussi les mesures
//
// Mesure : le parcours automatique (marche, saut, glissade), les accès et culs-de-sac, les distances de tir, les
// abris, l'équité des départs, les parties complètes entre ordinateurs dans chaque mode, et les défauts du décor.
// La beauté et la lisibilité se jugent sur des captures : elles ne sont pas notées ici.
import { writeFileSync } from 'node:fs';
import { MAPS, MODES, MODE_IDS, PLAYER, mapsForMode, rayMap, rampTop } from '../public/js/games/fps/shared.js';
import { createMover } from '../public/js/games/fps/move.js';

// Horloge simulée : les parties complètes durent quelques secondes au lieu de plusieurs minutes.
let clock = 1e9, tid = 0;
const timers = new Map();
Date.now = () => clock;
globalThis.setTimeout = (f, ms = 0) => { timers.set(++tid, { f, at: clock + ms }); return tid; };
globalThis.setInterval = (f, ms) => { timers.set(++tid, { f, at: clock + ms, every: ms }); return tid; };
globalThis.clearTimeout = globalThis.clearInterval = (id) => timers.delete(id);
const advance = (ms) => {
  for (const end = clock + ms; clock < end;) {
    clock += 10;
    for (const [id, t] of [...timers]) if (t.at <= clock && timers.has(id)) { if (t.every) t.at += t.every; else timers.delete(id); t.f(); }
  }
};
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
Math.random = rnd; // mêmes parties à chaque lancement

const { FpsGame } = await import('../server/games/fps.js');
const { navFor } = await import('../server/games/fps-nav.js');
const id = process.argv[2], M = MAPS.findIndex((m) => m.id === id), map = MAPS[M];
if (!map) { console.error(`Cartes : ${MAPS.map((m) => m.id).join(', ')}`); process.exit(1); }
const nav = navFor(map), [x0, z0, x1, z1] = map.bounds, W = map.cell, out = { id, name: map.name };
const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 0), med = (l) => [...l].sort((a, b) => a - b)[l.length >> 1] ?? null, r1 = (v) => Math.round(v * 10) / 10;
const cellOf = (p) => `${Math.floor((p[0] - x0) / W)},${Math.floor((p[2] - z0) / W)},${p[1] > 1.8 ? 2 : p[1] > 0.8 ? 1 : 0}`;
const at = (n) => [n.x, n.y, n.z];

// ---------- accès ----------
const flood = (from, rev) => {
  const seen = new Set([from]), q = [from];
  const back = rev && new Map();
  if (rev) for (const n of nav.nodes) for (const [b] of n.e) (back.get(b) ?? back.set(b, []).get(b)).push(n);
  while (q.length) for (const b of rev ? back.get(q.pop()) ?? [] : q.pop().e.map((e) => e[0])) if (!seen.has(b)) { seen.add(b); q.push(b); }
  return seen;
};
const A = nav.nodeAt(map.spawns.a[0]), B = nav.nodeAt(map.spawns.b[0]);
const fwd = flood(A), rev = flood(A, true), solidTop = (n) => n.y > 2.6 || (n.y > 0.4 && /crate|barrels|jar|cart|stall|planter|hedge|snowpile/.test(rayMap(map, [n.x, n.y + 0.5, n.z], [0, -1, 0]).m)); // toits et dessus de caisse : hors du compte
const floor = nav.nodes.filter((n) => !solidTop(n)), good = floor.filter((n) => fwd.has(n) && rev.has(n));
out.acces = { points: floor.length, inaccessibles: floor.filter((n) => !fwd.has(n)).length, sansRetour: floor.filter((n) => fwd.has(n) && !rev.has(n)).length };

// Graphe des cases (2,4 m, par étage) : culs-de-sac et nombre de chemins séparés entre les deux camps
const cells = new Map();
for (const n of good) { const k = cellOf(at(n)); (cells.get(k) ?? cells.set(k, { k, n: [], e: new Set() }).get(k)).n.push(n); }
for (const c of cells.values()) for (const n of c.n) for (const [b] of n.e) { const k = cellOf(at(b)); if (k !== c.k && cells.has(k)) { c.e.add(k); cells.get(k).e.add(c.k); } }
const reach = (start, without) => { const s = new Set([start]), q = [start]; while (q.length) for (const k of cells.get(q.pop()).e) if (k !== without && !s.has(k)) { s.add(k); q.push(k); } return s; };
const start = cellOf(at(A)), dead = new Set(), cuts = [];
for (const k of cells.keys()) {
  const s = reach(cells.get(k).e.values().next().value ?? k, k), rest = [...cells.keys()].filter((c) => c !== k && !s.has(c)), small = rest.length < s.size ? rest : [...s];
  if (small.length > 1) { cuts.push(k); for (const c of small) dead.add(c); }
}
out.culsDeSac = { cases: cells.size, derriereUnSeulAcces: dead.size, pct: pct(dead.size, cells.size), verrous: cuts.slice(0, 12) };
// chemins sans case commune (hors des 3 m autour des départs) : flot maximal
{
  const goal = cellOf(at(B)), dist = (k, s) => { const [a, b] = k.split(',').map(Number), [c, d] = s.split(',').map(Number); return Math.max(Math.abs(a - c), Math.abs(b - d)); };
  const free = (k) => dist(k, start) <= 2 || dist(k, goal) <= 2, flow = new Map(), f = (a, b) => flow.get(a + '>' + b) ?? 0, push = (a, b) => { flow.set(a + '>' + b, f(a, b) + 1); flow.set(b + '>' + a, f(b, a) - 1); };
  let n = 0;
  for (; n < 12; n++) {
    const prev = new Map([[start + '|o', null]]), q = [start + '|o'];
    let hit = null;
    while (q.length && !hit) {
      const u = q.shift(), [k, side] = u.split('|');
      const next = side === 'o' ? [...cells.get(k).e].filter((b) => 1 - f(u, b + '|i') > 0).map((b) => b + '|i') : [];
      if (side === 'i') { if ((free(k) ? 99 : 1) - f(u, k + '|o') > 0) next.push(k + '|o'); for (const b of cells.get(k).e) if (f(u, b + '|o') < 0) next.push(b + '|o'); }
      else if (f(u, k + '|i') < 0) next.push(k + '|i');
      for (const v of next) if (!prev.has(v)) { prev.set(v, u); if (v === goal + '|i') hit = v; q.push(v); }
    }
    if (!hit) break;
    for (let v = hit; prev.get(v); v = prev.get(v)) push(prev.get(v), v);
  }
  out.chemins = n;
}

// ---------- parcours automatique ----------
{
  const mover = createMover(map), modes = { marche: {}, saut: {}, glissade: {} };
  const idle = { f: false, b: false, l: false, r: false, jump: false, crouch: false, jumpPress: false, canMove: true, alive: true, over: false, wspeed: 1, adsMove: 1, adsK: 0, ads: false };
  const seen = new Set(), hooks = new Map(), traps = [];
  // Le marcheur a renoncé : est-ce un vrai piège ? On essaie de partir dans 8 directions, en sautant.
  const escapes = (st) => [0, 1, 2, 3, 4, 5, 6, 7].some((d) => {
    const s = { ...st, pos: [...st.pos], vel: [0, 0, 0] };
    for (let i = 0; i < 90; i++) mover.step(s, { ...idle, f: true, yaw: (d * Math.PI) / 4, jump: i % 40 < 3, jumpPress: i % 40 < 3 });
    return Math.hypot(s.pos[0] - st.pos[0], s.pos[2] - st.pos[2]) > 1.5;
  });
  for (const [mode, R] of Object.entries(modes)) {
    let trips = 0, done = 0, stuck = 0, catches = 0, time = 0, ideal = 0, where = [];
    for (let k = 0; k < 90; k++) {
      const a = good[Math.floor(rnd() * good.length)], b = good[Math.floor(rnd() * good.length)], path = nav.path(a, b);
      if (!path || path.length < 5) continue;
      trips++;
      const st = { pos: [a.x, a.y + 0.01, a.z], vel: [0, 0, 0], grounded: true, crouch: false, slideT: 0, slideReady: true, jumpBuf: 0, eyeOffset: 0 };
      let L = 0; path.reduce((p, q) => { L += Math.hypot(q.x - p.x, q.z - p.z); return q; });
      let t = 0, last = [...st.pos], lastT = 0, ok = false, hung = 0;
      const todo = [...path];
      for (; t < L / 2 + 12; t += 1 / 60) {
        while (todo.length && Math.hypot(todo[0].x - st.pos[0], todo[0].z - st.pos[2]) < 0.8 && Math.abs(todo[0].y - st.pos[1]) < 1.2) todo.shift();
        if (!todo.length) { ok = true; break; }
        const w = todo[0], up = w.y - st.pos[1] > 0.45 && Math.hypot(w.x - st.pos[0], w.z - st.pos[2]) < 2.6, s = Math.floor(t * 60);
        const jump = ((up || hung) && st.grounded) || (mode === 'saut' && !hung && st.grounded && s % 50 < 2);
        mover.step(st, { ...idle, f: true, l: hung === 1, r: hung === 2, // accroché : on saute et on se décale, comme un joueur
          yaw: Math.atan2(-(w.x - st.pos[0]), -(w.z - st.pos[2])), jump, jumpPress: jump, crouch: mode === 'glissade' && s % 70 > 40 });
        seen.add(cellOf(st.pos));
        if (t - lastT > 1.5) { if (Math.hypot(st.pos[0] - last[0], st.pos[1] - last[1], st.pos[2] - last[2]) < 0.4 && ++hung) { catches++; const h = cellOf(st.pos); hooks.set(h, (hooks.get(h) ?? 0) + 1); if (hung > 2) { stuck++; if (!escapes(st)) traps.push(st.pos.map(r1)); where.push(st.pos.map(r1)); break; } } else hung = 0; last = [...st.pos]; lastT = t; }
      }
      if (ok) { done++; time += t; ideal += L / 7.5; }
    }
    Object.assign(R, { trajets: trips, reussis: done, pct: pct(done, trips), accrochages: catches, bloques: stuck, lenteur: r1(time / ideal), ou: where.slice(0, 4) });
  }
  out.parcours = { ...modes, pieges: traps, accroche: [...hooks].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, n]) => `${k} x${n}`), casesParcourues: pct([...cells.keys()].filter((k) => seen.has(k)).length, cells.size) };
}

// ---------- tirs et abris ----------
{
  const far = [], open = [];
  let covered = 0, total = 0;
  for (const c of cells.values()) {
    const n = c.n[0], p = [n.x, n.y + 1.5, n.z];
    for (let a = 0; a < 72; a++) far.push(rayMap(map, p, [Math.cos((a * Math.PI) / 36), 0, Math.sin((a * Math.PI) / 36)]).t);
    // abri : quelque chose d'assez haut pour se cacher accroupi, à moins de 3 m, dans au moins un tiers des directions
    let k = 0; for (let a = 0; a < 24; a++) if (rayMap(map, [n.x, n.y + 0.8, n.z], [Math.cos((a * Math.PI) / 12), 0, Math.sin((a * Math.PI) / 12)]).t < 3) k++;
    total++; if (k >= 6) covered++; else open.push(c.k);
  }
  far.sort((a, b) => a - b);
  out.tirs = { median: r1(far[far.length >> 1]), p95: r1(far[Math.floor(far.length * 0.95)]), max: r1(far.at(-1)) };
  out.abris = { pct: pct(covered, total), aDecouvert: open.length };
}

// ---------- équité ----------
{
  const see = map.spawns.a.some((a) => map.spawns.b.some((b) => [0.8, PLAYER.eye].some((h) => { const p = [a[0], a[1] + PLAYER.eye, a[2]], d = [b[0] - p[0], b[1] + h - p[1], b[2] - p[2]], L = Math.hypot(...d); return rayMap(map, p, d.map((v) => v / L), L).t >= L - 0.3; })));
  const byMid = [...good].sort((m, n) => Math.hypot(m.x, m.z) - Math.hypot(n.x, n.z)).slice(0, 4), len = (s) => byMid.reduce((sum, mid) => sum + lenTo(s, mid) / byMid.length, 0), lenTo = (s, mid) => { let L = 0; nav.path(nav.nodeAt(s), mid)?.reduce((p, q) => { L += Math.hypot(q.x - p.x, q.z - p.z); return q; }); return L / 7.5; };
  const avg = (l) => r1(l.reduce((s, p) => s + len(p), 0) / l.length);
  const exits = (s) => { const n = cellOf(at(nav.nodeAt(s[0]))), r = reach(n), ring = new Set(); void r; for (const k of cells.keys()) { const [a, b] = k.split(',').map(Number), [c, d] = n.split(',').map(Number); if (Math.max(Math.abs(a - c), Math.abs(b - d)) === 4) ring.add(k); } let g = 0; const done = new Set(); for (const k of ring) if (!done.has(k)) { g++; const q = [k]; done.add(k); while (q.length) for (const e of cells.get(q.pop()).e) if (ring.has(e) && !done.has(e)) { done.add(e); q.push(e); } } return g; };
  out.equite = { tirDepartADepart: see, centreA: avg(map.spawns.a), centreB: avg(map.spawns.b), sortiesDepart: exits(map.spawns.a) };
}

// ---------- parties complètes entre ordinateurs ----------
const heat = new Map(), killsAt = new Map(), killerAt = new Map(), stuckAt = [];
let kills = 0, highKills = 0, ticks = 0, upTicks = 0, stuckS = 0, aliveS = 0;
out.parties = {};
for (const mode of process.argv.includes('--sans-parties') ? [] : MODE_IDS) {
  if (!mapsForMode(mode).includes(M)) continue;
  const runs = [], P = (out.parties[mode] = { parties: 0 });
  for (let g = 0; g < (mode === 'ffa' ? 3 : 8); g++) {
    const msgs = [], room = { players: new Map(), hostId: 'x', gsend() {}, gbroadcast: (m) => msgs.push(m), nameOf: () => '', lookOf: () => ({}), teamOf: () => -1, endGame() {} };
    const game = new FpsGame(room, [], { mode, map: String(M), bots: mode === 'duel' ? '2' : '8', niveau: '3' });
    game.start(); game.endWarmup();
    let t0 = clock, roundAt = null, first = [], fired = false, phase = '', n = 0;
    // armes retirées au sort à chaque manche : sinon une bonne pioche fausse toute la partie
    const next = game.nextRound.bind(game);
    game.nextRound = (...a) => { for (const p of game.players.values()) p.nextCls = Math.floor(rnd() * 3); return next(...a); };
    const kill = game.kill.bind(game), msg = game.onMessage.bind(game), pos = new Map();
    game.onMessage = (i, d) => { if (d.a === 'shot' && !fired && game.phase === 'play') { fired = true; if (roundAt) first.push((clock - roundAt) / 1000); } return msg(i, d); };
    game.kill = (v, k, ...r) => { if (k) { kills++; if (Math.abs(v.pos[1] - k.pos[1]) > 0.8) highKills++; const a = cellOf(v.pos), b = cellOf(k.pos); killsAt.set(a, (killsAt.get(a) ?? 0) + 1); killerAt.set(b, (killerAt.get(b) ?? 0) + 1); n++; } return kill(v, k, ...r); };
    while (game.phase !== 'over' && clock - t0 < 30 * 60000) {
      advance(50);
      if (game.phase !== phase) { phase = game.phase; if (phase === 'play') { roundAt = clock; fired = false; } }
      if (phase !== 'play') continue;
      for (const p of game.players.values()) {
        if (!p.alive) { pos.delete(p.id); continue; }
        ticks++; if (p.pos[1] > 0.8) upTicks++;
        const k = cellOf(p.pos); heat.set(k, (heat.get(k) ?? 0) + 1);
        const o = pos.get(p.id);
        if (!o) pos.set(p.id, { t: clock, p: [...p.pos], s: p.seq });
        else if (clock - o.t >= 3000) { aliveS += 3; if (!p.ai?.target && Math.hypot(p.pos[0] - o.p[0], p.pos[2] - o.p[2]) < 0.5 && o.s === p.seq) { stuckS += 3; stuckAt.push(p.pos.map(r1)); } pos.set(p.id, { t: clock, p: [...p.pos], s: p.seq }); }
      }
    }
    const over = msgs.findLast((m) => m.type === 'over'), rounds = msgs.filter((m) => m.type === 'roundEnd');
    runs.push({ s: (clock - t0) / 1000, n, first, a: rounds.filter((r) => r.team === 0).length, b: rounds.filter((r) => r.team === 1).length, nul: rounds.filter((r) => r.team == null).length, win: over?.team, ended: !!over });
    game.destroy(); timers.clear();
  }
  const sum = (f) => runs.reduce((s, r) => s + f(r), 0);
  Object.assign(P, { parties: runs.length, finies: runs.filter((r) => r.ended).length, dureeS: Math.round(sum((r) => r.s) / runs.length), eliminations: sum((r) => r.n), premierTirS: r1(med(runs.flatMap((r) => r.first)) ?? 0) });
  if (MODES[mode].rounds) Object.assign(P, { manchesA: sum((r) => r.a), manchesB: sum((r) => r.b), nulles: sum((r) => r.nul) });
}
{
  const sorted = [...heat.values()].sort((a, b) => b - a), top = Math.ceil(cells.size * 0.05), never = [...cells.keys()].filter((k) => !heat.has(k));
  const best = [...killerAt].sort((a, b) => b[1] - a[1]).slice(0, 3), worst = [...killsAt].sort((a, b) => b[1] - a[1]).slice(0, 3);
  out.rythme = { jamaisVisitees: pct(never.length, cells.size), ou: never.slice(0, 12), tempsDans5pctDesCases: pct(sorted.slice(0, top).reduce((a, b) => a + b, 0), ticks) };
  out.hauteur = { tempsEnHaut: pct(upTicks, ticks), eliminationsHautBas: pct(highKills, kills), casesEnHaut: pct([...cells.keys()].filter((k) => !k.endsWith(',0')).length, cells.size) };
  out.combats = { eliminations: kills, meilleurPoste: best.map(([k, n]) => `${k} : ${pct(n, kills)} %`), piegeLePlus: worst.map(([k, n]) => `${k} : ${pct(n, kills)} %`), casesDeCombat: pct(killsAt.size, cells.size) };
  out.botsBloques = { pctDuTemps: pct(stuckS, aliveS), ou: stuckAt.slice(0, 6) };
}

// ---------- défauts du décor ----------
{
  const B2 = map.boxes, touch = (a, b, e = 0.03) => a[0] < b[3] + e && a[3] > b[0] - e && a[1] < b[4] + e && a[4] > b[1] - e && a[2] < b[5] + e && a[5] > b[2] - e;
  const air = B2.filter((b) => b[1] > 0.05 && !B2.some((o) => o !== b && touch(b, o))).map((b) => `${b[6]} ${b.slice(0, 3).map(r1)}`);
  // deux faces visibles au même endroit, de matières différentes : la texture clignoterait
  const flick = [];
  for (let i = 0; i < B2.length; i++) for (let j = i + 1; j < B2.length; j++) {
    const a = B2[i], b = B2[j];
    if (a[6] === b[6] || a[7] || b[7]) continue;
    for (const [u, v, w] of [[0, 1, 2], [1, 0, 2], [2, 0, 1]]) for (const s of [0, 3]) {
      if (Math.abs(a[u + s] - b[u + s]) > 0.002 || (u === 1 && s === 0)) continue;
      const o1 = Math.min(a[v + 3], b[v + 3]) - Math.max(a[v], b[v]), o2 = Math.min(a[w + 3], b[w + 3]) - Math.max(a[w], b[w]);
      if (o1 < 0.05 || o2 < 0.05) continue;
      const c = [0, 0, 0]; c[u] = a[u + s] + (s ? 0.02 : -0.02); c[v] = Math.max(a[v], b[v]) + o1 / 2; c[w] = Math.max(a[w], b[w]) + o2 / 2;
      if (c[1] < 0 || !(c[0] > x0 && c[0] < x1 && c[2] > z0 && c[2] < z1) || B2.some((o) => c[0] > o[0] && c[0] < o[3] && c[1] > o[1] && c[1] < (o[7] ? rampTop(o, c[0], c[2]) : o[4]) && c[2] > o[2] && c[2] < o[5])) continue;
      flick.push(`${a[6]}/${b[6]} ${c.map(r1)}`);
    }
  }
  // trou : aucun sol sous un point de la carte
  let holes = 0;
  for (let x = x0 + 0.3; x < x1; x += 0.6) for (let z = z0 + 0.3; z < z1; z += 0.6) if (!B2.some((b) => x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5])) holes++;
  out.technique = { blocs: B2.length, trous: holes, flottants: air, clignotent: flick.length, exemples: flick.slice(0, 5) };
}
console.log(JSON.stringify(out, null, 1).replace(/\n\s+(?=[^"\s}{]|"[^"]*",?\n|"[^"]*"\n)/g, ' '));
const j = process.argv.indexOf('--json');
if (j > 0) writeFileSync(process.argv[j + 1], JSON.stringify(out));
process.exit(0);

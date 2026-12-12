#!/usr/bin/env node
// Turbo : banc de mesure du PILOTAGE (sans navigateur). Fait rouler le kart du joueur avec des commandes
// scriptées (ligne droite, virage, slalom, dérapage, contre-braquage, herbe, mur, tours complets) et
// mesure : temps de réponse de la direction, accélération, rayons de virage, à-coups (dérivée de la
// vitesse de lacet et de l'accélération latérale), contre-braquage, déterminisme et temps au tour.
//
//   node tools/feel-turbo.mjs                  mesures complètes (≈ 30 s), affichées en tableau
//   node tools/feel-turbo.mjs --json out.json  enregistre aussi les mesures (pour comparer avant / après)
//   node tools/feel-turbo.mjs --preset Glissant  mêmes mesures avec un autre réglage
import { writeFileSync } from 'node:fs';
import { TRACKS, buildTrack, S } from '../public/js/games/course/tracks.js';
import { createCar, stepCar, worldVel, setWorldVel, TUNING } from '../public/js/games/course/drift.js';
import * as DRIFT from '../public/js/games/course/drift.js';
import * as KART from '../public/js/games/course/kart.js';
import { initRide, placeAt, onPad, respawn } from '../public/js/games/course/ride.js';
import { createBot, botStep, pilot, lapStep } from '../public/js/games/course/bot.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));
if (args.preset && DRIFT.applyPreset) DRIFT.applyPreset(args.preset);
// --set clé=valeur,clé=valeur : essayer un réglage sans toucher au code (ex. --set steerFall=14,alignD=9)
if (typeof args.set === 'string') for (const kv of args.set.split(',')) { const [k, v] = kv.split('='); TUNING[k] = Number(v); }
// --quick : sans les tours de circuit (mesures « à plat » seulement, quelques secondes)

const DT = 1 / 60;
const TOP = 430 * S; // m/s (≈ 28,7)
const deg = (r) => (r * 180) / Math.PI;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const maxAbs = (arr) => arr.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
// Turbo lissé (si le jeu en a un) : sinon, comme avant, tout ou rien
const boostK = (st, on, dt) => (KART.kartBoost ? KART.kartBoost(st, on, dt) : (on ? 1 : 0));

// ---------------------------------------------------------------------------------------------
// Physique « à plat » : exactement ce que fait le jeu à chaque pas (aller-retour par la vitesse du monde)
// ---------------------------------------------------------------------------------------------
// régulateur de vitesse (gaz partiels) : la vitesse max reste celle du jeu, le braquage maxi aussi
const cruise = (k, v) => Math.max(0, Math.min(1, (v - Math.hypot(k.vx, k.vy)) * 1.5 + 0.35));
function flatCar(u = 0, a = 0) {
  const c = createCar(a);
  c.u = u;
  return { c, x: 0, y: 0, a, vx: Math.cos(a) * u, vy: Math.sin(a) * u };
}
function flatStep(k, input, env) {
  const c = k.c;
  c.a = k.a;
  setWorldVel(c, k.vx, k.vy);
  stepCar(c, input, DT, env);
  k.a = c.a;
  [k.vx, k.vy] = worldVel(c);
  k.x += k.vx * DT; k.y += k.vy * DT;
}
// Enregistre ce qu'on voit : lacet (cap), dérive, accélération latérale, et leurs dérivées
function recorder() {
  const log = [];
  let p = null;
  return {
    log,
    push(k, extra = {}) {
      const sp = Math.hypot(k.vx, k.vy);
      const r = p ? wrap(k.a - p.a) / DT : 0;
      // accélération latérale : composante de l'accélération perpendiculaire à la vitesse
      let alat = 0;
      if (p && sp > 0.5) {
        const ax = (k.vx - p.vx) / DT, ay = (k.vy - p.vy) / DT;
        alat = (-ax * k.vy + ay * k.vx) / sp;
      }
      const beta = sp > 0.5 ? wrap(Math.atan2(k.vy, k.vx) - k.a) : 0;
      const e = { t: log.length * DT, a: k.a, r, alat, beta, sp, u: k.c?.u ?? sp, state: k.c?.state, ...extra };
      if (p) { e.dr = (r - p.r) / DT; e.jl = (alat - p.alat) / DT; e.da = wrap(k.a - p.a); e.db = wrap(beta - p.beta) / DT; } else { e.dr = 0; e.jl = 0; e.da = 0; e.db = 0; }
      log.push(e);
      p = e;
      p.vx = k.vx; p.vy = k.vy;
    },
  };
}
const jerkStats = (log, from = 0, to = Infinity) => {
  const w = log.filter((e) => e.t >= from && e.t <= to).slice(2);
  return {
    yawAccMax: maxAbs(w.map((e) => e.dr)), // rad/s² : à-coup de lacet
    yawAccP99: pct(w.map((e) => Math.abs(e.dr)), 0.99),
    latJerkMax: maxAbs(w.map((e) => e.jl)), // m/s³ : à-coup latéral
    latJerkP99: pct(w.map((e) => Math.abs(e.jl)), 0.99),
    headStepMax: deg(maxAbs(w.map((e) => e.da))), // ° par pas
    betaRateMax: deg(maxAbs(w.map((e) => e.db))), // °/s
  };
};

// ---------------------------------------------------------------------------------------------
// 1. Accélération (0 -> 50 % et 90 % de la vitesse max)
// ---------------------------------------------------------------------------------------------
function accel() {
  const k = flatCar(0);
  const rec = recorder();
  let st = {};
  for (let i = 0; i < 6 * 60; i++) { boostK(st, false, DT); flatStep(k, { throttle: 1 }, { top: TOP }); rec.push(k); }
  const t50 = rec.log.find((e) => e.sp >= TOP * 0.5)?.t ?? NaN;
  const t90 = rec.log.find((e) => e.sp >= TOP * 0.9)?.t ?? NaN;
  // à-coup longitudinal au démarrage (m/s³) : variation de l'accélération sur un pas
  const acc = rec.log.map((e, i) => (i ? (e.sp - rec.log[i - 1].sp) / DT : 0));
  const jerk = acc.map((a, i) => (i > 1 ? Math.abs(a - acc[i - 1]) / DT : 0));
  return { t50, t90, accStart: acc[2], longJerkMax: Math.max(...jerk.slice(1, 30)) };
}

// ---------------------------------------------------------------------------------------------
// 2. Réponse de la direction (clavier : 0 -> 100 % d'un coup) à 3 vitesses
// ---------------------------------------------------------------------------------------------
function steerResponse(v) {
  const k = flatCar(v);
  const rec = recorder();
  for (let i = 0; i < 30; i++) { flatStep(k, { throttle: cruise(k, v) }, { top: TOP }); rec.push(k); }
  const t0 = rec.log.length * DT;
  for (let i = 0; i < 150; i++) { flatStep(k, { throttle: cruise(k, v), steer: 1 }, { top: TOP }); rec.push(k); }
  const w = rec.log.filter((e) => e.t > t0);
  const rss = w.filter((e) => e.t > t0 + 1.6).reduce((s, e) => s + e.r, 0) / w.filter((e) => e.t > t0 + 1.6).length;
  const t10 = (w.find((e) => e.r >= 0.1 * rss)?.t ?? NaN) - t0;
  const t90 = (w.find((e) => e.r >= 0.9 * rss)?.t ?? NaN) - t0;
  const rmax = Math.max(...w.map((e) => e.r));
  const sp = w[w.length - 1].sp;
  // relâcher : retour au centre
  for (let i = 0; i < 60; i++) { flatStep(k, { throttle: cruise(k, v) }, { top: TOP }); rec.push(k); }
  const t1 = t0 + 150 * DT;
  const back = (rec.log.find((e) => e.t > t1 && Math.abs(e.r) <= 0.1 * Math.abs(rss))?.t ?? NaN) - t1;
  return { v, speed: sp, yawSS: rss, t10: t10 * 1000, t90: t90 * 1000, over: Math.max(0, (rmax - rss) / rss) * 100, radius: sp / Math.max(1e-6, rss), release90: back * 1000, ...jerkStats(rec.log, t0 - 0.05, t0 + 0.6) };
}

// ---------------------------------------------------------------------------------------------
// 3. Slalom (gauche / droite toutes les 0,6 s) et dérapages
// ---------------------------------------------------------------------------------------------
function slalom() {
  const k = flatCar(22);
  const rec = recorder();
  for (let i = 0; i < 6 * 60; i++) {
    const s = i < 30 ? 0 : Math.floor((i - 30) / 36) % 2 ? -1 : 1;
    flatStep(k, { throttle: cruise(k, 22), steer: s }, { top: TOP });
    rec.push(k);
  }
  return jerkStats(rec.log, 0.4, 6);
}
function driftRun(script, v = 24) {
  const k = flatCar(v);
  const rec = recorder();
  const marks = {};
  let i = 0;
  for (const [sec, input, tag] of script) {
    if (tag) marks[tag] = i * DT;
    for (let n = Math.round(sec * 60); n > 0; n--, i++) { flatStep(k, input, { top: TOP }); rec.push(k, { ev: [...k.c.events] }); }
  }
  return { log: rec.log, marks, k };
}
function drift() {
  const { log, marks } = driftRun([
    [0.6, { throttle: 1 }],
    [2.5, { throttle: 1, steer: 1, handbrake: true }, 'in'],
    [2, { throttle: 1 }, 'out'],
  ]);
  const inS = jerkStats(log, marks.in - 0.02, marks.in + 0.4);
  const outS = jerkStats(log, marks.out - 0.02, marks.out + 0.5);
  const hold = log.filter((e) => e.t > marks.in + 0.6 && e.t < marks.out);
  const ang = hold.map((e) => Math.abs(deg(e.beta)));
  const settle = (log.find((e) => e.t > marks.out && Math.abs(deg(e.beta)) < 2 && e.state === 'grip')?.t ?? NaN) - marks.out;
  // temps pour atteindre 90 % de l'angle tenu
  const tgt = ang.reduce((s, a) => s + a, 0) / ang.length;
  const t90 = (log.find((e) => e.t > marks.in && Math.abs(deg(e.beta)) >= tgt * 0.9)?.t ?? NaN) - marks.in;
  // entrée : temps pour atteindre 25° (bas de la plage stable) ; sortie : temps pour perdre 90 % de l'angle
  const t25 = (log.find((e) => e.t > marks.in && Math.abs(deg(e.beta)) >= 25)?.t ?? NaN) - marks.in;
  const out90 = (log.find((e) => e.t > marks.out && Math.abs(deg(e.beta)) <= tgt * 0.1)?.t ?? NaN) - marks.out;
  const spIn = log.find((e) => e.t >= marks.in)?.sp, spOut = log.find((e) => e.t >= marks.out)?.sp;
  return { enter: inS, exit: outS, angleMin: Math.min(...ang), angleMax: Math.max(...ang), angleMean: tgt, angle90: t90 * 1000, angle25: t25 * 1000, out90: out90 * 1000, settle: settle * 1000, speedKept: spOut / spIn };
}
// Dérapage verrouillé puis braquage vers l'extérieur : le kart doit se redresser sans osciller
function driftOutward() {
  const { log, marks } = driftRun([
    [0.6, { throttle: 1 }],
    [1.2, { throttle: 1, steer: 1, handbrake: true }, 'in'],
    [2, { throttle: 1, steer: -1, handbrake: true }, 'cs'],
  ]);
  const w = log.filter((e) => e.t > marks.cs + 0.8);
  const ang = w.map((e) => deg(e.beta));
  // oscillation : changements de signe de la vitesse de lacet relative (serpentage)
  let flips = 0;
  for (let i = 1; i < w.length; i++) if (Math.sign(w[i].db) !== Math.sign(w[i - 1].db) && Math.abs(w[i].db) > 3) flips++;
  return { angleEnd: Math.abs(ang[ang.length - 1]), wobble: Math.max(...ang) - Math.min(...ang), flips, ...jerkStats(log, marks.cs - 0.02, marks.cs + 0.6) };
}

// ---------------------------------------------------------------------------------------------
// 4. Contre-braquage : glisse de 35° (hors dérapage voulu), on braque vers la glisse
// ---------------------------------------------------------------------------------------------
function counterSteer(v, mode = 'counter') {
  const b0 = (35 * Math.PI) / 180;
  const k = flatCar(0);
  k.vx = Math.cos(b0) * v; k.vy = Math.sin(b0) * v; // le kart pointe à 0, la vitesse à +35°
  k.c.u = k.vx; k.c.v = k.vy;
  const rec = recorder();
  let spun = false;
  for (let i = 0; i < 120; i++) {
    const beta = Math.atan2(k.vy, k.vx) - k.a;
    const steer = mode === 'counter' ? Math.sign(wrap(beta)) * (Math.abs(wrap(beta)) > 0.03 ? 1 : 0) : 0;
    flatStep(k, { throttle: cruise(k, v), steer }, { top: TOP });
    rec.push(k);
    if (k.c.events.includes('spin')) spun = true;
  }
  const log = rec.log;
  const tRec = log.find((e) => Math.abs(deg(e.beta)) < 8)?.t ?? NaN;
  const overshoot = Math.max(0, ...log.map((e) => -deg(e.beta))); // de l'autre côté
  let osc = 0;
  for (let i = 1; i < log.length; i++) if (Math.sign(log[i].beta) !== Math.sign(log[i - 1].beta) && Math.abs(deg(log[i].beta)) > 1) osc++;
  return { v, mode, tRec: tRec * 1000, overshoot, osc, spun, ...jerkStats(log, 0, 2) };
}

// ---------------------------------------------------------------------------------------------
// 5. Passage sur l'herbe en virage (adhérence et vitesse max changent d'un coup)
// ---------------------------------------------------------------------------------------------
function grass() {
  const k = flatCar(24);
  const rec = recorder();
  for (let i = 0; i < 180; i++) {
    const off = i >= 60 && i < 120;
    const env = KART.kartSurface ? KART.kartSurface(k, off ? 0.8 : 1, (off ? 280 : 430) * S, DT) : { top: (off ? 280 : 430) * S, grip: off ? 0.8 : 1 };
    flatStep(k, { throttle: cruise(k, 24), steer: 0.5 }, env);
    rec.push(k);
  }
  return jerkStats(rec.log, 0.9, 2.2);
}

// ---------------------------------------------------------------------------------------------
// 6. Mini-turbo : poussée et fin du turbo
// ---------------------------------------------------------------------------------------------
function miniTurbo() {
  const k = flatCar(TOP);
  const st = {};
  const log = [];
  for (let i = 0; i < 240; i++) {
    const on = i >= 30 && i < 30 + 87; // 1,45 s (palier 3)
    const b = boostK(st, on, DT);
    const top = TOP * (1 + 0.25 * b);
    const before = Math.hypot(k.vx, k.vy);
    flatStep(k, { throttle: 1 }, { top, accelMul: 1 + b });
    log.push((Math.hypot(k.vx, k.vy) - before) / DT);
  }
  const jerk = log.map((a, i) => (i ? Math.abs(a - log[i - 1]) / DT : 0));
  return { jerkStart: Math.max(...jerk.slice(28, 50)), jerkEnd: Math.max(...jerk.slice(110, 160)), brakeEnd: -Math.min(...log.slice(110, 200)) };
}

// ---------------------------------------------------------------------------------------------
// 7. Déterminisme : mêmes appuis de touches (horodatés), 10 fois, et à 30 / 60 / 144 images/s
// ---------------------------------------------------------------------------------------------
function keyTimeline() {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const ev = [{ t: 0, k: 'up', d: true }];
  let t = 300;
  while (t < 7000) {
    const key = rnd() < 0.5 ? 'left' : 'right';
    const len = 40 + rnd() * 260;
    ev.push({ t, k: key, d: true }, { t: t + len, k: key, d: false });
    if (rnd() < 0.25) ev.push({ t: t + 10, k: 'drift', d: true }, { t: t + len + 400, k: 'drift', d: false });
    t += len + 120 + rnd() * 500;
  }
  return ev.sort((a, b) => a.t - b.t);
}
function runTimeline(fps, jitterSeed = 0) {
  const ev = keyTimeline();
  const k = flatCar(0);
  const keys = {};
  let seed = jitterSeed || 1;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const inputOf = (ks) => ({ throttle: ks.up ? 1 : 0, steer: (ks.right ? 1 : 0) - (ks.left ? 1 : 0), handbrake: !!ks.drift });
  if (KART.createInputLoop) {
    // boucle du jeu : touches horodatées, chaque pas lit l'état des touches à SON heure
    const loop = KART.createInputLoop(DT, 6, 0);
    let ts = 0, e = 0, nSteps = 0;
    while (ts < 7600) {
      ts += 1000 / fps + (jitterSeed ? (rnd() - 0.5) * 4 : 0);
      while (e < ev.length && ev[e].t <= ts) { loop.key(ev[e].k, ev[e].d, ev[e].t); e++; }
      // on compare au même instant de la course (450 pas = 7,5 s), quelle que soit l'heure de la dernière image
      loop.frame(ts, (ks) => { if (nSteps++ < 450) flatStep(k, inputOf(ks), { top: TOP }); });
    }
  } else {
    // ancienne boucle : les touches sont lues au moment de l'image
    let ts = 0, acc = 0, e = 0;
    while (ts < 7600) {
      const dt = 1000 / fps + (jitterSeed ? (rnd() - 0.5) * 4 : 0);
      ts += dt;
      while (e < ev.length && ev[e].t <= ts) { keys[ev[e].k] = ev[e].d; e++; }
      acc += dt / 1000;
      let n = 0;
      while (acc >= DT && n < 6) { flatStep(k, inputOf(keys), { top: TOP }); acc -= DT; n++; }
    }
  }
  return { x: k.x, y: k.y, a: k.a };
}
function determinism() {
  const runs = Array.from({ length: 10 }, () => runTimeline(60));
  const same = runs.every((r) => r.x === runs[0].x && r.y === runs[0].y && r.a === runs[0].a);
  const fps = [30, 60, 144].map((f) => ({ f, ...runTimeline(f) }));
  const ref = fps[1];
  const spread = Math.max(...fps.map((r) => Math.hypot(r.x - ref.x, r.y - ref.y)));
  const jit = [1, 2, 3].map((s) => runTimeline(60, s));
  const jitSpread = Math.max(...jit.map((r) => Math.hypot(r.x - ref.x, r.y - ref.y)));
  return { same10: same, fpsSpread: spread, jitterSpread: jitSpread, headSpread: deg(Math.max(...fps.map((r) => Math.abs(wrap(r.a - ref.a))))) };
}

// ---------------------------------------------------------------------------------------------
// 8. Sur les vrais circuits : un pilote « clavier » (appuis plus ou moins fréquents, dérapages dans les
//    virages marqués) fait 2 tours avec la physique du joueur ; l'ordinateur fait 2 tours avec la sienne.
// ---------------------------------------------------------------------------------------------
function humanLaps(ti, laps = 3) {
  const track = buildTrack(TRACKS[ti]);
  const me = createBot(track, 0, { skill: 1, rnd: (() => { let s = 99 + ti; return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648); })() });
  Object.assign(me, { boostT: 0, lastU: 0, lap: -1, cp1: false, cp2: false });
  const ap = { ...me, keys: { up: false, down: false, steer: 0 } };
  const drv = { pwm: 0, drifting: false, driftT: 0, dir: 0 };
  const st = {};
  const vis = { pitch: 0, roll: 0, pv: 0, rv: 0 };
  const rec = recorder();
  const lapT = [];
  let t = 0, lapStart = 0, walls = 0, wallFlips = 0, wasWall = false, falls = 0, aidOn = 0, aidFlips = 0, wasAid = false;
  const visStep = [], visJerk = [];
  let pvPrev = 0, rvPrev = 0;
  while (me.lap < laps && t < 300) {
    // pilote : même logique que le mode diagnostic du jeu
    const sp = Math.hypot(me.vx, me.vy);
    Object.assign(ap, { x: me.x, y: me.y, vx: me.vx, vy: me.vy, idx: me.idx, sc: me.sc, scIdx: me.scIdx, gauge: 0, wobT: 0, useSc: false });
    ap.a = drv.drifting && sp > 50 ? Math.atan2(me.vy, me.vx) : me.a;
    pilot(ap, track, { crateLanes: [], time: t }, DT);
    const kk = Math.max(4, Math.round(260 / (track.length / track.N)));
    const [ax, ay] = track.tangents[me.idx], [bx, by] = track.tangents[(me.idx + kk) % track.N];
    const curve = wrap(Math.atan2(by, bx) - Math.atan2(ay, ax));
    if (!drv.drifting) { if (!me.air && me.onRoad && sp > 260 && Math.abs(curve) > 0.55 && !me.sc) { drv.drifting = true; drv.dir = Math.sign(curve); drv.driftT = 0; } }
    else { drv.driftT += DT; if ((me.phys.tier >= 2 && Math.abs(curve) < 0.3) || Math.abs(curve) < 0.12 || drv.driftT > 3.2 || !me.onRoad || sp < 140 || me.air) drv.drifting = false; }
    let steer = ap.keys.steer;
    if (drv.drifting && drv.driftT < 0.12) steer = drv.dir;
    drv.pwm += Math.min(1, Math.abs(steer) * 1.3);
    let key = 0;
    if (drv.pwm >= 1) { drv.pwm -= 1; key = steer > 0 ? 1 : -1; }
    const up = ap.keys.up || drv.drifting, down = ap.keys.down && !drv.drifting && sp > 200;
    // physique du joueur (comme course.js)
    KART.kartPre(me, { reverse: down });
    const loc = KART.kartProbe(me, track);
    if (onPad(me, track)) me.boostT = Math.max(me.boostT, 0.9);
    const boosting = me.boostT > 0;
    me.boostT = Math.max(0, me.boostT - DT);
    const b = boostK(st, boosting, DT);
    const top = 430 * (1 + 0.25 * b);
    const max = KART.kartMax(me, top, boosting);
    const prev = me.idx;
    const out = KART.kartDrive(me, track, { throttle: up ? 1 : 0, brake: down ? 1 : 0, steer: key, drift: drv.drifting, racing: true }, DT, { max, boosting, boost: b, spinning: false, finished: false, loc });
    if (out.boostOut) me.boostT = Math.max(me.boostT, out.boostOut);
    const wall = out.ride.some(([e]) => e === 'wall');
    if (wall) walls++;
    if (wall !== wasWall) wallFlips++;
    wasWall = wall;
    const aid = !!out.aid;
    if (aid) aidOn++;
    if (aid !== wasAid) aidFlips++;
    wasAid = aid;
    if (out.ride.some(([e]) => e === 'fall')) { falls++; respawn(me, track); }
    if (lapStep(me, prev, me.idx, track.N) === 1) { if (me.lap > 0) lapT.push(t - lapStart); lapStart = t; }
    t += DT;
    // ce que l'on voit : tangage / roulis de la caisse (comme l'affichage du jeu)
    if (KART.kartVisual) KART.kartVisual(me, vis, DT);
    else {
      const hs = Math.max(4, Math.hypot(me.vx, me.vy) * S);
      const pitchT = Math.max(-0.45, Math.min(0.45, Math.atan2(me.vz, hs) * (me.air ? 0.6 : 1)));
      vis.pitch += (pitchT - vis.pitch) * Math.min(1, DT * (me.air ? 3 : 10));
      vis.roll += (Math.atan(me.air ? 0 : me.bank) - vis.roll) * Math.min(1, DT * 8);
    }
    const pv = (vis.pitch - (vis.pp ?? vis.pitch)) / DT, rv = (vis.roll - (vis.rp ?? vis.roll)) / DT;
    vis.pp = vis.pitch; vis.rp = vis.roll;
    visStep.push(Math.abs(pv), Math.abs(rv));
    visJerk.push(Math.abs(pv - pvPrev) / DT, Math.abs(rv - rvPrev) / DT);
    pvPrev = pv; rvPrev = rv;
    rec.push({ a: me.a, vx: me.vx * S, vy: me.vy * S, c: me.phys }, { air: me.air, wall });
  }
  // à-coups hors chocs (murs, atterrissages : exclus)
  const calm = rec.log.filter((e, i) => i > 2 && !e.air && !e.wall && !rec.log[i - 1].wall && !rec.log[i - 1].air && !rec.log[i - 2].air);
  return {
    track: TRACKS[ti].name, laps: lapT, lap: lapT.reduce((s, v) => s + v, 0) / Math.max(1, lapT.length),
    yawAccP99: pct(calm.map((e) => Math.abs(e.dr)), 0.99), yawAccMax: maxAbs(calm.map((e) => e.dr)),
    latJerkP99: pct(calm.map((e) => Math.abs(e.jl)), 0.99), latJerkMax: maxAbs(calm.map((e) => e.jl)),
    headStepMax: deg(maxAbs(calm.map((e) => e.da))),
    wallSteps: walls, wallFlips, aidSteps: aidOn, aidFlips, falls,
    visRateMax: deg(Math.max(...visStep)), visJerkP99: deg(pct(visJerk, 0.99)), visJerkMax: deg(Math.max(...visJerk)),
  };
}
function botLaps(ti, laps = 3) {
  const track = buildTrack(TRACKS[ti]);
  let s = 5 + ti;
  const b = createBot(track, 0, { skill: 0.98, rnd: () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648) });
  b.useSc = false;
  const lapT = [];
  let t = 0, lapStart = 0;
  while (b.lap < laps && t < 300) {
    const prevLap = b.lap;
    botStep(b, track, DT, { racing: true, time: t, others: [b] });
    b.useSc = false;
    t += DT;
    if (b.lap > prevLap) { if (b.lap > 0) lapT.push(t - lapStart); lapStart = t; }
  }
  return lapT.reduce((a, v) => a + v, 0) / Math.max(1, lapT.length);
}

// ---------------------------------------------------------------------------------------------
// 9. Mur : on longe un mur en le frottant (le cap ne doit pas trembler)
// ---------------------------------------------------------------------------------------------
// Choc au mur selon l'angle (audit #16) : 25 m/s, gaz à fond, droit vers le bord de la Ville néon ;
// vitesse la plus basse après le contact et 0,3 s après, en % de la vitesse juste avant.
function wallAngles() {
  const track = buildTrack(TRACKS[5]);
  return [15, 30, 45, 60].map((deg) => {
    const me = initRide({ x: 0, y: 0, a: 0, vx: 0, vy: 0, idx: 0 });
    placeAt(me, track, 8, 0);
    Object.assign(me, { cp: 0, lastU: 0, lap: -1 });
    me.a += (deg * Math.PI) / 180; me.phys.a = me.a;
    me.vx = (Math.cos(me.a) * 25) / S; me.vy = (Math.sin(me.a) * 25) / S;
    me.phys.u = 25; me.phys.v = 0;
    let hit = -1, before = 0, after = 0, min = Infinity;
    for (let i = 0; i < 240; i++) {
      const sp0 = Math.hypot(me.vx, me.vy) * S;
      KART.kartPre(me, { reverse: false });
      const loc = KART.kartProbe(me, track);
      const out = KART.kartDrive(me, track, { throttle: 1, brake: 0, steer: 0, drift: false, racing: true }, DT, { max: 430, boosting: false, boost: 0, spinning: false, finished: false, loc });
      const sp = Math.hypot(me.vx, me.vy) * S;
      if (hit < 0 && out.ride.some(([e]) => e === 'wall')) { hit = i; before = sp0; }
      if (hit >= 0) { min = Math.min(min, sp); if (i === hit + 18) after = sp; }
    }
    return { deg, min: before ? min / before : NaN, after: before ? after / before : NaN };
  });
}

function wallScrape() {
  const track = buildTrack(TRACKS[5]);
  const me = initRide({ x: 0, y: 0, a: 0, vx: 0, vy: 0, idx: 0 });
  placeAt(me, track, 8, 0);
  me.cp = 0;
  me.a += 0.5; // vers le bord gauche de la piste
  me.phys.a = me.a;
  me.vx = Math.cos(me.a) * 350; me.vy = Math.sin(me.a) * 350;
  Object.assign(me, { lastU: 0, lap: -1 });
  const rec = recorder();
  let flips = 0, prevR = 0, walls = 0;
  for (let i = 0; i < 180; i++) {
    KART.kartPre(me, { reverse: false });
    const loc = KART.kartProbe(me, track);
    const out = KART.kartDrive(me, track, { throttle: 1, brake: 0, steer: 0, drift: false, racing: true }, DT, { max: 430, boosting: false, boost: 0, spinning: false, finished: false, loc });
    if (out.ride.some(([e]) => e === 'wall')) walls++;
    rec.push({ a: me.a, vx: me.vx * S, vy: me.vy * S, c: me.phys });
    const r = rec.log[rec.log.length - 1].r;
    if (i > 2 && Math.sign(r) !== Math.sign(prevR) && Math.abs(r) > 0.05) flips++;
    prevR = r;
  }
  const last = rec.log[rec.log.length - 1];
  return { walls, yawFlips: flips, speedKept: last.sp / (350 * S), ...jerkStats(rec.log, 0.05, 3) };
}

// ---------------------------------------------------------------------------------------------
// 10. Choc entre karts : par l'arrière (on rattrape plus lent) et sur le côté (on se frotte)
//     L'autre kart roule tout droit à vitesse constante. On mesure la vitesse perdue, le cap, le lacet.
// ---------------------------------------------------------------------------------------------
function bump(kind, steerSign = 1) {
  // même course avec et sans l'autre kart : on compare (vitesse, cap) pour isoler l'effet du choc
  const run = (withOther) => {
    const track = buildTrack(TRACKS[5]);
    const me = initRide({ x: 0, y: 0, a: 0, vx: 0, vy: 0, idx: 0 });
    placeAt(me, track, 8, 0);
    me.cp = 0;
    me.phys.a = me.a;
    const v0 = kind === 'rear' ? 400 : 350;
    me.vx = Math.cos(me.a) * v0; me.vy = Math.sin(me.a) * v0;
    Object.assign(me, { lastU: v0 * S, lap: -1 });
    const fx = Math.cos(me.a), fy = Math.sin(me.a), lx = -fy, ly = fx;
    const ov = kind === 'rear' ? 320 : 350;
    const o = kind === 'rear'
      ? { x: me.x + fx * 60, y: me.y + fy * 60, z: me.z, vx: fx * ov, vy: fy * ov }
      : { x: me.x + lx * 40 * steerSign + fx * 4, y: me.y + ly * 40 * steerSign + fy * 4, z: me.z, vx: fx * ov, vy: fy * ov };
    if (!withOther) o.z = 99;
    const rec = recorder();
    let contactAt = -1, bumps = 0;
    for (let i = 0; i < 120; i++) {
      const steer = kind === 'side' && i < 12 ? steerSign : 0;
      KART.kartPre(me, { reverse: false });
      const loc = KART.kartProbe(me, track);
      KART.kartDrive(me, track, { throttle: 1, brake: 0, steer, drift: false, racing: true }, DT, { max: 430, boosting: false, boost: 0, spinning: false, finished: false, loc });
      // l'autre kart se pousse lui aussi (comme dans le jeu), puis reprend sa ligne et sa vitesse
      const k = Math.min(1, 3 * DT);
      o.vx += (fx * ov - o.vx) * k; o.vy += (fy * ov - o.vy) * k;
      o.x += o.vx * DT; o.y += o.vy * DT;
      const mine = { x: me.x, y: me.y, z: me.z, vx: me.vx, vy: me.vy };
      if (KART.kartPush(me, [o], DT)) { bumps++; if (contactAt < 0) contactAt = i; }
      if (withOther) KART.kartPush(o, [mine], DT);
      rec.push({ a: me.a, vx: me.vx * S, vy: me.vy * S, c: me.phys });
    }
    return { log: rec.log, contactAt, bumps };
  };
  const A = run(true), B = run(false);
  if (A.contactAt < 0) return null;
  const c = A.contactAt, w = Math.min(A.log.length - 1, c + 18); // 0,3 s après le contact
  let head = 0, rDiff = 0;
  for (let i = c; i < A.log.length; i++) { head = Math.max(head, Math.abs(deg(wrap(A.log[i].a - B.log[i].a)))); rDiff = Math.max(rDiff, Math.abs(A.log[i].r - B.log[i].r)); }
  return { contact: true, bumps: A.bumps, speedLost: B.log[w].sp - A.log[w].sp, headMax: head, yawRateMax: rDiff, ...jerkStats(A.log, c * DT, c * DT + 1) };
}

// ---------------------------------------------------------------------------------------------
const R = {};
const t0 = Date.now();
R.accel = accel();
R.steer = [8, 16, 24].map(steerResponse);
R.slalom = slalom();
R.drift = drift();
R.driftOut = driftOutward();
R.counter = [12, 20, 27].map((v) => counterSteer(v, 'counter'));
R.handsOff = [12, 20, 27].map((v) => counterSteer(v, 'off'));
R.grass = grass();
R.turbo = miniTurbo();
R.det = determinism();
R.wall = wallScrape();
R.wallAngles = wallAngles();
R.bumpRear = bump('rear');
R.bumpSide = bump('side', 1) || bump('side', -1);
R.tracks = args.quick ? [] : TRACKS.map((_, i) => ({ ...humanLaps(i), bot: botLaps(i) }));

const f = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '—');
console.log(`\nTurbo — banc de pilotage${args.preset ? ` (réglage ${args.preset})` : ''} (${((Date.now() - t0) / 1000).toFixed(1)} s)\n`);
console.log(`Accélération : 0→50 % en ${f(R.accel.t50, 2)} s, 0→90 % en ${f(R.accel.t90, 2)} s (départ ${f(R.accel.accStart, 1)} m/s², à-coup ${f(R.accel.longJerkMax)} m/s³)`);
for (const s of R.steer) console.log(`Direction à ${s.v} m/s : 10 % en ${f(s.t10)} ms, 90 % en ${f(s.t90)} ms, dépassement ${f(s.over, 1)} %, rayon ${f(s.radius, 1)} m, retour ${f(s.release90)} ms | à-coup lacet ${f(s.yawAccMax)} rad/s², latéral ${f(s.latJerkMax)} m/s³, ${f(s.headStepMax, 2)}°/pas`);
console.log(`Slalom : à-coup lacet max ${f(R.slalom.yawAccMax)} rad/s² (p99 ${f(R.slalom.yawAccP99)}), latéral max ${f(R.slalom.latJerkMax)} m/s³ (p99 ${f(R.slalom.latJerkP99)})`);
const d = R.drift;
console.log(`Dérapage : angle ${f(d.angleMin)}–${f(d.angleMax)}° (moy. ${f(d.angleMean)}°), 25° en ${f(d.angle25)} ms, 90 % de l'angle en ${f(d.angle90)} ms, vitesse gardée ${f(d.speedKept * 100)} %, sortie 90 % en ${f(d.out90)} ms, redressé (< 2°) en ${f(d.settle)} ms`);
console.log(`  entrée : ${f(d.enter.headStepMax, 2)}°/pas, lacet ${f(d.enter.yawAccMax)} rad/s², latéral ${f(d.enter.latJerkMax)} m/s³ | sortie : ${f(d.exit.headStepMax, 2)}°/pas, lacet ${f(d.exit.yawAccMax)} rad/s², latéral ${f(d.exit.latJerkMax)} m/s³`);
console.log(`Dérapage + braquage extérieur : angle final ${f(R.driftOut.angleEnd, 1)}°, oscillation ${f(R.driftOut.wobble, 1)}°, inversions ${R.driftOut.flips}, à-coup lacet ${f(R.driftOut.yawAccMax)} rad/s²`);
for (const c of R.counter) console.log(`Contre-braquage ${c.v} m/s (glisse 35°) : < 8° en ${f(c.tRec)} ms, dépassement ${f(c.overshoot, 1)}°, oscillations ${c.osc}, tête-à-queue ${c.spun ? 'OUI' : 'non'}, à-coup lacet ${f(c.yawAccMax)} rad/s²`);
for (const c of R.handsOff) console.log(`  sans braquer ${c.v} m/s : < 8° en ${f(c.tRec)} ms, dépassement ${f(c.overshoot, 1)}°, oscillations ${c.osc}, tête-à-queue ${c.spun ? 'OUI' : 'non'}`);
console.log(`Herbe (entrée/sortie en virage) : à-coup lacet ${f(R.grass.yawAccMax)} rad/s², latéral ${f(R.grass.latJerkMax)} m/s³`);
console.log(`Mini-turbo : à-coup au début ${f(R.turbo.jerkStart)} m/s³, à la fin ${f(R.turbo.jerkEnd)} m/s³, freinage à la fin ${f(R.turbo.brakeEnd, 1)} m/s²`);
console.log(`Déterminisme : 10 fois identique ${R.det.same10 ? 'oui' : 'NON'} ; écart 30/60/144 images/s ${f(R.det.fpsSpread, 2)} m (${f(R.det.headSpread, 1)}°) ; images irrégulières ${f(R.det.jitterSpread, 2)} m`);
console.log(`Choc au mur (25 m/s, Ville néon) : ${R.wallAngles.map((w) => `${w.deg}° → mini ${f(w.min * 100)} %, 0,3 s après ${f(w.after * 100)} %`).join(' · ')}`);
console.log(`Mur frotté : ${R.wall.walls} pas au contact, inversions du lacet ${R.wall.yawFlips}, à-coup lacet ${f(R.wall.yawAccMax)} rad/s², ${f(R.wall.headStepMax, 2)}°/pas, vitesse gardée ${f(R.wall.speedKept * 100)} %`);
const bl = (b) => (b ? `vitesse perdue ${f(b.speedLost, 1)} m/s, cap dévié ${f(b.headMax, 1)}°, lacet en plus ${f(b.yawRateMax, 2)} rad/s, à-coup lacet ${f(b.yawAccMax)} rad/s², ${b.bumps} pas au contact` : 'pas de contact');
console.log(`Choc par l'arrière (27 → 21 m/s, effet du choc 0,3 s après) : ${bl(R.bumpRear)}`);
console.log(`Choc sur le côté (23 m/s, coup de volant vers l'autre) : ${bl(R.bumpSide)}`);
console.log('\nCircuits (pilote clavier, 3 tours ; temps moyen des 2 derniers) :');
for (const t of R.tracks) console.log(`  ${t.track.padEnd(28)} tour ${f(t.lap, 2)} s (ordi ${f(t.bot, 2)} s) | lacet p99 ${f(t.yawAccP99)} max ${f(t.yawAccMax)} rad/s² | latéral p99 ${f(t.latJerkP99)} max ${f(t.latJerkMax)} m/s³ | ${f(t.headStepMax, 2)}°/pas | mur ${t.wallSteps} pas (${t.wallFlips} bascules) | aide ${t.aidSteps} (${t.aidFlips} bascules) | caisse : vitesse ${f(t.visRateMax)}°/s, à-coup p99 ${f(t.visJerkP99)} max ${f(t.visJerkMax)}°/s² | chutes ${t.falls}`);
if (args.json) writeFileSync(args.json, JSON.stringify(R, null, 1));

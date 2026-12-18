// Turbo : pilotes de l'ordinateur. Calculés par le serveur avec exactement la même physique que les
// joueurs (course/drift.js + course/ride.js), sans DOM. Le pilote vise un point devant lui sur sa
// « file » (décalage latéral qui change de temps en temps), évite les caisses, freine avant les
// virages serrés et prend parfois le raccourci.
import { S, nearest } from './tracks.js';
import { initRide, placeAt, probe, rideStep, respawn, onPad, CAR_R } from './ride.js';
import { stepCar, worldVel, setWorldVel, TUNING } from './drift.js';
import { critterAt, CRATE_R, CRITTER_R } from './hazards.js';
import { kartBoost, kartSurface, kartPush, spinStep } from './kart.js';
import { BOOST, driftFeed } from './boost.js';

export const MAX_SPEED = 430; // mêmes valeurs que dans le jeu (course.js)
export const GRASS_SPEED = 280;
export const PAD_TURBO = 0.9;
// Noms des pilotes de l'ordinateur (inventés)
export const BOT_NAMES = ['Turbine', 'Biscotte', 'Zigzag', 'Pistache', 'Clafoutis', 'Sardine', 'Moustique', 'Praline'];

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Place sur la grille de départ (même formule pour les joueurs et l'ordinateur) : 2 karts par rang.
export function gridSlot(track, slot) {
  const row = Math.floor(slot / 2);
  const side = slot % 2 === 0 ? 1 : -1;
  return { i: (track.N - 3 - row * 3 + track.N) % track.N, lat: side * track.W * 0.45 };
}

// Tours et points de passage (le même calcul pour le jeu, le serveur et l'ordinateur).
// s = { lap, cp1, cp2 } ; renvoie 1 si un tour vient d'être bouclé, -1 si la ligne est repassée à l'envers.
export function lapStep(s, prev, idx, N) {
  if (idx > N / 3 && idx < N / 2) s.cp1 = true;
  if (idx > (2 * N) / 3 && s.cp1) s.cp2 = true;
  if (prev > N * 0.85 && idx < N * 0.15) {
    if (s.lap === -1 || (s.cp1 && s.cp2)) { s.lap += 1; s.cp1 = s.cp2 = false; return 1; }
  } else if (prev < N * 0.15 && idx > N * 0.85) {
    if (s.lap > -1) { s.lap -= 1; s.cp1 = s.cp2 = true; return -1; }
  }
  return 0;
}

// De quel côté de la route sont les caisses (pour les éviter) : [{ i, side }]
export function crateLanes(track, hz) {
  const out = [];
  for (const c of hz.crates) {
    if (out.some((o) => o.i === c.i)) continue;
    const nr = nearest(track, c.x, c.y, c.i);
    out.push({ i: c.i, side: nr.lat >= 0 ? 1 : -1 });
  }
  return out;
}

// Niveaux de l'ordinateur (l'hôte choisit sur l'écran de vote). Normal = le réglage d'avant les niveaux.
// skill : fraction de la vitesse max (du plus lent au plus rapide des ordinateurs de la course) ;
// drift : dérape dans les virages (mini-turbos) ; slowK : force de l'élastique quand il est devant
// (plus fort = il lève plus le pied) ; item : délai avant d'utiliser un objet (s, min + aléa) ;
// brakeAng : virage devant (rad) à partir duquel il freine (0,75 par défaut).
export const BOT_LEVELS = {
  facile: { label: 'Facile', skill: [0.8, 0.86], drift: false, slowK: 1.4, item: [2, 5] },
  normal: { label: 'Normal', skill: [0.9, 0.98], drift: true, slowK: 1, item: [0.8, 3.8] },
  difficile: { label: 'Difficile', skill: [0.97, 1.01], drift: true, slowK: 0.5, item: [0.4, 1.4], brakeAng: 0.95 },
};
export const levelOf = (v) => (Object.hasOwn(BOT_LEVELS, v) ? v : 'normal');
// niveau du k-ième ordinateur sur n : réparti de skill[0] à skill[1]
export const levelSkill = (level, k, n) => { const [a, b] = BOT_LEVELS[levelOf(level)].skill; return a + ((b - a) * k) / Math.max(1, n - 1); };

export function createBot(track, slot, { skill = 0.95, rnd = Math.random, drift = true, brakeAng = 0.75 } = {}) {
  const b = initRide({ x: 0, y: 0, a: 0, vx: 0, vy: 0, idx: 0 });
  const g = gridSlot(track, slot);
  placeAt(b, track, g.i, g.lat);
  b.cp = 0;
  return Object.assign(b, {
    keys: { up: false, down: false, steer: 0 },
    skill, rnd, seed: rnd() * 10,
    lane: g.lat * 0.6, laneGoal: g.lat * 0.4, laneT: 1 + rnd() * 2,
    lap: -1, cp1: false, cp2: false,
    boostT: 0, spinT: 0, spinA: 0, slowT: 0, shieldT: 0, wobT: 0, megaT: 0,
    gauge: 1, boostOK: true, straight: false,
    stuck: 0, wrongT: 0, topMul: skill, useSc: false, scRoute: false, finished: false, driftOn: drift, brakeAng,
    critCd: [],
    crateCd: [],
  });
}

// Pilote : choisit le volant, l'accélérateur et le frein.
export function pilot(b, track, env, dt) {
  const N = track.N, sc = track.sc;
  const sp = Math.hypot(b.vx, b.vy) * S;
  let look = Math.round(4 + sp * 0.3);
  // file : change de temps en temps ; à l'approche d'un groupe de caisses, on passe de l'autre côté
  b.laneT -= dt;
  if (b.laneT <= 0) { b.laneT = 2 + b.rnd() * 4; b.laneGoal = (b.rnd() * 2 - 1) * 0.35 * track.W; }
  let goal = b.laneGoal;
  for (const c of env.crateLanes || []) {
    const ahead = (c.i - b.idx + N) % N;
    if (ahead < 45 || ahead > N - 3) {
      goal = -c.side * 0.5 * track.W;
      if (ahead < 22 || ahead > N - 3) look = Math.min(look, 5); // tout près : on vise court pour ne pas couper le virage
      break;
    }
  }
  b.lane += clamp(goal - b.lane, -70 * dt, 70 * dt);
  const before = sc ? (sc.from - b.idx + N) % N : 0, after = sc ? (b.idx - sc.from + N) % N : 0;
  // il ne tente le raccourci qu'avec une charge de boost en réserve pour l'élan
  if (b.useSc && !b.sc && before > 30 && before < 40 && b.gauge < 1) b.useSc = false;
  const onSc = b.useSc && sc && (b.sc || before < 40 || after < 25);
  b.scRoute = !!onSc;
  const target = (k) => {
    if (onSc) {
      const i = b.sc ? b.scIdx : nearest(sc, b.x, b.y).i;
      return i + k < sc.N ? sc.pts[i + k] : track.pts[(sc.to + (i + k - sc.N)) % N];
    }
    const j = (b.idx + k) % N;
    const [px, py] = track.pts[j], [tx, ty] = track.tangents[j];
    return [px - ty * b.lane, py + tx * b.lane];
  };
  const ang = ([tx, ty]) => wrapA(Math.atan2(ty - b.y, tx - b.x) - b.a);
  const err = ang(target(look));
  let steer = clamp(err * 2.4, -1, 1);
  // malus « commandes inversées » : le pilote zigzague
  if (b.wobT > 0) steer = clamp(steer + Math.sin(env.time * 5 + b.seed) * 0.7, -1, 1);
  const far = ang(target(Math.round(look * 2.6)));
  let brake = Math.abs(far) > (b.brakeAng ?? 0.75) && sp > 15; // Difficile : freine plus tard
  b.straight = Math.abs(far) < 0.25 && Math.abs(err) < 0.2;
  // Dérapage (audit #11) : la route tourne fort devant (cap qui change de plus de BOT_DRIFT.curve sur les
  // points 8 à 30 devant), assez vite, sur la route : il garde le dérapage tant que le virage dure,
  // et sort quand la route se redresse (mini-turbo selon la durée, comme un joueur).
  b.driftCd = Math.max(0, (b.driftCd || 0) - dt);
  const t0 = track.tangents[(b.idx + 8) % N], t1 = track.tangents[(b.idx + 30) % N];
  const bend = wrapA(Math.atan2(t1[1], t1[0]) - Math.atan2(t0[1], t0[0]));
  const near = wrapA(Math.atan2(track.tangents[(b.idx + 14) % N][1], track.tangents[(b.idx + 14) % N][0]) - Math.atan2(track.tangents[b.idx][1], track.tangents[b.idx][0]));
  if (!b.drift && BOT_DRIFT.on && b.driftOn !== false && !onSc && b.onRoad && !b.air && b.wobT <= 0 && b.spinT <= 0 && sp > BOT_DRIFT.minSpeed &&
      b.driftCd <= 0 && Math.abs(bend) > BOT_DRIFT.curve && Math.sign(bend) === Math.sign(err || bend)) {
    b.drift = true; b.driftDir = Math.sign(bend); b.driftT = 0;
  }
  if (b.drift) {
    b.driftT += dt;
    const ends = (b.driftT > 0.4 && Math.abs(near) < BOT_DRIFT.curve * 0.35) || b.driftT > 3.2 || sp < 8 || !b.onRoad || b.air || b.spinT > 0;
    if (ends) { b.drift = false; b.driftCd = 0.8; }
    else steer = clamp(steer, b.driftDir < 0 ? -1 : -0.35, b.driftDir > 0 ? 1 : 0.35); // il freine encore à l'entrée si besoin
  }
  b.keys.up = !brake;
  b.keys.down = brake;
  b.keys.steer = steer;
}

// Dérapage de l'ordinateur (réglable ; on: false pour revenir à des ordinateurs qui ne dérapent pas)
export const BOT_DRIFT = { on: true, curve: 1.15, minSpeed: 14 }; // curve : rad de virage sur ≈ 22 points devant

// Un pas de physique (dt = 1/60 s). env = { racing, time (s de course), others: [{ x, y, z }], hz, crateLanes }.
// Renvoie les événements : ['lap', n], ['fall'], ['crate', k], ['critter', k]. env.crateOff(k) : caisse k cassée (état partagé).
export function botStep(b, track, dt, env) {
  const ev = [];
  const P = b.phys;
  P.a = b.a;
  setWorldVel(P, b.vx * S, b.vy * S);
  probe(b, track);
  if (env.racing) pilot(b, track, env, dt);
  else { b.keys.up = b.keys.down = false; b.keys.steer = 0; }
  const dirt = b.surf === 1;
  if (env.racing && onPad(b, track)) b.boostT = Math.max(b.boostT, PAD_TURBO);
  // jauge de boost (Maj pour les joueurs) : une charge toutes les 8 s (boost.js), utilisée dans les lignes droites
  if (env.racing) b.gauge = Math.min(BOOST.max, b.gauge + dt / BOOST.recharge);
  if (env.racing && b.boostOK && b.gauge >= 1 && b.straight && b.onRoad && !b.air && b.spinT <= 0 && b.boostT <= 0 && (b.rnd() < 0.02 || (b.scRoute && !b.sc))) { b.gauge -= 1; b.boostT = BOOST.time; }
  const boosting = b.boostT > 0;
  b.boostT = Math.max(0, b.boostT - dt);
  b.megaT = Math.max(0, b.megaT - dt);
  b.slowT = Math.max(0, b.slowT - dt);
  b.shieldT = Math.max(0, b.shieldT - dt);
  b.wobT = Math.max(0, b.wobT - dt);
  const spinning = b.spinT > 0;
  if (spinStep(b, dt)) {
    b.boostT = 0;
    P.state = 'grip'; P.gauge = 0; P.tier = 0; P.dir = 0; P.r *= Math.exp(-6 * dt);
  }
  // sur le raccourci, pleine vitesse (sinon le saut ne passe pas)
  const mul = b.scRoute ? Math.max(1, b.topMul) : b.topMul;
  const bk = kartBoost(b.boostS || (b.boostS = {}), boosting, dt); // turbo progressif, comme le joueur
  const top = MAX_SPEED * mul * (1 + ((b.megaT > 0 ? 1.35 : 1.25) - 1) * bk) * (b.slowT > 0 ? 0.65 : 1);
  const max = (b.onRoad || boosting ? top : Math.min(GRASS_SPEED, top)) * (dirt ? 0.92 : 1);
  const k = b.keys;
  const steer = env.racing && !spinning ? k.steer : 0;
  if (!b.air) {
    const grip = (b.onRoad ? (dirt ? 0.85 : 1) : 0.8) * (1 + Math.min(0.25, Math.abs(b.bank) * 1.6));
    stepCar(P, {
      throttle: env.racing && (k.up || boosting) && !spinning ? 1 : 0,
      brake: env.racing && k.down && !boosting && !spinning ? 1 : 0,
      steer,
      handbrake: env.racing && !!b.drift && !spinning,
    }, dt, { ...kartSurface(b, grip, max * S, dt), accelMul: 1 + bk, drag: spinning ? 2.6 : 0, noDrift: spinning });
    P.events.length = 0;
    // mini-turbo à la sortie du dérapage, et la jauge qui se remplit (boost.js), comme pour un joueur
    if (P.boostOut) {
      if (env.racing) { b.boostT = Math.max(b.boostT, P.boostOut); b.gauge = Math.min(BOOST.max, b.gauge + driftFeed(TUNING.tierBoost, P.boostOut)); b.minis = (b.minis || 0) + 1; }
      P.boostOut = 0;
    }
    b.a = P.a;
    const [vx, vy] = worldVel(P);
    b.vx = vx / S; b.vy = vy / S;
  } else {
    P.r *= Math.exp(-3 * dt);
    P.a += (P.r + steer * 0.9) * dt;
    b.a = P.a;
  }
  const prev = b.idx;
  for (const [kk] of rideStep(b, track, dt)) if (kk === 'fall') { ev.push(['fall']); b.useSc = false; } // raté : il n'y retourne pas ce tour-ci
  if (b.air) { P.u = (b.vx * Math.cos(b.a) + b.vy * Math.sin(b.a)) * S; P.v = 0; }

  // les autres karts : on se pousse (chacun ne déplace que lui-même, comme dans le jeu)
  kartPush(b, env.others || [], dt);

  // obstacles : caisses (elles éclatent) et Bougons (tête-à-queue)
  const hz = env.hz;
  if (hz && env.racing && !b.air) {
    // caisse touchée : elle éclate (pour ce kart, elle n'est plus là pendant 10 s, comme chez les joueurs) ;
    // gros coup de frein et un tour sur soi-même, sauf en méga turbo ou avec le bouclier
    // env.crateOff(i) : état partagé du serveur (audit #12) ; sans lui, chaque kart a ses propres caisses
    hz.crates.forEach((c, i) => {
      if (env.crateOff) { if (env.crateOff(i)) return; } else if ((b.crateCd[i] || 0) > 0) { b.crateCd[i] -= dt; return; }
      if (Math.abs(c.h - b.z) > 2.5 || Math.hypot(b.x - c.x, b.y - c.y) >= CRATE_R + CAR_R) return;
      b.crateCd[i] = 10;
      ev.push(['crate', i]);
      if (b.megaT > 0 || b.shieldT > 0) return;
      b.vx *= 0.55; b.vy *= 0.55; b.boostT = 0;
      b.spinT = Math.max(b.spinT || 0, 0.75);
    });
    hz.critters.forEach((c, i) => {
      if ((b.critCd[i] || 0) > 0) { b.critCd[i] -= dt; return; }
      const p = critterAt(track, c, env.time);
      if (Math.abs(p.h - b.z) > 2.5 || Math.hypot(b.x - p.x, b.y - p.y) > CRITTER_R + CAR_R) return;
      b.critCd[i] = 4;
      if (b.megaT > 0) return;
      if (b.shieldT > 0) { b.shieldT = 0; return; }
      b.spinT = 1; b.vx *= 0.6; b.vy *= 0.6;
      ev.push(['critter', i]);
    });
  }

  // tours
  if (lapStep(b, prev, b.idx, track.N) === 1) {
    ev.push(['lap', b.lap]);
    // à chaque tour, il décide s'il tentera le raccourci (seuls les bons pilotes, une fois sur deux)
    b.useSc = !!track.sc && b.skill >= 0.94 && b.rnd() < 0.5;
  }

  // coincé, ou dans le mauvais sens depuis trop longtemps : retour au point de contrôle
  if (env.racing) {
    const sp = Math.hypot(b.vx, b.vy) * S;
    b.stuck = sp < 1.5 && !spinning ? b.stuck + dt : 0;
    const [tx, ty] = track.tangents[b.idx];
    b.wrongT = b.vx * tx + b.vy * ty < -60 ? b.wrongT + dt : 0;
    if (b.stuck > 2.5 || b.wrongT > 1.5) { respawn(b, track); b.stuck = 0; b.wrongT = 0; ev.push(['fall']); }
  }
  return ev;
}

// Progression (tours + fraction du tour), comme pour les joueurs
export const progressOf = (s, N) => Math.max(0, s.lap + s.idx / N);

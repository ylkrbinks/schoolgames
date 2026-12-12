// Turbo : physique de MA voiture à chaque pas (pur, sans DOM ni Three.js).
// Utilisé par le jeu (course.js) et par les bancs de mesure sans navigateur (tools/feel-turbo.mjs, tests).
// Le jeu garde pour lui ce qui n'est pas de la physique : objets, sons, secousses, figures, tours.
//
// Un pas se fait en deux temps :
//   kartPre(me, track, ctl)   : reprend la vitesse (elle a pu changer hors de la physique) et regarde le sol ;
//   kartDrive(me, track, ...) : pneus et dérapage (drift.js), aides, déplacement, murs, relief (ride.js).
import { S, KERB } from './tracks.js';
import { probe, rideStep, CAR_R } from './ride.js';
import { stepCar, worldVel, setWorldVel, smoothstep, TUNING } from './drift.js';

export const KART = {
  maxSpeed: 430, // unités/s (≈ 103 km/h)
  grassSpeed: 280,
};

// Tête-à-queue : la caisse fait un nombre entier de tours et s'arrête exactement dans l'axe (pas de saut
// final). k.spinT = temps restant ; startSpin fixe la durée et l'angle d'arrivée (multiple de 360°).
// Si spinT est allongé ailleurs (serveur, Math.max…), spinStep repart de l'angle courant.
const TAU = Math.PI * 2;
export const spinTurns = (t) => Math.max(1, Math.round(t * 1.3)); // 0,75–1,1 s : 1 tour ; 1,2–1,4 s : 2 tours
export function startSpin(k, t) {
  const a0 = k.spinA || 0;
  let a1 = (Math.floor(a0 / TAU + 1e-9) + spinTurns(t)) * TAU;
  if (a1 - a0 < Math.PI) a1 += TAU; // déjà en train de tourner : au moins un demi-tour de plus
  k.spinT = t; k.spinDur = t; k.spinLeft = t; k.spin0 = a0; k.spin1 = a1;
}
// Avance le tête-à-queue d'un pas ; renvoie true s'il est en cours. Vitesse de rotation qui décroît (fin en douceur).
export function spinStep(k, dt) {
  if (!(k.spinT > 0)) { k.spinT = 0; k.spinDur = 0; k.spinA = 0; return false; }
  if (!(k.spinDur > 0) || k.spinT > k.spinLeft + 1e-9) startSpin(k, k.spinT); // allongé ailleurs : on repart d'ici
  k.spinT = Math.max(0, k.spinT - dt);
  k.spinLeft = k.spinT;
  const u = 1 - k.spinT / k.spinDur, e = 1 - (1 - u) * (1 - u);
  k.spinA = k.spin0 + (k.spin1 - k.spin0) * e;
  if (k.spinT === 0) { k.spinA = 0; k.spinDur = 0; } // spin1 est un multiple de 360° : même orientation
  return true;
}
// Autres karts (on ne reçoit que « en tête-à-queue ou non ») : on tourne tant que c'est vrai, puis on finit
// le tour en cours au lieu de revenir d'un coup dans l'axe.
export function remoteSpin(a, on, dt) {
  if (on) return a + dt * 11;
  if (!a) return 0;
  const target = Math.ceil(a / TAU - 1e-9) * TAU;
  const na = a + dt * 9;
  return na >= target - 1e-9 ? 0 : na;
}

// Reprend la vitesse du monde dans le modèle de pneus et situe la voiture (piste, sol, dévers).
// ctl.reverse : le joueur freine (seul le frein fait reculer).
export function kartPre(me, ctl) {
  const P = me.phys;
  P.a = me.a;
  setWorldVel(P, me.vx * S, me.vy * S);
  if (P.u < 0 && (me.lastU ?? 0) >= 0 && !ctl.reverse) P.u = 0; // un choc ne fait jamais reculer
}

export function kartProbe(me, track) {
  return probe(me, track);
}

// Vitesse maximale (unités/s) selon le sol : herbe plus lente, terre un peu plus lente.
export function kartMax(me, top, boosting) {
  return (me.onRoad || boosting ? top : KART.grassSpeed) * (me.surf === 1 ? 0.92 : 1);
}

// Turbo progressif (tous les turbos : boost, mini-turbo, plaques, départ) : la poussée monte en ≈ 0,09 s
// puis retombe en douceur (≈ 0,6 s) au lieu de s'allumer et de s'éteindre d'un coup. Renvoie 0..1.
export const BOOST_RISE = 0.09, BOOST_FALL = 0.6;
export function kartBoost(st, on, dt) {
  st.b = on ? Math.min(1, (st.b || 0) + dt / BOOST_RISE) : Math.max(0, (st.b || 0) - dt / BOOST_FALL);
  return st.b * st.b * (3 - 2 * st.b);
}

// Sol : adhérence et vitesse maxi rejoignent leur nouvelle valeur en douceur (route <-> herbe, turbo).
// top en m/s. Renvoie { top, grip } pour stepCar.
export function kartSurface(k, grip, top, dt) {
  const s = k.surfS || (k.surfS = { grip, top });
  s.grip += (grip - s.grip) * (1 - Math.exp(-dt / 0.08));
  s.top += (top - s.top) * (1 - Math.exp(-dt / (top > s.top ? 0.08 : 0.3)));
  return { top: s.top, grip: s.grip };
}

// Caisse (ce que l'on voit) : tangage et roulis suivent la pente et le dévers avec un ressort amorti
// (ni marche, ni coup sec). vis = { pitch, roll, pv, rv } (rad, rad/s), mis à jour sur place.
export function kartVisual(me, vis, dt) {
  const hs = Math.max(4, Math.hypot(me.vx, me.vy) * S);
  const pitchT = Math.max(-0.45, Math.min(0.45, Math.atan2(me.vz || 0, hs) * (me.air ? 0.6 : 1)));
  const rollT = Math.atan(me.air ? 0 : me.bank || 0);
  const spring = (x, v, tgt, w, z, h) => {
    // pas semi-implicite : stable et sans dépassement notable (z ≈ 0,9)
    v += (w * w * (tgt - x) - 2 * z * w * v) * h;
    return [x + v * h, v];
  };
  // sous-pas de 1/240 s au plus : même mouvement à 30, 60 ou 144 images/s
  const gw = TUNING.groundW || 12;
  const n = Math.max(1, Math.ceil(dt * 240)), h = dt / n;
  for (let i = 0; i < n; i++) {
    [vis.pitch, vis.pv] = spring(vis.pitch || 0, vis.pv || 0, pitchT, me.air ? 6 : gw * 1.15, 0.9, h);
    [vis.roll, vis.rv] = spring(vis.roll || 0, vis.rv || 0, rollT, gw * 0.92, 0.9, h);
  }
  return vis;
}

// Touches horodatées : chaque pas de physique (1/60 s) lit l'état des touches à SON heure, pas à l'heure de
// l'image. Même suite d'appuis = même trajectoire, quelles que soient les images/s.
//   const loop = createInputLoop(1 / 60);
//   loop.key('left', true, e.timeStamp);           (à chaque appui / relâchement)
//   loop.frame(performance.now(), (keys) => step(keys));  (à chaque image ; appelle step 0 à 6 fois)
// origin (ms, facultatif) : heure du « pas zéro » (ex. départ de la course) ; sinon la première image.
export function createInputLoop(stepDt, maxSteps = 6, origin = null) {
  const ms = stepDt * 1000;
  const queue = []; // { t, k, d }
  const keys = {};
  // les pas tombent sur une grille fixe (multiples de stepDt depuis l'origine de l'horloge) : le même appui
  // tombe dans le même pas à 30, 60 ou 144 images/s
  let si = origin === null ? null : Math.floor(origin / ms); // numéro du dernier pas simulé (heure = si × stepDt)
  return {
    keys,
    key(k, down, t) { queue.push({ t, k, d: down }); },
    // pour une touche dont on n'a pas l'heure (tactile, manette) : appliquée au prochain pas
    set(k, down) { queue.push({ t: -Infinity, k, d: down }); },
    frame(now, step) {
      const last = Math.floor(now / ms);
      if (si === null) si = last - 1;
      let n = 0;
      while (si < last && n < maxSteps) {
        si++;
        const simT = si * ms;
        if (queue.length > 1) queue.sort((a, b) => a.t - b.t);
        while (queue.length && queue[0].t <= simT) { const e = queue.shift(); keys[e.k] = e.d; }
        step(keys);
        n++;
      }
      if (si < last) si = last; // gros retard (onglet caché) : on repart d'ici
      return n;
    },
    // reprise (pause, onglet caché) : les appuis / relâchements en attente sont appliqués (aucun n'est perdu)
    reset(at = null) {
      si = at === null ? null : Math.floor(at / ms);
      queue.sort((x, y) => x.t - y.t);
      for (const e of queue) keys[e.k] = e.d;
      queue.length = 0;
    },
    // fraction du pas suivant déjà écoulée (0..1), pour l'interpolation de l'affichage
    alpha(now) { return si === null ? 0 : Math.max(0, Math.min(1, (now - si * ms) / ms)); },
  };
}

// Un pas de physique. ctl : { throttle, brake, steer (−1..1), drift (bool), racing }.
// o : { max (unités/s), boosting, boost (0..1, kartBoost), spinning, finished, loc (résultat de kartProbe) }.
// Renvoie { drift: événements du dérapage, ride: événements de ride.js, boostOut }.
export function kartDrive(me, track, ctl, dt, o) {
  const P = me.phys;
  const { loc, spinning } = o;
  const onRoad = me.onRoad, dirt = me.surf === 1;
  const steer = ctl.steer;
  const out = { drift: [], ride: [], boostOut: 0 };
  if (!me.air) {
    // Virage relevé : la route penchée vers l'intérieur tient mieux (jusqu'à +25 %) ;
    // la terre tient moins ; l'herbe encore moins.
    const bankGrip = 1 + Math.min(0.25, Math.abs(me.bank) * 1.6);
    const grip = (onRoad ? (dirt ? 0.85 : 1) : 0.8) * bankGrip;
    const surf = kartSurface(me, grip, o.max * S, dt);
    stepCar(P, {
      throttle: ctl.throttle,
      brake: ctl.brake,
      steer,
      handbrake: ctl.drift,
    }, dt, {
      top: surf.top,
      grip: surf.grip,
      accelMul: 1 + (o.boost ?? (o.boosting ? 1 : 0)),
      drag: spinning ? 2.6 : o.finished ? 2 : 0,
      noDrift: spinning,
    });
    out.drift = [...P.events];
    out.boostOut = P.boostOut;
    P.boostOut = 0;
    me.driftDir = P.state === 'drift' && !spinning ? P.dir : 0;
    me.a = P.a;
    me.lastU = P.u;
  } else {
    // En l'air : la vitesse ne change presque pas ; le volant oriente un peu le kart pour l'atterrissage.
    P.r *= Math.exp(-3 * dt);
    P.a += (P.r + steer * 0.9) * dt;
    me.a = P.a;
    me.driftDir = 0;
  }

  // Aide à la conduite : hors de la route, si on ne braque pas vers elle, le kart se remet doucement dans l'axe.
  // Continue : son poids monte et descend en rampe, la rotation est proportionnelle à l'écart (pas de tout-ou-rien).
  // Elle grandit avec la distance au bord (sur TUNING.aidRamp unités) : mordre le bord ne déclenche presque rien
  // (audit #17 : en Ville néon, l'aide s'allumait et s'éteignait 32 fois par tour en frôlant les vibreurs).
  const offBy = loc ? loc.nr.dist - (loc.path.W + KERB) : 0;
  const aidOn = ctl.racing && !me.air && !onRoad && !spinning && !me.driftDir
    ? smoothstep(50, 80, P.u / S) * smoothstep(0, TUNING.aidRamp ?? 30, offBy) : 0;
  me.aidW = (me.aidW || 0) + Math.max(-4 * dt, Math.min(4 * dt, aidOn - (me.aidW || 0)));
  if (me.aidW > 1e-3 && loc && !me.air) {
    const near = loc.nr, path = loc.path;
    const [tx, ty] = path.tangents[near.j];
    let da = Math.atan2(ty, tx) - me.a;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    const back = (near.px - me.x) * Math.sin(me.a) * -1 + (near.py - me.y) * Math.cos(me.a); // >0 : la route est à droite
    const toward = Math.max(0, Math.min(1, (P.sF ?? steer) * Math.sign(back))); // on braque déjà vers la route
    const w = me.aidW * (1 - toward) * (1 - smoothstep(1.1, 1.4, Math.abs(da)));
    if (w > 1e-3) {
      const err = da + 0.25 * Math.max(-1, Math.min(1, back / 30));
      const turn = w * Math.max(-1.2, Math.min(1.2, 4 * err)) * dt;
      out.aid = turn / dt;
      // on tourne le kart ET sa vitesse : pas de glisse provoquée par l'aide
      const [wx, wy] = worldVel(P);
      const c = Math.cos(turn), sn = Math.sin(turn);
      P.a += turn; me.a = P.a;
      setWorldVel(P, wx * c - wy * sn, wx * sn + wy * c);
    }
  }

  if (!me.air) {
    const [wvx, wvy] = worldVel(P);
    me.vx = wvx / S;
    me.vy = wvy / S;
  } else {
    const drag = Math.exp(-0.05 * dt);
    me.vx *= drag; me.vy *= drag;
  }
  me.slip = me.air ? 0 : P.v * 0.6; // roulis de la caisse

  // Déplacement, murs (piste et raccourci), relief, sauts, chutes, points de contrôle : voir ride.js
  out.ride = rideStep(me, track, dt);
  for (const [k] of out.ride) {
    if (k === 'wall') P.r *= Math.exp(-10 * dt); // le mur casse la rotation (pas de toupie contre la paroi)
    else if (k === 'land') P.r *= 0.7;
  }
  if (me.air) { P.u = (me.vx * Math.cos(me.a) + me.vy * Math.sin(me.a)) * S; P.v = 0; }
  return out;
}

// Contacts avec les autres karts : on ne pousse que soi-même. Renvoie true s'il y a eu contact.
// La séparation est étalée sur quelques pas (≈ 35 % par pas, mais jamais plus d'un demi-rayon de chevauchement)
// et le rebond est amorti : pas de téléportation.
// Choc entre deux karts : on se décale juste un peu, sans rebond ni toupie.
// - séparation douce : une part du recouvrement à chaque pas (pas de bond d'un coup) ;
// - vitesse : seule la vitesse RELATIVE compte (deux karts côte à côte à la même vitesse ne perdent rien) ;
//   chacun prend la moitié de l'écart, plus un petit écartement (nudge), plafonné à maxDv par pas ;
// - cap : le kart tourne avec sa nouvelle direction (turn), sinon la glisse ferait pivoter le kart.
export const BUMP = { sep: 0.3, nudge: 12, maxDv: 15, turn: 1 }; // nudge, maxDv : unités/s (15 ≈ 1 m/s)
export function kartPush(me, others, dt) {
  let hit = false;
  for (const o of others) {
    if (o === me || Math.abs((o.z || 0) - me.z) > 2.5) continue;
    const dx = me.x - o.x, dy = me.y - o.y, d = Math.hypot(dx, dy);
    if (d > 0 && d < CAR_R * 2) {
      hit = true;
      const nx = dx / d, ny = dy / d, over = CAR_R * 2 - d;
      const push = over * BUMP.sep;
      me.x += nx * push;
      me.y += ny * push;
      const rel = (me.vx - (o.vx || 0)) * nx + (me.vy - (o.vy || 0)) * ny; // > 0 : on s'éloigne déjà
      const dv = Math.min(BUMP.maxDv, Math.max(0, (BUMP.nudge - rel) / 2));
      if (dv <= 0) continue;
      const a0 = Math.atan2(me.vy, me.vx), sp = Math.hypot(me.vx, me.vy);
      me.vx += nx * dv;
      me.vy += ny * dv;
      // le kart suit sa nouvelle direction : il se décale sans glisser (sinon les pneus le font tourner)
      if (BUMP.turn && sp > 60) { const d1 = Math.atan2(me.vy, me.vx) - a0; me.a += BUMP.turn * Math.atan2(Math.sin(d1), Math.cos(d1)); }
    }
  }
  return hit;
}

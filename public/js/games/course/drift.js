// Turbo : physique du kart (modèle « bicyclette » à deux essieux), en mètres et secondes.
// Module sans DOM ni Three.js : utilisé par le jeu (course.js) et par les tests sans navigateur.
//
// Principe :
// - Chaque essieu a son angle de dérive (angle entre là où la roue pointe et là où elle va vraiment).
// - La force latérale d'un pneu suit une courbe qui monte avec cet angle, culmine (≈ 9° à l'avant,
//   11° à l'arrière), puis retombe : au-delà, le pneu glisse et tient moins (formule « magique » simplifiée).
// - Adhérence longitudinale (accélérer, freiner) et latérale (tourner) sont séparées, mais partagent la même
//   limite (cercle d'adhérence) : accélérer fort en virage fait décrocher l'arrière.
// - Dérapage « arcade » : appuyer sur Dérapage fait sauter le kart ; si l'on tourne pendant ce petit saut,
//   le kart part en dérapage de ce côté, et ce côté est verrouillé tant qu'on garde le bouton.
//   Pendant le dérapage, gauche/droite règlent la courbe : braquer vers l'intérieur la resserre (et charge
//   plus vite), braquer vers l'extérieur l'élargit, sans jamais en sortir. L'élan est conservé.
//   Relâcher le bouton termine le dérapage : le kart se redresse et lâche son mini-turbo.
// - Un couple stabilisateur tient l'angle de dérive sous ~60° : pas de tête-à-queue en conduite normale.
// - Jauge de dérapage : 3 paliers (bleu, orange, violet) qui donnent un mini-turbo à la sortie.

export const TUNING = {
  mass: 220, // kg (kart + pilote)
  inertia: 160, // moment d'inertie en lacet (kg·m²)
  cgFront: 0.74, // distance centre de gravité -> essieu avant (m)
  cgRear: 0.8, // distance centre de gravité -> essieu arrière (m)
  g: 9.81,
  // Courbe des pneus (formule magique simplifiée : D·sin(C·atan(B·α − E·(B·α − atan(B·α))))).
  // Adhérence « arcade » (μ ≈ 4) : les karts tiennent des virages bien plus serrés qu'une vraie voiture.
  front: { mu: 3.6, B: 8.0, C: 1.45, E: -0.4 },
  rear: { mu: 4.4, B: 6.5, C: 1.5, E: -0.5 }, // arrière plus accrocheur : sous-vireur, donc stable
  // Direction : grand angle à basse vitesse, plus petit à haute vitesse (sinon tout part en toupie)
  steerLow: 0.55, // rad à l'arrêt
  steerHigh: 0.24, // rad à pleine vitesse
  steerRate: 5, // vitesse du volant (rad/s)
  // Moteur et freins (assistés : sensation arcade, pas une simulation de transmission)
  accel: 26, // m/s² à bas régime
  brake: 40, // m/s²
  reverseSpeed: 10, // m/s
  rolling: 0.25, // frottement au roulage (1/s)
  coast: 0.45, // frein moteur sans gaz (1/s)
  // Dérapage (arcade)
  gripReturn: 2.6, // vitesse de retour d'adhérence arrière (1/s)
  driftMinSpeed: 9, // m/s
  hopWindow: 0.4, // s : après l'appui sur Dérapage, temps pour choisir le côté (pendant le petit saut)
  hopTime: 0.24, // s : durée du petit saut (affichage)
  // Courbe du dérapage, en accélération latérale (m/s²) : vers l'extérieur / sans braquer / vers l'intérieur
  driftLat: [3, 25, 41],
  driftTurnMax: 2.3, // rad/s : rotation maxi de la trajectoire (basse vitesse)
  targetMin: 0.02, // angle du kart par rapport à sa trajectoire en contre-braquant (le kart se remet droit)…
  targetMax: 0.66, // … et en braquant vers l'intérieur (≈ 38°)
  angleRate: 1.7, // rad/s : vitesse de changement de cet angle
  counterRate: 7, // rad/s : en contre-braquant, le kart se remet droit plus vite
  counterExit: 0.35, // s : contre-braquage franc tenu aussi longtemps = fin du dérapage (kart remis droit)
  driftSteerLag: 8, // 1/s : douceur du volant pendant le dérapage
  driftDecay: 0.04, // en dérapage avec les gaz, la vitesse baisse d'au plus 4 %/s (élan conservé)
  straighten: 0.25, // s : redressement à la sortie du dérapage
  maxAngle: 1.06, // ≈ 61° : au-delà de 90 % de cet angle (≈ 55°), le couple stabilisateur devient très fort
  spinAngle: 1.45, // ≈ 83° : tête-à-queue (ne doit pas arriver en conduite normale)
  // Jauge (secondes de dérapage « pondérées ») et mini-turbos
  tiers: [1.0, 2.1, 3.4],
  tierBoost: [0.45, 0.85, 1.3], // secondes de turbo à la sortie
  lowSpeed: 3, // m/s : en dessous, modèle cinématique (pas de dérive) pour éviter les instabilités
  subStep: 1 / 240, // pas interne maximal (s) : même résultat à 30, 60 ou 144 images/s
};

// Courbe du pneu : rapport force latérale / charge, pour un angle de dérive α (rad)
export function tyreCurve(alpha, p) {
  const x = p.B * alpha;
  return p.mu * Math.sin(p.C * Math.atan(x - p.E * (x - Math.atan(x))));
}

export function createCar(a = 0) {
  return {
    a, // cap (rad) ; avant = (cos a, sin a)
    u: 0, // vitesse vers l'avant (m/s)
    v: 0, // vitesse de côté (m/s), axe (−sin a, cos a)
    r: 0, // vitesse de lacet (rad/s)
    delta: 0, // angle des roues avant (rad)
    rearGrip: 1, // 0..1
    state: 'grip', // grip | drift | recover | spin
    dir: 0, // sens du dérapage (+1 : le cap augmente)
    stateT: 0,
    gauge: 0,
    tier: 0,
    peak: 0, // plus grand angle atteint pendant ce dérapage
    beta: 0, // angle de dérapage (rad)
    slipF: 0, slipR: 0, // angles de dérive (rad)
    vRot: 0, vh: undefined, // rotation de la direction du mouvement
    hbT: 0, hbWas: false, hopT: 9, // temps depuis l'appui sur Dérapage, depuis le dernier saut
    dsteer: 0, // volant lissé pendant le dérapage
    shockT: 0, // temps restant après un choc pendant le dérapage (angle qui change plus doucement)
    boostOut: 0, // mini-turbo gagné à cette image (secondes), lu puis remis à 0 par le jeu
    events: [], // 'enter' | 'tier' | 'exit' | 'spin'
  };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// input : { throttle 0..1, brake 0..1, steer −1..1 (+ = le cap augmente), handbrake bool (= bouton Dérapage) }
// env : { top m/s (vitesse max), grip 0..1 (herbe < 1), drag 1/s en plus, accelMul }
// Le pas est découpé en sous-pas d'au plus T.subStep : le résultat ne dépend pas des images/s.
export function stepCar(c, input, dt, env = {}, T = TUNING) {
  c.events.length = 0;
  c.boostOut = c.boostOut || 0;
  if (!(dt > 0)) return c;
  const n = Math.max(1, Math.ceil(dt / T.subStep - 1e-9));
  for (let i = 0; i < n; i++) subStep(c, input, dt / n, env, T);
  return c;
}

function subStep(c, input, dt, env, T) {
  const prev = { a: c.a, u: c.u, v: c.v, r: c.r };
  const top = env.top ?? 28;
  const surf = env.grip ?? 1;
  const m = T.mass, L = T.cgFront + T.cgRear;
  const speed = Math.hypot(c.u, c.v);
  const steerIn = clamp(input.steer || 0, -1, 1);
  const thr = clamp(input.throttle || 0, 0, 1), brk = clamp(input.brake || 0, 0, 1);
  const hb = !!input.handbrake;
  c.hbT = hb ? (c.hbT || 0) + dt : 0;
  c.hopT = (c.hopT ?? 9) + dt;
  // appui sur Dérapage : petit saut (comme en arcade), sauf en tête-à-queue ou presque à l'arrêt
  if (hb && !c.hbWas && c.u > 3 && c.state !== 'spin' && !env.noDrift) { c.hopT = 0; c.events.push('hop'); }
  c.hbWas = hb;

  // Volant : angle maxi qui diminue avec la vitesse
  const k = clamp(speed / top, 0, 1);
  const steerMax = T.steerLow + (T.steerHigh - T.steerLow) * Math.sqrt(k);
  const want = steerIn * steerMax;
  c.delta += clamp(want - c.delta, -T.steerRate * dt, T.steerRate * dt);

  const drifting = c.state === 'drift';
  c.rearGrip += (1 - c.rearGrip) * Math.min(1, dt * T.gripReturn);

  // Force longitudinale (assistée) : gaz, frein, marche arrière
  let ax = 0;
  if (thr > 0 && c.u < top) ax += T.accel * (env.accelMul ?? 1) * thr * Math.max(0, 1 - Math.max(0, c.u) / (top * 1.15));
  if (brk > 0) {
    if (c.u > 0.4) ax -= T.brake * brk;
    else if (c.u > -T.reverseSpeed) ax -= T.accel * 0.5 * brk; // à l'arrêt : marche arrière
  }
  if (c.u > top) ax -= (c.u - top) * 2.5; // au-dessus de la vitesse max (après un turbo) : retour doux
  ax -= c.u * ((thr > 0 ? 0 : T.rolling) + (env.drag || 0) + (thr > 0 || brk > 0 ? 0 : T.coast));

  const Fzf = m * T.g * T.cgRear / L, Fzr = m * T.g * T.cgFront / L;
  // Part de l'adhérence arrière déjà prise par l'accélération (cercle d'adhérence)
  const used = clamp(Math.abs(ax * m) / (T.rear.mu * Fzr * surf) * 0.45, 0, 0.9);
  const rearCap = Math.sqrt(1 - used * used);

  const straightening = c.state === 'recover' && c.stateT < T.straighten;
  if (drifting || straightening) {
    arcade(c, dt, env, T, { thr, top, surf, steerIn, drifting, L });
  } else if (Math.abs(c.u) < T.lowSpeed || c.u < -0.5) {
    // Basse vitesse et marche arrière : le kart suit ses roues (pas de dérive), aucune instabilité possible
    c.u += ax * dt;
    c.v *= Math.exp(-12 * dt);
    c.r = (c.u * Math.tan(c.delta)) / L;
    c.slipF = c.slipR = 0;
  } else {
    const us = Math.max(Math.abs(c.u), 1.5);
    c.slipF = Math.atan2(c.v + T.cgFront * c.r, us) - c.delta;
    c.slipR = Math.atan2(c.v - T.cgRear * c.r, us);
    const Fyf = -tyreCurve(c.slipF, T.front) * Fzf * surf;
    const Fyr = -tyreCurve(c.slipR, T.rear) * Fzr * surf * c.rearGrip * rearCap;
    const cd = Math.cos(c.delta), sd = Math.sin(c.delta);
    const du = ax - (Fyf * sd) / m + c.v * c.r;
    const dv = (Fyf * cd + Fyr) / m - c.u * c.r;
    let tau = T.cgFront * Fyf * cd - T.cgRear * Fyr;

    const beta = Math.atan2(c.v, Math.max(0.5, Math.abs(c.u)));
    if (Math.abs(beta) > T.maxAngle * 0.9) {
      // au-delà de l'angle maxi : couple qui ramène le nez dans l'axe du mouvement
      const over = Math.abs(beta) - T.maxAngle * 0.9;
      tau += T.inertia * (160 * over + 12 * Math.max(0, -c.r * Math.sign(beta))) * Math.sign(beta);
    }
    c.r += (tau / T.inertia) * dt;
    c.u += du * dt;
    c.v += dv * dt;
  }

  // Jamais de recul involontaire : seul le frein à l'arrêt fait reculer
  if (prev.u >= 0 && c.u < 0 && !(brk > 0 && prev.u <= 0.4)) c.u = 0;
  if (c.u < -T.reverseSpeed) c.u = -T.reverseSpeed;
  if (!(drifting || straightening)) c.a += c.r * dt;
  // Rotation de la direction du mouvement (rad/s), utile au maintien de l'angle de dérapage
  const vh = c.a + Math.atan2(c.v, c.u);
  if (speed > 1 && c.vh !== undefined) {
    let d = vh - c.vh;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    c.vRot += (d / dt - c.vRot) * Math.min(1, dt * 30);
  } else c.vRot = c.r;
  c.vh = vh;

  // État du dérapage
  c.beta = Math.atan2(c.v, Math.max(0.5, Math.abs(c.u)));
  const ang = Math.abs(c.beta);
  c.stateT += dt;
  if (c.state === 'grip' || c.state === 'recover') {
    // entrée : bouton Dérapage tenu, côté choisi pendant le petit saut, assez de vitesse
    const ready = c.state === 'grip' || c.stateT > T.straighten;
    if (ready && hb && c.hbT <= T.hopWindow && !env.noDrift && c.u > T.driftMinSpeed && Math.abs(steerIn) > 0.3) {
      c.state = 'drift';
      c.dir = Math.sign(steerIn);
      c.dsteer = steerIn; c.shockT = 0; c.counterT = 0;
      c.stateT = 0; c.gauge = 0; c.tier = 0; c.peak = 0;
      c.events.push('enter');
    } else if (c.state === 'recover' && c.stateT > T.straighten + 0.05) { c.state = 'grip'; c.stateT = 0; c.dir = 0; }
  } else if (drifting) {
    c.peak = Math.max(c.peak, ang);
    // la jauge monte avec le temps passé en dérapage, plus vite en braquant vers l'intérieur
    // (contre un mur ou presque à l'arrêt, elle ne monte pas)
    const into = clamp(c.dsteer * c.dir, -1, 1);
    if (-c.beta * c.dir > 0.12) c.gauge += dt * (0.75 + 0.5 * Math.max(0, into)) * clamp((c.u - 6) / 10, 0, 1);
    const tier = c.gauge >= T.tiers[2] ? 3 : c.gauge >= T.tiers[1] ? 2 : c.gauge >= T.tiers[0] ? 1 : 0;
    if (tier > c.tier) { c.tier = tier; c.events.push('tier'); }
    const slow = Math.hypot(c.u, c.v) < T.driftMinSpeed * 0.6;
    // contre-braquage franc (← pendant un dérapage à droite, et inversement) : le kart se remet droit
    c.counterT = steerIn * c.dir < -0.5 ? (c.counterT || 0) + dt : 0;
    if (!hb || slow || brk > 0.5 || c.counterT > T.counterExit) {
      // bouton relâché : mini-turbo selon le palier atteint (rien si l'on freine ou si l'on a calé)
      if (c.tier && !slow && brk <= 0.5) c.boostOut = Math.max(c.boostOut, T.tierBoost[c.tier - 1]);
      c.state = 'recover'; c.stateT = 0; c.gauge = 0; c.tier = 0;
      c.events.push('exit');
    }
  } else if (c.state === 'spin') {
    c.r *= Math.exp(-3 * dt);
    if (c.stateT > 0.8) { c.state = 'grip'; c.stateT = 0; c.dir = 0; }
  }
  if (ang > T.spinAngle && c.state !== 'spin' && Math.abs(c.u) > 2) {
    c.state = 'spin'; c.stateT = 0; c.gauge = 0; c.tier = 0;
    c.events.push('spin');
  }

  // Garde-fous : une valeur invalide (division par zéro…) remet l'état précédent, à l'arrêt en lacet
  if (!Number.isFinite(c.a + c.u + c.v + c.r + c.delta + c.rearGrip + c.vRot + c.gauge)) {
    c.a = Number.isFinite(prev.a) ? prev.a : 0; c.u = Number.isFinite(prev.u) ? prev.u : 0;
    c.v = 0; c.r = 0; c.delta = 0; c.rearGrip = 1; c.state = 'grip'; c.dir = 0;
    c.vRot = 0; c.vh = undefined; c.slipF = c.slipR = 0; c.beta = 0; c.gauge = 0; c.tier = 0; c.stateT = 0;
  }
}

// Dérapage arcade (et redressement à la sortie) : la trajectoire tourne d'elle-même du côté verrouillé ;
// le volant règle la courbe et l'angle du kart. On travaille sur la vitesse (norme + direction) et sur
// l'angle entre le nez et la trajectoire, puis on revient aux vitesses avant/côté du modèle.
function arcade(c, dt, env, T, o) {
  const { thr, top, surf, drifting } = o;
  let sp = Math.hypot(c.u, c.v);
  let h = c.a + Math.atan2(c.v, c.u); // direction du mouvement
  const a0 = c.a;
  const shocked = c.vh === undefined && c.stateT > 0; // vitesse changée hors du modèle (mur, choc)
  // vitesse : les gaz la maintiennent, la glisse en coûte un peu
  if (thr > 0 && sp < top) sp += T.accel * (env.accelMul ?? 1) * thr * Math.max(0, 1 - sp / (top * 1.15)) * dt;
  if (sp > top) sp -= (sp - top) * 2.5 * dt;
  sp -= sp * ((thr > 0 ? 0 : T.rolling + T.coast) + (env.drag || 0) + (drifting ? T.driftDecay : 0)) * dt;
  sp = Math.max(0, sp);
  if (drifting) {
    if (shocked) c.shockT = 0.3;
    c.shockT = Math.max(0, (c.shockT || 0) - dt);
    // volant lissé ; le contre-braquage, lui, répond tout de suite
    c.dsteer += (o.steerIn - c.dsteer) * Math.min(1, dt * (o.steerIn * c.dir < -0.3 ? 30 : T.driftSteerLag));
    const into = clamp(c.dsteer * c.dir, -1, 1); // −1 vers l'extérieur … +1 vers l'intérieur
    const [lo, mid, hi] = T.driftLat;
    const lat = (into < 0 ? mid + (mid - lo) * into : mid + (hi - mid) * into) * Math.max(0.6, surf);
    const turn = Math.min(T.driftTurnMax, lat / Math.max(sp, 6));
    // angle actuel du kart par rapport à sa trajectoire (positif = nez tourné vers l'intérieur)
    let cur = c.dir * Math.atan2(Math.sin(c.a - h), Math.cos(c.a - h));
    cur = clamp(cur, -0.3, T.maxAngle * 0.95);
    const tgt = T.targetMin + (T.targetMax - T.targetMin) * (into + 1) / 2;
    const rate = (into < -0.2 && tgt < cur ? T.counterRate : T.angleRate) * (c.shockT > 0 ? 0.45 : 1);
    cur += clamp((tgt - cur) * (into < -0.2 ? 16 : 6) * dt, -rate * dt, rate * dt);
    h += c.dir * turn * dt;
    c.a = h + c.dir * cur;
    c.rearGrip = 0.55;
  } else {
    // redressement : nez et trajectoire se rejoignent vite (la trajectoire va surtout vers le nez)
    let off = Math.atan2(Math.sin(c.a - h), Math.cos(c.a - h));
    const red = off * (1 - Math.exp(-dt * 16));
    h += red * 0.6; c.a -= red * 0.4;
    // on peut déjà tourner pendant ce temps
    const lim = Math.min(1.4, 36 / Math.max(sp, 6)) * surf;
    const yaw = clamp(sp * Math.tan(c.delta) / o.L, -lim, lim) * dt;
    h += yaw; c.a += yaw;
  }
  const rel = h - c.a;
  c.u = sp * Math.cos(rel);
  c.v = sp * Math.sin(rel);
  let da = c.a - a0;
  da = Math.atan2(Math.sin(da), Math.cos(da));
  c.r = da / dt;
  c.slipF = 0; c.slipR = Math.atan2(c.v, Math.max(0.5, Math.abs(c.u)));
}

// Vitesse du kart dans le repère du monde
export function worldVel(c) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a);
  return [fx * c.u - fy * c.v, fy * c.u + fx * c.v];
}
// Reprend la vitesse du monde (après un choc contre un mur, une voiture…)
export function setWorldVel(c, vx, vy) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a);
  const u = vx * fx + vy * fy, v = -vx * fy + vy * fx;
  if (Math.abs(u - c.u) + Math.abs(v - c.v) > 0.05) { c.vh = undefined; c.vRot = c.r; }
  c.u = u;
  c.v = v;
}

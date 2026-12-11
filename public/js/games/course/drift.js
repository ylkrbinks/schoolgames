// Turbo : physique du kart (modèle « bicyclette » à deux essieux), en mètres et secondes.
// Module sans DOM ni Three.js : utilisé par le jeu (course.js) et par les tests sans navigateur.
//
// Principe :
// - Chaque essieu a son angle de dérive (angle entre là où la roue pointe et là où elle va vraiment).
// - La force latérale d'un pneu suit une courbe qui monte avec cet angle, culmine (≈ 9° à l'avant,
//   11° à l'arrière), puis retombe : au-delà, le pneu glisse et tient moins (formule « magique » simplifiée).
// - Adhérence longitudinale (accélérer, freiner) et latérale (tourner) sont séparées, mais partagent la même
//   limite (cercle d'adhérence) : accélérer fort en virage fait décrocher l'arrière.
// - Frein à main, ou virage très serré à haute vitesse : l'arrière perd de l'adhérence, le kart pivote,
//   sa vitesse (son élan) est conservée. Contre-braquer réduit l'angle ; relâcher rend l'adhérence peu à peu.
// - Un couple stabilisateur tient l'angle de dérapage sous ~60° : pas de tête-à-queue en conduite normale.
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
  // Dérapage
  handbrakeGrip: 0.3, // adhérence arrière au coup de frein à main (les premières kickTime s)
  kickTime: 0.22,
  handbrakeDrag: 4, // m/s² de freinage pendant le coup de frein à main
  driftGrip: 0.6, // adhérence arrière tant qu'on garde le frein à main en dérapage
  tightTurnGrip: 0.72, // adhérence arrière dans un virage très serré à haute vitesse (gaz en grand)
  gripDrop: 14, // vitesse de perte d'adhérence (1/s)
  gripReturn: 2.6, // vitesse de retour d'adhérence (1/s) : sortie progressive
  driftMinSpeed: 9, // m/s
  driftEnter: 0.26, // rad d'angle de dérapage pour entrer en dérapage sans frein à main (≈ 15°)
  driftExit: 0.1, // rad : en dessous (pendant exitHold s), le dérapage est fini
  exitHold: 0.15,
  targetMin: 0.2, // angle visé en contre-braquant… (rad, ≈ 11°)
  targetMax: 0.72, // … et en braquant à fond dans le virage (≈ 41°)
  maxAngle: 1.06, // ≈ 61° : au-delà de 90 % de cet angle (≈ 55°), le couple stabilisateur devient très fort
  assist: 4, // vitesse de rattrapage de l'angle visé (1/s)
  yawDamp: 10, // fermeté du couple d'aide (1/s)
  driftDecay: 0.07, // en dérapage avec les gaz, la vitesse ne baisse pas de plus de 7 %/s (élan conservé)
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
    hbT: 0, exitT: 0,
    boostOut: 0, // mini-turbo gagné à cette image (secondes), lu puis remis à 0 par le jeu
    events: [], // 'enter' | 'tier' | 'exit' | 'spin'
  };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

// input : { throttle 0..1, brake 0..1, steer −1..1 (+ = le cap augmente), handbrake bool }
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

  // Volant : angle maxi qui diminue avec la vitesse
  const k = clamp(speed / top, 0, 1);
  const steerMax = T.steerLow + (T.steerHigh - T.steerLow) * Math.sqrt(k);
  const want = steerIn * steerMax;
  c.delta += clamp(want - c.delta, -T.steerRate * dt, T.steerRate * dt);

  // Adhérence arrière visée : coup de frein à main, frein à main tenu en dérapage, virage serré à haute vitesse
  const drifting = c.state === 'drift';
  const into = drifting ? steerIn * c.dir : 0; // −1 contre-braquage … +1 braquage dans le virage
  let target = 1;
  if (hb && c.u > 2) target = c.hbT < T.kickTime ? T.handbrakeGrip : drifting ? T.driftGrip : 1;
  else if (drifting && into > 0.5 && thr > 0.5) target = T.tightTurnGrip;
  else if (!drifting && Math.abs(steerIn) > 0.85 && thr > 0.5 && k > 0.8) target = T.tightTurnGrip;
  c.rearGrip += (target - c.rearGrip) * Math.min(1, dt * (target < c.rearGrip ? T.gripDrop : T.gripReturn));

  // Force longitudinale (assistée) : gaz, frein, marche arrière
  let ax = 0;
  if (thr > 0 && c.u < top) ax += T.accel * (env.accelMul ?? 1) * thr * Math.max(0, 1 - Math.max(0, c.u) / (top * 1.15));
  if (brk > 0) {
    if (c.u > 0.4) ax -= T.brake * brk;
    else if (c.u > -T.reverseSpeed) ax -= T.accel * 0.5 * brk; // à l'arrêt : marche arrière
  }
  if (hb && c.u > 0 && c.hbT < T.kickTime) ax -= T.handbrakeDrag;
  if (c.u > top) ax -= (c.u - top) * 2.5; // au-dessus de la vitesse max (après un turbo) : retour doux
  ax -= c.u * ((thr > 0 ? 0 : T.rolling) + (env.drag || 0) + (thr > 0 || brk > 0 ? 0 : T.coast));

  const Fzf = m * T.g * T.cgRear / L, Fzr = m * T.g * T.cgFront / L;
  // Part de l'adhérence arrière déjà prise par l'accélération (cercle d'adhérence)
  const used = clamp(Math.abs(ax * m) / (T.rear.mu * Fzr * surf) * 0.45, 0, 0.9);
  const rearCap = Math.sqrt(1 - used * used);

  if ((Math.abs(c.u) < T.lowSpeed || c.u < -0.5) && !drifting) {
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

    // Maintien de l'angle de dérapage (couple stabilisateur) : en dérapage, l'angle tend vers une valeur
    // choisie au volant (contre-braquer = petit angle ; braquer dans le virage = grand angle). Quand
    // l'adhérence arrière revient, l'angle visé retombe à 0 : la sortie est progressive.
    const beta = Math.atan2(c.v, Math.max(0.5, Math.abs(c.u)));
    if (drifting) {
      const loose = clamp((1 - c.rearGrip) / (1 - T.tightTurnGrip), 0, 1);
      const tgt = (T.targetMin + (T.targetMax - T.targetMin) * (into + 1) / 2) * loose;
      const cur = -beta * c.dir; // angle de dérapage dans le sens du virage (positif)
      // d(angle)/dt = dir·(r − rotation de la vitesse) : on vise la rotation qui ferme l'écart en ~1/assist s
      const rWant = c.vRot + c.dir * T.assist * (tgt - cur);
      tau += T.inertia * T.yawDamp * (rWant - c.r);
    }
    if (Math.abs(beta) > T.maxAngle * 0.9) {
      // au-delà de l'angle maxi : couple qui ramène le nez dans l'axe du mouvement
      const over = Math.abs(beta) - T.maxAngle * 0.9;
      tau += T.inertia * (160 * over + 12 * Math.max(0, -c.r * Math.sign(beta))) * Math.sign(beta);
    }
    const u0 = c.u, v0 = c.v;
    c.r += (tau / T.inertia) * dt;
    c.u += du * dt;
    c.v += dv * dt;
    // Élan conservé : en dérapage avec les gaz, la glisse ne coûte qu'un peu de vitesse
    if (drifting && thr > 0 && c.u > 0) {
      const before = Math.hypot(u0, v0), after = Math.hypot(c.u, c.v);
      const floor = Math.min(before, top) * (1 - T.driftDecay * dt);
      if (after > 0.1 && after < floor) { c.u *= floor / after; c.v *= floor / after; }
    }
  }

  // Jamais de recul involontaire : seul le frein à l'arrêt fait reculer
  if (prev.u >= 0 && c.u < 0 && !(brk > 0 && prev.u <= 0.4)) c.u = 0;
  if (c.u < -T.reverseSpeed) c.u = -T.reverseSpeed;
  c.a += c.r * dt;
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
    const ready = c.state === 'grip' || c.stateT > 0.3;
    if (ready && !env.noDrift && c.u > T.driftMinSpeed && (ang > T.driftEnter || (hb && Math.abs(steerIn) > 0.3))) {
      c.state = 'drift';
      c.dir = ang > 0.08 ? -Math.sign(c.beta) : Math.sign(steerIn || c.r || 1);
      c.stateT = 0; c.gauge = 0; c.tier = 0; c.peak = 0; c.exitT = 0;
      c.events.push('enter');
    } else if (c.state === 'recover' && c.stateT > 0.3) { c.state = 'grip'; c.stateT = 0; c.dir = 0; }
  } else if (drifting) {
    c.peak = Math.max(c.peak, ang);
    // la jauge monte plus vite avec un angle franc et de la vitesse
    // (il faut vraiment glisser : frein à main tenu contre un mur, sans angle, ne charge rien)
    const sideways = -c.beta * c.dir > 0 ? ang : 0;
    if (sideways > 0.17) c.gauge += dt * (0.5 + 0.95 * Math.min(1, sideways / 0.7)) * clamp(c.u / 16, 0, 1);
    const tier = c.gauge >= T.tiers[2] ? 3 : c.gauge >= T.tiers[1] ? 2 : c.gauge >= T.tiers[0] ? 1 : 0;
    if (tier > c.tier) { c.tier = tier; c.events.push('tier'); }
    const small = ang < T.driftExit && c.stateT > 0.4 && !(hb && c.rearGrip < 0.9);
    c.exitT = small ? (c.exitT || 0) + dt : 0;
    const slow = c.u < T.driftMinSpeed * 0.6;
    if (slow || c.exitT >= T.exitHold || brk > 0.5) {
      if (c.tier && !slow && brk <= 0.5) c.boostOut = Math.max(c.boostOut, T.tierBoost[c.tier - 1]);
      c.state = 'recover'; c.stateT = 0; c.exitT = 0; c.gauge = 0; c.tier = 0;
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

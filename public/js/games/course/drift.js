// Turbo : physique du kart (modèle « bicyclette » à deux essieux), en mètres et secondes.
// Module sans DOM ni Three.js : utilisé par le jeu (course.js) et par les tests sans navigateur.
//
// Principe :
// - Chaque essieu a son angle de dérive (angle entre là où la roue pointe et là où elle va vraiment).
// - La force latérale d'un pneu suit une courbe qui monte avec cet angle, culmine (≈ 9° à l'avant,
//   11° à l'arrière), puis retombe : au-delà, le pneu glisse et tient moins (formule « magique » simplifiée).
// - Adhérence longitudinale (accélérer, freiner) et latérale (tourner) sont séparées, mais partagent la même
//   limite (cercle d'adhérence) : accélérer fort en virage fait décrocher l'arrière.
// - Dérapage « arcade », sur le principe des jeux de kart classiques, sans saut : bouton Dérapage tenu + une
//   direction = dérapage de ce côté (peu importe l'ordre), et ce côté reste verrouillé tant qu'on garde le bouton.
//   Pendant le dérapage, gauche/droite règlent la courbe : vers l'intérieur elle se resserre et le kart s'incline
//   davantage (la jauge monte plus vite) ; vers l'extérieur elle s'élargit jusqu'à presque une ligne droite et
//   le kart se remet presque droit, sans sortir du dérapage. L'élan est conservé.
//   Relâcher le bouton termine le dérapage : le kart se redresse et lâche son mini-turbo. Hors de la route, la
//   jauge ne monte pas. Pour enchaîner un nouveau dérapage, on relâche puis on réappuie.
// - Un couple stabilisateur tient l'angle de dérive sous ~60° : pas de tête-à-queue en conduite normale.
// - Jauge de dérapage : 3 paliers (bleu, orange, violet) qui donnent un mini-turbo à la sortie.
//
// Sensations (tout est continu : aucun réglage ne s'allume ou ne s'éteint d'un coup) :
// - Chaîne de direction : touche -> volant qui monte et revient à vitesse limitée (plus vite au retour)
//   -> courbe de réponse (douce au centre, franche au bout) -> angle des roues, plus petit à haute vitesse.
// - Pédales lissées (≈ 0,1 s) : poussée franche sans claquement, frein sans blocage de l'arrière.
// - Pneus avec relaxation (la force s'établit en quelques centimètres) : pas de saut d'accélération latérale.
// - Glisse involontaire : les roues avant suivent la direction réelle du mouvement (le volant pilote là où
//   l'on va, pas seulement le nez du kart) et un couple de rappel amorti ramène le nez dans l'axe sans
//   serpenter. L'aide monte en rampe avec l'angle de dérive : nulle en conduite normale.
// - Entrée et sortie de dérapage progressives : la rotation de la trajectoire et l'angle du kart ont une
//   vitesse et une accélération limitées, et partent de l'état réel du kart (lacet continu).
// - Garde-fous : variation maximale du lacet et de l'angle de dérive à chaque pas.

export const TUNING = {
  mass: 220, // kg (kart + pilote)
  inertia: 90, // moment d'inertie en lacet (kg·m²) : kart léger, réponse vive
  cgFront: 0.74, // distance centre de gravité -> essieu avant (m)
  cgRear: 0.8, // distance centre de gravité -> essieu arrière (m)
  g: 9.81,
  // Courbe des pneus (formule magique simplifiée : D·sin(C·atan(B·α − E·(B·α − atan(B·α))))).
  // Adhérence « arcade » (μ ≈ 4) : les karts tiennent des virages bien plus serrés qu'une vraie voiture.
  // Pic large (≈ 12°) et chute douce ensuite (moins de 1 % par degré) : pas de « falaise ».
  front: { mu: 3.75, B: 8.0, C: 1.45, E: -0.4 },
  rear: { mu: 4.55, B: 6.5, C: 1.5, E: -0.5 }, // arrière plus accrocheur : sous-vireur, donc stable
  relax: 0.285, // m : longueur de relaxation des pneus (la force latérale s'établit sur cette distance)
  // Direction : grand angle à basse vitesse, plus petit à haute vitesse (sinon tout part en toupie)
  vRef: 28.7, // m/s : vitesse de référence (vitesse max du jeu, sans turbo ni herbe)
  steerLow: 0.55, // rad à l'arrêt
  steerHigh: 0.22, // rad à pleine vitesse (l'avant reste près du pic d'adhérence)
  slipPeak: 0.21, // rad (≈ 11,5°) : dérive avant maxi demandée en vitesse (pic de la courbe du pneu avant)
  steerLock: 0.75, // rad : angle maxi des roues, aide au contre-braquage comprise
  steerRiseLow: 11.5, // /s : montée du volant (pleine course) à basse vitesse…
  steerRiseHigh: 8.5, // … et à pleine vitesse
  steerFall: 12, // /s : retour au centre (un peu plus rapide que la montée)
  steerExpo: 0.15, // courbe de réponse : 0 = linéaire ; plus haut = plus doux au centre
  wheelRate: 9.5, // rad/s : vitesse maxi des roues
  // Moteur et freins (assistés : sensation arcade, pas une simulation de transmission)
  accel: 26, // m/s² à bas régime
  // Freins (audit #7) : 40 m/s² (≈ 4 g, 100 km/h → 0 en 0,65 s) rendait le frein clavier impossible à doser.
  // Anciennes valeurs dans le préréglage « Sec ».
  brake: 22, // m/s²
  brakeRise: 8.3, // /s : la force de freinage monte en ≈ 0,12 s quand on garde S (freinage progressif au clavier)
  revDelay: 0.3, // s : pause à l'arrêt, frein enfoncé, avant la marche arrière
  reverseSpeed: 10, // m/s (36 km/h)
  overTop: 2, // 1/s : retour à la vitesse max après un turbo…
  overTopMax: 7, // … sans freiner plus fort que ça (m/s²)
  rolling: 0.13, // frottement au roulage sans gaz (1/s) ; avec coast : 100 → 50 km/h en ≈ 2,5 s en lâchant les gaz
  coast: 0.15, // frein moteur sans gaz (1/s) ; avant 0,45 : −50 % de vitesse en 1 s en lâchant les gaz
  pedalRise: 13, // /s : enfoncement des pédales (≈ 0,09 s)
  pedalFall: 16, // /s : relâchement
  brakeGripMax: 0.6, // part maxi de l'adhérence arrière prise par le frein (l'arrière ne décroche pas au freinage)
  // Garde-fous : variation maximale à chaque pas (hors chocs, qui passent par setWorldVel)
  yawAccMax: 38, // rad/s² : accélération de lacet
  betaRateMax: 4.5, // rad/s : vitesse de variation de l'angle de dérive
  // Glisse involontaire (hors dérapage voulu) : contre-braquage assisté et couple de rappel amorti
  csAssist: 0.9, // 0..1 : part du braquage qui suit la direction réelle du mouvement
  csLo: 0.12, // rad (≈ 7°) : l'aide commence ici…
  csHi: 0.26, // … et est complète ici (≈ 15°)
  alignK: 19, // 1/s² : rappel vers l'axe du mouvement
  alignD: 7.75, // 1/s : amortissement (pas de serpentage)
  pathDamp: 28, // 1/s : à haute vitesse, le lacet ne dépasse pas ce que la trajectoire suit
  yawDamp: 3.75, // 1/s : amortisseur de lacet toujours actif (réponse sans dépassement à haute vitesse)
  slideMem: 0.35, // s : l'aide reste un moment après la glisse (évite le coup de raquette de l'autre côté)
  // Dérapage (arcade)
  driftMinSpeed: 9, // m/s
  // Courbe du dérapage, en accélération latérale (m/s²) : vers l'extérieur / sans braquer / vers l'intérieur
  driftLat: [5, 24, 42],
  driftTurnMax: 2.3, // rad/s : rotation maxi de la trajectoire (basse vitesse)
  targetMin: 0.1, // angle du kart par rapport à sa trajectoire vers l'extérieur (≈ 6° : presque droit)…
  targetMid: 0.42, // … sans braquer (≈ 24°)…
  targetMax: 0.68, // … et vers l'intérieur (≈ 39°)
  angleRate: 2.7, // rad/s : vitesse maxi de changement de cet angle
  driftGain: 7, // 1/s : rapidité avec laquelle l'angle rejoint sa cible
  driftIn: 0.195, // s : entrée (la rotation et l'angle montent en douceur sur cette durée)
  driftOut: 0.27, // s : sortie (l'angle revient à zéro sur à peu près cette durée ; 0,23 avant l'audit #15)
  aidRamp: 30, // unités (≈ 2 m) : l'aide pour revenir sur la route monte sur cette distance hors du bord
  driftKick: 0.5, // m/s : petit écart latéral vers l'extérieur à l'entrée (arrondi)
  driftYawMax: 3.1, // rad/s : lacet maxi pendant l'entrée et la sortie (≈ 3° par pas de 1/60 s)
  driftSteerLag: 12, // 1/s : douceur du volant pendant le dérapage
  charge: [0.55, 1, 1.35], // vitesse de la jauge : vers l'extérieur / sans braquer / vers l'intérieur
  driftDecay: 0.04, // en dérapage avec les gaz, la vitesse baisse d'au plus 4 %/s (élan conservé)
  maxAngle: 1.06, // ≈ 61° : au-delà de 80 % de cet angle, un couple stabilisateur monte en rampe
  spinAngle: 1.45, // ≈ 83° : tête-à-queue (ne doit pas arriver en conduite normale)
  // Jauge (secondes de dérapage « pondérées ») et mini-turbos
  tiers: [0.75, 1.6, 2.7], // ≈ 0,6 / 1,2 / 2 s en braquant vers l'intérieur
  tierBoost: [0.5, 0.95, 1.9], // secondes de turbo à la sortie (violet 1,45 avant l'audit #5)
  groundW: 13.5, // rad/s : raideur du ressort qui suit le sol (tangage/roulis affichés) ; plus bas = plus doux
  lowSpeed: 3, // m/s : en dessous, modèle cinématique (pas de dérive), mélangé en douceur autour de ce seuil
  subStep: 1 / 240, // pas interne maximal (s) : même résultat à 30, 60 ou 144 images/s
};

// Réglages de base (« Dynamique » : à mi-chemin entre « Équilibré » et « Arcade nerveux ») et préréglages. Le panneau de réglage (F4 dans le jeu) modifie TUNING en direct.
const BASE = JSON.parse(JSON.stringify(TUNING));
export const PRESETS = {
  'Dynamique': {},
  'Équilibré': {
    steerRiseLow: 10, steerRiseHigh: 8, steerFall: 10, steerExpo: 0.2, wheelRate: 8, relax: 0.3,
    front: { mu: 3.6 }, rear: { mu: 4.4 }, steerHigh: 0.21, pedalRise: 11,
    csAssist: 0.85, alignK: 16, alignD: 7, driftIn: 0.21, driftOut: 0.26, angleRate: 2.6,
    pathDamp: 30, yawDamp: 4, slipPeak: 0.2, groundW: 12,
  },
  'Arcade nerveux': {
    steerRiseLow: 13, steerRiseHigh: 9, steerFall: 14, steerExpo: 0.1, wheelRate: 11, relax: 0.27,
    front: { mu: 3.9 }, rear: { mu: 4.7 }, steerHigh: 0.23, pedalRise: 15,
    csAssist: 0.95, alignK: 22, alignD: 8.5, driftIn: 0.18, driftOut: 0.2, driftYawMax: 3.1, angleRate: 2.8,
    pathDamp: 26, yawDamp: 3.5, slipPeak: 0.22, groundW: 15,
  },
  // anciens freins (avant l'audit) : frein très fort, gros frein moteur, marche arrière sans pause
  'Sec': { brake: 40, coast: 0.45, rolling: 0.25, brakeRise: 13, revDelay: 0 },
  'Glissant': {
    steerRiseLow: 8, steerRiseHigh: 7, steerFall: 8, steerExpo: 0.35, wheelRate: 6, relax: 0.4,
    front: { mu: 3.2 }, rear: { mu: 3.7 }, steerHigh: 0.19, pedalRise: 9,
    csAssist: 0.65, alignK: 10, alignD: 5, slideMem: 0.5, driftIn: 0.3, driftOut: 0.34, driftYawMax: 2.6, angleRate: 2.2,
    pathDamp: 34, yawDamp: 4.5, slipPeak: 0.18, groundW: 9,
  },
};
export function applyPreset(name, T = TUNING) {
  const p = PRESETS[name];
  if (!p) return false;
  const base = JSON.parse(JSON.stringify(BASE));
  for (const k of Object.keys(base)) {
    if (typeof base[k] === 'object') Object.assign(T[k], base[k], p[k] || {});
    else T[k] = p[k] ?? base[k];
  }
  return true;
}
// Curseurs du panneau de réglage : [clé, libellé, min, max, pas]
export const TUNING_SLIDERS = [
  ['steerRiseLow', 'Montée du volant (lent)', 3, 16, 0.5],
  ['steerRiseHigh', 'Montée du volant (vite)', 3, 14, 0.5],
  ['steerFall', 'Retour du volant', 4, 20, 0.5],
  ['steerExpo', 'Courbe de réponse', 0, 0.8, 0.05],
  ['steerHigh', 'Braquage à pleine vitesse', 0.14, 0.3, 0.01],
  ['yawAccMax', 'Limite : lacet (rad/s²)', 15, 80, 1],
  ['betaRateMax', 'Limite : dérive (rad/s)', 1.5, 10, 0.25],
  ['relax', 'Relaxation des pneus (m)', 0.05, 0.8, 0.05],
  ['brake', 'Freinage (m/s²)', 10, 45, 1],
  ['brakeRise', 'Montée du frein (/s)', 4, 20, 0.5],
  ['coast', 'Frein moteur sans gaz (/s)', 0, 0.6, 0.01],
  ['revDelay', 'Pause avant marche arrière (s)', 0, 0.8, 0.05],
  ['driftIn', 'Fondu entrée dérapage (s)', 0.08, 0.5, 0.01],
  ['driftOut', 'Fondu sortie dérapage (s)', 0.1, 0.5, 0.01],
  ['aidRamp', 'Aide retour route : distance (unités)', 0, 80, 5],
  ['csAssist', 'Contre-braquage assisté', 0, 1, 0.05],
  ['alignK', 'Couple de rappel', 0, 40, 1],
  ['alignD', 'Amortissement du rappel', 0, 16, 0.5],
  ['pathDamp', 'Amortissement de trajectoire', 0, 60, 1],
  ['yawDamp', 'Amortissement du lacet', 0, 10, 0.25],
  ['slipPeak', 'Limiteur de dérive avant (rad)', 0.1, 0.35, 0.01],
  ['groundW', 'Lissage du sol (raideur)', 5, 25, 0.5],
];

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
    sF: 0, // volant filtré (−1..1), avant la courbe de réponse
    thr: 0, brk: 0, // pédales filtrées (0..1)
    Ff: 0, Fr: 0, // forces latérales des pneus, avec relaxation (N)
    slideW: 0, // 0..1 : poids de l'aide en glisse involontaire (contre-braquage, rappel)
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
    hT: 0, cur: 0, curV: 0, // dérapage : rotation de la trajectoire, angle nez/trajectoire et sa vitesse
    hk: 0, kickT: 0, // petit écart latéral à l'entrée du dérapage
    hbT: 0, hbWas: false, armed: false, // bouton Dérapage tenu depuis ; appui pas encore utilisé
    dsteer: 0, // volant lissé pendant le dérapage
    shockT: 0, // temps restant après un choc pendant le dérapage (angle qui change plus doucement)
    boostOut: 0, // mini-turbo gagné à cette image (secondes), lu puis remis à 0 par le jeu
    events: [], // 'enter' | 'tier' | 'exit' | 'spin'
  };
}

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x));
// 0 en dessous de e0, 1 au-dessus de e1, courbe en S entre les deux (aucune marche)
export const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
// Rapproche x de want à vitesse limitée : `up` quand on s'éloigne de 0, `down` quand on y revient
const approach = (x, want, up, down, dt) => {
  const rate = want * x >= 0 && Math.abs(want) > Math.abs(x) ? up : down;
  return x + clamp(want - x, -rate * dt, rate * dt);
};

// input : { throttle 0..1, brake 0..1, steer −1..1 (+ = le cap augmente), handbrake bool (= bouton Dérapage) }
// env : { top m/s (vitesse max), grip 0..1 (herbe < 1), drag 1/s en plus, accelMul, noDrift }
// Le pas est découpé en sous-pas d'au plus T.subStep : le résultat ne dépend pas des images/s.
// Aucun hasard : mêmes entrées, même trajectoire.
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
  const thrIn = clamp(input.throttle || 0, 0, 1), brkIn = clamp(input.brake || 0, 0, 1);
  const hb = !!input.handbrake;
  c.hbT = hb ? (c.hbT || 0) + dt : 0;
  // chaque appui sur Dérapage peut lancer un dérapage (un seul) ; relâcher le désarme
  if (hb && !c.hbWas) c.armed = true;
  if (!hb) c.armed = false;
  c.hbWas = hb;

  // Pédales lissées : poussée franche (≈ 0,09 s) sans à-coup
  c.thr = approach(c.thr || 0, thrIn, T.pedalRise, T.pedalFall, dt);
  c.brk = approach(c.brk || 0, brkIn, T.brakeRise ?? T.pedalRise, T.pedalFall, dt);
  // temps passé à l'arrêt, frein enfoncé (la marche arrière attend revDelay)
  c.revT = brkIn > 0 && c.u <= 0.4 ? (c.revT || 0) + dt : 0;
  const thr = c.thr, brk = c.brk;

  // Chaîne de direction : volant à vitesse limitée -> courbe de réponse -> angle maxi selon la vitesse
  const kv = clamp(speed / T.vRef, 0, 1);
  c.sF = approach(c.sF || 0, steerIn, T.steerRiseLow + (T.steerRiseHigh - T.steerRiseLow) * kv, T.steerFall, dt);
  const curve = c.sF * (1 - T.steerExpo + T.steerExpo * c.sF * c.sF);
  const steerMax = T.steerLow + (T.steerHigh - T.steerLow) * Math.sqrt(kv);

  const drifting = c.state === 'drift', recovering = c.state === 'recover';
  const us = Math.max(Math.abs(c.u), 1.5);
  // Glisse involontaire : dérive de l'essieu arrière (nulle en virage normal, l'arrière accroche)
  const slipRear = Math.atan2(c.v - T.cgRear * c.r, us);
  const beta0 = Math.atan2(c.v, Math.max(0.5, Math.abs(c.u)));
  if (c.state === 'grip' && c.u > 2) {
    const now = smoothstep(T.csLo, T.csHi, Math.abs(slipRear)) * smoothstep(2, 5, c.u);
    c.slideW = Math.max(now, (c.slideW || 0) * Math.exp(-dt / T.slideMem));
  } else c.slideW = 0;
  // Direction relative au mouvement : en glisse, « volant au centre » = roues dans l'axe du mouvement
  const assist = T.csAssist * c.slideW * beta0;
  let want = clamp(curve * steerMax + assist, -T.steerLock, T.steerLock);
  // Limiteur de dérive avant : en vitesse, les roues ne braquent pas au-delà du pic d'adhérence par rapport
  // au mouvement réel de l'essieu avant (sinon le pneu sature : virage qui « dépasse » puis s'élargit)
  const wl = c.state === 'grip' ? smoothstep(5, 10, c.u) : 0;
  if (wl > 0) {
    const fa = Math.atan2(c.v + T.cgFront * c.r, us);
    want += (clamp(want, fa - T.slipPeak, fa + T.slipPeak) - want) * wl;
  }
  c.delta += clamp(want - c.delta, -T.wheelRate * dt, T.wheelRate * dt);

  if (!drifting) c.rearGrip += (1 - c.rearGrip) * Math.min(1, dt * 8);

  // Force longitudinale (assistée) : gaz, frein, marche arrière — continue partout
  const accelMul = env.accelMul ?? 1;
  let ax = T.accel * accelMul * thr * Math.max(0, 1 - Math.max(0, c.u) / (top * 1.15)) * clamp((top - c.u) / (0.04 * top), 0, 1);
  if (brk > 0 && c.u > -T.reverseSpeed) ax -= brk * (T.accel * 0.5 + (T.brake - T.accel * 0.5) * clamp(c.u, 0, 1)); // à l'arrêt : marche arrière
  if (c.u > top) ax -= Math.min(T.overTopMax, (c.u - top) * T.overTop); // au-dessus de la vitesse max (après un turbo) : retour doux
  ax -= c.u * ((T.rolling + T.coast * (1 - brk)) * (1 - thr) + (env.drag || 0));

  const Fzf = m * T.g * T.cgRear / L, Fzr = m * T.g * T.cgFront / L;
  // Part de l'adhérence arrière prise par l'accélération ou le frein (cercle d'adhérence), plafonnée :
  // freiner ne fait jamais décrocher l'arrière d'un coup
  const used = clamp(Math.abs(ax * m) / (T.rear.mu * Fzr * surf) * 0.45, 0, T.brakeGripMax);
  const rearCap = Math.sqrt(1 - used * used);

  if (drifting || recovering) {
    arcade(c, dt, env, T, { thr, brk, top, surf, steerIn, drifting, L, accelMul });
  } else {
    // Modèle bicyclette, mélangé en douceur au modèle cinématique à basse vitesse et en marche arrière
    const kin = c.u < -0.5 ? 1 : 1 - smoothstep(T.lowSpeed - 1, T.lowSpeed + 1, Math.abs(c.u));
    let u1 = c.u + ax * dt, v1 = c.v, r1 = c.r;
    if (kin < 1) {
      c.slipF = Math.atan2(c.v + T.cgFront * c.r, us) - c.delta;
      c.slipR = slipRear;
      const tf = -tyreCurve(c.slipF, T.front) * Fzf * surf;
      const tr = -tyreCurve(c.slipR, T.rear) * Fzr * surf * c.rearGrip * rearCap;
      // relaxation : la force rejoint sa valeur sur T.relax mètres parcourus
      const k = 1 - Math.exp(-dt / clamp(T.relax / Math.max(Math.abs(c.u), 1), 0.008, 0.04));
      c.Ff += (tf - c.Ff) * k;
      c.Fr += (tr - c.Fr) * k;
      const cd = Math.cos(c.delta), sd = Math.sin(c.delta);
      const du = ax - (c.Ff * sd) / m + c.v * c.r;
      const dv = (c.Ff * cd + c.Fr) / m - c.u * c.r;
      let rd = (T.cgFront * c.Ff * cd - T.cgRear * c.Fr) / T.inertia;
      // Couple stabilisateur près de l'angle maxi : monte en rampe (pas de seuil)
      const ab = Math.abs(beta0), sb = Math.sign(beta0);
      const ws = smoothstep(T.maxAngle * 0.8, T.maxAngle, ab);
      if (ws > 0) rd += ws * (160 * (ab - T.maxAngle * 0.8) + 12 * Math.max(0, -c.r * sb)) * sb;
      // Rappel amorti (ressort + amortisseur) vers l'axe du mouvement, seulement en glisse involontaire
      // + amortisseur de lacet léger, toujours actif (nul en ligne droite et en virage établi) : pas de dépassement
      // (sur la vitesse de dérive de l'essieu arrière : dα/dt = dβ/dt − b·dr/dt / u, résolu sans retard)
      const bdot = (c.u * dv - c.v * du) / Math.max(c.u * c.u + c.v * c.v, 1);
      const D = smoothstep(2, 5, c.u) * T.yawDamp + c.slideW * T.alignD;
      if (c.slideW > 0) rd += c.slideW * T.alignK * (1 + Math.abs(slipRear) / 0.5) * slipRear;
      // à haute vitesse, le lacet suit aussi la courbure réelle de la trajectoire (dβ/dt = ay/u − r)
      rd += smoothstep(10, 22, c.u) * T.pathDamp * bdot;
      rd = (rd + D * bdot) / (1 + (D * T.cgRear) / us);
      rd = clamp(rd, -T.yawAccMax, T.yawAccMax);
      r1 = c.r + rd * dt;
      u1 = c.u + du * dt;
      v1 = c.v + dv * dt;
      // l'angle de dérive ne change pas plus vite que T.betaRateMax
      if (speed > 2 && c.u > 0) {
        const b0 = Math.atan2(c.v, c.u), db = wrap(Math.atan2(v1, u1) - b0), lim = T.betaRateMax * dt;
        if (Math.abs(db) > lim) {
          const sp1 = Math.hypot(u1, v1), bb = b0 + Math.sign(db) * lim;
          u1 = sp1 * Math.cos(bb); v1 = sp1 * Math.sin(bb);
        }
      }
    } else { c.Ff = c.Fr = 0; c.slipF = c.slipR = 0; }
    if (kin > 0) {
      // le kart suit ses roues (pas de dérive), aucune instabilité possible
      r1 += ((c.u * Math.tan(c.delta)) / L - r1) * kin;
      v1 += (c.v * Math.exp(-12 * dt) - v1) * kin;
      u1 += (c.u + ax * dt - u1) * kin;
      if (kin >= 1) { c.slipF = c.slipR = 0; }
    }
    c.u = u1; c.v = v1; c.r = r1;
  }

  // Jamais de recul involontaire : seul le frein à l'arrêt fait reculer
  if (prev.u >= 0 && c.u < 0 && !(brkIn > 0 && prev.u <= 0.4 && c.revT >= (T.revDelay || 0))) c.u = 0;
  if (c.u < -T.reverseSpeed) c.u = -T.reverseSpeed;
  if (!(drifting || recovering)) c.a += c.r * dt;
  // Rotation de la direction du mouvement (rad/s), utile au maintien de l'angle de dérapage
  const vh = c.a + Math.atan2(c.v, c.u);
  if (speed > 1 && c.vh !== undefined) {
    c.vRot += (wrap(vh - c.vh) / dt - c.vRot) * Math.min(1, dt * 30);
  } else c.vRot = c.r;
  c.vh = vh;

  // État du dérapage
  c.beta = Math.atan2(c.v, Math.max(0.5, Math.abs(c.u)));
  const ang = Math.abs(c.beta);
  c.stateT += dt;
  if (c.state === 'grip' || c.state === 'recover') {
    // entrée : bouton Dérapage tenu (appui pas encore utilisé) + une direction, assez de vitesse
    const ready = c.state === 'grip' || c.stateT > 0.06;
    if (ready && hb && c.armed && !env.noDrift && c.u > T.driftMinSpeed && Math.abs(steerIn) > 0.3) {
      c.state = 'drift';
      c.armed = false;
      c.dir = Math.sign(steerIn);
      c.dsteer = steerIn; c.shockT = 0;
      c.stateT = 0; c.gauge = 0; c.tier = 0; c.peak = 0;
      // on part de l'état réel du kart : lacet et angle continus
      const h = c.a + Math.atan2(c.v, c.u) - (c.hk || 0);
      const hr = Number.isFinite(c.vRot) ? c.vRot : c.r;
      c.cur = c.dir * wrap(c.a - h);
      c.hT = hr;
      c.curV = c.dir * (c.r - hr);
      c.kickT = 0;
      c.events.push('enter');
    }
  } else if (c.state === 'drift') {
    c.peak = Math.max(c.peak, ang);
    // la jauge monte avec le temps passé en dérapage, plus vite en braquant vers l'intérieur
    // (hors de la route, contre un mur ou presque à l'arrêt, elle ne monte pas)
    const into = clamp(c.dsteer * c.dir, -1, 1);
    const [cOut, cMid, cIn] = T.charge;
    const rate = into < 0 ? cMid + (cMid - cOut) * into : cMid + (cIn - cMid) * into;
    if (-c.beta * c.dir > 0.04 && surf >= 0.85) c.gauge += dt * rate * clamp((c.u - 6) / 10, 0, 1);
    const tier = c.gauge >= T.tiers[2] ? 3 : c.gauge >= T.tiers[1] ? 2 : c.gauge >= T.tiers[0] ? 1 : 0;
    if (tier > c.tier) { c.tier = tier; c.events.push('tier'); }
    const slow = Math.hypot(c.u, c.v) < T.driftMinSpeed * 0.6;
    if (!hb || slow || brkIn > 0.5) {
      // bouton relâché : mini-turbo selon le palier atteint (rien si l'on freine ou si l'on a calé)
      if (c.tier && !slow && brkIn <= 0.5) c.boostOut = Math.max(c.boostOut, T.tierBoost[c.tier - 1]);
      c.state = 'recover'; c.stateT = 0; c.gauge = 0; c.tier = 0;
      c.events.push('exit');
    }
  } else if (c.state === 'spin') {
    c.r *= Math.exp(-3 * dt);
    if (c.stateT > 0.8) { c.state = 'grip'; c.stateT = 0; c.dir = 0; }
  }
  if (ang > T.spinAngle && c.state !== 'spin' && Math.abs(c.u) > 2) {
    c.state = 'spin'; c.stateT = 0; c.gauge = 0; c.tier = 0; c.hk = 0;
    c.events.push('spin');
  }

  // Garde-fous : une valeur invalide (division par zéro…) remet l'état précédent, à l'arrêt en lacet
  if (!Number.isFinite(c.a + c.u + c.v + c.r + c.delta + c.rearGrip + c.vRot + c.gauge + c.sF + c.Ff + c.Fr + c.hT + c.curV + c.hk)) {
    c.a = Number.isFinite(prev.a) ? prev.a : 0; c.u = Number.isFinite(prev.u) ? prev.u : 0;
    c.v = 0; c.r = 0; c.delta = 0; c.sF = 0; c.rearGrip = 1; c.state = 'grip'; c.dir = 0;
    c.Ff = c.Fr = 0; c.hT = c.cur = c.curV = c.hk = 0; c.slideW = 0;
    c.vRot = 0; c.vh = undefined; c.slipF = c.slipR = 0; c.beta = 0; c.gauge = 0; c.tier = 0; c.stateT = 0;
  }
}

// Dérapage arcade (et redressement à la sortie) : la trajectoire tourne d'elle-même du côté verrouillé ;
// le volant règle la courbe et l'angle du kart. On travaille sur la vitesse (norme + direction) et sur
// l'angle entre le nez et la trajectoire, puis on revient aux vitesses avant/côté du modèle.
// La rotation de la trajectoire (hT) et l'angle (cur) ont une vitesse et une accélération limitées :
// l'entrée et la sortie se font en fondu (T.driftIn, T.driftOut), le lacet reste sous T.driftYawMax.
function arcade(c, dt, env, T, o) {
  const { thr, brk, top, surf, drifting } = o;
  let sp = Math.hypot(c.u, c.v);
  const a0 = c.a;
  let h = c.a + Math.atan2(c.v, c.u) - (c.hk || 0); // direction du mouvement (hors petit écart d'entrée)
  const shocked = c.vh === undefined && c.stateT > 0; // vitesse changée hors du modèle (mur, choc)
  // vitesse : les gaz la maintiennent, la glisse en coûte un peu
  sp += T.accel * o.accelMul * thr * Math.max(0, 1 - sp / (top * 1.15)) * clamp((top - sp) / (0.04 * top), 0, 1) * dt;
  if (sp > top) sp -= Math.min(T.overTopMax, (sp - top) * T.overTop) * dt;
  sp -= sp * ((T.rolling + T.coast) * (1 - thr) + (env.drag || 0) + (drifting ? T.driftDecay : 0)) * dt;
  if (!drifting) sp -= brk * T.brake * dt;
  sp = Math.max(0, sp);
  // angle actuel du kart par rapport à sa trajectoire (positif = nez tourné vers l'intérieur)
  let cur = clamp(c.dir * wrap(c.a - h), -0.3, T.maxAngle * 0.95);
  let hk = 0, handoff = false;
  if (drifting) {
    if (shocked) { c.shockT = 0.3; c.curV *= 0.5; }
    c.shockT = Math.max(0, (c.shockT || 0) - dt);
    c.dsteer += (o.steerIn - c.dsteer) * Math.min(1, dt * T.driftSteerLag); // volant lissé
    const into = clamp(c.dsteer * c.dir, -1, 1); // −1 vers l'extérieur … +1 vers l'intérieur
    const [lo, mid, hi] = T.driftLat;
    const lat = (into < 0 ? mid + (mid - lo) * into : mid + (hi - mid) * into) * Math.max(0.6, surf);
    const turnT = c.dir * Math.min(T.driftTurnMax, lat / Math.max(sp, 6));
    const tgt = into < 0 ? T.targetMid + (T.targetMid - T.targetMin) * into : T.targetMid + (T.targetMax - T.targetMid) * into;
    // trajectoire : rejoint sa rotation cible en ≈ T.driftIn
    const turnAcc = (3 * T.driftTurnMax) / T.driftIn;
    c.hT += clamp((turnT - c.hT) * (1 - Math.exp((-3 * dt) / T.driftIn)), -turnAcc * dt, turnAcc * dt);
    // angle : ressort amorti critique (≈ 90 % de la cible en T.driftIn), vitesse limitée
    const w = (3.9 / T.driftIn) * (c.shockT > 0 ? 0.6 : 1);
    const accIn = (4 * T.targetMax) / (T.driftIn * T.driftIn); // accélération angulaire bornée : pas d'à-coup
    c.curV += clamp(w * w * (tgt - cur) - 2 * w * c.curV, -accIn, accIn) * dt;
    const rate = T.angleRate * (c.shockT > 0 ? 0.45 : 1);
    c.curV = clamp(c.curV, -rate, rate);
    const yaw = c.hT + c.dir * c.curV;
    if (Math.abs(yaw) > T.driftYawMax) c.curV = c.dir * (Math.sign(yaw) * T.driftYawMax - c.hT);
    cur += c.curV * dt;
    h += c.hT * dt;
    // petit écart latéral vers l'extérieur à l'entrée (arrondi, sans à-coup)
    c.kickT = (c.kickT || 0) + dt;
    const tk = T.driftIn;
    if (c.kickT < tk) hk = -c.dir * Math.asin(clamp((T.driftKick * Math.sin((Math.PI * c.kickT) / tk) ** 2) / Math.max(sp, 6), -0.2, 0.2));
    c.a = h + c.dir * cur;
    c.rearGrip = 0.55;
  } else {
    // redressement : l'angle revient à 0 en ≈ T.driftOut (60 % par la trajectoire, 40 % par le nez)
    const lim = Math.min(1.4, 36 / Math.max(sp, 6)) * surf;
    const turnG = clamp((sp * Math.tan(c.delta)) / o.L, -lim, lim);
    const turnAcc = (3 * T.driftTurnMax) / T.driftOut;
    c.hT += clamp((turnG - c.hT) * (1 - Math.exp((-3 * dt) / T.driftOut)), -turnAcc * dt, turnAcc * dt);
    const w = 3.9 / T.driftOut;
    const accOut = (4 * T.targetMax) / (T.driftOut * T.driftOut);
    c.curV += clamp(w * w * (0 - cur) - 2 * w * c.curV, -accOut, accOut) * dt;
    c.curV = clamp(c.curV, -T.angleRate * 1.3, T.angleRate * 1.3);
    const yaw = c.hT + 0.4 * c.dir * c.curV;
    if (Math.abs(yaw) > T.driftYawMax) c.curV = (Math.sign(yaw) * T.driftYawMax - c.hT) / (0.4 * c.dir);
    const dcur = c.curV * dt;
    cur += dcur;
    h += c.hT * dt - 0.6 * c.dir * dcur;
    c.a = h + c.dir * cur;
    if ((Math.abs(cur) < 0.015 && Math.abs(c.curV) < 0.4) || c.stateT > T.driftOut * 3) handoff = true;
  }
  const rel = h + hk - c.a;
  c.u = sp * Math.cos(rel);
  c.v = sp * Math.sin(rel);
  c.r = wrap(c.a - a0) / dt;
  c.cur = cur; c.hk = hk;
  c.slipF = 0; c.slipR = Math.atan2(c.v, Math.max(0.5, Math.abs(c.u)));
  if (handoff) {
    // retour au modèle bicyclette : forces des pneus déjà établies pour ce virage (pas de saut)
    c.state = 'grip'; c.stateT = 0; c.dir = 0; c.hk = 0; c.curV = 0;
    const ay = sp * c.hT, L = o.L;
    c.Ff = (T.mass * ay * T.cgRear) / L / Math.max(0.5, Math.cos(c.delta));
    c.Fr = (T.mass * ay * T.cgFront) / L;
  }
}

// Vitesse du kart dans le repère du monde
export function worldVel(c) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a);
  return [fx * c.u - fy * c.v, fy * c.u + fx * c.v];
}
// Reprend la vitesse du monde (après un choc contre un mur, une voiture…).
// Un vrai choc = la direction ou la norme de la vitesse change nettement (pas une pente).
export function setWorldVel(c, vx, vy) {
  const fx = Math.cos(c.a), fy = Math.sin(c.a);
  const u = vx * fx + vy * fy, v = -vx * fy + vy * fx;
  const sp0 = Math.hypot(c.u, c.v), sp1 = Math.hypot(u, v);
  const turn = sp0 > 1 && sp1 > 1 ? Math.abs(wrap(Math.atan2(v, u) - Math.atan2(c.v, c.u))) : 0;
  if (turn > 0.03 || Math.abs(sp1 - sp0) > 0.6) { c.vh = undefined; c.vRot = c.r; }
  c.u = u;
  c.v = v;
}

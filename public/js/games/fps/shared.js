// Arène : données partagées entre le navigateur et le serveur.
// La carte est une liste de blocs (boîtes alignées sur les axes) :
// [minX, minY, minZ, maxX, maxY, maxZ, matériau]. Unité : le mètre.

export const PLAYER = {
  // Collision : cylindre de rayon 0,45 m, approché par une boîte de même surface (demi-côté 0,40 m).
  half: 0.4,
  height: 1.8,
  eye: 1.6, // hauteur des yeux
  crouchHeight: 1.1,
  crouchEye: 0.95,
  maxHp: 100,
};

// Zones de tir : boîtes autour des pieds, tournées avec le joueur. [demi-largeur x, bas, demi-profondeur z, haut]
// Tête 0,52 m de côté, torse 0,65 x 0,72 x 0,40 m, jambes 0,58 x 0,65 x 0,35 m.
export const HITBOX = {
  stand: { head: [0.26, 1.37, 0.26, 1.89], body: [0.325, 0.65, 0.2, 1.37], legs: [0.29, 0, 0.175, 0.65] },
  crouch: { head: [0.26, 0.78, 0.26, 1.3], body: [0.325, 0.3, 0.22, 0.79], legs: [0.29, 0, 0.32, 0.3] },
};
export const ZONES = ['head', 'body', 'legs']; // ordre de priorité (multiplicateur le plus fort d'abord)

// Le karambit : coup rapide (clic gauche) ou coup puissant (clic droit, très fort dans le dos).
function knife(id, name, short) {
  return {
    id, name, short, slot: 3, melee: true, knife: true, fireDelay: 400, damage: 50, headDamage: 50, legDamage: 50, mag: 0, reloadMs: 0, range: 2.2,
    heavyDelay: 850, heavyDamage: 85, heavyBack: 150, heavyRange: 2.0,
    auto: true, scope: false, adsFov: 65, recoil: 0, speed: 1.15,
    spread: { base: 0, move: 0, air: 0, bloom: 0, bloomMax: 0, ads: 1 },
  };
}

const DEG = Math.PI / 180;
// Armes. Chaque classe a son arme principale + le pistolet + le karambit.
// Dispersion (rayon, en radians) : au jugé en mouvement jusqu'à 4,5°, en visée (clic droit) 0 : la balle part au centre.
export const WEAPONS = [
  {
    id: 'ar', name: "Fusil d'assaut", short: 'Fusil', slot: 1, fireDelay: 100, damage: 23, headDamage: 34, legDamage: 16, mag: 30, reloadMs: 1400, range: 150,
    auto: true, scope: false, adsFov: 65, recoil: 0.8 * DEG, speed: 0.95,
    spread: { base: 1 * DEG, move: 3.5 * DEG, air: 2 * DEG, bloom: 0.4 * DEG, bloomMax: 2 * DEG, ads: 0 },
  },
  {
    id: 'sniper', name: 'Sniper', slot: 1, fireDelay: 920, damage: 105, headDamage: 200, legDamage: 65, mag: 3, reloadMs: 1800, range: 300,
    auto: false, scope: true, adsFov: 35, recoil: 4 * DEG, speed: 0.9,
    spread: { base: 3 * DEG, move: 1.5 * DEG, air: 3 * DEG, bloom: 0, bloomMax: 0, ads: 0 },
  },
  {
    id: 'smg', name: 'Mitraillette', slot: 1, fireDelay: 65, damage: 14, headDamage: 24, legDamage: 10, mag: 35, reloadMs: 1300, range: 90,
    auto: true, scope: false, adsFov: 65, recoil: 0.55 * DEG, speed: 1.05,
    spread: { base: 1.5 * DEG, move: 3 * DEG, air: 2 * DEG, bloom: 0.3 * DEG, bloomMax: 2 * DEG, ads: 0 },
  },
  {
    id: 'pistol', name: 'Pistolet', short: 'Pistolet', slot: 2, fireDelay: 150, damage: 20, headDamage: 30, legDamage: 15, mag: 10, reloadMs: 1100, range: 120,
    auto: false, scope: false, adsFov: 65, recoil: 1.6 * DEG, speed: 1,
    spread: { base: 0.8 * DEG, move: 3.7 * DEG, air: 2 * DEG, bloom: 0.6 * DEG, bloomMax: 2 * DEG, ads: 0 },
  },
  knife('karambit', 'Karambit', 'Karambit'),
];
export const WEAPON = WEAPONS[0];
export const PISTOL = 3;
export const KNIVES = [4]; // un seul couteau : le karambit
export const KNIFE = KNIVES[0];
// Changement d'arme : 90 ms pour baisser l'arme, 110 ms pour lever la nouvelle (on ne peut pas tirer entre les deux).
export const SWITCH_DOWN = 90;
export const SWITCH_MS = 200;

// Classes (touche B pour changer, appliqué à la manche suivante).
export const CLASSES = [
  { name: "Fusil d'assaut", desc: 'Polyvalent, précis à moyenne distance.', primary: 0 },
  { name: 'Mitraillette', desc: 'Petite, tire très vite. On court plus vite.', primary: 2 },
  { name: 'Sniper', desc: 'Une balle dans la tête suffit. Clic droit : lunette.', primary: 1 },
];
export const loadout = (cls, knifeIdx = 0) => [CLASSES[cls]?.primary ?? 0, PISTOL, KNIVES[knifeIdx] ?? KNIFE];

export const RULES = {
  roundEndMs: 3000, // pause entre deux manches
  countdownMs: 3000, // compte à rebours au début de chaque manche
  respawnMs: 2000, // réapparition (chacun pour soi, entraînement)
  protectMs: 1500,
};

// Modes de jeu. En manches : une équipe gagne la manche quand l'autre est entièrement éliminée.
export const MODES = {
  duel: { name: 'Duel', desc: '1 contre 1, en manches', rounds: true, teams: true, roundsToWin: 10, roundMs: 120000, max: 2 },
  equipes: { name: 'Équipes', desc: '2 contre 2 (jusqu’à 4 contre 4), en manches', rounds: true, teams: true, roundsToWin: 7, roundMs: 150000, max: 8 },
  ffa: { name: 'Chacun pour soi', desc: 'Tout le monde contre tout le monde, on réapparaît', rounds: false, teams: false, killsToWin: 25, timeMs: 240000, max: 8 },
};
export const MODE_IDS = Object.keys(MODES);

// ---------- construction des cartes ----------
// Outils communs : bloc simple, bloc + son jumeau symétrique (carte équitable), escaliers, conteneurs, maisons.
function builder() {
  const B = [];
  const box = (x0, y0, z0, x1, y1, z1, m = 'concrete') =>
    B.push([Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), m]);
  const swap = { teamA: 'teamB', teamB: 'teamA' };
  // Symétrie centrale : (x, z) -> (-x, -z). Chaque camp a exactement le même terrain.
  const sym = (x0, y0, z0, x1, y1, z1, m = 'concrete') => {
    box(x0, y0, z0, x1, y1, z1, m);
    box(-x0, y0, -z0, -x1, y1, -z1, swap[m] || m);
  };
  // Escalier qui descend depuis (x, z) dans la direction (dx, dz) : marches de 50 cm au plus.
  const stairs = (x, z, dx, dz, width, top, put = sym, stepD = 0.6, m = 'step') => {
    const count = Math.ceil(top / 0.5 - 1e-6), stepH = top / count;
    for (let i = 0; i < count - 1; i++) {
      const h = top - stepH * (i + 1);
      const a = i * stepD, b = (i + 1) * stepD;
      if (dx !== 0) put(x + dx * a, 0, z - width / 2, x + dx * b, h, z + width / 2, m);
      else put(x - width / 2, 0, z + dz * a, x + width / 2, h, z + dz * b, m);
    }
  };
  // Conteneur maritime (6 x 2,4 x 2,6 m), éventuellement empilé.
  const cont = (x, z, alongZ, levels = 1, m = 'c1', put = sym) => {
    const hx = alongZ ? 1.2 : 3, hz = alongZ ? 3 : 1.2;
    const mats = ['c1', 'c2', 'c3', 'c4'];
    for (let l = 0; l < levels; l++) put(x - hx, l * 2.6, z - hz, x + hx, (l + 1) * 2.6, z + hz, l ? mats[(mats.indexOf(m) + 2) % 4] : m);
  };
  // Mur percé d'ouvertures (portes, fenêtres) le long de x (à z fixe) ou de z (à x fixe).
  const T = 0.3;
  const wallRun = (axis, fixed, a, b, h, openings, m, put = sym) => {
    const seg = (u0, u1, y0, y1) => {
      if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
      if (axis === 'x') put(u0, y0, fixed - T / 2, u1, y1, fixed + T / 2, m);
      else put(fixed - T / 2, y0, u0, fixed + T / 2, y1, u1, m);
    };
    let cur = a;
    for (const o of [...openings].sort((p, q) => p.at - q.at)) {
      const o0 = o.at - o.w / 2, o1 = o.at + o.w / 2;
      seg(cur, o0, 0, h);
      seg(o0, o1, 0, o.y0 ?? 0);
      seg(o0, o1, o.y1 ?? 2.3, h);
      cur = o1;
    }
    seg(cur, b, 0, h);
  };
  const door = (at, w = 1.6) => ({ at, w, y0: 0, y1: 2.3 });
  const win = (at, w = 1.4) => ({ at, w, y0: 1.1, y1: 2.1 });
  // Maison : 4 murs (ouvertures par côté : s = z0, n = z1, w = x0, e = x1) + toit plat.
  // roof = 'open' : escalier intérieur le long du mur nord, toit accessible avec un muret autour.
  const house = (x0, z0, x1, z1, h, m, open, roof = 'flat', put = sym) => {
    wallRun('x', z0, x0 - T / 2, x1 + T / 2, h, open.s || [], m, put);
    wallRun('x', z1, x0 - T / 2, x1 + T / 2, h, open.n || [], m, put);
    wallRun('z', x0, z0 + T / 2, z1 - T / 2, h, open.w || [], m, put);
    wallRun('z', x1, z0 + T / 2, z1 - T / 2, h, open.e || [], m, put);
    const top = h + 0.25;
    const X0 = x0 - T / 2, X1 = x1 + T / 2, Z0 = z0 - T / 2, Z1 = z1 + T / 2;
    if (roof !== 'open') { put(X0, h, Z0, X1, top, Z1, 'slab'); return; }
    const sx0 = x0 + T / 2, sx1 = sx0 + 0.6 * (Math.ceil(top / 0.5 - 1e-6) - 1);
    const sz1 = z1 - T / 2 - 0.05, sz0 = sz1 - 1.4;
    stairs(sx1, (sz0 + sz1) / 2, -1, 0, 1.4, top, put);
    put(X0, h, Z0, X1, top, sz0, 'slab');
    put(sx1, h, sz0, X1, top, Z1, 'slab');
    // muret autour du toit
    put(X0, top, Z0, X1, top + 1, Z0 + 0.25, 'concrete');
    put(X0, top, Z1 - 0.25, X1, top + 1, Z1, 'concrete');
    put(X0, top, Z0 + 0.25, X0 + 0.25, top + 1, Z1 - 0.25, 'concrete');
    put(X1 - 0.25, top, Z0 + 0.25, X1, top + 1, Z1 - 0.25, 'concrete');
  };
  // Murs d'enceinte
  const enclose = (hx, hz, h, m = 'wall') => {
    box(-hx - 1, 0, -hz - 1, hx + 1, h, -hz, m);
    box(-hx - 1, 0, hz, hx + 1, h, hz + 1, m);
    box(-hx - 1, 0, -hz, -hx, h, hz, m);
    box(hx, 0, -hz, hx + 1, h, hz, m);
  };
  return { B, box, sym, stairs, cont, wallRun, door, win, house, enclose };
}

// Points d'apparition : [x, y, z] (le joueur regarde vers le centre). Le camp B est le symétrique du camp A.
function spawnSet(a, extra) {
  const yaw = (p) => (p[0] || p[2] ? Math.atan2(p[0], p[2]) : 0);
  const mk = (p) => [p[0], p[1], p[2], yaw(p)];
  const mirror = (p) => [-p[0], p[1], -p[2]];
  const A = a.map(mk), Bs = a.map((p) => mk(mirror(p)));
  const E = [];
  for (const p of extra) { E.push(mk(p)); if (p[0] || p[2]) E.push(mk(mirror(p))); }
  return { a: A, b: Bs, ffa: [...A, ...Bs, ...E] };
}

function buildHangar() {
  const { B, box, sym, stairs } = builder();
  // Sol et murs extérieurs
  box(-24, -1, -18, 24, 0, 18, 'floor');
  box(-25, 0, -19, 25, 7, -18, 'wall');
  box(-25, 0, 18, 25, 7, 19, 'wall');
  box(-25, 0, -18, -24, 7, 18, 'wall');
  box(24, 0, -18, 25, 7, 18, 'wall');

  // Plateforme centrale (2 m de haut) + escaliers + petites protections dessus
  box(-3, 0, -3, 3, 2, 3, 'metal');
  stairs(3, 0, 1, 0, 3, 2);
  sym(-2.6, 2, 1.4, -1.6, 2.9, 2.6, 'crate');

  // Passerelles le long des murs nord et sud (3 m de haut)
  sym(-8, 0, 14, 8, 3, 18, 'metal');
  stairs(8, 16, 1, 0, 3.6, 3);
  sym(-6.5, 3, 14, -3.5, 3.9, 14.5, 'concrete');
  sym(2, 3, 14, 4.5, 3.9, 14.5, 'concrete');

  // Murs qui forment des couloirs
  sym(-14, 0, 6.5, -7, 3.2, 7.5, 'concrete');
  sym(-14, 0, -9, -13, 3.2, -3, 'concrete');

  // Piliers
  sym(-10, 0, -12.5, -9, 7, -11.5, 'wall');
  sym(-19, 0, 13, -18, 7, 14, 'wall');

  // Caisses (1 m : on peut sauter dessus ; 1,5 m : non)
  sym(-18, 0, -3.2, -16.5, 1.5, -1.7, 'crate');
  sym(-16.5, 0, -3.2, -15.5, 1, -2.2, 'crate');
  sym(-18.5, 0, 5, -17, 1.5, 6.5, 'crate');
  sym(-8.5, 0, -9.5, -6.5, 1.2, -8.5, 'crate');
  sym(-7, 0, 1.5, -5.5, 1.5, 3, 'crate');
  sym(-7, 0, 3, -6, 1, 4, 'crate');
  sym(-12, 0, 10.5, -10.5, 1.5, 12, 'crate');
  sym(-1, 0, 8, 1, 1.2, 9, 'crate');
  sym(-1, 1.2, 8.2, 0.2, 2.4, 9, 'crate');

  // Fûts le long des murs (décor, on ne peut pas les traverser)
  sym(-23.6, 0, -17.6, -22.4, 0.95, -16.4, 'barrels');
  sym(-14.6, 0, 16.8, -13.4, 0.95, 18, 'barrels');

  // Abris aux points d'apparition (couleur de l'équipe)
  sym(-22.5, 0, -7, -21.5, 2.4, -4.5, 'teamA');
  sym(-22.5, 0, 4.5, -21.5, 2.4, 7, 'teamA');

  return B;
}

// Port : grande cour de conteneurs, plateforme au centre, conteneurs empilés pour se cacher ou prendre de la hauteur.
function buildPort() {
  const { B, box, sym, stairs, cont, enclose } = builder();
  box(-42, -1, -30, 42, 0, 30, 'floor');
  enclose(42, 30, 5);

  // Ligne de conteneurs devant chaque zone d'apparition (avec des passages de 8 m)
  cont(-31, -24, true, 2, 'c1');
  cont(-31, -10, true, 1, 'c2');
  cont(-31, 4, true, 2, 'c3');
  cont(-31, 18, true, 1, 'c4');
  stairs(-32.2, -10, -1, 0, 2, 2.6); // escaliers pour monter sur les conteneurs simples
  stairs(-32.2, 18, -1, 0, 2, 2.6);

  // Plateforme centrale (2,6 m) + 4 escaliers + caisses dessus
  box(-4, 0, -4, 4, 2.6, 4, 'metal');
  stairs(4, 0, 1, 0, 3, 2.6);
  stairs(-1.5, 4, 0, 1, 3, 2.6);
  sym(-3.6, 2.6, 2.4, -2.4, 3.6, 3.6, 'crate');

  // Conteneurs du milieu
  cont(-12, 10, false, 2, 'c3');
  cont(-12, -9, false, 1, 'c1');
  stairs(-15, -9, -1, 0, 2.4, 2.6);
  cont(-22, 0, true, 1, 'c4');
  cont(-20, 22, false, 2, 'c2');
  cont(-8, 22, false, 1, 'c4');
  cont(-20, -20, true, 1, 'c3');
  cont(-6, -20, false, 2, 'c2');
  cont(-2, 27, false, 1, 'c1');

  // Caisses, fûts, blocs de béton
  sym(-26, 0, -16, -24.5, 1.2, -14.5, 'crate');
  sym(-25, 0, 10, -23.5, 1.5, 11.5, 'crate');
  sym(-14, 0, 16, -12.8, 1, 17.2, 'crate');
  sym(-6, 0, -12, -4.8, 1.2, -10.8, 'crate');
  sym(-17, 0, -14, -15.8, 1, -12.8, 'crate');
  sym(-41.6, 0, -29.6, -40.4, 0.95, -28.4, 'barrels');
  sym(-27, 0, 27.5, -25.8, 0.95, 28.7, 'barrels');
  sym(-14, 0, 4, -12.8, 0.95, 5.2, 'barrels');
  sym(-37, 0, -3, -36.4, 1.1, 1, 'concrete');

  // Abris aux points d'apparition
  sym(-38.5, 0, -16, -37.5, 2.4, -13, 'teamA');
  sym(-38.5, 0, 9, -37.5, 2.4, 12, 'teamA');
  return B;
}

// Quartier : rues, place avec fontaine, maisons où l'on peut entrer (et monter sur le toit), voitures.
function buildQuartier() {
  const { B, box, sym, house, door, win, enclose } = builder();
  box(-40, -1, -30, 40, 0, 30, 'road');
  enclose(40, 30, 6, 'brick');

  // Maison avec toit accessible (escalier intérieur)
  house(-34, 10, -24, 20, 3.2, 'plaster', {
    s: [door(-29), win(-26)], e: [door(15), win(12)], w: [door(13)], n: [win(-26)],
  }, 'open');
  // Immeuble (bloc plein) et maison de briques
  sym(-34, 0, -20, -24, 7, -8, 'facade');
  sym(-18, 0, 18, -11, 5, 28, 'brick');
  house(-18, -28, -10, -20, 3.2, 'brick', { n: [door(-14), win(-11.8)], e: [door(-24)], w: [win(-24)] });

  // Place centrale : fontaine + statue, bacs à fleurs
  box(-1.5, 0, -1.5, 1.5, 0.8, 1.5, 'concrete');
  box(-0.4, 0.8, -0.4, 0.4, 2.6, 0.4, 'concrete');
  sym(-7, 0, 4, -3, 0.9, 4.6, 'concrete');
  sym(-7, 0, -6, -6.4, 0.9, -2, 'concrete');

  // Voitures garées, caisses, fûts
  sym(-22.1, 0, 5.1, -17.9, 1.45, 6.9, 'car');
  sym(-6.9, 0, -16.1, -5.1, 1.45, -11.9, 'car');
  sym(-31, 0, -26.9, -26.8, 1.45, -25.1, 'car');
  sym(-14, 0, 2, -12.5, 1.2, 3.5, 'crate');
  sym(-19, 0, -4, -17.6, 1.5, -2.6, 'crate');
  sym(-8, 0, 26, -6.8, 0.95, 27.2, 'barrels');
  sym(-10.5, 0, -10.5, -8, 2.6, -8, 'plaster'); // kiosque

  // Abris aux points d'apparition
  sym(-39.6, 0, -14, -38.6, 2.2, -11, 'teamA');
  sym(-39.6, 0, 11, -38.6, 2.2, 14, 'teamA');
  return B;
}

export const MAPS = [
  {
    id: 'hangar', name: 'Hangar', size: 'petite', theme: 'hangar', modes: ['duel'],
    bounds: [-24, -18, 24, 18],
    boxes: buildHangar(),
    spawns: spawnSet([[-20.5, 0, 0], [-20.5, 0, -11], [-20.5, 0, 10]], [[0, 2, 0], [-11, 0, 0], [0, 3, 16.5]]),
  },
  {
    id: 'port', name: 'Port', size: 'grande', theme: 'port', modes: ['equipes', 'ffa'],
    bounds: [-42, -30, 42, 30],
    boxes: buildPort(),
    spawns: spawnSet([[-40, 0, -20], [-40, 0, -6], [-40, 0, 6], [-40, 0, 20]], [[0, 2.6, 0], [-14, 0, 0], [-28, 0, 25], [-10, 0, 27]]),
  },
  {
    id: 'quartier', name: 'Quartier', size: 'grande', theme: 'ville', modes: ['ffa', 'equipes'],
    bounds: [-40, -30, 40, 30],
    boxes: buildQuartier(),
    spawns: spawnSet([[-37, 0, -25], [-37, 0, -4], [-37, 0, 4], [-37, 0, 25]], [[-29, 0, 15], [-14, 0, -14], [-14, 0, 12], [-22, 0, 0], [-5, 0, 25]]),
  },
];
// Carte proposée par défaut pour chaque mode
export const defaultMap = (mode) => Math.max(0, MAPS.findIndex((m) => m.modes[0] === mode));

// Options du salon (choisies par l'hôte avant de lancer la partie)
export const OPTIONS = [
  { key: 'mode', label: 'Mode', choices: MODE_IDS.map((id) => [id, MODES[id].name]) },
  { key: 'map', label: 'Carte', choices: MAPS.map((m, i) => [String(i), `${m.name} (${m.size})`]) },
];

// ---------- lancers de rayons ----------
// o = origine [x,y,z], d = direction normalisée. Renvoie la distance t (ou Infinity).

export function rayBox(o, d, b, maxT = Infinity) {
  let tmin = 0, tmax = maxT, axis = -1, sign = 0;
  for (let i = 0; i < 3; i++) {
    const lo = b[i], hi = b[i + 3];
    if (Math.abs(d[i]) < 1e-9) {
      if (o[i] < lo || o[i] > hi) return { t: Infinity };
      continue;
    }
    const inv = 1 / d[i];
    let t1 = (lo - o[i]) * inv, t2 = (hi - o[i]) * inv;
    let s = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = i; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return { t: Infinity };
  }
  if (axis < 0) return { t: Infinity }; // origine dans la boîte
  const n = [0, 0, 0];
  n[axis] = sign;
  return { t: tmin, n };
}

export function rayMap(map, o, d, maxT = Infinity) {
  let best = { t: Infinity, n: null };
  for (const b of map.boxes) {
    const r = rayBox(o, d, b, Math.min(maxT, best.t));
    if (r.t < best.t) best = r;
  }
  return best;
}

export function raySphere(o, d, c, r) {
  const ox = o[0] - c[0], oy = o[1] - c[1], oz = o[2] - c[2];
  const b = ox * d[0] + oy * d[1] + oz * d[2];
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : Infinity;
}

// Tir sur un joueur dont les pieds sont en p = [x, y, z], tourné de yaw (crouch = accroupi).
// Toutes les zones traversées avant maxT comptent : on garde la plus forte (tête > torse > jambes).
export function rayPlayer(o, d, p, crouch = false, yaw = 0, maxT = Infinity) {
  // On passe dans le repère du joueur (rotation de -yaw autour de y).
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const rx = o[0] - p[0], rz = o[2] - p[2];
  const lo = [rx * c - rz * s, o[1] - p[1], rx * s + rz * c];
  const ld = [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
  const H = crouch ? HITBOX.crouch : HITBOX.stand;
  for (const zone of ZONES) {
    const [hx, y0, hz, y1] = H[zone];
    const t = rayBox(lo, ld, [-hx, y0, -hz, hx, y1, hz], maxT).t;
    if (t < maxT) return { t, zone, head: zone === 'head' };
  }
  return null;
}

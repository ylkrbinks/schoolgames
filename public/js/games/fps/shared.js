// Arène : données partagées entre le navigateur et le serveur.
// La carte est une liste de blocs (boîtes alignées sur les axes) :
// [minX, minY, minZ, maxX, maxY, maxZ, matériau]. Unité : le mètre.

export const PLAYER = {
  half: 0.35, // demi-largeur de la boîte de collision
  height: 1.8,
  eye: 1.6, // hauteur des yeux
  crouchHeight: 1.25,
  crouchEye: 1.05,
  maxHp: 100,
};

// Zones de tir (le serveur s'en sert pour savoir si un tir touche).
export const HITBOX = {
  bodyHalf: 0.42,
  bodyTop: 1.42,
  headY: 1.62,
  headR: 0.22,
  crouchDrop: 0.42, // accroupi : tout le haut du corps descend de 42 cm
};

// Armes. Chaque classe a son arme principale + le pistolet lourd + le couteau.
export const WEAPONS = [
  {
    id: 'ar', name: "Fusil d'assaut", slot: 1, fireDelay: 100, damage: 20, headDamage: 45, mag: 30, reloadMs: 1600, range: 150,
    auto: true, scope: false, adsFov: 54, recoil: 0.016, speed: 1,
    spread: { base: 0.004, move: 0.018, air: 0.045, bloom: 0.007, bloomMax: 0.045, ads: 0.35 },
  },
  {
    id: 'sniper', name: 'Sniper', slot: 1, fireDelay: 900, damage: 85, headDamage: 150, mag: 5, reloadMs: 2100, range: 300,
    auto: false, scope: true, adsFov: 20, recoil: 0.07, speed: 0.95,
    spread: { base: 0.05, move: 0.05, air: 0.09, bloom: 0, bloomMax: 0, ads: 0.004 },
  },
  {
    id: 'smg', name: 'Mitraillette', slot: 1, fireDelay: 65, damage: 14, headDamage: 28, mag: 35, reloadMs: 1300, range: 90,
    auto: true, scope: false, adsFov: 62, recoil: 0.011, speed: 1.06,
    spread: { base: 0.008, move: 0.01, air: 0.03, bloom: 0.005, bloomMax: 0.04, ads: 0.5 },
  },
  {
    id: 'pistol', name: 'Pistolet lourd', slot: 2, fireDelay: 280, damage: 34, headDamage: 70, mag: 7, reloadMs: 1500, range: 120,
    auto: false, scope: false, adsFov: 62, recoil: 0.05, speed: 1.04,
    spread: { base: 0.006, move: 0.02, air: 0.05, bloom: 0.012, bloomMax: 0.03, ads: 0.4 },
  },
  {
    id: 'knife', name: 'Karambit', slot: 3, melee: true, fireDelay: 450, damage: 50, headDamage: 100, mag: 0, reloadMs: 0, range: 2.3,
    auto: true, scope: false, adsFov: 78, recoil: 0, speed: 1.1,
    spread: { base: 0, move: 0, air: 0, bloom: 0, bloomMax: 0, ads: 1 },
  },
];
export const WEAPON = WEAPONS[0];
export const PISTOL = 3, KNIFE = 4;
export const SWITCH_MS = 350;

// Classes (touche B pour changer, appliqué à la manche suivante).
export const CLASSES = [
  { name: "Fusil d'assaut", desc: 'Polyvalent, précis à moyenne distance.', primary: 0 },
  { name: 'Mitraillette', desc: 'Petite, tire très vite. On court plus vite.', primary: 2 },
  { name: 'Sniper', desc: 'Une balle dans la tête suffit. Clic droit : lunette.', primary: 1 },
];
export const loadout = (cls) => [CLASSES[cls]?.primary ?? 0, PISTOL, KNIFE];

export const RULES = {
  roundsToWin: 10, // premier à 10 manches
  roundMs: 120000, // durée max d'une manche
  roundEndMs: 3000, // pause entre deux manches
  countdownMs: 3000, // compte à rebours au début de chaque manche
  respawnMs: 2000, // (entraînement seul)
  protectMs: 1500,
};

function buildHangar() {
  const B = [];
  const box = (x0, y0, z0, x1, y1, z1, m = 'concrete') =>
    B.push([Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), m]);
  const swap = { teamA: 'teamB', teamB: 'teamA' };
  // Symétrie centrale : chaque bloc a son jumeau de l'autre côté (carte équitable).
  const sym = (x0, y0, z0, x1, y1, z1, m = 'concrete') => {
    box(x0, y0, z0, x1, y1, z1, m);
    box(-x0, y0, -z0, -x1, y1, -z1, swap[m] || m);
  };
  // Escalier qui descend depuis (x, z) dans la direction (dx, dz).
  const stairs = (x, z, dx, dz, width, top, stepH = 0.5, stepD = 0.6, m = 'step') => {
    const n = Math.round(top / stepH) - 1;
    for (let i = 0; i < n; i++) {
      const h = top - stepH * (i + 1);
      const a = i * stepD, b = (i + 1) * stepD;
      if (dx !== 0) sym(x + dx * a, 0, z - width / 2, x + dx * b, h, z + width / 2, m);
      else sym(x - width / 2, 0, z + dz * a, x + width / 2, h, z + dz * b, m);
    }
  };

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

export const MAPS = [
  {
    name: 'Hangar',
    boxes: buildHangar(),
    // Points d'apparition : [x, y, z, angle]. Les 3 premiers côté A, les 3 suivants côté B.
    spawns: [
      [-20.5, 0, 0, -Math.PI / 2], [-20.5, 0, -11, -Math.PI / 2], [-20.5, 0, 10, -Math.PI / 2],
      [20.5, 0, 0, Math.PI / 2], [20.5, 0, 11, Math.PI / 2], [20.5, 0, -10, Math.PI / 2],
    ],
  },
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

// Tir sur un joueur dont les pieds sont en p = [x, y, z] (crouch = accroupi).
export function rayPlayer(o, d, p, crouch = false) {
  const drop = crouch ? HITBOX.crouchDrop : 0;
  const head = raySphere(o, d, [p[0], p[1] + HITBOX.headY - drop, p[2]], HITBOX.headR);
  const h = HITBOX.bodyHalf;
  const body = rayBox(o, d, [p[0] - h, p[1], p[2] - h, p[0] + h, p[1] + HITBOX.bodyTop - drop, p[2] + h]).t;
  if (head === Infinity && body === Infinity) return null;
  if (head <= body + 0.05) return { t: head, head: true };
  return { t: body, head: false };
}

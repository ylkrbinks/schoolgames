// Arène : données partagées entre le navigateur et le serveur.
import { GRID_MAPS } from './maps/grids.js';
import { COMPILED, WEAPON_ORDER, CLASS_DEFS, COMMON, SECONDARY, MELEE } from './weapons.js';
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

// ---------- armes et classes : tout vient de weapons.js ----------
// WEAPONS[i] : indice i = numéro d'arme envoyé sur le réseau. On ajoute quelques champs pratiques pour le moteur.
export const WEAPONS = WEAPON_ORDER.map((id) => {
  const w = COMPILED[id];
  const melee = w.kind === 'melee';
  return {
    ...w,
    melee,
    range: melee ? w.range : COMMON.hitscanRange,
    auto: w.fire.mode === 'auto',
    scope: !!w.ads?.scope,
    zoom: w.ads?.zoom ?? 1,
    speed: w.move,
    pellets: w.fire.pellets || 1,
    // Couteau : taille au clic gauche (fireDelay), estoc au clic droit (heavy*)
    ...(melee ? {
      fireDelay: w.attacks.slash.time * 1000,
      heavyDelay: w.attacks.stab.time * 1000,
      heavyRange: w.attacks.stab.range,
    } : {}),
  };
});
export const WEAPON_INDEX = Object.fromEntries(WEAPON_ORDER.map((id, i) => [id, i]));
export const PISTOL = WEAPON_INDEX[SECONDARY];
export const KNIFE = WEAPON_INDEX[MELEE];
// Changement d'arme : on baisse l'arme en main, puis on lève la nouvelle (on ne peut pas tirer entre les deux).
export const SWITCH_DOWN = COMMON.swapDown * 1000;
export const SWITCH_MS = COMMON.swapTime * 1000;

// Classes (touche B pour changer) : arme principale + pistolet + couteau.
export const CLASSES = CLASS_DEFS.map((c) => ({ id: c.id, name: c.name, desc: c.desc, primary: WEAPON_INDEX[c.weapon] }));
export const loadout = (cls) => [CLASSES[cls]?.primary ?? 0, PISTOL, KNIFE];

export const RULES = {
  warmupMs: 30000, // échauffement au début de la partie (rien ne compte)
  warmRespawnMs: 1000,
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

// ---------- cartes ----------
// Un point d'apparition posé sur une fine couche (route, pelouse) est remonté sur son dessus.
function liftSpawns(map) {
  const fix = (p) => {
    for (const b of map.boxes) {
      if (b[7] || p[0] < b[0] || p[0] > b[3] || p[2] < b[2] || p[2] > b[5]) continue;
      if (b[1] <= p[1] + 0.01 && b[4] > p[1] && b[4] - p[1] < 0.1) p[1] = b[4];
    }
  };
  for (const l of [map.spawns.a, map.spawns.b, map.spawns.ffa]) l.forEach(fix);
  return map;
}

// Tous les blocs ont la même forme (8 cases, pente = 0 si aucune) : le moteur JavaScript garde ainsi les
// fonctions de collision optimisées (lire une case absente les ralentissait à chaque pas de physique).
function normBoxes(map) {
  for (const b of map.boxes) { b[6] ??= 'concrete'; if (b[7] === undefined) b[7] = 0; }
  return map;
}

// Chacun pour soi : dix départs loin les uns des autres et jamais en vue l'un de l'autre (sinon on se fait tirer
// dessus dès la première seconde). Choisis parmi les cases de sol dégagées de la grille.
function spreadSpawns(map) {
  const [x0, z0, x1, z1] = map.bounds, W = map.cell, eye = PLAYER.eye, pad = 0.75, free = [];
  for (let z = z0 + W / 2; z < z1; z += W) for (let x = x0 + W / 2; x < x1; x += W) {
    let ground = false;
    if (map.boxes.every((b) => {
      if (x > b[0] && x < b[3] && z > b[2] && z < b[5] && Math.abs(b[4]) < 0.01) ground = true;
      return b[4] < 0.05 || b[1] > 2.2 || x + pad <= b[0] || x - pad >= b[3] || z + pad <= b[2] || z - pad >= b[5];
    }) && ground) free.push([x, 0, z, Math.atan2(x, z)]);
  }
  // seulement les cases reliées à pied au camp des rouges : jamais un recoin fermé
  const near = (p, q) => Math.abs(p[0] - q[0]) + Math.abs(p[2] - q[2]) < W + 0.1;
  const open = [free.find((p) => near(p, map.spawns.a[0]))];
  for (const p of open) if (p) for (const q of free) if (!open.includes(q) && near(p, q)) open.push(q);
  const far = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]);
  const sees = (p, q) => { const L = far(p, q) || 1; return rayMap(map, [p[0], eye, p[2]], [(q[0] - p[0]) / L, 0, (q[2] - p[2]) / L], L).t >= L; };
  const out = [map.spawns.a[0], map.spawns.b[0]];
  let list = open.filter((p) => p && out.every((q) => !sees(p, q)));
  while (out.length < 10 && list.length) {
    const best = list.reduce((m, p) => { const d = Math.min(...out.map((q) => far(p, q))); return d > m.d ? { p, d } : m; }, { d: 0 }).p;
    out.push(best);
    list = list.filter((p) => p !== best && !sees(p, best));
  }
  map.spawns.ffa = out;
  return map;
}

// Cartes jouables. Les anciennes sont rangées dans maps/archives.js (faciles à remettre).
export const MAPS = [
  ...GRID_MAPS,
].map(liftSpawns).map(normBoxes).map(spreadSpawns);
// Carte proposée par défaut pour chaque mode
// Taille des cartes selon le mode : 1 contre 1 et 2 contre 2 sur les petites et moyennes, chacun pour soi à partir des moyennes.
export const MODE_SIZES = { duel: ['petite', 'moyenne'], equipes: ['petite', 'moyenne'], ffa: ['moyenne', 'grande', 'très grande'] };
export const mapFits = (map, mode) => (MODE_SIZES[mode] ?? []).includes(map.size);
// Index des cartes prévues pour un mode
export const mapsForMode = (mode) => MAPS.map((m, i) => (mapFits(m, mode) ? i : -1)).filter((i) => i >= 0);
// Carte proposée par défaut pour chaque mode : celle faite pour ce mode en priorité, sinon la première de la bonne taille
export const defaultMap = (mode) => {
  const ok = mapsForMode(mode);
  return ok.find((i) => MAPS[i].modes[0] === mode) ?? ok[0] ?? 0;
};

// Équipes (rouges = 0, bleus = 1) : chacun dans celle qu'il a choisie au salon s'il y a de la place,
// les autres complètent la plus petite. Le salon s'en sert aussi pour montrer d'avance qui sera où.
export function assignTeams(ids, pref = () => -1) {
  const cap = Math.ceil(ids.length / 2), size = [0, 0], out = new Map();
  for (const id of ids) {
    const t = pref(id);
    if ((t === 0 || t === 1) && size[t] < cap) { out.set(id, t); size[t] += 1; }
  }
  for (const id of ids) if (!out.has(id)) { const t = size[0] <= size[1] ? 0 : 1; out.set(id, t); size[t] += 1; }
  return out;
}

// Options du salon (choisies par l'hôte avant de lancer la partie)
export const OPTIONS = [
  { key: 'mode', label: 'Mode', choices: MODE_IDS.map((id) => [id, MODES[id].name]) },
  { key: 'map', label: 'Carte', choices: MAPS.map((m, i) => [String(i), `${m.name} (${m.size})`]) },
];

// ---------- lancers de rayons ----------
// o = origine [x,y,z], d = direction normalisée. Renvoie la distance t (ou Infinity).

// Dessus d'une pente à la position (x, z) (borné aux extrémités). Bloc normal : son dessus.
export function rampTop(b, x, z) {
  const d = b[7];
  if (!d) return b[4];
  const ax = d[1] === 'x' ? 0 : 2, lo = b[ax], hi = b[ax + 3];
  let u = (Math.min(hi, Math.max(lo, ax === 0 ? x : z)) - lo) / (hi - lo);
  if (d[0] === '-') u = 1 - u;
  return b[1] + (b[4] - b[1]) * u;
}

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
  let n = null;
  if (axis >= 0) { n = [0, 0, 0]; n[axis] = sign; }
  if (b[7]) {
    // Pente : la boîte coupée par le plan incliné (on garde le dessous : f(p) <= 0).
    const ax = b[7][1] === 'x' ? 0 : 2, s = b[7][0] === '-' ? -1 : 1;
    const k = (b[4] - b[1]) / (b[ax + 3] - b[ax]);
    const foot = s > 0 ? b[ax] : b[ax + 3];
    const f0 = o[1] - b[1] - k * s * (o[ax] - foot);
    const fd = d[1] - k * s * d[ax];
    if (Math.abs(fd) < 1e-12) {
      if (f0 > 0) return { t: Infinity };
    } else {
      const tp = -f0 / fd;
      if (fd > 0) { if (tp < tmax) tmax = tp; } else if (tp > tmin) {
        tmin = tp;
        const l = Math.hypot(1, k);
        n = [0, 0, 0]; n[1] = 1 / l; n[ax] = (-k * s) / l;
      }
      if (tmin > tmax) return { t: Infinity };
    }
  }
  if (!n) return { t: Infinity }; // origine dans le bloc
  return { t: tmin, n };
}

export function rayMap(map, o, d, maxT = Infinity) {
  let best = { t: Infinity, n: null };
  for (const b of map.boxes) {
    const r = rayBox(o, d, b, Math.min(maxT, best.t));
    if (r.t < best.t) { best = r; best.m = b[6]; } // m : matériau touché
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

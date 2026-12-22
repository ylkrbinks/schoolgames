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

// ---------- construction des cartes ----------
// Outils communs : bloc simple, bloc + son jumeau symétrique (carte équitable), escaliers, conteneurs, maisons.
function builder() {
  const B = [];
  // dir (facultatif) : le bloc est une pente qui monte vers '+x', '-x', '+z' ou '-z'.
  const box = (x0, y0, z0, x1, y1, z1, m = 'concrete', dir) => {
    const b = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), m];
    if (dir) b.push(dir);
    B.push(b);
  };
  const swap = { teamA: 'teamB', teamB: 'teamA' };
  const flip = { '+x': '-x', '-x': '+x', '+z': '-z', '-z': '+z' };
  // Symétrie centrale : (x, z) -> (-x, -z). Chaque camp a exactement le même terrain.
  const sym = (x0, y0, z0, x1, y1, z1, m = 'concrete', dir) => {
    box(x0, y0, z0, x1, y1, z1, m, dir);
    box(-x0, y0, -z0, -x1, y1, -z1, swap[m] || m, dir && flip[dir]);
  };
  // Pente (rampe, berge, dune) : monte de y0 à y1 dans la direction dir.
  const ramp = (x0, y0, z0, x1, y1, z1, m, dir, put = sym) => put(x0, y0, z0, x1, y1, z1, m, dir);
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
  const wallRun = (axis, fixed, a, b, h, openings, m, put = sym, base = 0) => {
    const seg = (u0, u1, y0, y1) => {
      if (u1 - u0 < 0.01 || y1 - y0 < 0.01) return;
      y1 = Math.min(y1, h);
      if (y1 - y0 < 0.01) return;
      if (axis === 'x') put(u0, base + y0, fixed - T / 2, u1, base + y1, fixed + T / 2, m);
      else put(fixed - T / 2, base + y0, u0, fixed + T / 2, base + y1, u1, m);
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
  // Bâtiment : murs (ouvertures par côté : s = z0, n = z1, w = x0, e = x1), toit plat,
  // parapet autour du toit avec des passages (o.gaps) là où arrivent les escaliers, pentes et passerelles.
  const bldg = (x0, z0, x1, z1, h, m, open = {}, o = {}, put = sym) => {
    const base = o.base || 0;
    wallRun('x', z0, x0 - T / 2, x1 + T / 2, h, open.s || [], m, put, base);
    wallRun('x', z1, x0 - T / 2, x1 + T / 2, h, open.n || [], m, put, base);
    wallRun('z', x0, z0 + T / 2, z1 - T / 2, h, open.w || [], m, put, base);
    wallRun('z', x1, z0 + T / 2, z1 - T / 2, h, open.e || [], m, put, base);
    const top = base + h + 0.25;
    const X0 = x0 - T / 2, X1 = x1 + T / 2, Z0 = z0 - T / 2, Z1 = z1 + T / 2;
    put(X0, base + h, Z0, X1, top, Z1, o.roof || 'roof');
    if (o.parapet === 0) return top;
    const ph = o.parapet || 1.1, g = o.gaps || {};
    const gaps = (list) => (list || []).map((q) => ({ at: q.at, w: q.w, y0: 0, y1: 99 }));
    wallRun('x', z0, X0, X1, ph, gaps(g.s), m, put, top);
    wallRun('x', z1, X0, X1, ph, gaps(g.n), m, put, top);
    wallRun('z', x0, Z0 + T, Z1 - T, ph, gaps(g.w), m, put, top);
    wallRun('z', x1, Z0 + T, Z1 - T, ph, gaps(g.e), m, put, top);
    return top;
  };
  // Palmier (le tronc arrête les balles et les joueurs), dans un bac ou planté dans le sable.
  const palm = (x, z, y = 0, planter = true, put = sym) => {
    if (planter) put(x - 0.7, y, z - 0.7, x + 0.7, y + 0.6, z + 0.7, 'planter');
    put(x - 0.18, y, z - 0.18, x + 0.18, y + 4.6, z + 0.18, 'trunk');
  };
  return { B, box, sym, ramp, stairs, cont, wallRun, door, win, house, bldg, palm, enclose };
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

// Les trois cartes sont dessinées pour le mouvement : pentes pour prendre de la vitesse en glissade,
// caisses et toits pour prendre de la hauteur, trois chemins par camp, et une symétrie centrale (équitable).

// Skatepark : petite arène pour le duel. Pyramide à quatre pentes au centre, tremplins devant les
// zones de départ (on décolle vers le milieu), gradins en hauteur le long des grands murs.
function buildSkatepark() {
  const { B, box, sym, ramp, stairs, enclose, palm } = builder();
  box(-22, -1, -15, 22, 0, 15, 'park');
  enclose(22, 15, 5, 'mural');

  // Pyramide centrale : plateau de 1,6 m et une pente sur chaque côté
  box(-2, 0, -2, 2, 1.6, 2, 'paintY');
  ramp(-5, 0, -2, -2, 1.6, 2, 'paintB', '+x');
  ramp(-2, 0, 2, 2, 1.6, 5, 'paintR', '-z');
  sym(-5, 0, 2, -3.4, 0.5, 3.6, 'ledge'); // petits blocs dans les coins de la pyramide
  sym(3.4, 0, 2, 5, 0.5, 3.6, 'ledge');

  // Gradins (2,2 m) le long des murs nord et sud : pente au milieu, escaliers aux deux bouts, murets
  sym(-15, 0, 12, 15, 2.2, 15, 'deck');
  ramp(-3.5, 0, 8, 3.5, 2.2, 12, 'paintG', '+z');
  stairs(15, 13.5, 1, 0, 3, 2.2);
  stairs(-15, 13.5, -1, 0, 3, 2.2);
  sym(-14.5, 2.2, 12, -9, 3.25, 12.4, 'mural');
  sym(6, 2.2, 12, 11, 3.25, 12.4, 'mural');

  // Tremplins devant chaque zone de départ : bloc de 2,2 m (abri vu du milieu) + pente derrière
  sym(-15, 0, -4, -13, 2.2, 4, 'paintR');
  ramp(-18.5, 0, -4, -15, 2.2, 4, 'paintB', '+x');

  // Entre les deux : banc, barre de slide, petit module avec sa pente, palmier
  sym(-10.5, 0, 4.5, -7, 0.55, 5.5, 'ledge');
  sym(-12, 0, -4.6, -7, 0.7, -4.4, 'rail');
  sym(-10.5, 0, -11.5, -6.5, 1.2, -9, 'paintG');
  ramp(-10.5, 0, -9, -6.5, 1.2, -6, 'paintY', '-z');
  palm(-9, 1.2);
  ramp(-14, 0, 6.6, -12, 0.9, 8.4, 'paintR', '+x'); // petit tremplin : on décolle vers le milieu

  // Caisses près des zones de départ, repères de couleur d'équipe
  sym(-20.2, 0, 6, -19, 1.2, 7.2, 'crate');
  sym(-20.2, 0, -7.2, -19, 1.2, -6, 'crate');
  sym(-21.6, 0, -11.5, -21, 2.6, -8.5, 'teamA');
  sym(-21.6, 0, 8.5, -21, 2.6, 11.5, 'teamA');
  return B;
}

// Médina : village du désert. Ruelles, maisons où l'on entre, toits reliés par une passerelle,
// place avec fontaine et étals, terrasses de départ avec une longue pente vers la rue du milieu.
function buildMedina() {
  const { B, box, sym, ramp, stairs, enclose, wallRun, door, win, bldg, palm } = builder();
  box(-32, -1, -22, 32, 0, 22, 'sand');
  enclose(32, 22, 7, 'stuccoB');

  // Terrasse de départ (1,2 m) et pente vers la rue du milieu
  sym(-32, 0, -10, -26, 1.2, 10, 'tile');
  ramp(-26, 0, -5.8, -22, 1.2, 5.8, 'tile', '-x');
  sym(-26.6, 1.2, -10, -26, 3.4, -9.4, 'teamA');
  sym(-26.6, 1.2, 9.4, -26, 3.4, 10, 'teamA');

  // Deux maisons par camp, toit accessible par un escalier extérieur
  bldg(-22, 6, -14, 14, 3.2, 'stuccoA', { s: [door(-18)], n: [door(-18)], e: [door(10)], w: [win(10)] },
    { gaps: { e: [{ at: 12.25, w: 1.5 }], w: [{ at: 13, w: 2 }] } });
  stairs(-22.15, 13, -1, 0, 2, 3.45);
  bldg(-22, -14, -14, -6, 3.2, 'stuccoC', { n: [door(-18)], s: [door(-18)], e: [door(-10)], w: [win(-10)] },
    { gaps: { w: [{ at: -13, w: 2 }] } });
  stairs(-22.15, -13, -1, 0, 2, 3.45);
  // Porte de la ville entre les deux maisons : trois arches
  const arch = (at) => ({ at, w: 2.2, y0: 0, y1: 2.8 });
  wallRun('z', -14, -5.85, 5.85, 4.2, [arch(-3.6), arch(0), arch(3.6)], 'stuccoB');

  // Longues maisons au nord et au sud de la place : pente le long de la façade jusqu'au toit,
  // passerelle en bois vers le toit de la maison voisine
  bldg(-6, 11, 6, 18, 3.5, 'stuccoA', { s: [door(3)], n: [door(-2)], w: [door(15)], e: [win(15)] },
    { gaps: { s: [{ at: -1.5, w: 3 }], w: [{ at: 12.25, w: 1.5 }] } });
  ramp(-7, 0, 9.35, 0, 3.75, 10.85, 'tile', '+x');
  sym(-13.85, 3.35, 11.5, -6.15, 3.6, 13, 'plank');
  wallRun('z', -10, 18, 22, 4.5, [{ at: 20, w: 2.4, y0: 0, y1: 2.8 }], 'stuccoB');

  // Place : fontaine, étals, palmiers
  box(-1.6, 0, -1.6, 1.6, 0.7, 1.6, 'fountain');
  box(-0.35, 0.7, -0.35, 0.35, 2.4, 0.35, 'fountain');
  sym(-6, 0, -6.5, -3.5, 1.1, -5.5, 'stall');
  sym(-6, 0, 5.5, -3.5, 1.1, 6.5, 'stall');
  palm(-9, 8.5);
  palm(-9, -8.5);

  // Couverts dans les rues : charrette, jarres, caisses (empilées : on peut monter)
  sym(-11.8, 0, -3.6, -10.4, 1.2, -1.2, 'cart');
  sym(-12.9, 0, 2.2, -12.1, 1, 3, 'jar');
  sym(-12.9, 0, 3.2, -12.1, 1, 4, 'jar');
  sym(-12.6, 0, 15.5, -11.4, 1.2, 16.7, 'crate');
  sym(-8.5, 0, 19, -7.3, 1.2, 20.2, 'crate');
  sym(-8.4, 1.2, 19.1, -7.4, 2.2, 20.1, 'crate');
  sym(-12.4, 0, -17.6, -10.9, 1.5, -16.1, 'crate');
  sym(-8, 0, -20.6, -7.2, 1, -19.8, 'jar');
  sym(-29, 1.2, -1, -28, 2.2, 1, 'crate');
  return B;
}

// Lagon : île tropicale. Un lagon creusé au milieu (de l'eau jusqu'à la taille), une tour de guet sur
// l'îlot central avec deux pentes en bois, cabanes sur pilotis, dunes pour décoller, bateaux.
function buildLagon() {
  const { B, box, sym, ramp, enclose, bldg, door, win, palm } = builder();
  box(-40, -2.2, -28, 40, -1.2, 28, 'sand'); // fond du lagon
  sym(-40, -1.2, 8, 40, 0, 28, 'sand');
  sym(-40, -1.2, -8, -14, 0, 8, 'sand');
  ramp(-14, -1.2, -8, -10, 0, 8, 'sand', '-x'); // berge en pente : on glisse jusque dans l'eau
  enclose(40, 28, 7, 'rock');

  // Îlot et tour de guet (3,3 m), une pente en bois depuis chaque rive
  box(-3.5, -1.2, -3.5, 3.5, 0.3, 3.5, 'sand');
  box(-2.5, 0.3, -2.5, 2.5, 3.3, 2.5, 'tower');
  ramp(-1.2, 0, 2.5, 1.2, 3.3, 8, 'plank', '-z');
  sym(-2.4, 3.3, -2.4, -1.4, 4.3, -1.4, 'crate');
  // Pontons qui traversent le lagon, bateaux
  sym(-14, -0.3, 4, -3.5, 0, 6, 'plank');
  sym(-9.5, -1.2, -6.6, -5.5, -0.3, -5, 'boat');
  sym(-12, 0, 20, -7, 1, 21.6, 'boat');

  // Cabane sur pilotis (plateforme à 2,7 m, pente d'accès), on passe dessous
  sym(-30, 2.4, 14, -24, 2.7, 20, 'plank');
  for (const [x, z] of [[-30, 14], [-24, 14], [-30, 20], [-24, 20], [-27, 14], [-27, 20]]) sym(x - 0.15, 0, z - 0.15, x + 0.15, 2.4, z + 0.15, 'post');
  bldg(-29.5, 15, -25.5, 19, 2.4, 'hut', { e: [door(17)], w: [win(17)], n: [win(-27.5)], s: [win(-27.5)] },
    { base: 2.7, roof: 'thatch', parapet: 0 });
  ramp(-24, 0, 15.2, -18, 2.7, 16.8, 'plank', '-x');

  // Cabane au sol, toit plat accessible par deux caisses
  bldg(-28, -22, -22, -16, 3, 'hut', { n: [door(-25)], e: [door(-17.3)], w: [win(-19)] },
    { roof: 'plank', parapet: 0.9, gaps: { e: [{ at: -19.9, w: 1.6 }] } });
  // (caisses gardées à leur taille quand la carte est agrandie : placées pour toucher le mur une fois agrandie)
  sym(-22.26, 0, -20.5, -21.06, 2.2, -19.3, 'crate');
  sym(-21.63, 0, -20.5, -20.43, 1.1, -19.3, 'crate');

  // Buvette sur la plage (au nord et au sud du lagon), caisse pour grimper sur le toit
  bldg(-3, 18, 3, 22, 2.4, 'hut', { s: [door(0)], e: [win(20)], w: [win(20)] }, { roof: 'thatch', parapet: 0 });
  sym(2.73, 0, 18.4, 3.93, 1.2, 19.6, 'crate');

  // Dunes devant les zones de départ : on monte, on décolle, on retombe vers le lagon
  ramp(-25, 0, -4, -22, 1.4, 4, 'sand', '+x');
  sym(-22, 0, -4, -20, 1.4, 4, 'sand');
  ramp(-20, 0, -4, -17, 1.4, 4, 'sand', '-x');

  // Caisses, tonneaux, palmiers
  sym(-10, 0, 13.5, -8.5, 1.5, 15, 'crate');
  sym(-8.5, 0, 13.7, -7.3, 1, 14.9, 'crate');
  sym(-15.6, 0, -20, -14.4, 1, -18.8, 'barrels');
  sym(-32, 0, -3, -30.8, 1.2, -1.8, 'crate');
  palm(-33, 12, 0, false);
  palm(-20, 24, 0, false);
  palm(-16, 11, 0, false);
  palm(-31, -10, 0, false);
  palm(-12, -14, 0, false);
  palm(-35, -25, 0, false);
  sym(-39.5, 0, -12, -38.9, 2.6, -9, 'teamA');
  sym(-39.5, 0, 9, -38.9, 2.6, 12, 'teamA');
  return B;
}

// Sommet : village de montagne sous la neige. Une crête de glace au milieu (on glisse d'un camp à l'autre),
// deux chalets par camp avec toit accessible, une passerelle haute le long des murs avec des pentes de glace.
function buildSommet() {
  const { B, box, sym, ramp, stairs, enclose, bldg, door, win } = builder();
  box(-28, -1, -20, 28, 0, 20, 'snow');
  enclose(28, 20, 7, 'rock');
  const pine = (x, z) => sym(x - 0.25, 0, z - 0.25, x + 0.25, 5.5, z + 0.25, 'pine');

  // Crête de glace (2 m) au centre, murets de rondins dessus
  box(-2, 0, -3, 2, 2, 3, 'snow');
  ramp(-8, 0, -3, -2, 2, 3, 'ice', '+x');
  sym(-0.4, 2, 0.6, 0.4, 2.9, 2.6, 'log');

  // Chalets (toit en pente décoratif au-dessus d'un toit plat accessible)
  bldg(-20, 7, -13, 14, 3, 'log', { s: [door(-16.5)], e: [door(10.5)], w: [win(9)], n: [win(-16.5)] },
    { roof: 'roofRed', parapet: 0.9, gaps: { w: [{ at: 12.5, w: 2 }] } });
  stairs(-20.15, 12.5, -1, 0, 2, 3.25);
  bldg(-20, -14, -13, -7, 3, 'log', { n: [door(-16.5)], e: [door(-10.5)], s: [win(-16.5)] }, { roof: 'roofRed', parapet: 0.9 });

  // Passerelles (2,6 m) le long des grands murs, pente de glace à chaque bout
  sym(-12, 0, 15, 12, 2.6, 18, 'plank');
  ramp(-17, 0, 15, -12, 2.6, 18, 'ice', '+x');
  ramp(12, 0, 15, 17, 2.6, 18, 'ice', '-x');
  sym(-8, 2.6, 15, -4, 3.5, 15.3, 'log');
  sym(4, 2.6, 15, 8, 3.5, 15.3, 'log');

  // Couverts : tas de neige, rondins, caisses, sapins
  sym(-12, 0, -1, -10.5, 1.1, 1, 'snowpile');
  sym(-11, 0, 3.5, -9.8, 1.2, 4.7, 'crate');
  sym(-4.5, 0, 8, -1.5, 0.9, 8.8, 'log');
  sym(3, 0, 10, 4.2, 1.2, 11.2, 'crate');
  sym(-9, 0, -11.2, -7.8, 1.2, -10, 'crate');
  sym(-7.8, 0, -11.2, -6.6, 2.4, -10, 'crate');
  ramp(-26, 0, -12, -23, 1, -9, 'snow', '+x'); // bosse près du départ
  for (const [x, z] of [[-10, 10.5], [-6, -12.5], [-24, 15], [-24, -16], [-2, -12]]) pine(x, z);
  sym(-27.4, 0, -9, -26.8, 2.6, -7, 'teamA');
  sym(-27.4, 0, 7, -26.8, 2.6, 9, 'teamA');
  return B;
}

// Temple : ruines dans la jungle. Pyramide à gradins au centre (pentes sur les quatre faces, sanctuaire au sommet),
// ruines avec toits accessibles, cabane dans un arbre géant, colonnes tombées et buissons pour se cacher.
function buildTemple() {
  const { B, box, sym, ramp, stairs, enclose, bldg, door, win } = builder();
  box(-42, -1, -30, 42, 0, 30, 'grass');
  enclose(42, 30, 8, 'mossy');

  // Pyramide : trois gradins de 1,5 m (on peut aussi sauter de gradin en gradin)
  box(-8, 0, -8, 8, 1.5, 8, 'mossy');
  box(-6, 1.5, -6, 6, 3, 6, 'mossy');
  box(-4, 3, -4, 4, 4.5, 4, 'mossy');
  ramp(-12, 0, -1.5, -8, 1.5, 1.5, 'stone', '+x');
  ramp(-8, 1.5, -1.5, -6, 3, 1.5, 'stone', '+x');
  ramp(-6, 3, -1.5, -4, 4.5, 1.5, 'stone', '+x');
  ramp(-1.5, 0, 8, 1.5, 1.5, 12, 'stone', '-z');
  ramp(-1.5, 1.5, 6, 1.5, 3, 8, 'stone', '-z');
  // Sanctuaire au sommet : quatre piliers et un toit (on est à couvert des tirs d'en haut)
  sym(-4, 4.5, -4, -3.3, 7.2, -3.3, 'mossy');
  sym(3.3, 4.5, -4, 4, 7.2, -3.3, 'mossy');
  box(-4.3, 7.2, -4.3, 4.3, 7.6, 4.3, 'mossy');

  // Ruines avec toit accessible
  bldg(-29, 10, -21, 20, 3.5, 'mossy', { s: [door(-25)], e: [door(13), door(17)], w: [win(15)] },
    { roof: 'mossy', parapet: 1, gaps: { w: [{ at: 18.5, w: 2 }], n: [{ at: -22.5, w: 2 }] } });
  stairs(-29.15, 18.5, -1, 0, 2, 3.75);
  bldg(-29, -20, -21, -10, 3.5, 'mossy', { n: [door(-25)], e: [door(-15)], s: [win(-25)] }, { roof: 'mossy', parapet: 1, gaps: { w: [{ at: -18.5, w: 2 }] } });
  stairs(-29.15, -18.5, -1, 0, 2, 3.75);

  // Arbre géant et sa cabane (3,3 m), pente en bois depuis les ruines, on passe dessous
  sym(-14, 3, 16, -8, 3.3, 22, 'plank');
  sym(-11.6, 0, 18.4, -10.4, 9, 19.6, 'bigtree');
  for (const [x, z] of [[-14, 16], [-8, 16], [-14, 22], [-8, 22]]) sym(x - 0.15, 0, z - 0.15, x + 0.15, 3, z + 0.15, 'post');
  ramp(-20.8, 0, 16.5, -14, 3.3, 18, 'plank', '+x');
  sym(-13.6, 3.3, 21.6, -8.4, 4.2, 22, 'plank');

  // Colonnes (debout, cassées, tombées), buissons, idoles, caisses
  for (const [x, z, h] of [[-16, -4, 3], [-16, 4, 1.4], [-20, 0, 2.2], [-12, -14, 3], [-4, -18, 1.2], [-18, -24, 3]]) sym(x - 0.5, 0, z - 0.5, x + 0.5, h, z + 0.5, 'column');
  sym(-15, 0, 9, -10.5, 0.9, 10, 'column');
  sym(-6, 0, 13, -4.8, 1.2, 14.2, 'crate');
  sym(-24, 0, -4, -22.5, 1.2, -2.5, 'bush');
  sym(-24, 0, 3, -22.5, 1.2, 4.5, 'bush');
  sym(-10, 0, -22, -8.5, 1.2, -20.5, 'bush');
  sym(-2, 0, 22, -0.5, 1.2, 23.5, 'bush');
  sym(-34, 0, -1.2, -32, 2.4, 1.2, 'idol');
  sym(-41.4, 0, -12, -40.8, 2.6, -9, 'teamA');
  sym(-41.4, 0, 9, -40.8, 2.6, 12, 'teamA');
  return B;
}


// Ville : très grande carte. Boulevard central, rues en croix, mairie avec toit accessible,
// parking à étage avec sa rampe, parc, chantier avec échafaudages, station-service, entrepôt,
// voitures et bus garés comme abris. Symétrie centrale comme les autres cartes.
const VILLE_A = [[-92, 0, -4], [-92, 0, -1.3], [-92, 0, 1.3], [-92, 0, 4]];
const VILLE_X = [[0, 1.8, 0], [-50, 3.5, 22], [0, 6.25, 24], [-40, 0, 42], [-70, 0, 20], [-45, 0.05, -28], [-12, 0, 41], [-70, 0, -55], [-58, 0, -3], [-88, 0, 19], [-93, 3.45, -20], [-55, 5.85, -59]];

// Petit hasard reproductible (même carte pour tout le monde)
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// Place libre ? (aucun bloc qui dépasse du sol à moins de « margin », aucun point d'apparition trop près)
function isFree(B, spawns, x0, z0, x1, z1, margin = 0.6, y0 = 0, h = 2.6) {
  for (const b of B) {
    if (b[4] <= y0 + 0.1 || b[1] > y0 + Math.max(2.6, h)) continue;
    if (b[0] < x1 + margin && b[3] > x0 - margin && b[2] < z1 + margin && b[5] > z0 - margin) return false;
  }
  for (const p of spawns) {
    if (Math.abs(p[1] - y0) > 1) continue;
    const dx = Math.max(x0 - p[0], 0, p[0] - x1), dz = Math.max(z0 - p[2], 0, p[2] - z1);
    if (Math.hypot(dx, dz) < 2.5) return false;
  }
  return true;
}

function buildVille() {
  const { B, box, sym, ramp, stairs, enclose, door, win, bldg, palm } = builder();
  const HX = 100, HZ = 70;
  box(-HX, -1, -HZ, HX, 0, HZ, 'park');
  enclose(HX, HZ, 9, 'windows');
  // Rues (fine couche d'asphalte), sans chevauchement
  const road = (x0, z0, x1, z1) => box(x0, 0, z0, x1, 0.03, z1, 'asphalt');
  road(-HX, -7, HX, 7);
  road(-HX, 38, HX, 46); road(-HX, -46, HX, -38);
  for (const x of [-74, -34, 26, 66]) for (const [z0, z1] of [[7, 38], [46, HZ], [-38, -7], [-HZ, -46]]) road(x, z0, x + 8, z1);
  // Voiture garée (abri bas, on peut sauter dessus)
  const ALL_SP = [...VILLE_A, ...VILLE_X];
  const rnd = seeded(2024);
  const car = (x, z, alongX, m) => {
    const hx = alongX ? 2.2 : 0.95, hz = alongX ? 0.95 : 2.2;
    sym(x - hx, 0, z - hz, x + hx, 1.45, z + hz, typeof m === 'string' && m.startsWith('car') ? m : 'car' + Math.floor(rnd() * 6));
  };
  // Pose seulement si la place est libre (et son symétrique l'est aussi, par construction)
  const put = (x0, y0, z0, x1, y1, z1, m, margin = 0.6, dir) => {
    if (Math.max(x0, x1) > -0.5) return false;
    if (!isFree(B, ALL_SP, Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), margin, y0, y1 - y0)) return false;
    sym(x0, y0, z0, x1, y1, z1, m, dir);
    return true;
  };
  // Place centrale : kiosque surélevé, pentes vers le boulevard, marches côté rues
  box(-6, 0, -6, 6, 1.8, 6, 'stone');
  ramp(-12, 0, -3.5, -6, 1.8, 3.5, 'stone', '+x');
  stairs(-4, 6, 0, 1, 3, 1.8);
  stairs(4, 6, 0, 1, 3, 1.8);
  for (const [x, z] of [[-5.6, -5.6], [5.6, -5.6], [-5.6, 5.6], [5.6, 5.6]]) box(x - 0.3, 1.8, z - 0.3, x + 0.3, 5.6, z + 0.3, 'stone');
  box(-6.5, 5.6, -6.5, 6.5, 6, 6.5, 'roofRed');
  // Mairie (toit accessible par un escalier extérieur)
  bldg(-18, 14, 18, 30, 6, 'stuccoA', { s: [door(-8, 2.4), door(8, 2.4), win(0, 3)], n: [door(0, 2.4)], w: [win(22, 2)], e: [win(22, 2)] }, { gaps: { w: [{ at: 29.2, w: 1.8 }] } });
  stairs(-19.3, 29.5, 0, -1, 1.6, 6.25);
  for (const x of [-12, 0, 12]) sym(x - 0.4, 0, 21.6, x + 0.4, 6, 22.4, 'stone'); // piliers intérieurs
  palm(-14, 10.5); palm(14, 10.5);
  // Parking à étage : plateau à 3,5 m, longue rampe, murets, voitures
  sym(-62, 3.2, 13, -44, 3.5, 32, 'slab');
  ramp(-44, 0, 13, -38, 3.5, 27, 'park', '+z');
  sym(-44, 0, 27, -38, 3.5, 32, 'slab');
  for (const x of [-60, -53, -46]) for (const z of [15, 23, 30]) sym(x - 0.4, 0, z - 0.4, x + 0.4, 3.2, z + 0.4, 'stone');
  sym(-62, 3.5, 13, -50, 4.5, 13.3, 'stone'); sym(-62, 3.5, 31.7, -46, 4.5, 32, 'stone'); sym(-62, 3.5, 13.3, -61.7, 4.5, 31.7, 'stone');
  car(-57, 18, false, 'paintB'); car(-49, 27, false, 'paintR'); car(-56, 25, false, 'paintY');
  car(-49, 17, false, 'paintG');
  // Parc : pelouse, arbres, bancs, petite butte et toboggan
  sym(-62, 0, -34, -38, 0.05, -11, 'grass');
  for (const [x, z] of [[-58, -30], [-42, -30], [-58, -15], [-46, -14], [-60, -24]]) palm(x, z, 0.05, false);
  sym(-55, 0.05, -21, -49, 1.6, -17, 'mossy');
  ramp(-49, 0.05, -21, -45, 1.6, -17, 'grass', '-x');
  ramp(-55, 0.05, -24.5, -49, 1.6, -21, 'paintR', '+z');
  for (const [x, z] of [[-60, -20], [-40, -25]]) sym(x - 0.3, 0.05, z - 1, x + 0.3, 0.55, z + 1, 'ledge');
  sym(-44, 0.05, -33, -40, 0.9, -31, 'bush'); sym(-61, 0.05, -13, -58, 0.9, -12, 'bush');
  // Boutiques (toits reliés par une passerelle)
  for (const x0 of [-20, 4]) {
    bldg(x0, 52, x0 + 14, 64, 4.2, x0 < 0 ? 'stuccoB' : 'stuccoC', { s: [door(x0 + 7, 2.4), win(x0 + 3), win(x0 + 11)], n: [win(x0 + 7)] }, { gaps: { e: [{ at: 58, w: 2 }], w: [{ at: 58, w: 2 }] } });
  }
  sym(-5.84, 4.2, 57, 3.84, 4.45, 59, 'plank');
  stairs(-21.2, 58.6, 0, -1, 1.6, 4.45);
  // Tour d'habitation (pleine) et immeuble de bureaux
  sym(-62, 0, 50, -40, 20, 66, 'windows');
  sym(-96, 0, 50, -80, 26, 66, 'windows');
  // Chantier : échafaudage à deux niveaux, conteneurs, palettes
  sym(-62, 2.8, -64, -48, 3.05, -54, 'plank');
  sym(-62, 5.6, -64, -54, 5.85, -54, 'plank');
  ramp(-48, 0, -64, -42, 3.05, -60, 'plank', '-x');
  ramp(-54, 3.05, -58, -48, 5.85, -54, 'plank', '-x');
  for (const [x, z] of [[-61.5, -63.5], [-48.5, -63.5], [-61.5, -54.5], [-54.5, -63.5]]) sym(x - 0.15, 0, z - 0.15, x + 0.15, 5.6, z + 0.15, 'rail');
  sym(-45.2, 0, -55, -42.8, 2.6, -49, 'paintB'); // conteneurs
  sym(-59, 0, -51.2, -53, 2.6, -48.8, 'paintG'); sym(-59, 2.6, -51.2, -53, 5.2, -48.8, 'paintR');
  sym(-41, 0, -66, -39, 1.2, -64, 'crate'); sym(-39, 0, -66, -37.8, 1.2, -64.8, 'crate');
  // Station-service : auvent sur piliers (toit accessible depuis la boutique), pompes
  sym(-96, 4.5, 12, -82, 4.8, 26, 'roof');
  for (const [x, z] of [[-95, 13], [-83, 13], [-95, 25], [-83, 25]]) sym(x - 0.3, 0, z - 0.3, x + 0.3, 4.5, z + 0.3, 'stone');
  for (const z of [16, 22]) sym(-89.5, 0, z - 0.5, -88.5, 1.6, z + 0.5, 'paintR');
  bldg(-96, 28, -84, 35, 3.6, 'stuccoC', { s: [door(-90, 2.2), win(-86)] }, { parapet: 0 });
  sym(-83.8, 0, 28.5, -82.4, 1.2, 30, 'crate'); sym(-82.4, 0, 28.5, -81, 2.4, 30, 'crate');
  // Entrepôt : grands portails, mezzanine intérieure
  bldg(-96, -34, -80, -12, 7, 'stone', { e: [door(-23, 4.5)], n: [door(-88, 3)], s: [door(-88, 3)] }, { parapet: 0 });
  sym(-95.8, 3.2, -33.8, -91, 3.45, -12.2, 'plank');
  stairs(-91, -14, 1, 0, 2, 3.45, sym, 0.6, 'plank');
  for (const [x, z] of [[-86, -30], [-86, -17]]) sym(x - 1, 0, z - 1, x + 1, 2, z + 1, 'crate');
  // Rues : voitures, bus et dépanneuse, abribus, barrières
  car(-20, 3, true, 'paintR'); car(-50, -3.5, true, 'paintB'); car(-80, 4, true, 'paintY');
  car(-30, 42, true, 'paintG'); car(-70, -42, true, 'paintR'); car(-12, -42, true, 'paintB');
  car(-70, 30, false, 'paintY'); car(-30, -20, false, 'paintG'); car(-70, 58, false, 'paintB');
  sym(-41, 0, 1.5, -29, 3, 4.5, 'bus'); // bus
  ramp(-49, 0, 1.6, -44.5, 1.6, 4.4, 'rail', '+x'); // dépanneuse : on monte sur le bus
  sym(-44.5, 0, 1.6, -42, 1.6, 4.4, 'paintR');
  sym(-24, 0, 8.4, -18, 2.6, 8.8, 'windows'); sym(-24, 2.6, 7.6, -18, 2.8, 9.4, 'roof'); // abribus
  for (const x of [-64, -54]) sym(x - 1.5, 0, -0.4, x + 1.5, 1, 0.4, 'stone');
  // ---------- remplissage : la ville doit être vivante ----------
  // Terre-plein planté au milieu du boulevard (bacs + arbres), coupé régulièrement pour traverser
  for (let x = -90; x < -14; x += 13) { if (put(x, 0, -0.8, x + 6, 0.6, 0.8, 'planter', 0.8)) put(x + 2.75, 0.6, -0.25, x + 3.25, 6, 0.25, 'ctree', 0); }
  // Trottoirs : lampadaires, arbres, poubelles, bancs, bouches d'incendie
  const curbs = [];
  for (const z of [7.8, -7.8, 37.2, -37.2, 46.8, -46.8]) curbs.push(['x', z, -98, -2]);
  for (const x of [-74.8, -65.2, -34.8, -25.2]) for (const [a, b] of [[8, 36], [47, 69], [-36, -8], [-69, -47]]) curbs.push(['z', x, a, b]);
  const kit = ['lamp', 'ctree', 'bin', 'ctree', 'ledge', 'hydrant'];
  for (const [ax, f, a, b] of curbs) {
    let k = Math.floor(rnd() * kit.length);
    for (let u = a + 2; u < b - 1; u += 6.5) {
      const m = kit[k++ % kit.length];
      const sz = { lamp: [0.3, 5, 0.3], ctree: [0.5, 6, 0.5], bin: [0.6, 1, 0.6], ledge: [2, 0.5, 0.6], hydrant: [0.4, 0.8, 0.4] }[m];
      let [w, h, d] = sz;
      if (ax === 'z' && m === 'ledge') [w, d] = [d, w];
      const x = ax === 'x' ? u : f, z = ax === 'x' ? f : u;
      put(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, m, 0.4);
    }
  }
  // Voitures garées le long des trottoirs (et quelques-unes au milieu de la rue)
  for (const z of [5.4, -5.4, 39.6, -39.6, 44.4, -44.4]) for (let x = -96; x < -6; x += 6 + rnd() * 6) if (rnd() < 0.6) put(x - 2.2, 0, z - 0.95, x + 2.2, 1.45, z + 0.95, 'car' + Math.floor(rnd() * 6), 0.5);
  for (const x of [-72.4, -67.6, -32.4, -27.6]) for (let z = -66; z < 66; z += 6 + rnd() * 7) if (rnd() < 0.5) put(x - 0.95, 0, z - 2.2, x + 0.95, 1.45, z + 2.2, 'car' + Math.floor(rnd() * 6), 0.5);
  put(-86, 0, 41, -80.8, 2.4, 43.1, 'van', 0.5); put(-60, 0, -43.5, -54.8, 2.4, -41.4, 'van', 0.5);
  put(-71.2, 0, 50, -68.8, 3, 60, 'bus', 0.5);
  // Barrages aux carrefours : blocs de béton et plots
  for (const [x, z] of [[-70, 10], [-30, 10], [-70, 35], [-30, 35], [-70, -10], [-30, -35]]) {
    put(x - 1.5, 0, z - 0.3, x + 1.5, 1, z + 0.3, 'stone', 0.5);
    put(x + 2.2, 0, z - 0.2, x + 2.6, 0.7, z + 0.2, 'cone', 0.2); put(x - 2.6, 0, z - 0.2, x - 2.2, 0.7, z + 0.2, 'cone', 0.2);
  }
  // Immeubles pour boucher les trous des pâtés de maisons (pleins, de hauteurs variées)
  const facade = ['brick', 'winB', 'winC', 'winD', 'windows'];
  for (const [x0, z0, x1, z1] of [[19, 50, 25, 66], [-25, 12, -20, 22], [-99, -66, -88, -50], [-87, -66, -78, -58], [-66, 48, -63.5, 66], [-38, 48, -35.5, 60], [-38, 12, -35.5, 30],
    [-99, 48, -97, 66], [-65.5, -68, -36, -66.5], [-99, 37, -88, 36.5]]) {
    put(x0, 0, z0, x1, 8 + Math.floor(rnd() * 4) * 3, z1, facade[Math.floor(rnd() * facade.length)], 0.3);
  }
  // Immeuble où l'on entre (2 portes) avec toit accessible par l'escalier de secours
  bldg(-86, -56, -78, -47.5, 5, 'brick', { n: [door(-82, 2.2)], w: [door(-52, 2)], s: [win(-82)] }, { gaps: { e: [{ at: -48.4, w: 1.8 }] } });
  stairs(-76.9, -48.2, 0, -1, 1.5, 5.25);
  // Ruelles : bennes, caisses, palettes près des murs
  for (const [x, z, al] of [[-97, 40, 1], [-64, 36, 0], [-36.5, 36, 0], [-27, 49, 0], [-84, -36.8, 1], [-50, -36, 1], [-22, -48.5, 1], [-41, 47.5, 1]]) {
    const hw = al ? 0.9 : 0.55, hd = al ? 0.55 : 0.9;
    if (put(x - hw, 0, z - hd, x + hw, 1.3, z + hd, 'dumpster', 0.3)) put(x + (al ? 1.4 : 0) - 0.6, 0, z + (al ? 0 : 1.4) - 0.6, x + (al ? 1.4 : 0) + 0.6, 1.2, z + (al ? 0 : 1.4) + 0.6, 'crate', 0.1);
  }
  // Toits : climatiseurs et caisses
  for (const [x, z, y] of [[-12, 18, 6.25], [10, 26, 6.25], [-14, 27, 6.25], [-15, 55, 4.45], [8, 61, 4.45], [-92, 30.5, 3.85], [-88, -20, 7.25], [-84, -30, 7.25], [-82, -52, 5.25]]) {
    sym(x - 0.8, y, z - 0.6, x + 0.8, y + 1, z + 0.6, 'acunit');
  }
  // Place du kiosque : bancs, arbres, poubelles
  for (const [x, z] of [[-9, 9.5], [9, 9.5]]) put(x - 1, 0, z - 0.3, x + 1, 0.5, z + 0.3, 'ledge', 0.2);
  for (const [x, z] of [[-14.5, 3.5], [-14.5, -3.5]]) put(x - 0.25, 0, z - 0.25, x + 0.25, 6, z + 0.25, 'ctree', 0.3);

  // Repères d'équipe au bout du boulevard
  sym(-99.4, 0, -6, -98.8, 3, -3, 'teamA');
  sym(-99.4, 0, 3, -98.8, 3, 6, 'teamA');
  return B;
}

// Abris des grandes cartes agrandies, posés de façon fixe (aucun tirage au hasard) : une grille en quinconce
// (les rangées sont décalées, ce qui casse les longues lignes de tir) et, à chaque nœud resté vide
// (aucun abri à moins de 4,5 m, sol plat, loin des murs et des points d'apparition), un petit ensemble
// composé et lisible : grand abri (caisse haute + petite caisse), muret bas, ou objet du thème.
// Chaque pièce : [matériau, décalage x, décalage z, largeur, hauteur, profondeur].
const COVER_UNITS = {
  park: [
    [['crate', 0, 0, 1.3, 2.4, 1.3], ['crate', 1.3, 0.1, 1.2, 1.2, 1.2]],
    [['ledge', 0, 0, 3.2, 0.6, 0.7], ['paintY', 0, 1.2, 1.4, 0.7, 1.4]],
    [['paintB', 0, 0, 2.2, 1.1, 2.2]],
  ],
  desert: [
    [['crate', 0, 0, 1.3, 2.4, 1.3], ['jar', 1.15, 0.3, 0.8, 1, 0.8]],
    [['cart', 0, 0, 1.4, 1.2, 2.4]],
    [['barrels', 0, 0, 1.2, 1.2, 1.2], ['crate', 1.25, 0, 1.2, 1.2, 1.2]],
  ],
  island: [
    [['crate', 0, 0, 1.3, 2.4, 1.3], ['barrels', 1.3, 0.1, 1.2, 1.2, 1.2]],
    [['bush', 0, 0, 2.6, 1.3, 1.8]],
    [['crate', 0, 0, 1.2, 1.2, 1.2], ['jar', 1.05, 0.2, 0.8, 1, 0.8]],
  ],
  snow: [
    [['crate', 0, 0, 1.3, 2.4, 1.3], ['snowpile', 1.6, 0, 2, 1, 1.5]],
    [['log', 0, 0, 2.8, 0.9, 0.8]],
    [['snowpile', 0, 0, 2.6, 1.3, 2]],
  ],
  jungle: [
    [['mossy', 0, 0, 1.6, 2.2, 1.6], ['bush', 1.7, 0.2, 1.8, 1, 1.4]],
    [['column', 0, 0, 0.9, 2.4, 0.9], ['mossy', 1.1, 0, 1.4, 0.9, 1.4]],
    [['bush', 0, 0, 2.6, 1.3, 1.8]],
  ],
};
function coverProps(map) {
  const units = COVER_UNITS[map.theme];
  if (!units || !map.scale) return map;
  const B = map.boxes, SP = map.spawns.ffa;
  const [bx0, bz0, bx1, bz1] = map.bounds;
  // sol = grande dalle (pas une planche de ponton posée sur l'eau)
  const groundAt = (x, z) => { let top = -Infinity; for (const b of B) if (!b[7] && x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5] && b[4] <= 0.15 && Math.min(b[3] - b[0], b[5] - b[2]) >= 5) top = Math.max(top, b[4]); return top; };
  // rien juste devant un point d'apparition (cône de 8 m, ±40°) : on doit voir où l'on va
  const ALL = [...SP, ...map.spawns.a, ...map.spawns.b];
  const inView = (x, z) => ALL.some((p) => {
    const dx = x - p[0], dz = z - p[2], d = Math.hypot(dx, dz);
    if (d > 8 || d < 0.01) return false;
    return (dx * -Math.sin(p[3] || 0) + dz * -Math.cos(p[3] || 0)) / d > Math.cos(0.7);
  });
  const nearCover = (x, z, r) => B.some((b) => !b[7] && b[4] > 0.8 && b[1] < 2 && b[4] - b[1] >= 0.9 && Math.hypot(Math.max(b[0] - x, 0, x - b[3]), Math.max(b[2] - z, 0, z - b[5])) < r);
  const STEP = 8.5;
  let row = 0;
  for (let z = bz0 + 5; z < bz1 - 4; z += STEP * 0.866, row++) {
    let i = 0;
    for (let x = bx0 + 5 + (row % 2) * STEP / 2; x < -2; x += STEP, i++) {
      const g = groundAt(x, z);
      if (Math.abs(g) > 0.06 || nearCover(x, z, 4.5)) continue;
      const unit = units[(i * 2 + row * 3) % units.length], turn = (i + row) % 2 === 1, flip = row % 2 ? -1 : 1;
      const parts = unit.map(([m, dx, dz, w, h, d]) => {
        const ox = turn ? dz : dx * flip, oz = turn ? dx * flip : dz, W = turn ? d : w, D = turn ? w : d;
        return [x + ox - W / 2, g, z + oz - D / 2, x + ox + W / 2, g + h, z + oz + D / 2, m];
      });
      const ux0 = Math.min(...parts.map((p) => p[0])), uz0 = Math.min(...parts.map((p) => p[2]));
      const ux1 = Math.max(...parts.map((p) => p[3])), uz1 = Math.max(...parts.map((p) => p[5]));
      if (ux1 > -1 || uz0 < bz0 + 1 || uz1 > bz1 - 1 || ux0 < bx0 + 1) continue;
      if (parts.some((p) => Math.abs(groundAt((p[0] + p[3]) / 2, (p[2] + p[5]) / 2) - g) > 0.01)) continue;
      if (!isFree(B, SP, ux0, uz0, ux1, uz1, 2.2, g, 2.4)) continue;
      const ucx = (ux0 + ux1) / 2, ucz = (uz0 + uz1) / 2;
      if (inView(ucx, ucz) || inView(-ucx, -ucz)) continue;
      for (const [x0, y0, z0, x1, y1, z1, m] of parts) B.push([x0, y0, z0, x1, y1, z1, m], [-x1, y0, -z1, -x0, y1, -z0, m]);
    }
  }
  return map;
}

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

// Les cartes d'origine sont agrandies (x et z multipliés), mais les petits objets
// (caisses, palmiers, bancs, pots...) gardent leur taille : seul leur emplacement bouge.
const KEEP = new Set(['crate', 'barrels', 'jar', 'cart', 'stall', 'boat', 'bush', 'pine', 'column', 'idol', 'bigtree', 'fountain', 'trunk', 'planter', 'snowpile', 'post', 'rail', 'ledge', 'log']);
function grow(map) {
  const k = map.scale;
  if (!k || k === 1) return map;
  map.bounds = map.bounds.map((v) => v * k);
  map.boxes = map.boxes.map((b) => {
    const o = b.slice();
    if (KEEP.has(b[6]) && !b[7]) {
      const cx = (b[0] + b[3]) / 2, cz = (b[2] + b[5]) / 2, hx = (b[3] - b[0]) / 2, hz = (b[5] - b[2]) / 2;
      o[0] = cx * k - hx; o[3] = cx * k + hx; o[2] = cz * k - hz; o[5] = cz * k + hz;
    } else { o[0] *= k; o[2] *= k; o[3] *= k; o[5] *= k; }
    return o;
  });
  const sp = (l) => l.map((p) => [p[0] * k, p[1], p[2] * k, p[3]]);
  map.spawns = { a: sp(map.spawns.a), b: sp(map.spawns.b), ffa: sp(map.spawns.ffa) };
  return map;
}

// Tous les blocs ont la même forme (8 cases, pente = 0 si aucune) : le moteur JavaScript garde ainsi les
// fonctions de collision optimisées (lire une case absente les ralentissait à chaque pas de physique).
function normBoxes(map) {
  for (const b of map.boxes) { b[6] ??= 'concrete'; if (b[7] === undefined) b[7] = 0; }
  return map;
}

export const MAPS = [
  ...GRID_MAPS,
  {
    id: 'skatepark', name: 'Skatepark', size: 'petite', theme: 'park', modes: ['duel', 'ffa'], scale: 1.6,
    bounds: [-22, -15, 22, 15],
    boxes: buildSkatepark(),
    spawns: spawnSet([[-20.5, 0, 0], [-20, 0, -9.5], [-20, 0, 9.5]], [[0, 1.6, 0], [-9, 0, -2.5], [0, 2.2, 13.5], [-11, 0, 8.5]]),
  },
  {
    id: 'medina', name: 'Médina', size: 'moyenne', theme: 'desert', modes: ['equipes', 'ffa'], scale: 1.8,
    bounds: [-32, -22, 32, 22],
    boxes: buildMedina(),
    spawns: spawnSet([[-29, 1.2, -7], [-29, 1.2, -2.5], [-29, 1.2, 2.5], [-29, 1.2, 7]],
      [[0, 3.75, 14.5], [-18, 0, 10], [-12, 0, 20], [-4, 0, -8.5], [-11, 0, -9], [-18, 3.45, 9]]),
  },
  {
    id: 'lagon', name: 'Lagon', size: 'grande', theme: 'island', modes: ['ffa', 'equipes'], scale: 1.9,
    bounds: [-40, -28, 40, 28],
    boxes: buildLagon(),
    spawns: spawnSet([[-36, 0, -18], [-36, 0, -6], [-36, 0, 6], [-36, 0, 18]],
      [[0, 3.3, 0], [-27.5, 2.7, 17], [-25, 3.25, -19], [-10, 0, 24], [-21, 1.4, 0], [-8, -1.2, -2], [-20, 0, -12], [0, 0, 25]]),
  },
  {
    id: 'sommet', name: 'Sommet', size: 'moyenne', theme: 'snow', modes: ['equipes', 'ffa'], scale: 1.8,
    bounds: [-28, -20, 28, 20],
    boxes: buildSommet(),
    spawns: spawnSet([[-25, 0, -5], [-25, 0, -1.7], [-25, 0, 1.7], [-25, 0, 5]],
      [[0, 2, 0], [0, 2.6, 16.5], [-16.5, 0, 10.5], [-16.5, 3.25, 10.5], [-7, 0, 12], [-10, 0, -4], [-16.5, 0, -10.5]]),
  },
  {
    id: 'temple', name: 'Temple', size: 'grande', theme: 'jungle', modes: ['ffa', 'equipes'], scale: 1.8,
    bounds: [-42, -30, 42, 30],
    boxes: buildTemple(),
    spawns: spawnSet([[-38, 0, -20], [-38, 0, -7], [-38, 0, 7], [-38, 0, 20]],
      [[0, 4.5, 0], [-11, 3.3, 17], [-25, 3.75, 15], [-25, 0, 15], [-18, 0, -9], [-6, 0, -26], [-25, 3.75, -15], [-30, 0, 26]]),
  },
  {
    id: 'ville', name: 'Ville', size: 'très grande', theme: 'city', modes: ['ffa', 'equipes'],
    bounds: [-100, -70, 100, 70],
    boxes: buildVille(),
    spawns: spawnSet(VILLE_A, VILLE_X),
  },
].map(grow).map(liftSpawns).map(coverProps).map(normBoxes);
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

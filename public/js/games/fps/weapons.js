// Arène : configuration de TOUTES les armes (données pures, partagées entre le navigateur et le serveur).
// 5 armes à balles (hitscan) + 1 couteau. Le moteur d'armes (client) et l'arbitre (serveur) lisent uniquement
// ces données : aucune arme n'a de code à elle.
//
// Unités de saisie (lisibles) : secondes, tirs par seconde, mètres, degrés, multiplicateurs.
// compileWeapon() convertit en millisecondes / radians pour le moteur.
// Zones touchées : 'head' (tête), 'body' (torse), 'legs' (jambes) — boîtes de tir du serveur (HITBOX dans shared.js).

// ---------- réglages communs ----------
export const COMMON = {
  swapTime: 0.5, // changement d'arme par défaut (s) ; chaque arme a son propre temps (draw)
  swapDown: 0.12, // on range l'arme en main avant de sortir la suivante
  adsTime: 0.15, // transition de visée (FOV + position du viewmodel)
  legMul: 0.8, // multiplicateur jambes (armes à balles)
  autoReload: true, // rechargement automatique quand le chargeur est vide
  recoverDelay: 0.08, // délai avant que le recul revienne (s) ; chaque arme peut avoir le sien (recoil.delay)
  bloomDelay: 0.12, // délai avant que la dispersion de rafale se referme (s) : plus long que l'écart entre deux tirs en rafale
  bloomAds: 0.4, // part de la dispersion de rafale qui reste en visant
  hitscanRange: 400, // portée maximale des balles (m)
  maxHp: 100,
};

// ---------- armes ----------
// slot     : 1 = principale (choisie avec la classe), 2 = pistolet, 3 = couteau
// damage   : body (dégâts au corps), head (multiplicateur tête), legs (multiplicateur jambes, sinon COMMON.legMul)
//            falloff : { start, end, min } -> dégâts pleins jusqu'à start, puis baisse linéaire jusqu'à min (fraction) à end
// fire     : rate (tirs/s), mode 'auto' | 'semi' (un tir par clic) | 'bolt' (culasse) | 'pump', pellets (plombs)
// mag      : cartouches par chargeur (réserve illimitée)
// reload   : time (s ; par cartouche si mode 'shell'), mode 'mag' | 'shell', out / in : moments (0..1) du retrait / de l'insertion
// spread   : rayon du cône de dispersion en degrés : hip (hanche), ads (visée), + move (en courant), + air, + slide,
//            bloom (+ par tir), bloomMax, bloomRecover (degrés/s), pattern 'disc' (défaut) | 'ring' (plombs en couronne)
// recoil   : pattern = points clés [n° du tir, montée (°), dérive horizontale (°)], interpolés entre deux points ;
//            recover (°/s, retour du viseur), delay (s avant ce retour), kick (recul du viewmodel en m), shake (secousse de caméra, 0..1)
// ads      : zoom (FOV divisé), move (multiplicateur de vitesse en visée), scope (lunette plein écran), sway (balancement)
// move     : multiplicateur de vitesse arme en main
// look     : traceur, flash, douille ; sound : signature synthétisée (WebAudio)
export const WEAPON_DEFS = {
  ar: {
    name: "Fusil d'assaut", short: 'Fusil', slot: 1, kind: 'hitscan',
    role: 'Polyvalent : efficace de 0 à 60 m.',
    weakness: 'Battu de près par le pompe et la mitraillette, de loin par le sniper.',
    damage: { body: 20, head: 1.5, falloff: { start: 25, end: 60, min: 0.6 } },
    fire: { rate: 9, mode: 'auto', pellets: 1 },
    mag: 30,
    reload: { time: 1.6, mode: 'mag', out: 0.3, in: 0.68 },
    spread: { hip: 1.6, ads: 0.12, move: 1.0, air: 3.0, slide: 1.5, bloom: 0.09, bloomMax: 1.1, bloomRecover: 3 },
    recoil: {
      // monte franchement sur 8 balles, dérive à droite, puis à gauche : un dessin fixe qu'on apprend
      pattern: [[1, 0.39, 0], [8, 0.35, 0.03], [12, 0.21, 0.18], [17, 0.14, 0.21], [21, 0.13, -0.21], [26, 0.1, -0.17], [30, 0.1, 0.13]],
      recover: 7, delay: 0.14, kick: 0.035, shake: 0.12,
    },
    ads: { zoom: 1.3, move: 0.6, scope: false, sway: 0 },
    move: 1.0,
    draw: 0.5, // temps pour sortir l'arme (s) : on ne tire pas avant
    look: { tracer: 0xffd08a, flash: 1.0, shell: 'rifle' },
    sound: {
      shot: { osc: 'square', f0: 190, f1: 60, dur: 0.11, noise: { filter: 'bandpass', freq: 1800, q: 0.8, dur: 0.09 }, gain: 0.55 },
      kit: 'rifle',
    },
  },

  smg: {
    name: 'Mitraillette', short: 'Mitraillette', slot: 1, kind: 'hitscan',
    role: 'Rapide et mobile, précise même en courant.',
    weakness: 'Dégâts divisés par deux au-delà de 40 m.',
    damage: { body: 16, head: 1.5, falloff: { start: 15, end: 40, min: 0.5 } },
    fire: { rate: 15, mode: 'auto', pellets: 1 },
    mag: 40,
    reload: { time: 1.5, mode: 'mag', out: 0.3, in: 0.65 },
    spread: { hip: 2.6, ads: 1.0, move: 0.6, air: 2.5, slide: 0.8, bloom: 0.08, bloomMax: 1.2, bloomRecover: 4 },
    recoil: {
      // petit zigzag régulier
      pattern: [[1, 0.32, 0], [5, 0.28, -0.1], [10, 0.2, 0.18], [15, 0.18, -0.18], [20, 0.15, 0.18], [25, 0.15, -0.18], [30, 0.12, 0.15], [40, 0.12, -0.15]],
      recover: 9, kick: 0.022, shake: 0.08,
    },
    ads: { zoom: 1.1, move: 0.75, scope: false, sway: 0 },
    move: 1.08,
    draw: 0.4, // temps pour sortir l'arme (s) : on ne tire pas avant
    look: { tracer: 0x9fe9ff, flash: 0.75, shell: 'pistol' },
    sound: {
      shot: { osc: 'square', f0: 270, f1: 110, dur: 0.07, noise: { filter: 'bandpass', freq: 2600, q: 1.2, dur: 0.06 }, gain: 0.45 },
      kit: 'smg',
    },
  },

  sniper: {
    name: 'Sniper', short: 'Sniper', slot: 1, kind: 'hitscan',
    role: 'Une balle dans la tête élimine, à n’importe quelle distance.',
    weakness: 'Lent, très imprécis à la hanche : perdu de près contre un joueur mobile.',
    damage: { body: 85, head: 2, legs: 0.75, falloff: null },
    fire: { rate: 0.8, mode: 'bolt', pellets: 1, boltAt: 0.35 }, // culasse manœuvrée 0,35 s après le tir
    mag: 4,
    reload: { time: 2.2, mode: 'mag', out: 0.25, in: 0.62 },
    spread: { hip: 7, ads: 0.02, move: 3, air: 6, slide: 3, bloom: 0, bloomMax: 0, bloomRecover: 0 },
    recoil: { pattern: [[1, 4.0, 0.3]], recover: 8, kick: 0.07, shake: 0.35 },
    ads: { zoom: 3.5, move: 0.45, scope: true, sway: { amp: 0.22, freq: 0.32 } }, // balancement léger (respiration)
    move: 0.92,
    draw: 0.65, // temps pour sortir l'arme (s) : on ne tire pas avant
    look: { tracer: 0xd4ffc4, flash: 1.3, shell: 'rifle' },
    sound: {
      shot: { osc: 'sawtooth', f0: 140, f1: 38, dur: 0.38, noise: { filter: 'lowpass', freq: 900, q: 0.7, dur: 0.32 }, crack: 4200, gain: 0.8 },
      kit: 'bolt',
    },
  },

  shotgun: {
    name: 'Fusil à pompe', short: 'Pompe', slot: 1, kind: 'hitscan',
    role: 'Dévastateur de près : un seul tir suffit jusqu’à 5 m en visant.',
    weakness: 'Presque inoffensif au-delà de 15 m, cadence lente.',
    damage: { body: 15, head: 1.3, falloff: { start: 6, end: 20, min: 0.2 } }, // par plomb : 7 plombs sur 8 au corps suffisent (105)
    fire: { rate: 1.2, mode: 'pump', pellets: 8, pumpAt: 0.3 },
    mag: 6,
    // cartouche par cartouche : début 0,25 s, 0,5 s par cartouche, fin 0,3 s ; tirer interrompt le rechargement
    reload: { time: 0.5, mode: 'shell', start: 0.25, end: 0.3, interruptible: true, out: 0, in: 0.6 },
    spread: { hip: 4.5, ads: 3.5, move: 0.5, air: 1.0, slide: 0.5, bloom: 0, bloomMax: 0, bloomRecover: 0, pattern: 'ring' },
    recoil: { pattern: [[1, 3.2, 0]], recover: 10, kick: 0.08, shake: 0.4 },
    ads: { zoom: 1.1, move: 0.7, scope: false, sway: 0 },
    move: 1.0,
    draw: 0.55, // temps pour sortir l'arme (s) : on ne tire pas avant
    look: { tracer: 0xffb59f, flash: 1.5, shell: 'shell' },
    sound: {
      shot: { osc: 'sawtooth', f0: 110, f1: 32, dur: 0.26, noise: { filter: 'lowpass', freq: 1300, q: 0.6, dur: 0.24 }, gain: 0.9 },
      kit: 'pump',
    },
  },

  pistol: {
    name: 'Pistolet', short: 'Pistolet', slot: 2, kind: 'hitscan',
    role: 'Arme de secours : précise, sort vite, efficace à la tête.',
    weakness: 'Un tir par clic : perd contre toute arme principale à distance égale.',
    damage: { body: 25, head: 1.8, falloff: { start: 20, end: 50, min: 0.6 } },
    fire: { rate: 6, mode: 'semi', pellets: 1 },
    mag: 15,
    reload: { time: 1.5, mode: 'mag', out: 0.3, in: 0.65 },
    spread: { hip: 1.2, ads: 0.1, move: 1.2, air: 2.6, slide: 1.2, bloom: 0.45, bloomMax: 2.2, bloomRecover: 8 },
    recoil: { pattern: [[1, 1.4, 0.1], [15, 1.4, -0.1]], recover: 10, kick: 0.04, shake: 0.12 },
    ads: { zoom: 1.2, move: 0.7, scope: false, sway: 0 },
    move: 1.05,
    draw: 0.35, // temps pour sortir l'arme (s) : on ne tire pas avant
    look: { tracer: 0xfff0b8, flash: 0.9, shell: 'pistol' },
    sound: {
      shot: { osc: 'triangle', f0: 240, f1: 85, dur: 0.12, noise: { filter: 'bandpass', freq: 2100, q: 1.0, dur: 0.09 }, gain: 0.5 },
      kit: 'pistol',
    },
  },

  knife: {
    name: 'Couteau de combat', short: 'Couteau', slot: 3, kind: 'melee',
    role: 'Course la plus rapide ; dans le dos, un seul coup élimine.',
    weakness: 'Portée de 2,2 m.',
    // clic gauche : taille (deux gestes alternés) ; clic droit : estoc, plus lent, plus fort
    attacks: {
      slash: { damage: 35, time: 0.45, range: 2.2, hitAt: 0.08, alternate: true }, // hitAt : moment du coup (s)
      stab: { damage: 55, time: 0.8, range: 2.2, hitAt: 0.3 },
    },
    backstab: 'kill', // un coup (taille ou estoc) dans le dos élimine
    backAngle: 0.3, // cosinus minimal entre le regard de la victime et la direction du coup
    damage: { body: 35, head: 1, legs: 1, falloff: null },
    fire: { rate: 1 / 0.45, mode: 'auto', pellets: 1 },
    mag: 0,
    reload: null,
    range: 2.2,
    spread: { hip: 0, ads: 0, move: 0, air: 0, slide: 0, bloom: 0, bloomMax: 0, bloomRecover: 0 },
    recoil: { pattern: [[1, 0, 0]], recover: 10, kick: 0, shake: 0.05 },
    ads: null,
    move: 1.15,
    draw: 0.3, // temps pour sortir l'arme (s) : on ne tire pas avant
    look: { tracer: 0, flash: 0, shell: 'none' },
    sound: {
      shot: { osc: null, dur: 0.14, noise: { filter: 'bandpass', freq: 2500, freqEnd: 800, q: 1.2, dur: 0.14 }, gain: 0.35 },
      hitWall: { osc: 'triangle', f0: 1800, f1: 900, dur: 0.06, noise: { filter: 'highpass', freq: 3000, q: 0.7, dur: 0.05 }, gain: 0.3 },
      hitFlesh: { osc: 'sine', f0: 160, f1: 70, dur: 0.09, noise: { filter: 'lowpass', freq: 700, q: 0.6, dur: 0.08 }, gain: 0.45 },
      kit: 'blade',
    },
  },
};

// Ordre des armes = indice envoyé sur le réseau (inchangé pour 0 à 4 : fusil, sniper, mitraillette, pistolet, couteau).
export const WEAPON_ORDER = ['ar', 'sniper', 'smg', 'pistol', 'knife', 'shotgun'];

// ---------- classes : 1 arme principale (slot 1) + pistolet (slot 2) + couteau (slot 3) ----------
export const CLASS_DEFS = [
  { id: 'fusil', name: "Fusil d'assaut", weapon: 'ar', desc: 'Polyvalent, précis à moyenne distance.' },
  { id: 'mitraillette', name: 'Mitraillette', weapon: 'smg', desc: 'Petite, tire très vite. On court plus vite.' },
  { id: 'sniper', name: 'Sniper', weapon: 'sniper', desc: 'Une balle dans la tête suffit. Clic droit : lunette.' },
  { id: 'pompe', name: 'Fusil à pompe', weapon: 'shotgun', desc: 'Dévastateur de près, inutile de loin.' },
];
export const SECONDARY = 'pistol';
export const MELEE = 'knife';

// Apparences du couteau (même arme, mêmes dégâts) : le couteau de combat par défaut.
// Le karambit sera ajouté ici à l'étape optionnelle, une fois le couteau simple validé.
export const KNIFE_SKINS = [{ id: 'combat', name: 'Couteau de combat' }];

// ---------- compilation (unités du moteur : ms, radians) ----------
const DEG = Math.PI / 180;
export function compileWeapon(id) {
  const d = WEAPON_DEFS[id];
  if (!d) throw new Error('Arme inconnue : ' + id);
  const sp = d.spread;
  return {
    ...d,
    id,
    index: WEAPON_ORDER.indexOf(id),
    fireDelay: 1000 / d.fire.rate,
    reloadMs: d.reload ? d.reload.time * 1000 : 0,
    drawMs: (d.draw ?? COMMON.swapTime) * 1000,
    spreadRad: {
      hip: sp.hip * DEG, ads: sp.ads * DEG, move: sp.move * DEG, air: sp.air * DEG, slide: sp.slide * DEG,
      bloom: sp.bloom * DEG, bloomMax: sp.bloomMax * DEG, bloomRecover: sp.bloomRecover * DEG,
    },
    legs: d.damage.legs ?? COMMON.legMul,
  };
}
export const COMPILED = Object.fromEntries(WEAPON_ORDER.map((id) => [id, compileWeapon(id)]));

// ---------- fonctions de calcul (mêmes résultats côté client et serveur) ----------
// Multiplicateur de portée : 1 jusqu'à start, puis linéaire jusqu'à min à end.
export function falloffMul(w, dist) {
  const f = w.damage.falloff;
  if (!f || dist <= f.start) return 1;
  if (dist >= f.end) return f.min;
  return 1 - (1 - f.min) * ((dist - f.start) / (f.end - f.start));
}

// Dégâts d'une balle (ou d'un plomb) selon la zone et la distance.
export function damageAt(w, zone, dist) {
  const mul = zone === 'head' ? w.damage.head : zone === 'legs' ? (w.damage.legs ?? COMMON.legMul) : 1;
  return Math.round(w.damage.body * mul * falloffMul(w, dist) * 10) / 10;
}

// Dégâts d'un coup de couteau. back : coup porté dans le dos.
export function meleeDamage(w, attack, back) {
  if (back && w.backstab === 'kill') return Infinity;
  return w.attacks[attack].damage;
}

// Rayon du cône de dispersion (radians). st : { ads (0..1), moving (0..1), air, slide, bloom (radians) }
export function spreadCone(w, st) {
  const s = w.spreadRad;
  let r = s.hip + (s.ads - s.hip) * (st.ads || 0);
  if (st.moving) r += s.move * (st.moving === true ? 1 : st.moving);
  if (st.air) r += s.air;
  if (st.slide) r += s.slide;
  return r + (st.bloom || 0) * (1 - (1 - COMMON.bloomAds) * (st.ads || 0));
}

// Dispersion de rafale (radians) restante ms après le dernier tir, où elle valait bloom.
export const bloomAfter = (w, bloom, ms) => Math.max(0, bloom - Math.max(0, ms / 1000 - COMMON.bloomDelay) * w.spreadRad.bloomRecover);

// Recul du tir n° k (1, 2, …) : [montée, dérive] en degrés, interpolé entre les points clés.
export function recoilAt(w, k) {
  const p = w.recoil.pattern;
  if (k <= p[0][0]) return [p[0][1], p[0][2]];
  for (let i = 1; i < p.length; i++) {
    if (k <= p[i][0]) {
      const t = (k - p[i - 1][0]) / (p[i][0] - p[i - 1][0]);
      return [p[i - 1][1] + (p[i][1] - p[i - 1][1]) * t, p[i - 1][2] + (p[i][2] - p[i - 1][2]) * t];
    }
  }
  const last = p[p.length - 1];
  return [last[1], last[2]];
}

// FOV de visée à partir d'un FOV vertical (degrés) et d'un zoom (x1,3 = 30 % plus grand à l'écran).
export const adsFov = (fov, zoom) => (2 * Math.atan(Math.tan((fov * DEG) / 2) / (zoom || 1))) / DEG;

// Générateur pseudo-aléatoire à graine : le client envoie la graine, le serveur retrouve exactement les mêmes plombs.
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Directions des plombs / de la balle dans le cône : [dx, dy] en radians autour de l'axe de visée.
// 'ring' (pompe) : un plomb au centre, les autres en couronne avec un peu de hasard (motif lisible).
export function pelletOffsets(w, cone, seed) {
  const R = rng(seed);
  const n = w.fire.pellets || 1;
  const out = [];
  for (let i = 0; i < n; i++) {
    let a, r;
    if (w.spread.pattern === 'ring' && n > 1) {
      if (i === 0) { a = 0; r = 0; } else { a = ((i - 1) / (n - 1)) * Math.PI * 2 + (R() - 0.5) * 0.5; r = cone * (0.55 + R() * 0.45); }
    } else {
      a = R() * Math.PI * 2;
      r = cone * Math.sqrt(R()); // répartition uniforme dans le disque
    }
    out.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return out;
}

// Direction d'un plomb : axe de visée d (unitaire) décalé de [dx, dy] radians (droite, haut).
export function offsetDir(d, off) {
  // repère autour de l'axe : droite = d x haut, haut' = droite x d (visée verticale : on prend x comme droite)
  let rx = -d[2], rz = d[0];
  let rl = Math.hypot(rx, rz);
  if (rl < 1e-6) { rx = 1; rz = 0; rl = 1; }
  rx /= rl; rz /= rl;
  const ux = -rz * d[1], uy = rz * d[0] - rx * d[2], uz = rx * d[1];
  const v = [d[0] + rx * off[0] + ux * off[1], d[1] + uy * off[1], d[2] + rz * off[0] + uz * off[1]];
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}
// Arrondi du cône envoyé sur le réseau (le client et le serveur calculent avec la même valeur).
export const netCone = (c) => Math.round(c * 1e5) / 1e5;

// ---------- vérification de l'équilibrage : temps pour éliminer (TTK) ----------
// Toutes les balles (ou tous les plombs) touchent la même zone. ttk = (touches - 1) x intervalle, rechargements compris.
export function shotsToKill(w, zone, dist, hp = COMMON.maxHp) {
  const per = damageAt(w, zone, dist) * (w.fire.pellets || 1);
  return per > 0 ? Math.ceil(hp / per - 1e-9) : Infinity;
}
export function ttk(w, zone, dist, hp = COMMON.maxHp) {
  const n = shotsToKill(w, zone, dist, hp);
  if (!Number.isFinite(n)) return Infinity;
  const gaps = n - 1;
  const interval = w.fireDelay / 1000;
  const reloads = w.mag > 0 ? Math.floor(gaps / w.mag) : 0;
  return gaps * interval + reloads * Math.max(0, (w.reload?.time ?? 0) - interval);
}

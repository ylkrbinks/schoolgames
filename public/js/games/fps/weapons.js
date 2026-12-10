// Arène : configuration de TOUTES les armes et classes (données pures, partagées entre le navigateur et le serveur).
// Le moteur d'armes (client) et l'arbitre (serveur) lisent uniquement ces données : aucune arme n'a de code à elle.
//
// Unités de saisie (lisibles) : secondes, tirs par seconde, mètres, degrés, multiplicateurs.
// compileWeapon() convertit en millisecondes / radians pour le moteur.
//
// Zones touchées : 'head' (tête), 'body' (torse), 'legs' (jambes) — boîtes de tir du serveur (HITBOX dans shared.js).

// ---------- réglages communs ----------
export const COMMON = {
  swapTime: 0.25, // principale <-> mêlée (s) : 0,1 s pour baisser, 0,15 s pour lever
  swapDown: 0.1,
  adsTime: 0.15, // transition de visée (FOV + position du viewmodel)
  legMul: 0.8, // multiplicateur jambes (identique pour toutes les armes à balles)
  autoReload: true, // rechargement automatique quand le chargeur est vide
  recoverDelay: 0.08, // délai avant que le recul revienne (s)
  hitscanRange: 400, // portée maximale des armes à balles (m)
  maxHp: 100,
};

// ---------- armes ----------
// damage   : body (dégâts au corps), head (multiplicateur tête), legs (multiplicateur jambes, sinon COMMON.legMul)
//            falloff : { start, end, min } -> dégâts pleins jusqu'à start, puis baisse linéaire jusqu'à min (fraction) à end
// fire     : rate (tirs/s), mode 'auto' | 'semi' | 'bolt' (culasse) | 'pump' | 'alternate' (deux armes), pellets (plombs)
// mag      : cartouches par chargeur (munitions de réserve illimitées)
// reload   : time (s), mode 'mag' | 'shell' (cartouche par cartouche), out / in : moments (0..1) du retrait / de l'insertion
// spread   : rayon du cône de dispersion en degrés : hip (hanche), ads (visée), + move (en courant), + air, + slide,
//            bloom (+ par tir), bloomMax, bloomRecover (degrés/s)
// recoil   : pattern = points clés [n° du tir, montée (°), dérive horizontale (°)], interpolés entre deux points ;
//            recover (°/s, retour du viseur), kick (recul du viewmodel en m), shake (secousse de caméra, 0..1)
// ads      : zoom (FOV divisé), move (multiplicateur de vitesse en visée), scope (lunette plein écran), sway (balancement)
// move     : multiplicateur de vitesse arme en main
// projectile (roquette, flèche) : vitesse, gravité, rayon de collision, durée de vie, explosion, plantage dans les murs
// look     : couleurs du modèle, du traceur, flash, douille ; sound : signature synthétisée (WebAudio)
export const WEAPON_DEFS = {
  trident: {
    name: 'Trident', kind: 'hitscan', role: 'Polyvalent, efficace à toutes les distances moyennes.',
    weakness: 'Ne domine aucune situation : battu de près par le pompe, de loin par le sniper.',
    damage: { body: 20, head: 1.5, falloff: { start: 25, end: 60, min: 0.6 } },
    fire: { rate: 9, mode: 'auto', pellets: 1 },
    mag: 30,
    reload: { time: 1.6, mode: 'mag', out: 0.3, in: 0.68 },
    spread: { hip: 1.6, ads: 0.12, move: 1.4, air: 3.0, slide: 1.5, bloom: 0.22, bloomMax: 2.4, bloomRecover: 7 },
    recoil: {
      // monte franchement sur 8 balles, puis dérive à droite, puis à gauche : un dessin fixe qu'on apprend
      pattern: [[1, 0.55, 0], [8, 0.5, 0.04], [12, 0.3, 0.26], [17, 0.2, 0.3], [21, 0.18, -0.3], [26, 0.15, -0.24], [30, 0.15, 0.18]],
      recover: 7, kick: 0.035, shake: 0.12,
    },
    ads: { zoom: 1.3, move: 0.6, scope: false, sway: 0 },
    move: 1.0,
    look: { main: 0xff8a2b, dark: 0x2b2f3a, accent: 0xffd27a, tracer: 0xffc46b, flash: 1.0, shell: 'rifle' },
    sound: {
      shot: { osc: 'square', f0: 190, f1: 60, dur: 0.11, noise: { filter: 'bandpass', freq: 1800, q: 0.8, dur: 0.09 }, gain: 0.55 },
      kit: 'rifle',
    },
  },

  frelon: {
    name: 'Frelon', kind: 'hitscan', role: 'Très mobile, précis en courant, détruit tout à courte distance.',
    weakness: 'Dégâts qui s’effondrent au-delà de 15 m.',
    damage: { body: 15, head: 1.5, falloff: { start: 15, end: 40, min: 0.5 } },
    fire: { rate: 15, mode: 'auto', pellets: 1 },
    mag: 40,
    reload: { time: 1.5, mode: 'mag', out: 0.3, in: 0.65 },
    spread: { hip: 2.6, ads: 1.0, move: 0.6, air: 2.5, slide: 0.8, bloom: 0.15, bloomMax: 2.0, bloomRecover: 10 },
    recoil: {
      // petit zigzag régulier
      pattern: [[1, 0.32, 0], [5, 0.28, -0.1], [10, 0.2, 0.18], [15, 0.18, -0.18], [20, 0.15, 0.18], [25, 0.15, -0.18], [30, 0.12, 0.15], [40, 0.12, -0.15]],
      recover: 9, kick: 0.022, shake: 0.08,
    },
    ads: { zoom: 1.1, move: 0.75, scope: false, sway: 0 },
    move: 1.08,
    look: { main: 0x2bd4ff, dark: 0x23283a, accent: 0xb6f3ff, tracer: 0x8fe9ff, flash: 0.75, shell: 'pistol' },
    sound: {
      shot: { osc: 'square', f0: 270, f1: 110, dur: 0.07, noise: { filter: 'bandpass', freq: 2600, q: 1.2, dur: 0.06 }, gain: 0.45 },
      kit: 'smg',
    },
  },

  faucon: {
    name: 'Faucon', kind: 'hitscan', role: 'Élimine d’une balle dans la tête à n’importe quelle distance.',
    weakness: 'Lent, inutilisable à la hanche, perdu de près contre un joueur mobile.',
    damage: { body: 85, head: 2, legs: 0.75, falloff: null },
    fire: { rate: 0.8, mode: 'bolt', pellets: 1, boltAt: 0.35 }, // la culasse est manœuvrée 0,35 s après le tir
    mag: 4,
    reload: { time: 2.2, mode: 'mag', out: 0.25, in: 0.62 },
    spread: { hip: 7, ads: 0.02, move: 3, air: 6, slide: 3, bloom: 0, bloomMax: 0, bloomRecover: 0 },
    recoil: { pattern: [[1, 4.0, 0.3]], recover: 8, kick: 0.07, shake: 0.35 },
    ads: { zoom: 3.5, move: 0.45, scope: true, sway: { amp: 0.22, freq: 0.32 } }, // balancement léger (respiration)
    move: 0.92,
    look: { main: 0x58d65c, dark: 0x202a24, accent: 0xd7ffcf, tracer: 0xc8ffb8, flash: 1.3, shell: 'rifle' },
    sound: {
      shot: { osc: 'sawtooth', f0: 140, f1: 38, dur: 0.38, noise: { filter: 'lowpass', freq: 900, q: 0.7, dur: 0.32 }, crack: 4200, gain: 0.8 },
      kit: 'bolt',
    },
  },

  bourrasque: {
    name: 'Bourrasque', kind: 'hitscan', role: 'Un tir à bout portant suffit.',
    weakness: 'Inutile au-delà de 15 m, cadence lente.',
    damage: { body: 13, head: 1.3, falloff: { start: 6, end: 20, min: 0.2 } },
    fire: { rate: 1.2, mode: 'pump', pellets: 8, pumpAt: 0.3 },
    mag: 6,
    // cartouche par cartouche : début 0,25 s, 0,5 s par cartouche, fin 0,3 s ; tirer interrompt le rechargement
    reload: { time: 0.5, mode: 'shell', start: 0.25, end: 0.3, interruptible: true, out: 0, in: 0.6 },
    spread: { hip: 6.5, ads: 5.0, move: 0.5, air: 1.0, slide: 0.5, bloom: 0, bloomMax: 0, bloomRecover: 0, pattern: 'ring' },
    recoil: { pattern: [[1, 3.2, 0]], recover: 10, kick: 0.08, shake: 0.4 },
    ads: { zoom: 1.1, move: 0.7, scope: false, sway: 0 },
    move: 1.0,
    look: { main: 0xff4b4b, dark: 0x2c2224, accent: 0xffc7a8, tracer: 0xffa08f, flash: 1.5, shell: 'shell' },
    sound: {
      shot: { osc: 'sawtooth', f0: 110, f1: 32, dur: 0.26, noise: { filter: 'lowpass', freq: 1300, q: 0.6, dur: 0.24 }, gain: 0.9 },
      kit: 'pump',
    },
  },

  duelliste: {
    name: 'Duelliste', kind: 'hitscan', role: 'Deux balles suffisent si l’une est dans la tête.',
    weakness: 'Six coups, rechargement long : chaque balle ratée se paie.',
    damage: { body: 45, head: 2, falloff: { start: 30, end: 70, min: 0.7 } },
    fire: { rate: 2.2, mode: 'semi', pellets: 1 },
    mag: 6,
    reload: { time: 2.0, mode: 'mag', out: 0.25, in: 0.7 }, // barillet : on éjecte les 6 étuis puis on remplit
    spread: { hip: 1.4, ads: 0.08, move: 1.5, air: 3.0, slide: 1.5, bloom: 0.8, bloomMax: 3.0, bloomRecover: 6 },
    recoil: { pattern: [[1, 2.6, 0.2], [6, 2.6, -0.2]], recover: 9, kick: 0.06, shake: 0.22 },
    ads: { zoom: 1.4, move: 0.6, scope: false, sway: 0 },
    move: 1.0,
    look: { main: 0xffc83d, dark: 0x2b2620, accent: 0xfff0b0, tracer: 0xffe08a, flash: 1.2, shell: 'none' },
    sound: {
      shot: { osc: 'triangle', f0: 210, f1: 70, dur: 0.2, noise: { filter: 'bandpass', freq: 1500, q: 0.9, dur: 0.14 }, ring: 2400, gain: 0.7 },
      kit: 'cylinder',
    },
  },

  comete: {
    name: 'Comète', kind: 'projectile', role: 'Dégâts de zone, déloge les campeurs, rocket jump.',
    weakness: 'Projectile lent (40 m/s) qu’on peut esquiver, peu de munitions, se blesse soi-même.',
    damage: { body: 70, head: 1, falloff: null }, // 70 en coup direct (pas de tête), + l'explosion
    fire: { rate: 1.0, mode: 'semi', pellets: 1 },
    mag: 4,
    reload: { time: 2.5, mode: 'mag', out: 0.3, in: 0.7 },
    spread: { hip: 0.3, ads: 0, move: 0.4, air: 0.6, slide: 0.4, bloom: 0, bloomMax: 0, bloomRecover: 0 },
    recoil: { pattern: [[1, 2.0, 0]], recover: 6, kick: 0.09, shake: 0.3 },
    ads: { zoom: 1.0, move: 0.7, scope: false, sway: 0 },
    move: 0.95,
    projectile: {
      speed: 40, gravity: 0, radius: 0.15, life: 4, trail: 'smoke',
      // explosion : 100 au centre, décroît jusqu'à 10 au bord (rayon 4 m) ; le tireur subit 30 %
      splash: { radius: 4, center: 100, edge: 10, selfMul: 0.3, knockback: 11, shake: 1 },
    },
    look: { main: 0xa46bff, dark: 0x262236, accent: 0xffd36b, tracer: 0, flash: 1.6, shell: 'none' },
    sound: {
      shot: { osc: 'sawtooth', f0: 85, f1: 160, dur: 0.32, noise: { filter: 'highpass', freq: 600, q: 0.5, dur: 0.5 }, gain: 0.7 },
      boom: { osc: 'sine', f0: 90, f1: 28, dur: 0.7, noise: { filter: 'lowpass', freq: 700, q: 0.5, dur: 0.8 }, gain: 1 },
      kit: 'tube',
    },
  },

  gemeaux: {
    name: 'Gémeaux', kind: 'hitscan', role: 'Deux pistolets : énorme cadence et vitesse de course.',
    weakness: 'Pas de visée : très imprécis au-delà de 12 m.',
    damage: { body: 13, head: 1.5, falloff: { start: 12, end: 35, min: 0.5 } },
    // alternance gauche / droite ; clic droit = tir synchronisé des deux armes, plus précis, à demi-cadence
    fire: { rate: 14, mode: 'alternate', pellets: 1, sync: { rateMul: 0.5, spreadMul: 0.45 } },
    mag: 40, // 2 x 20 : chaque arme a son chargeur, on recharge les deux ensemble
    magSplit: 2,
    reload: { time: 1.4, mode: 'mag', out: 0.25, in: 0.65 },
    spread: { hip: 3.2, ads: 3.2, move: 0.8, air: 2.5, slide: 0.8, bloom: 0.2, bloomMax: 2.0, bloomRecover: 10 },
    recoil: { pattern: [[1, 0.5, 0.25], [20, 0.4, 0.2]], recover: 9, kick: 0.03, shake: 0.08, alternateYaw: true },
    ads: null, // pas de visée
    move: 1.1,
    look: { main: 0xff5fb8, dark: 0x2a2230, accent: 0xffd0ec, tracer: 0xffa3d9, flash: 0.7, shell: 'pistol' },
    sound: {
      shot: { osc: 'square', f0: 330, f1: 120, dur: 0.06, noise: { filter: 'bandpass', freq: 3200, q: 1.1, dur: 0.05 }, gain: 0.4 },
      kit: 'pistols',
    },
  },

  vipere: {
    name: 'Vipère', kind: 'projectile', role: 'Silencieuse : pas de flash ni de traceur, tête = élimination.',
    weakness: 'Une seule flèche, la flèche retombe : il faut viser au-dessus de loin.',
    damage: { body: 70, head: 2, falloff: null },
    fire: { rate: 1.0, mode: 'semi', pellets: 1 },
    mag: 1,
    reload: { time: 1.3, mode: 'mag', out: 0.2, in: 0.6 },
    spread: { hip: 2.5, ads: 0, move: 1.5, air: 3, slide: 1.5, bloom: 0, bloomMax: 0, bloomRecover: 0 },
    recoil: { pattern: [[1, 1.2, 0]], recover: 6, kick: 0.04, shake: 0.06 },
    ads: { zoom: 2.0, move: 0.6, scope: false, sway: 0 },
    move: 1.0,
    projectile: { speed: 90, gravity: 9.8, radius: 0.04, life: 3, trail: 'none', stick: 6 }, // reste plantée 6 s
    look: { main: 0x3fd6a8, dark: 0x5a3a24, accent: 0xe8fff6, tracer: 0, flash: 0, shell: 'none' },
    sound: {
      shot: { osc: 'triangle', f0: 420, f1: 180, dur: 0.12, noise: { filter: 'highpass', freq: 5000, q: 0.7, dur: 0.04 }, gain: 0.22 },
      kit: 'string',
    },
  },

  karambit: {
    name: 'Karambit', kind: 'melee', role: 'Course la plus rapide ; un coup puissant dans le dos élimine.',
    weakness: 'Portée de 2,2 m.',
    // clic gauche : 40 (dos x2) ; clic droit : coup puissant 70, élimination dans le dos
    damage: { body: 40, head: 1, back: 2, falloff: null },
    fire: { rate: 1.8, mode: 'auto', pellets: 1 },
    heavy: { rate: 1 / 0.85, damage: 70, back: 150, range: 2.0 },
    mag: 0,
    reload: null,
    range: 2.2,
    spread: { hip: 0, ads: 0, move: 0, air: 0, slide: 0, bloom: 0, bloomMax: 0, bloomRecover: 0 },
    recoil: { pattern: [[1, 0, 0]], recover: 10, kick: 0, shake: 0.05 },
    ads: null,
    move: 1.15,
    look: { main: 0xd5dae2, dark: 0x3b4430, accent: 0xe8d7a8, tracer: 0, flash: 0, shell: 'none' },
    sound: { shot: { osc: null, dur: 0.14, noise: { filter: 'bandpass', freq: 2500, freqEnd: 800, q: 1.2, dur: 0.14 }, gain: 0.35 }, kit: 'blade' },
  },
};

// ---------- classes ----------
// Chaque classe = 1 arme principale + le karambit. passive : petit bonus propre à la classe (facultatif).
export const CLASS_DEFS = [
  { id: 'soldat', name: 'Soldat', weapon: 'trident', passive: null, desc: 'Le choix sûr : efficace partout.' },
  { id: 'fonceur', name: 'Fonceur', weapon: 'frelon', passive: { key: 'slide', value: 1.2, label: 'Glissades 20 % plus longues' }, desc: 'Fonce au contact et ne s’arrête jamais.' },
  { id: 'elite', name: 'Tireur d’élite', weapon: 'faucon', passive: { key: 'crouchSway', value: 0.4, label: 'Accroupi : la lunette bouge 60 % moins' }, desc: 'Tient les longues lignes de vue.' },
  { id: 'brute', name: 'Brute', weapon: 'bourrasque', passive: { key: 'maxHp', value: 115, label: '115 points de vie' }, desc: 'Gagne tous les combats dans un couloir.' },
  { id: 'pistolero', name: 'Pistolero', weapon: 'duelliste', passive: { key: 'swap', value: 0.6, label: 'Dégaine 40 % plus vite' }, desc: 'Récompense la précision.' },
  { id: 'artificier', name: 'Artificier', weapon: 'comete', passive: { key: 'selfDamage', value: 0.5, label: 'Subit 50 % de moins de ses propres explosions' }, desc: 'Contrôle des zones et rocket jump.' },
  { id: 'jumeaux', name: 'Jumeaux', weapon: 'gemeaux', passive: { key: 'airControl', value: 1.15, label: '+15 % de contrôle en l’air' }, desc: 'Saute partout en arrosant.' },
  { id: 'rodeur', name: 'Rôdeur', weapon: 'vipere', passive: { key: 'silent', value: 1, label: 'Ses tirs n’apparaissent pas sur la mini-carte' }, desc: 'Frappe sans se faire repérer.' },
];
export const MELEE = 'karambit';

// ---------- compilation (unités du moteur : ms, radians) ----------
const DEG = Math.PI / 180;
export function compileWeapon(id) {
  const d = WEAPON_DEFS[id];
  if (!d) throw new Error('Arme inconnue : ' + id);
  const sp = d.spread;
  return {
    ...d,
    id,
    fireDelay: 1000 / d.fire.rate,
    reloadMs: d.reload ? d.reload.time * 1000 : 0,
    spreadRad: {
      hip: sp.hip * DEG, ads: sp.ads * DEG, move: sp.move * DEG, air: sp.air * DEG, slide: sp.slide * DEG,
      bloom: sp.bloom * DEG, bloomMax: sp.bloomMax * DEG, bloomRecover: sp.bloomRecover * DEG,
    },
    legs: d.damage.legs ?? COMMON.legMul,
  };
}
export const WEAPON_IDS = Object.keys(WEAPON_DEFS);
export const COMPILED = Object.fromEntries(WEAPON_IDS.map((id) => [id, compileWeapon(id)]));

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

// Dégâts d'explosion à une distance du centre.
export function splashAt(w, dist) {
  const s = w.projectile?.splash;
  if (!s || dist > s.radius) return 0;
  return s.center + (s.edge - s.center) * (dist / s.radius);
}

// Rayon du cône de dispersion (radians). st : { ads (0..1), moving, air, slide, bloom (radians), sync }
export function spreadCone(w, st) {
  const s = w.spreadRad;
  let r = s.hip + (s.ads - s.hip) * (st.ads || 0);
  if (st.moving) r += s.move;
  if (st.air) r += s.air;
  if (st.slide) r += s.slide;
  r += st.bloom || 0;
  if (st.sync && w.fire.sync) r *= w.fire.sync.spreadMul;
  return r;
}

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
// 'ring' (pompe) : un plomb au centre, les autres répartis en couronne avec un peu de hasard (motif lisible).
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

// ---------- vérification de l'équilibrage : temps pour éliminer (TTK) ----------
// hits : nombre de touches nécessaires ; ttk : (touches - 1) x intervalle entre deux tirs (rechargement compris si besoin).
export function shotsToKill(w, zone, dist, hp = COMMON.maxHp) {
  const per = damageAt(w, zone, dist) * (w.fire.pellets || 1);
  return per > 0 ? Math.ceil(hp / per - 1e-9) : Infinity;
}
export function ttk(w, zone, dist, hp = COMMON.maxHp) {
  const n = shotsToKill(w, zone, dist, hp);
  if (!Number.isFinite(n)) return Infinity;
  const gaps = n - 1;
  const interval = w.fireDelay / 1000;
  const reloads = w.mag > 0 ? Math.floor(gaps / w.mag) : 0; // mag 1 (arbalète) : un rechargement entre chaque tir
  const reloadT = w.reload?.mode === 'shell' ? w.reload.time : (w.reload?.time ?? 0);
  return gaps * interval + reloads * Math.max(0, reloadT - interval);
}

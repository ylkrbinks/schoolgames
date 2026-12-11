// Arène — apparences du personnage (écran Personnage de l'accueil).
// Une apparence (« look ») = un numéro par partie : { peau, cheveux, yeux, coiffe, tenue, gants, motif, couleur }.
// Le même personnage sert dans l'Arène (fps/avatar.js) et au volant des karts de Turbo (course/build.js) :
// lookStyle() donne les couleurs à utiliser, attire.js construit cheveux, coiffes et motifs.
// -1 = automatique (teint et pantalon tirés du pseudo, coiffe selon la classe).
// Ce fichier est lu par le navigateur (avatar, écran Personnage) ET par le serveur (sanitizeLook) :
// pas de Three.js ici, seulement des données.
//
// Raretés : commun, rare, épique, légendaire. `lvl` = niveau qui débloque l'objet.
// En attendant la vraie progression, le niveau du joueur vient des données de démonstration (ui/demo-data.js).

export const RARITY = {
  common: 'Commun',
  rare: 'Rare',
  epic: 'Épique',
  legend: 'Légendaire',
};

// Couleurs de veste en Chacun pour soi et à l'entraînement (en Équipes, la veste prend la couleur de l'équipe).
export const JACKET_COLORS = [0xff4d5e, 0x4c8bff, 0x3ccf6e, 0xffc23d, 0xb46bff, 0xff8a3d, 0x3de0e0, 0xff6bc8];

export const PARTS = [
  {
    key: 'peau', label: 'Peau', icon: 'user',
    items: [
      { name: 'Clair', color: 0xf6d0b0 },
      { name: 'Pêche', color: 0xebb58e },
      { name: 'Doré', color: 0xd49a6c },
      { name: 'Caramel', color: 0xa86f48 },
      { name: 'Ébène', color: 0x7a4a2c },
      { name: 'Zombie', color: 0x8fbf6a, rarity: 'rare', lvl: 5 },
      { name: 'Robot', color: 0xb8c2d6, metal: 0.75, rarity: 'epic', lvl: 15 },
      { name: 'Or massif', color: 0xffc23d, metal: 0.9, rarity: 'legend', lvl: 30 },
    ],
  },
  {
    key: 'cheveux', label: 'Cheveux', icon: 'character',
    items: [
      { name: 'Selon le pseudo', hair: 'auto', note: 'Couleur tirée de ton pseudo.' },
      { name: 'Bruns', color: 0x4a2f1f },
      { name: 'Noirs', color: 0x1d1b1f },
      { name: 'Blonds', color: 0xf0c75e },
      { name: 'Châtains', color: 0x7a5230 },
      { name: 'Roux', color: 0xc4582a },
      { name: 'Gris', color: 0xa9afb8 },
      { name: 'Roses', color: 0xff7ac8, rarity: 'rare', lvl: 7 },
      { name: 'Bleus', color: 0x4c8bff, rarity: 'rare', lvl: 7 },
      { name: 'Vert fluo', color: 0x3de08a, rarity: 'epic', lvl: 12 },
    ],
  },
  {
    key: 'yeux', label: 'Yeux', icon: 'eye',
    items: [
      { name: 'Noirs', color: 0x15171c },
      { name: 'Marron', color: 0x5b3a1f },
      { name: 'Bleus', color: 0x2f86ff },
      { name: 'Verts', color: 0x2faa55 },
      { name: 'Gris', color: 0x7d8796 },
      { name: 'Dorés', color: 0xffc23d, glow: true, rarity: 'rare', lvl: 11 },
      { name: 'Rouges', color: 0xff3a4a, glow: true, rarity: 'epic', lvl: 20 },
    ],
  },
  {
    key: 'coiffe', label: 'Coiffe', icon: 'helmet',
    items: [
      { name: 'Selon la classe', hat: 'auto', note: 'Casque, bandana ou chapeau selon l’arme choisie.' },
      { name: 'Rien', hat: 'none' },
      { name: 'Casque', hat: 'helmet' },
      { name: 'Bandana', hat: 'bandana' },
      { name: 'Chapeau', hat: 'bush' },
      { name: 'Casquette', hat: 'cap' },
      { name: 'Bonnet', hat: 'beanie', rarity: 'rare', lvl: 3 },
      { name: 'Masque', hat: 'mask', rarity: 'epic', lvl: 10 },
      { name: 'Pilote', hat: 'pilot', rarity: 'epic', lvl: 18 },
      { name: 'Couronne', hat: 'crown', rarity: 'legend', lvl: 40 },
    ],
  },
  {
    key: 'tenue', label: 'Tenue', icon: 'shirt',
    items: [
      { name: 'Jean', pants: 0x3e4b6e, shoes: 0x17191e },
      { name: 'Treillis', pants: 0x4f5a3a, shoes: 0x3a2c1e },
      { name: 'Noir', pants: 0x24272e, shoes: 0xf2f3f6 },
      { name: 'Sable', pants: 0xb39468, shoes: 0x5a4632 },
      { name: 'Cargo gris', pants: 0x5d6470, shoes: 0x17191e },
      { name: 'Survêt', pants: 0x2a2f7a, shoes: 0xf2f3f6, stripe: 0xf2f3f6, rarity: 'rare', lvl: 4 },
      { name: 'Néon', pants: 0x1a1d2a, shoes: 0x3de0e0, stripe: 0x3de0e0, glow: true, rarity: 'epic', lvl: 14 },
      { name: 'Royal', pants: 0x3a1460, shoes: 0xffc23d, stripe: 0xffc23d, rarity: 'legend', lvl: 35 },
    ],
  },
  {
    key: 'gants', label: 'Gants', icon: 'glove',
    items: [
      { name: 'Sans gants', glove: null },
      { name: 'Noirs', glove: 0x1d2027 },
      { name: 'Blancs', glove: 0xeef0f4 },
      { name: 'Tactiques', glove: 0x5b6440 },
      { name: 'Couleur de la veste', glove: 'team', rarity: 'rare', lvl: 6 },
      { name: 'Dorés', glove: 0xffc23d, metal: 0.85, rarity: 'legend', lvl: 25 },
    ],
  },
  {
    key: 'motif', label: 'Motif', icon: 'sparkle',
    items: [
      { name: 'Écusson', motif: 'badge' },
      { name: 'Uni', motif: 'plain' },
      { name: 'Bandes', motif: 'stripes' },
      { name: 'Cartouchière', motif: 'sash', rarity: 'rare', lvl: 8 },
      { name: 'Chevrons', motif: 'chevron', rarity: 'rare', lvl: 9 },
      { name: 'Camouflage', motif: 'camo', rarity: 'epic', lvl: 16 },
      { name: 'Éclair', motif: 'bolt', rarity: 'legend', lvl: 45 },
    ],
  },
  {
    key: 'couleur', label: 'Couleur', icon: 'palette',
    note: 'Couleur de ta veste en Chacun pour soi et à l’entraînement (si un autre joueur l’a déjà, tu en reçois une autre). En Équipes, la veste prend la couleur de l’équipe.',
    items: [
      { name: 'Rouge', color: JACKET_COLORS[0] },
      { name: 'Bleu', color: JACKET_COLORS[1] },
      { name: 'Vert', color: JACKET_COLORS[2] },
      { name: 'Jaune', color: JACKET_COLORS[3] },
      { name: 'Violet', color: JACKET_COLORS[4] },
      { name: 'Orange', color: JACKET_COLORS[5] },
      { name: 'Turquoise', color: JACKET_COLORS[6] },
      { name: 'Rose', color: JACKET_COLORS[7] },
    ],
  },
];
for (const p of PARTS) for (const it of p.items) { it.rarity ??= 'common'; it.lvl ??= 0; }
export const PART = Object.fromEntries(PARTS.map((p) => [p.key, p]));

// Apparence par défaut : teint, cheveux et pantalon selon le pseudo, yeux noirs, coiffe selon la classe, écusson, violet.
export const DEFAULT_LOOK = { peau: -1, cheveux: 0, yeux: 0, coiffe: 0, tenue: -1, gants: 0, motif: 0, couleur: 4 };

// Garde seulement des numéros valides (sert au serveur pour ce qu'envoient les navigateurs).
export function sanitizeLook(raw) {
  const out = { ...DEFAULT_LOOK };
  if (!raw || typeof raw !== 'object') return out;
  for (const p of PARTS) {
    const v = raw[p.key];
    if (Number.isInteger(v) && v >= -1 && v < p.items.length) out[p.key] = v;
  }
  return out;
}

// Navigateur : apparence enregistrée.
const KEY = 'arena-look';
export function loadLook() {
  try { return sanitizeLook(JSON.parse(localStorage.getItem(KEY) || 'null')); } catch { return { ...DEFAULT_LOOK }; }
}
export function saveLook(look) {
  localStorage.setItem(KEY, JSON.stringify(sanitizeLook(look)));
}

// Objet choisi pour une partie (null = automatique).
export const itemOf = (look, key) => (look[key] >= 0 ? PART[key].items[look[key]] : null);

// ---------- couleurs d'un personnage (Arène et Turbo) ----------
// Sans choix (« automatique »), teint, cheveux et pantalon viennent du pseudo : le même pseudo donne
// toujours le même personnage, dans tous les jeux.
export const AUTO_SKINS = [0xf6d0b0, 0xebb58e, 0xd49a6c, 0xa86f48, 0x7a4a2c];
export const AUTO_PANTS = [0x2c3444, 0x3e4b5e, 0x4a4036, 0x24272e];
export const AUTO_HAIR = [0x4a2f1f, 0x1d1b1f, 0xf0c75e, 0x7a5230, 0xc4582a, 0x4a2f1f, 0x1d1b1f];
export const nameHash = (str) => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };

// Tout ce qu'il faut pour dessiner le personnage : couleurs (0xRRGGBB), coiffe et motif choisis.
// glove : couleur, 'skin' (mains nues) ou 'team' (couleur de la veste) ; hat : 'auto' = selon le jeu.
export function lookStyle(lookIn, name) {
  const look = sanitizeLook(lookIn);
  const h = nameHash(name ?? '');
  const pick = (arr, k) => arr[(h >>> k) % arr.length];
  const peau = itemOf(look, 'peau'), tenue = itemOf(look, 'tenue'), gants = itemOf(look, 'gants');
  const hair = PART.cheveux.items[look.cheveux], eyes = PART.yeux.items[look.yeux];
  return {
    look,
    skin: peau ? peau.color : pick(AUTO_SKINS, 0),
    skinMetal: peau?.metal ?? 0,
    hair: hair?.color ?? pick(AUTO_HAIR, 16),
    eyes: eyes?.color ?? 0x15171c,
    eyesGlow: !!eyes?.glow,
    pants: tenue ? tenue.pants : pick(AUTO_PANTS, 8),
    shoes: tenue ? tenue.shoes : 0x17191e,
    stripe: tenue?.stripe ?? null,
    stripeGlow: !!tenue?.glow,
    glove: gants?.glove == null ? 'skin' : gants.glove,
    gloveMetal: gants?.metal ?? 0,
    hat: PART.coiffe.items[look.coiffe]?.hat ?? 'auto',
    motif: PART.motif.items[look.motif]?.motif ?? 'badge',
    jacket: JACKET_COLORS[look.couleur] ?? JACKET_COLORS[4],
  };
}

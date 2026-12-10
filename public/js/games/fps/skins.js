// Arène — apparences du personnage (écran Personnage de l'accueil).
// Une apparence (« look ») = un numéro par partie : { peau, coiffe, tenue, gants, motif, couleur }.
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

// Apparence par défaut : teint et pantalon selon le pseudo, coiffe selon la classe, écusson, violet.
export const DEFAULT_LOOK = { peau: -1, coiffe: 0, tenue: -1, gants: 0, motif: 0, couleur: 4 };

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

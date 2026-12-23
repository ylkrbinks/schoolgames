// Arène : direction artistique « Nuit des lanternes ». Toutes les cartes partagent la même nuit (lune froide,
// lanternes chaudes, sol mouillé) ; chacune garde ses matières et sa teinte de ciel.
// Matériau d'un bloc (noms dans shared.js et maps/grids.js) : [couleur, matière de surfaces.js].

const TEAM = { teamA: 0xff4d5e, teamB: 0x3f86ff };

// Lumière commune (éclairement linéaire) : ciel, fond, lanternes, lune.
export const NIGHT = { sky: [0.3, 0.42, 0.78], fill: [0.15, 0.16, 0.23], lamp: [15, 8, 3.3], moon: [0x9dbcff, 1.15, [0.5, 0.66, 0.42]] };

// Matériaux communs (repris si la carte ne les redéfinit pas)
const BASE = {
  crate: [0xc79a6c, 'wood'], barrels: [0x8a5a35, 'wood'], post: [0x6b4a2b, 'wood'], plank: [0x9a6a43, 'wood'],
  ledge: [0xb5aea2, 'plain'], rail: [0x6b7480, 'plain'], step: [0xc4a888, 'blocks'], slab: [0xa39d93, 'plain'], roof: [0xa98a6c, 'plaster'],
  concrete: [0xa8a39a, 'plain'], stone: [0xb5a68e, 'blocks'], jar: [0xc8693f, 'plain'], cart: [0x9a6a43, 'wood'], stall: [0x9a6a43, 'wood'],
  planter: [0xb0583a, 'plain'], pave: [0xa79a8c, 'pavers'], wall: [0xb79a7a, 'blocks'], c1: [0x3f7f8c, 'metal'], pillar: [0xb5a68e, 'blocks'],
  stuccoA: [0xe6bf94, 'plaster'], stuccoB: [0xc99a70, 'blocks'], stuccoC: [0xb87a5c, 'plaster'], brick: [0xb08670, 'brick'], sand: [0xc9a678, 'sand'],
};
const WIN = { windows: [0xc3c9d2, 'win'], winB: [0xc99f86, 'win'], winC: [0x8fa9c8, 'win'], winD: [0xaebf98, 'win'] };
const BLUE = { sky: [0x0a1534, 0x33456f, 0x1a2338], fog: 0x1e2a48 };

export const LOOKS = {
  souk: { ...BLUE, pal: { dom: 0xe6bf94, sec: 0xb9573a, sec2: 0x2a7d8c, acc: 0x35c4b4 }, mat: { tile: [0x86a6a4, 'zellige'] }, wet: ['sand'], far: 'desert' },
  citadelle: { sky: [0x0b1230, 0x3b4168, 0x1b2034], fog: 0x222a47, pal: { dom: 0xb5a68e, sec: 0x8a7a66, sec2: 0x9c3b34, acc: 0xe0a33a }, mat: { stone: [0xa89c88, 'blocks'], wall: [0x9a8c78, 'blocks'], donjon: [0xa89c88, 'blocks'] }, wet: ['pave'], far: 'desert' },
  entrepots: { sky: [0x0a1730, 0x35506c, 0x182636], fog: 0x1f3044, pal: { dom: 0xa85f48, sec: 0x3f7f8c, sec2: 0xb9573a, acc: 0xffb52e }, mat: { ...WIN, asphalt: [0x6a6f7a, 'asphalt'] }, wet: ['asphalt'], far: 'city' },
  cour: { ...BLUE, pal: { dom: 0xe6bf94, sec: 0xa85f48, sec2: 0x2f7d6a, acc: 0xffb52e }, mat: {}, wet: ['pave'], far: 'desert' },
  skatepark: {
    ...BLUE, pal: { dom: 0xb9b2a6, sec: 0x2a8f86, sec2: 0xc9553f, acc: 0xffb52e }, wet: ['park'], far: 'park',
    mat: { park: [0x9d9a95, 'pavers'], mural: [0xb9a894, 'brick'], deck: [0x2a8f86, 'wood'], paintR: [0xc9553f, 'plain'], paintB: [0x2a8f86, 'plain'], paintY: [0xd9a53a, 'plain'], paintG: [0x5f9a55, 'plain'] },
  },
  medina: { ...BLUE, pal: { dom: 0xe6bf94, sec: 0xb9573a, sec2: 0x2a7d8c, acc: 0x35c4b4 }, mat: { tile: [0x86a6a4, 'zellige'], fountain: [0x86a6a4, 'zellige'] }, wet: ['sand'], far: 'desert' },
  lagon: {
    sky: [0x081a38, 0x2f5f7c, 0x15303c], fog: 0x1b3a4e, pal: { dom: 0xd9c49a, sec: 0x3aa655, sec2: 0xa86b3c, acc: 0xff7a5c }, water: [0x1d6f80, 0x0c3350], wet: [], far: 'island',
    mat: { sand: [0xd9c49a, 'sand'], rock: [0x9d9488, 'rock'], hut: [0xb58a58, 'wood'], tower: [0xa89a88, 'blocks'], thatch: [0xb08a4a, 'wood'] },
  },
  sommet: {
    sky: [0x0b1838, 0x4a5f8f, 0x26324c], fog: 0x32415f, pal: { dom: 0xdfe8f5, sec: 0x6b4430, sec2: 0x4a5a70, acc: 0xe0483f }, wet: [], far: 'snow',
    mat: { snow: [0xdfe8f5, 'snow'], rock: [0x8d97a6, 'rock'], ice: [0x9fdcf2, 'plain'], log: [0xa87a56, 'wood'], roofRed: [0xb0382f, 'wood'], step: [0x9a806a, 'wood'], snowpile: [0xe9f0fa, 'snow'] },
  },
  temple: {
    sky: [0x08192a, 0x2c5458, 0x16302c], fog: 0x1c3a3c, pal: { dom: 0x9aa58a, sec: 0x2f7d4a, sec2: 0x9a6b45, acc: 0xf2b134 }, wet: ['stone'], far: 'jungle',
    mat: { grass: [0x748a5c, 'grass'], mossy: [0x8f9a80, 'blocks'], stone: [0xb3a486, 'blocks'], step: [0xa89c80, 'blocks'], column: [0xb3b49a, 'blocks'] },
  },
  ville: {
    sky: [0x0a1430, 0x3f4a70, 0x1c2336], fog: 0x252e48, pal: { dom: 0x9aa0ad, sec: 0xc9785c, sec2: 0x4f74ad, acc: 0xffb52e }, wet: ['asphalt', 'park'], far: 'city',
    mat: {
      ...WIN, park: [0x9d9a95, 'pavers'], asphalt: [0x6a6f7a, 'asphalt'], grass: [0x748a5c, 'grass'], mossy: [0x7f946c, 'plaster'], stone: [0xaba59b, 'blocks'], roofRed: [0xb0483a, 'wood'],
      stuccoA: [0xd9c2a4, 'plaster'], stuccoB: [0xc9785c, 'plaster'], stuccoC: [0x7f9cbd, 'plaster'], paintR: [0xb0483a, 'plain'], paintB: [0x4f74ad, 'plain'], paintG: [0x5fa86a, 'plain'], paintY: [0xd9a53a, 'plain'],
    },
  },
};

// Mêmes matières que les grandes cartes du même décor
LOOKS.refuge = { ...LOOKS.sommet, wet: ['ice'] };
LOOKS.ruines = LOOKS.temple;

LOOKS.pagode = {
  sky: [0x120f2e, 0x4a3560, 0x1f1a34], fog: 0x2c2444, pal: { dom: 0xe4ded2, sec: 0xb3262e, sec2: 0x3d4a5c, acc: 0xff9ec2 }, wet: ['dalle', 'gravier'], far: 'jardin', leaf: [0xf0a3bf, 0xd97a9f], roof: 0x3d4a5c,
  mat: { gravier: [0xa9a49c, 'rake'], dalle: [0x8d8f93, 'blocks'], blanc: [0xe4ded2, 'plaster'], enceinte: [0xd8cfc0, 'plaster'], treillis: [0xf0dfb8, 'lattice'], laque: [0xa32a2a, 'wood'], plank: [0x8a3b2c, 'wood'], galets: [0x5f6a70, 'pavers'], pillar: [0xa8252b, 'wood'], pagode: [0xe4ded2, 'plaster'], hedge: [0x2f5d3a, 'grass'] },
};
LOOKS.canaux = {
  sky: [0x06182c, 0x1f5a66, 0x123038], fog: 0x173a46, pal: { dom: 0xd98f7a, sec: 0x2b7a78, sec2: 0x2f5d62, acc: 0xffd166 }, wet: ['dallage'], far: 'ville', roof: 0xa5503c,
  mat: { dallage: [0x9a9c9e, 'pavers'], marbre: [0xd8d4cb, 'blocks'], quai: [0x5d7370, 'blocks'], facade: [0xd98f7a, 'plaster'], arcade: [0xcfc4b2, 'blocks'], pillar: [0xd8d4cb, 'blocks'], horloge: [0xb86450, 'brick'] },
};
LOOKS.fete = {
  sky: [0x1a0f35, 0x5a2f6b, 0x26183a], fog: 0x33214a, pal: { dom: 0xd8434e, sec: 0x2a6fb0, sec2: 0xf0b429, acc: 0xffd45e }, wet: ['planches'], far: 'foire',
  mat: { planches: [0x8d7f74, 'wood'], estrade: [0x9c5a3c, 'wood'], barriere: [0xe9e1d0, 'wood'], toileR: [0xe8dcc6, 'stripesR'], toileB: [0xe8dcc6, 'stripesB'], palissade: [0x8672ad, 'wood'], pillar: [0xe9b63a, 'plain'], manege: [0xc23b52, 'plain'], chapiteau: [0xcf3a44, 'plain'] },
};

// Couleur et matière d'un matériau sur une carte
export function matLook(look, name) {
  if (TEAM[name]) return [TEAM[name], 'plain'];
  return look.mat[name] || BASE[name] || [look.pal.dom, 'plain'];
}
// Effet d'un impact de balle : étincelles sur le métal, éclats sur le bois et les plantes, poussière sur le reste.
const METAL = /^(rail|acunit|dumpster|bus|van|car\d*|cart|lamp|bin|hydrant|c1)$/;
const WOOD = /^(crate|barrels|plank|post|log|deck|hut|thatch|boat|trunk|arbre|hedge|treillis|laque|planches|estrade|barriere|palissade|stall|roofRed|bush|pine|ctree|bigtree)$/;
export const surfaceKind = (m) => (METAL.test(m) ? 'metal' : WOOD.test(m) ? 'wood' : 'dust');

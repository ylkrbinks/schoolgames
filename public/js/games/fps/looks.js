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
  planter: [0xb0583a, 'plain'], pave: [0xa79a8c, 'pavers'], wall: [0xb79a7a, 'blocks'], c1: [0x3f7f8c, 'metal'],
  stuccoA: [0xe6bf94, 'plaster'], stuccoB: [0xc99a70, 'blocks'], stuccoC: [0xb87a5c, 'plaster'], brick: [0xb08670, 'brick'], sand: [0xc9a678, 'sand'],
};
const WIN = { windows: [0xc3c9d2, 'win'], winB: [0xc99f86, 'win'], winC: [0x8fa9c8, 'win'], winD: [0xaebf98, 'win'] };
const BLUE = { sky: [0x0a1534, 0x33456f, 0x1a2338], fog: 0x1e2a48 };

export const LOOKS = {
  souk: { ...BLUE, pal: { dom: 0xe6bf94, sec: 0xb9573a, sec2: 0x2a7d8c, acc: 0x35c4b4 }, mat: { tile: [0x86a6a4, 'zellige'] }, wet: ['sand'], far: 'desert' },
  citadelle: { sky: [0x0b1230, 0x3b4168, 0x1b2034], fog: 0x222a47, pal: { dom: 0xb5a68e, sec: 0x8a7a66, sec2: 0x9c3b34, acc: 0xe0a33a }, mat: { stone: [0xa89c88, 'blocks'], wall: [0x9a8c78, 'blocks'] }, wet: ['pave'], far: 'desert' },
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

// Couleur et matière d'un matériau sur une carte
export function matLook(look, name) {
  if (TEAM[name]) return [TEAM[name], 'plain'];
  return look.mat[name] || BASE[name] || [look.pal.dom, 'plain'];
}
// Effet d'un impact de balle : étincelles sur le métal, éclats sur le bois et les plantes, poussière sur le reste.
const METAL = /^(rail|acunit|dumpster|bus|van|car\d*|cart|lamp|bin|hydrant|c1)$/;
const WOOD = /^(crate|barrels|plank|post|log|deck|hut|thatch|boat|trunk|stall|roofRed|bush|pine|ctree|bigtree)$/;
export const surfaceKind = (m) => (METAL.test(m) ? 'metal' : WOOD.test(m) ? 'wood' : 'dust');

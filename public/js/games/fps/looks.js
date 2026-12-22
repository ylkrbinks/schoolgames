// Arène : direction artistique de chaque carte (style arcade stylisé, couleurs franches).
// Chaque carte a une palette courte : une couleur dominante, une ou deux secondaires et un accent vif
// (réservé aux repères : bandes lumineuses, objets uniques). Les matériaux des blocs de la carte
// (noms dans shared.js) reçoivent une couleur de la palette et un motif discret.
//
// Motifs : plain (presque uni), rough (grain : sable, neige, herbe), tile (dalles), plank (planches / rondins),
// brick (briques), win (façade à fenêtres).

const TEAM = { teamA: 0xff4d5e, teamB: 0x3f86ff };

// Matériaux communs (repris si la carte ne les redéfinit pas)
const BASE = {
  crate: [0xc98b4f, 'plank'],
  barrels: [0x8a5a35, 'plank'],
  post: [0x6b4a2b, 'plank'],
  plank: [0xb5824f, 'plank'],
  ledge: [0xc9c3b8, 'plain'],
  rail: [0x8e99a8, 'plain'],
  step: [0xd0c8bb, 'tile'],
  slab: [0xb9b4aa, 'plain'],
  roof: [0x9a8f83, 'plain'],
  concrete: [0xbcb6ac, 'plain'],
  stone: [0xb7aa96, 'tile'],
  jar: [0xc8693f, 'plain'],
};

export const LOOKS = {
  // Skatepark : béton chaud, turquoise et corail, accent jaune soleil. Après-midi clair.
  skatepark: {
    pal: { dom: 0xe8e1d4, sec: 0x2bb3a6, sec2: 0xff6f59, acc: 0xffc93c },
    sky: [0x3f8fd8, 0xfbe3c8, 0xd9cbb6], fog: 0xf2e2cf, sun: [0xfff0d6, 1.5, [0.5, 0.75, 0.4]],
    hemi: [0xdff0ff, 0xc9a886, 0.56], ink: 0x3a2d48,
    mat: {
      park: [0xd9d0c0, 'tile'], mural: [0xf4ede1, 'plain'], deck: [0x2bb3a6, 'plank'], step: [0xd8cfbf, 'tile'],
      paintR: [0xff6f59, 'plain'], paintB: [0x2bb3a6, 'plain'], paintY: [0xffc93c, 'plain'], paintG: [0x7fc46a, 'plain'],
      ledge: [0xcfc6b6, 'plain'], planter: [0xd98c6a, 'plain'],
    },
    glowEdges: ['deck', 'paintY'],
    band: { mats: ['mural'], h: 1.1, color: 0x2bb3a6, stripe: true },
    far: 'park',
  },
  // Médina : ocre sable, terre cuite et bleu profond, accent turquoise. Fin d'après-midi dorée.
  medina: {
    pal: { dom: 0xe6bf94, sec: 0xc4643a, sec2: 0x2a5d8f, acc: 0x2ec4b6 },
    sky: [0x5d93cf, 0xffd29a, 0xe0b98a], fog: 0xf6d3a6, sun: [0xffdcae, 1.61, [-0.55, 0.62, 0.35]],
    hemi: [0xffe7c9, 0xb9825a, 0.51], ink: 0x4a2a1c,
    mat: {
      sand: [0xe9c99c, 'rough'], stuccoA: [0xe6bf94, 'plain'], stuccoB: [0xd9a074, 'plain'], stuccoC: [0xc4643a, 'plain'],
      tile: [0x4f86b8, 'tile'], roof: [0xcfa47c, 'plain'], step: [0xd8b088, 'tile'], fountain: [0x2ec4b6, 'tile'],
      plank: [0x9a6a43, 'plank'], planter: [0xc4643a, 'plain'],
    },
    glowEdges: ['tile'],
    band: { mats: ['stuccoA', 'stuccoB'], h: 1.0, color: 0xc4643a, stripe: false },
    far: 'desert',
  },
  // Lagon : sable clair, vert palmier et bois, accent rose corail. Plein soleil tropical.
  lagon: {
    pal: { dom: 0xf3dfb1, sec: 0x3aa655, sec2: 0xa86b3c, acc: 0xff5d8f },
    sky: [0x1f8fe0, 0xc4f1ff, 0x9fd6e0], fog: 0xcdeefa, sun: [0xfff4dc, 1.67, [0.5, 0.6, -0.4]],
    hemi: [0xd6f3ff, 0xd9c08f, 0.53], ink: 0x24384a,
    mat: {
      sand: [0xf3dfb1, 'rough'], rock: [0x9c8f86, 'plain'], hut: [0xc79a62, 'plank'], plank: [0xa86b3c, 'plank'],
      tower: [0xb8aa98, 'tile'], thatch: [0xd9b46a, 'plank'], post: [0x7a5233, 'plank'], crate: [0xd1955a, 'plank'],
    },
    glowEdges: [],
    water: [0x2fd0d8, 0x1a9fc4],
    far: 'island',
  },
  // Sommet : neige bleutée, bois sombre et ardoise, accent rouge. Matin froid.
  sommet: {
    pal: { dom: 0xeef4fb, sec: 0x6b4430, sec2: 0x4a5a70, acc: 0xe63946 },
    sky: [0x6f9fd6, 0xf6e9ff, 0xdfe6f2], fog: 0xe9eef8, sun: [0xfff0e8, 1.44, [0.6, 0.55, -0.35]],
    hemi: [0xe8f0ff, 0x9aa6bd, 0.58], ink: 0x2c3446,
    mat: {
      snow: [0xeef4fb, 'rough'], rock: [0x6f7a8c, 'plain'], ice: [0x9fdcf2, 'plain'], log: [0x6b4430, 'plank'],
      roofRed: [0xe63946, 'plank'], step: [0x8f7a66, 'plank'], plank: [0x7d5a3f, 'plank'], snowpile: [0xf6f9ff, 'rough'],
      crate: [0x9a6b45, 'plank'],
    },
    glowEdges: ['ice'],
    band: { mats: ['log'], h: 0.8, color: 0x4a5a70, stripe: false },
    far: 'snow',
  },
  // Temple : pierre moussue, vert jungle et terre, accent or. Lumière chaude et brume.
  temple: {
    pal: { dom: 0x9aa58a, sec: 0x2f7d4a, sec2: 0x9a6b45, acc: 0xf2b134 },
    sky: [0x5fa7a0, 0xeef0c8, 0xb7c79a], fog: 0xdfe6c4, sun: [0xffe9b8, 1.44, [-0.5, 0.6, -0.5]],
    hemi: [0xeaf5d8, 0x6f7a4a, 0.56], ink: 0x24301f,
    mat: {
      grass: [0x6fae4f, 'rough'], mossy: [0x9aa58a, 'tile'], stone: [0xc2b08a, 'tile'], step: [0xb2a684, 'tile'],
      plank: [0x9a6b45, 'plank'], post: [0x6e4a2c, 'plank'], column: [0xb3b49a, 'tile'], crate: [0xb07c4b, 'plank'],
    },
    glowEdges: ['stone'],
    band: { mats: ['mossy'], h: 0.9, color: 0x6f7a5c, stripe: false },
    far: 'jungle',
  },
  // Ville : béton gris-bleu, brique et bleu, accent jaune taxi. Heure dorée.
  ville: {
    pal: { dom: 0x9aa0ad, sec: 0xd98e73, sec2: 0x4f74ad, acc: 0xffcc00 },
    sky: [0x4f7fc4, 0xffdcb6, 0xc9b8a8], fog: 0xf0d6bd, sun: [0xffe1bd, 1.56, [-0.5, 0.6, 0.45]],
    hemi: [0xe6eeff, 0x9c8d80, 0.53], ink: 0x272b38,
    mat: {
      park: [0xc9c6c0, 'tile'], asphalt: [0x5d6270, 'rough'], grass: [0x7dbb5a, 'rough'], mossy: [0x8fa57a, 'plain'],
      stone: [0xbdb7ad, 'plain'], step: [0xb3ada3, 'tile'], slab: [0xa9adb5, 'plain'], roof: [0x8a8f99, 'plain'],
      roofRed: [0xd9543f, 'plank'], stuccoA: [0xf0dcc0, 'plain'], stuccoB: [0xd98e73, 'plain'], stuccoC: [0x8fb3d9, 'plain'],
      windows: [0xd8dde6, 'win'], winB: [0xe7b494, 'win'], winC: [0x9fc0e6, 'win'], winD: [0xc4d9a8, 'win'], brick: [0xb5634a, 'brick'],
      paintR: [0xd9543f, 'plain'], paintB: [0x4f74ad, 'plain'], paintG: [0x5fa86a, 'plain'], paintY: [0xffcc00, 'plain'],
      ledge: [0xb9b2a6, 'plain'], plank: [0xa77b52, 'plank'], planter: [0x8f8a84, 'plain'],
    },
    glowEdges: ['slab'],
    band: { mats: ['stuccoA', 'stuccoB', 'stuccoC'], h: 1.0, color: 0x8a8f99, stripe: true },
    far: 'city',
  },
};

// Couleur et motif d'un matériau sur une carte
export function matLook(look, name) {
  if (TEAM[name]) return [TEAM[name], 'plain'];
  return look.mat[name] || BASE[name] || [look.pal.dom, 'plain'];
}
// Effet d'un impact de balle : étincelles sur le métal, éclats sur le bois et les plantes, poussière sur le reste.
const METAL = /^(rail|railing|acunit|dumpster|bus|van|car\d*|cart|lamp|bin|hydrant|wagon.*|locker|cabinet|vending|ticketm|drum|generator|transformer|console|barrier|validator|grate|hatch|fridge|c[1-4])$/;
const WOOD = /^(crate.*|barrels|plank|post|log|deck|hut|thatch|boat|trunk|stall|bench|table|desk|counter|roofRed|bush|pine|ctree|bigtree|booth.*|kiosk)$/;
export const surfaceKind = (m) => (METAL.test(m) ? 'metal' : WOOD.test(m) ? 'wood' : 'dust');
export const TEAM_COLORS = TEAM;

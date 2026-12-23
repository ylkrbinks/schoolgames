// Turbo : construction 3D du circuit et des voitures.
// Le circuit est défini en 2D (x, y) en « unités » ; en 3D, X = x * S, Z = y * S (mètres), Y = altitude (mètres).
// La route suit le relief du tracé (altitude + dévers) ; les géométries « balayées » le long du tracé sont dans relief.js.
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry, RoomEnvironment, mergeVertices } from '../../../vendor/three-addons.js';
import { nearest as nearestFn, heightAt, SCALE } from './tracks.js';
import { buildTown, streetSites, hamletSites, LANDMARKS, moundGeo } from './town.js';
import { sweep, band, offsetPt, spatialIndex, wallKeep, overLower, inPoly, polyShape, flatShape, polyBand } from './relief.js';
import { lookStyle } from '../fps/skins.js';
import { buildHair, buildHat, buildMotif, torsoGeometry } from '../fps/attire.js';

export const S = 1 / 15; // 15 unités = 1 mètre

// Ambiance de chaque circuit : couleurs du sol, des murs, du ciel, lumière, type de décor.
const THEME_BASE = {
  sunDir: [40, 70, 25], sunColor: 0xfff1d6, sunI: 2.6, hemiSky: 0xdcebff, hemiI: 1.15, env: 0.5,
  fogNear: 350, fogFar: 1300, glow: 0, glowColor: 0xffffff, ground: 'grass', treeCount: 650,
  skirt: ['#8a7a5a', '#9a8966', '#7c6c4e'], slope: 2.2, capGlow: 0, kerbGlow: 0, sunSprite: 0, stars: false,
};
const THEMES = [
  { // Bourg-les-Moulins : campagne, bourg, moulins, champs
    town: 'village', fields: [0xf2cf4a, 0x9ccf4a, 0x9a6a3c, 0xb59ce6, 0xffe14a],
    grass: ['#5fb043', '#6abc4c'], shoulder: 0xd9c79a, wall: ['#2f7cf6', '#f4f6fb'], kerb: ['#ff5a36', '#ffffff'],
    sky: [0x3f8cf0, 0xd6ecff], fog: 0xd6ecff, hemiGround: 0x5d7a3a, trees: 'round', props: 'farm', hills: [0x4e9a3c, 0x6fb54e], hillsSnow: false,
  },
  { // Ravin des Pépites
    town: 'western',
    grass: ['#d7a46a', '#ddae76'], shoulder: 0xc58a55, wall: ['#ff8a1f', '#fff3e0'], kerb: ['#1e6bff', '#ffffff'],
    sky: [0x4a9be6, 0xffe2c0], fog: 0xf6d9b8, hemiGround: 0xa36a3a, trees: 'cactus', props: 'rocks', hills: [0xc4643a, 0xd9814a], hillsSnow: false,
  },
  { // Station des Cimes
    town: 'chalet',
    grass: ['#eef4fa', '#e2ebf4'], shoulder: 0xb7c5d4, wall: ['#e23b3b', '#ffffff'], kerb: ['#e23b3b', '#ffffff'],
    sky: [0x5b8fd6, 0xe9f2fb], fog: 0xe9f2fb, hemiGround: 0x9fb2c8, trees: 'pine', props: 'snowmen', hills: [0x8f9db0, 0xa7b4c4], hillsSnow: true,
  },
  { // Port-Soleil : falaises calcaires, mer turquoise, pins parasols et palmiers, villas blanches
    town: 'harbour',
    grass: ['#74c24e', '#7fcb58'], shoulder: 0xeadbb4, wall: ['#14a3c7', '#ffffff'], kerb: ['#ff6a3d', '#ffffff'],
    sky: [0x1f7fe8, 0xcdeeff], fog: 0xd3ecfb, hemiGround: 0x6f8f45, hemiSky: 0xe3f3ff, trees: 'palm', props: 'villa', treeCount: 420,
    hills: [0x5c9e46, 0x79b65a], hillsSnow: false, skirt: ['#e6dcc4', '#d8caa9', '#cbbb98'], slope: 1.3,
    sunColor: 0xfff4de, glow: 0.35, glowColor: 0xfff6d8, sea: 0x1aa2d6, sunSprite: 0.5,
  },
  { // Mesa du Couchant : roche rouge, mesas, soleil bas et orangé
    town: 'pueblo',
    grass: ['#cf7a48', '#d6854f'], shoulder: 0xb9683f, wall: ['#2a6f7f', '#ffe7c4'], kerb: ['#ffd23f', '#3b1d4f'],
    sky: [0x3a2d74, 0xff9150], fog: 0xeb8f5c, fogNear: 260, fogFar: 1150, hemiGround: 0x7a3524, hemiSky: 0xffc6a0, hemiI: 1.0,
    trees: 'cactus', props: 'canyon', treeCount: 380, hills: [0xa8452e, 0xbf5636], hillsSnow: false,
    skirt: ['#a9492c', '#bd5a36', '#93391f'], slope: 0.85, sunDir: [-70, 20, 38], sunColor: 0xffa865, sunI: 2.3, env: 0.35,
    glow: 1, glowColor: 0xffc070, sunSprite: 1,
  },
  { // Néon-City : immeubles aux fenêtres allumées, néons, lampadaires, canal
    grass: ['#262633', '#2b2b3a'], shoulder: 0x3b3c4c, wall: ['#1a1b2a', '#2c2e44'], kerb: ['#ff2fa8', '#1b1b26'],
    sky: [0x0b0d38, 0x5a2b96], fog: 0x2a1d5c, fogNear: 140, fogFar: 760, hemiGround: 0x150f24, hemiSky: 0x8f90ff, hemiI: 0.8,
    trees: 'none', props: 'city', lamps: 'street', ground: 'city', treeCount: 0, hills: [0x15172a, 0x1a1c33], hillsSnow: false,
    skirt: ['#4a4b5c', '#545569', '#42435a'], slope: 0.12, sunDir: [-30, 60, -40], sunColor: 0x9fb4ff, sunI: 0.75, env: 0.22,
    capGlow: 0x2ff3ff, kerbGlow: 0.35, glow: 0.4, glowColor: 0x8a6bff, stars: true, canal: 0x1f3c6e, roadRough: 0.55,
  },
  { // Lac aux Lanternes : nuit claire, cerisiers en fleurs, lanternes le long de la route et sur le lac
    town: 'lantern', lamps: 'lantern', props: 'lantern', pier: true,
    grass: ['#33594a', '#3a6352'], shoulder: 0x6d6276, wall: ['#b3262e', '#ffe2b8'], kerb: ['#e8483a', '#ffe9c9'],
    sky: [0x1b2a78, 0xb06aa8], fog: 0x5b4788, fogNear: 220, fogFar: 1050, hemiGround: 0x3a3358, hemiSky: 0xb4beff, hemiI: 1.5,
    trees: 'cherry', treeCount: 520, hills: [0x23264a, 0x2d2c56], hillsSnow: false, skirt: ['#4d4a5e', '#5a566b', '#434055'], slope: 1.5,
    sunDir: [-40, 60, -50], sunColor: 0xbfcaff, sunI: 1.5, env: 0.3, glow: 0.6, glowColor: 0xff9a7a, stars: true, sea: 0x1d3f7a, sand: 0x6d6a80, kerbGlow: 0.18,
  },
  { // Vallée Praline : bonbons géants, collines en boules de glace, gâteau à étages
    town: 'candy', lamps: 'cane', props: 'candy',
    grass: ['#f79ac2', '#fba6cb'], shoulder: 0xfff3dc, wall: ['#ff5f9e', '#ffffff'], kerb: ['#38c6b4', '#ffffff'], roadTint: 0xd9a27c,
    sky: [0x6cc7f5, 0xffe3f1], fog: 0xffe0ee, hemiGround: 0xd98fb0, hemiSky: 0xfff2fb, trees: 'lolly', treeCount: 420,
    hills: [0xffa9cc, 0xa8ecd9, 0xffe39a, 0xcdb4ff], hillsSnow: false, hillShape: 'scoop', skirt: ['#8a5230', '#fff1dc', '#9c6038'], slope: 1.5,
  },
  { // Île du Volcan : sable noir, jungle, basalte, lave ; ciel d'orage éclairé par le cratère
    town: 'hut', lamps: 'torch', props: 'rocks', rocks: [0x3a3338, 0x4a4046, 0x2f2a30],
    grass: ['#2f6a40', '#367548'], shoulder: 0x4a4246, wall: ['#ff6a1f', '#2d2830'], kerb: ['#ffc21f', '#2d2830'],
    sky: [0x147aa6, 0xe4f4e4], fog: 0xcfe6dc, cloud: 0xb7bcc0, hillH: 0.5, fogNear: 260, fogFar: 1200, hemiGround: 0x33443a, hemiSky: 0xcfe3e0, hemiI: 1.1,
    trees: 'palm', treeCount: 620, hills: [0x35503f, 0x3f5c46], hillsSnow: false, skirt: ['#3d3539', '#4b4146', '#332c31'], slope: 1.2,
    sunDir: [-60, 34, 30], sunColor: 0xffc890, sunI: 2.4, env: 0.35, glow: 0.35, glowColor: 0xffa060, sea: 0x14808f, sand: 0x4a4246, canal: 0xff5a14, canalGlow: 1.3,
  },
];

// Facettes nettes sans flatShading (les normales de faces sont calculées sur la géométrie).
function facets(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

// Petit générateur aléatoire reproductible (même décor pour tout le monde).
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, rx = 1, ry = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(g, w, h, n, rnd, alpha, light) {
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${rnd() * alpha})`;
    const r = 1 + rnd() * 2;
    g.fillRect(rnd() * w, rnd() * h, r, r);
  }
}

function makeTextures(th, fancy) {
  const rnd = rng(7);
  const T = {};
  // Asphalte : bords blancs + ligne centrale en pointillés (v = le long de la route, 1 motif = 12 m)
  {
    const [c, g] = canvas(256, 512);
    g.fillStyle = '#464955';
    g.fillRect(0, 0, 256, 512);
    speckle(g, 256, 512, 9000, rnd, 0.12, true);
    speckle(g, 256, 512, 9000, rnd, 0.16, false);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(70, 0, 30, 512); g.fillRect(156, 0, 30, 512); // traces de pneus
    g.fillStyle = '#f2f2f2';
    g.fillRect(6, 0, 7, 512); g.fillRect(243, 0, 7, 512);
    g.fillRect(125, 0, 6, 256);
    T.road = tex(c);
  }
  // Vibreur rouge et blanc
  {
    const [c, g] = canvas(64, 128);
    g.fillStyle = th.kerb[0]; g.fillRect(0, 0, 64, 64);
    g.fillStyle = th.kerb[1]; g.fillRect(0, 64, 64, 64);
    T.kerb = tex(c);
  }
  // Herbe tondue (bandes) ; en ville : dalles de trottoir
  {
    const [c, g] = canvas(512);
    if (th.ground === 'city') {
      g.fillStyle = th.grass[0]; g.fillRect(0, 0, 512, 512);
      for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) { g.fillStyle = (x * 7 + y * 3) % 5 ? th.grass[1] : th.grass[0]; g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60); }
      speckle(g, 512, 512, 9000, rnd, 0.12, false);
    } else {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = th.grass[i % 2];
        g.fillRect(0, i * 64, 512, 64);
      }
      speckle(g, 512, 512, 14000, rnd, 0.1, false);
      speckle(g, 512, 512, 6000, rnd, 0.08, true);
    }
    T.grass = tex(c);
  }
  // Mur de protection : barrière en mousse, gros boudins de deux couleurs
  {
    const [c, g] = canvas(256, 64);
    g.fillStyle = th.wall[1]; g.fillRect(0, 0, 256, 64);
    for (let x = 0; x < 256; x += 64) { g.fillStyle = th.wall[0]; g.fillRect(x, 0, 32, 64); }
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, 8, 256, 6);
    g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, 50, 256, 14);
    T.wall = tex(c);
  }
  // Damier de la ligne d'arrivée
  {
    const [c, g] = canvas(64, 256);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 16; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fafafa'; g.fillRect(x * 16, y * 16, 16, 16); }
    T.checker = tex(c, 1, 1);
  }
  // Plaque d'accélération : chevrons lumineux
  {
    const [c, g] = canvas(128, 256);
    g.fillStyle = '#2a1a05'; g.fillRect(0, 0, 128, 256);
    for (let k = 0; k < 2; k++) {
      const y = 40 + k * 128;
      g.fillStyle = '#ffb21f';
      g.beginPath(); g.moveTo(14, y + 54); g.lineTo(64, y); g.lineTo(114, y + 54); g.lineTo(114, y + 84); g.lineTo(64, y + 30); g.lineTo(14, y + 84); g.closePath(); g.fill();
    }
    g.strokeStyle = '#ffe27a'; g.lineWidth = 8; g.strokeRect(4, -10, 120, 280);
    T.pad = tex(c);
  }
  // Cube surprise : dégradé arc-en-ciel et étoile blanche
  {
    const [c, g] = canvas(128);
    const grd = g.createLinearGradient(0, 0, 128, 128);
    ['#ff5a8a', '#ffb21f', '#c8ff3d', '#3fd4ff', '#9b7bff'].forEach((col, i) => grd.addColorStop(i / 4, col));
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 8; g.strokeRect(4, 4, 120, 120);
    g.fillStyle = '#fff';
    g.beginPath();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 16 : 40, a = -Math.PI / 2 + k * Math.PI / 5; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.closePath(); g.fill();
    T.cube = tex(c);
  }
  // Panneau de virage : chevrons blancs sur fond de couleur
  {
    const [c, g] = canvas(256, 64);
    g.fillStyle = th.wall[0]; g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#fff';
    for (let x = 10; x < 256; x += 60) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 26, 32); g.lineTo(x, 56); g.lineTo(x + 16, 56); g.lineTo(x + 42, 32); g.lineTo(x + 16, 8); g.closePath(); g.fill(); }
    T.chevron = tex(c);
  }
  // Arche : bandes des couleurs du circuit
  {
    const [c, g] = canvas(256, 32);
    for (let x = 0; x < 256; x += 32) { g.fillStyle = (x / 32) % 2 ? th.wall[0] : th.kerb[0]; g.fillRect(x, 0, 32, 32); }
    T.arch = tex(c);
  }
  // Flaque d'huile
  {
    const [c, g] = canvas(128);
    g.fillStyle = 'rgba(20,10,40,0.92)';
    g.beginPath();
    for (let k = 0; k <= 16; k++) { const a = k / 16 * Math.PI * 2, r = 44 + Math.sin(k * 2.7) * 10; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.fill();
    const sh = g.createLinearGradient(30, 30, 100, 100);
    sh.addColorStop(0, 'rgba(160,90,255,0.6)'); sh.addColorStop(0.5, 'rgba(60,220,255,0.35)'); sh.addColorStop(1, 'rgba(255,120,200,0.5)');
    g.fillStyle = sh; g.beginPath(); g.ellipse(58, 56, 26, 14, -0.5, 0, 7); g.fill();
    T.oil = tex(c);
  }
  // Banderole du portique
  {
    const [c, g] = canvas(1024, 128);
    g.fillStyle = '#1d2a6b'; g.fillRect(0, 0, 1024, 128);
    for (let x = 0; x < 64; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 16, y * 16, 16, 16); g.fillRect(x * 16, 96 + y * 16, 16, 16); }
    g.fillStyle = '#ffd23f';
    g.font = '700 64px Archivo, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('DÉPART · ARRIVÉE', 512, 66);
    T.banner = tex(c);
  }
  if (!fancy) return T;

  // ---------- textures des circuits en relief ----------
  // Terre battue : ocre, traces de roues, cailloux
  {
    const [c, g] = canvas(256, 512);
    g.fillStyle = '#a8653a'; g.fillRect(0, 0, 256, 512);
    speckle(g, 256, 512, 12000, rnd, 0.18, false);
    speckle(g, 256, 512, 5000, rnd, 0.14, true);
    g.fillStyle = 'rgba(70,35,15,0.22)';
    g.fillRect(64, 0, 34, 512); g.fillRect(158, 0, 34, 512);
    g.fillStyle = 'rgba(255,220,170,0.12)';
    for (let i = 0; i < 40; i++) g.fillRect(rnd() * 256, rnd() * 512, 8 + rnd() * 20, 2);
    T.dirt = tex(c);
  }
  // Talus / falaise : strates horizontales (u = de la route vers le bas)
  {
    const [c, g] = canvas(128, 64);
    let x = 0, k = 0;
    while (x < 128) { const w = 8 + rnd() * 22; g.fillStyle = th.skirt[k++ % th.skirt.length]; g.fillRect(x, 0, w, 64); x += w; }
    speckle(g, 128, 64, 1500, rnd, 0.15, false);
    T.skirt = tex(c);
  }
  // Rayures de danger jaunes et noires (vide, rampe)
  {
    const [c, g] = canvas(64, 64);
    g.fillStyle = '#ffcc1a'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#16161c';
    for (let k = -2; k < 3; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32 + 16, 0); g.lineTo(k * 32 + 80, 64); g.lineTo(k * 32 + 64, 64); g.closePath(); g.fill(); }
    T.hazard = tex(c);
  }
  // Tremplin : chevrons jaunes sur fond sombre
  {
    const [c, g] = canvas(128, 128);
    g.fillStyle = '#23232b'; g.fillRect(0, 0, 128, 128);
    g.fillStyle = '#ffcc1a';
    g.beginPath(); g.moveTo(8, 70); g.lineTo(64, 20); g.lineTo(120, 70); g.lineTo(120, 100); g.lineTo(64, 50); g.lineTo(8, 100); g.closePath(); g.fill();
    g.fillRect(0, 0, 10, 128); g.fillRect(118, 0, 10, 128);
    T.ramp = tex(c);
  }
  // Zone d'atterrissage : cadre jaune et noir, fond transparent
  {
    const [c, g] = canvas(128, 128);
    g.clearRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 32) {
      g.fillStyle = '#ffcc1a'; g.fillRect(0, y, 12, 16); g.fillRect(116, y, 12, 16);
      g.fillStyle = '#16161c'; g.fillRect(0, y + 16, 12, 16); g.fillRect(116, y + 16, 12, 16);
    }
    g.fillStyle = 'rgba(255,204,26,0.85)'; g.fillRect(12, 0, 104, 5);
    T.landing = tex(c);
  }
  // Planches de la jetée
  {
    const [c, g] = canvas(256, 256);
    for (let x = 0; x < 256; x += 32) {
      g.fillStyle = ['#b98a5a', '#a97c50', '#c39566', '#ad8053'][(x / 32) % 4];
      g.fillRect(x, 0, 30, 256);
      g.fillStyle = 'rgba(60,35,15,0.5)'; g.fillRect(x + 30, 0, 2, 256);
      g.fillRect(x, (x * 37) % 256, 30, 2);
    }
    speckle(g, 256, 256, 3000, rnd, 0.15, false);
    T.planks = tex(c);
  }
  // Eau : vaguelettes claires
  {
    const [c, g] = canvas(256);
    g.fillStyle = '#7fbfe0'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 2;
    for (let i = 0; i < 70; i++) {
      const x = rnd() * 256, y = rnd() * 256, l = 8 + rnd() * 22;
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3, x + l, y); g.stroke();
    }
    T.water = tex(c);
  }
  // Voûte du tunnel : béton clair avec une bande de couleur
  {
    const [c, g] = canvas(128, 64);
    g.fillStyle = '#c9c6bf'; g.fillRect(0, 0, 128, 64);
    speckle(g, 128, 64, 1500, rnd, 0.15, false);
    g.fillStyle = th.wall[0]; g.fillRect(14, 0, 10, 64); g.fillRect(104, 0, 10, 64);
    g.fillStyle = 'rgba(0,0,0,0.2)'; for (let y = 0; y < 64; y += 16) g.fillRect(0, y, 128, 1);
    T.tunnel = tex(c);
  }
  // Panneaux : danger, saut, raccourci
  const signTex = (draw) => { const [c, g] = canvas(256, 256); draw(g); return tex(c); };
  const diamond = (g, fill) => {
    g.fillStyle = '#16161c'; g.beginPath(); g.moveTo(128, 6); g.lineTo(250, 128); g.lineTo(128, 250); g.lineTo(6, 128); g.closePath(); g.fill();
    g.fillStyle = fill; g.beginPath(); g.moveTo(128, 22); g.lineTo(234, 128); g.lineTo(128, 234); g.lineTo(22, 128); g.closePath(); g.fill();
  };
  T.signDanger = signTex((g) => { diamond(g, '#ffcc1a'); g.fillStyle = '#16161c'; g.fillRect(116, 70, 24, 80); g.beginPath(); g.arc(128, 175, 13, 0, 7); g.fill(); });
  T.signJump = signTex((g) => {
    diamond(g, '#ffcc1a'); g.fillStyle = '#16161c';
    g.beginPath(); g.moveTo(60, 165); g.lineTo(130, 165); g.lineTo(130, 125); g.closePath(); g.fill();
    g.lineWidth = 10; g.strokeStyle = '#16161c'; g.beginPath(); g.moveTo(140, 118); g.quadraticCurveTo(170, 70, 200, 130); g.stroke();
  });
  T.signShortcut = signTex((g) => {
    g.fillStyle = '#16161c'; g.fillRect(0, 40, 256, 176);
    g.fillStyle = '#1e6bff'; g.fillRect(8, 48, 240, 160);
    g.fillStyle = '#fff';
    g.beginPath(); g.moveTo(60, 120); g.lineTo(150, 120); g.lineTo(150, 92); g.lineTo(200, 135); g.lineTo(150, 178); g.lineTo(150, 150); g.lineTo(60, 150); g.closePath(); g.fill();
    g.font = '700 30px Archivo, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('RACCOURCI', 128, 82);
    g.font = '600 22px Archivo, system-ui, sans-serif'; g.fillStyle = '#ffd23f'; g.fillText('risqué !', 128, 200);
  });
  // Halo (soleil, lune, lampadaires)
  {
    const [c, g] = canvas(128);
    const grd = g.createRadialGradient(64, 64, 2, 64, 64, 63);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,255,255,0.55)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    T.glow = tex(c, 1, 1);
    T.glow.wrapS = T.glow.wrapT = THREE.ClampToEdgeWrapping;
  }
  // Fenêtres d'immeuble (u = 16 m, v = 14 m par motif) ; le coin en bas à gauche reste de la couleur du mur (toits)
  if (th.props === 'city') {
    const [c, g] = canvas(256, 256);
    g.fillStyle = '#151827'; g.fillRect(0, 0, 256, 256);
    for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) {
      const r = rnd();
      g.fillStyle = r < 0.36 ? '#ffd38a' : r < 0.44 ? '#9fe6ff' : r < 0.47 ? '#ff9ad8' : '#232842';
      g.fillRect(x * 32 + 8, y * 32 + 9, 17, 14);
    }
    g.fillStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < 8; y++) g.fillRect(0, y * 32 + 28, 256, 3); // corniches
    T.windows = tex(c);
    // Enseignes au néon
    T.neon = ['TURBO', 'NÉON 24/7', 'KARTS', 'HÔTEL'].map((txt, i) => {
      const [c2, g2] = canvas(256, 96);
      g2.fillStyle = '#0b0b16'; g2.fillRect(0, 0, 256, 96);
      const col = ['#ff2fa8', '#2ff3ff', '#ffd23f', '#9b7bff'][i];
      g2.strokeStyle = col; g2.lineWidth = 6; g2.strokeRect(6, 6, 244, 84);
      g2.fillStyle = col; g2.font = '700 44px Archivo, system-ui, sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
      g2.fillText(txt, 128, 50);
      return tex(c2);
    });
  }
  return T;
}

// Fusionne des géométries simples (position + normale) en une seule.
function mergeGeos(list) {
  const pos = [], nrm = [];
  for (let g of list) {
    if (g.index) g = g.toNonIndexed();
    pos.push(...g.attributes.position.array);
    nrm.push(...g.attributes.normal.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}

// Bande verticale le long d'une suite de points [x, z, bas, haut] (mètres) : murs, chapeaux de mur.
function wallStrip(line, closed, rep) {
  const pos = [], uv = [], idx = [];
  const n = line.length;
  const m = closed ? n + 1 : n;
  let d = 0;
  for (let i = 0; i < m; i++) {
    const [x, z, y0, y1] = line[i % n];
    if (i > 0) { const [px, pz] = line[(i - 1) % n]; d += Math.hypot(x - px, z - pz); }
    pos.push(x, y0, z, x, y1, z);
    uv.push(d / rep, 0, d / rep, 1);
    if (i < m - 1) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Suites de points de mur : on garde les points autorisés ; un petit trou dû à l'intérieur d'un virage serré
// (code 1) est enjambé, comme avant ; une vraie ouverture (raccourci, autre portion du tracé) coupe le mur.
function wallRuns(path, code, side, maxBridge) {
  const N = path.N;
  const want = (i) => path.edge[side][i] === 'w' && !path.void[i];
  const ok = new Array(N);
  for (let i = 0; i < N; i++) ok[i] = want(i) && code[i] === 0;
  const cont = ok.slice(); // continuité du mur (y compris les trous enjambés)
  // trous : suites de !ok ; enjambés s'ils sont tous de code 1 et assez courts
  const visit = (start, len) => {
    let all1 = true;
    for (let k = 0; k < len; k++) { const i = (start + k) % N; if (!(want(i) && code[i] === 1)) all1 = false; }
    if (all1 && len <= maxBridge) for (let k = 0; k < len; k++) cont[(start + k) % N] = true;
  };
  if (path.closed) {
    const s0 = ok.indexOf(true);
    if (s0 < 0) return [];
    for (let k = 0; k < N;) {
      const i = (s0 + k) % N;
      if (ok[i]) { k++; continue; }
      let len = 0;
      while (len < N && !ok[(i + len) % N]) len++;
      visit(i, len);
      k += len;
    }
  } else {
    for (let i = 0; i < N;) {
      if (ok[i]) { i++; continue; }
      let len = 0;
      while (i + len < N && !ok[i + len]) len++;
      if (i > 0 && i + len < N) visit(i, len);
      i += len;
    }
  }
  const runs = [];
  if (path.closed && cont.every(Boolean)) {
    runs.push({ idx: [...Array(N).keys()].filter((i) => ok[i]), closed: true });
    return runs;
  }
  const start = path.closed ? cont.indexOf(false) : 0;
  let cur = null;
  for (let k = 0; k < N; k++) {
    const i = path.closed ? (start + k) % N : k;
    if (!cont[i]) { if (cur && cur.idx.length > 1) runs.push(cur); cur = null; continue; }
    if (!cur) cur = { idx: [], closed: false };
    if (ok[i]) cur.idx.push(i);
  }
  if (cur && cur.idx.length > 1) runs.push(cur);
  return runs;
}

// Les quatre modèles de lampadaires : pied et tête (le bras pointe vers +z, la route)
const LAMPS = {
  street: { color: 0x30323f, metal: 0.6, light: 0xffd890, power: 2.4,
    post: () => mergeGeos([new THREE.CylinderGeometry(0.09, 0.12, 7, 6).translate(0, 3.5, 0), new THREE.BoxGeometry(0.12, 0.12, 2.4).translate(0, 7, 1.1)]),
    head: () => new THREE.BoxGeometry(0.5, 0.16, 0.9).translate(0, 6.88, 2.2) },
  lantern: { color: 0x8e2a26, light: 0xff6a24, power: 0.95,
    post: () => mergeGeos([new THREE.CylinderGeometry(0.13, 0.17, 4.6, 6).translate(0, 2.3, 0), new THREE.BoxGeometry(0.16, 0.16, 1.7).translate(0, 4.5, 0.6), new THREE.CylinderGeometry(0.2, 0.2, 0.14, 8).translate(0, 4.2, 1.2)]),
    head: () => new THREE.SphereGeometry(0.62, 10, 8).scale(1, 1.15, 1).translate(0, 3.45, 1.2) },
  torch: { color: 0x5a3a22, light: 0xff7a1e, power: 2.2,
    post: () => mergeGeos([new THREE.CylinderGeometry(0.12, 0.17, 3.4, 6).translate(0, 1.7, 0), new THREE.CylinderGeometry(0.4, 0.2, 0.5, 8).translate(0, 3.6, 0)]),
    head: () => new THREE.ConeGeometry(0.34, 1.1, 7).translate(0, 4.3, 0) },
  cane: { color: 0xffffff, light: 0xffe08a, power: 0.5,
    post: () => { // sucre d'orge : crosse en tronçons rouges et blancs
      const g = [], col = [];
      for (let k = 0; k < 16; k++) {
        const a = Math.max(0, k - 9) / 6 * Math.PI, c = k % 2 ? [1, 1, 1] : [0.93, 0.12, 0.3];
        const seg = new THREE.CylinderGeometry(0.24, 0.24, 0.56, 8).toNonIndexed();
        if (k < 10) seg.translate(0, 0.26 + k * 0.5, 0); else seg.rotateX(a).translate(0, 5 + Math.sin(a) * 1, 1 - Math.cos(a) * 1);
        for (let v = 0; v < seg.attributes.position.count; v++) col.push(...c);
        g.push(seg);
      }
      const m = mergeGeos(g); m.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return m; },
    head: () => new THREE.SphereGeometry(0.42, 10, 8).translate(0, 4.3, 2) },
};

export function buildCircuit(track, renderer, seed = 1, themeIndex = 0) {
  const W = track.W, BAND = track.band;
  const th = { ...THEME_BASE, ...(THEMES[themeIndex] || THEMES[0]) };
  const paths = [track, track.sc].filter(Boolean);
  // circuit « en relief » : altitude, dévers, raccourci ou eau. Les anciens circuits gardent exactement leur rendu.
  const fancy = paths.some((p) => p.h.some((v) => v !== 0) || p.bank.some((v) => v !== 0)) || !!track.sc || !!track.sea || !!track.canal;
  const T = makeTextures(th, fancy);
  const scene = new THREE.Scene();
  const rnd = rng(seed * 977 + 3);
  const disposables = [];
  let scrollTex = null, balloons = null, time = 0;
  const keep = (o) => { disposables.push(o); return o; };
  for (const t of Object.values(T)) (Array.isArray(t) ? t : [t]).forEach(keep);
  const N = track.N;
  const index = spatialIndex(paths);
  const waters = [track.sea, track.canal].filter(Boolean);
  const inWater = (x, y) => waters.some((poly) => inPoly(poly, x, y));
  const cyc = (i, a, b, n) => ((i - a + n) % n) <= ((b - a + n) % n); // i dans [a, b] sur un tour

  // ----- ciel et lumière -----
  const SUN_DIR = new THREE.Vector3(...th.sunDir).normalize();
  const skyGeo = keep(new THREE.SphereGeometry(2000, 32, 16));
  const skyMat = keep(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: {
      top: { value: new THREE.Color(th.sky[0]) }, bottom: { value: new THREE.Color(th.sky[1]) },
      sunDir: { value: SUN_DIR.clone() }, glowCol: { value: new THREE.Color(th.glowColor) }, glow: { value: th.glow },
    },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; uniform vec3 sunDir; uniform vec3 glowCol; uniform float glow; varying vec3 vP;'
      + ' void main(){ float h = clamp(vP.y * 1.6, 0.0, 1.0); vec3 c = mix(bottom, top, pow(h, 0.7));'
      + ' float s = max(dot(normalize(vP), sunDir), 0.0); c += glowCol * glow * (pow(s, 6.0) * 0.45 + pow(s, 60.0) * 0.6);'
      + ' gl_FragColor = vec4(c, 1.0); }',
  }));
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
  scene.fog = new THREE.Fog(th.fog, th.fogNear, th.fogFar);
  // nuages (pas la nuit)
  if (!th.stars) {
    const [c, g] = canvas(128);
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const ct = keep(new THREE.CanvasTexture(c));
    const cm = keep(new THREE.SpriteMaterial({ map: ct, fog: false, depthWrite: false, transparent: true, opacity: 0.85 }));
    if (th.cloud) cm.color.set(th.cloud);
    if (th.glow >= 1) cm.color.set(0xffc9a8); // nuages roses au coucher du soleil
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2, r = 900 + rnd() * 500;
      for (let k = 0; k < 4; k++) {
        const s = new THREE.Sprite(cm);
        s.position.set(Math.cos(a) * r + (rnd() - 0.5) * 100, 260 + rnd() * 160 + k * 6, Math.sin(a) * r + (rnd() - 0.5) * 100);
        s.scale.set(160 + rnd() * 140, 60 + rnd() * 40, 1);
        sky.add(s);
      }
    }
  }
  // disque du soleil (ou de la lune) et étoiles
  if (th.sunSprite || th.stars) {
    const sm = keep(new THREE.SpriteMaterial({ map: T.glow, color: th.stars ? 0xdfe6ff : th.glowColor, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    const s = new THREE.Sprite(sm);
    const dir = th.stars ? new THREE.Vector3(0.5, 0.45, -0.75).normalize() : SUN_DIR;
    s.position.copy(dir).multiplyScalar(1700);
    s.scale.setScalar(th.stars ? 120 : 160 + 260 * th.sunSprite);
    sky.add(s);
  }
  if (th.stars) {
    const pos = [];
    for (let i = 0; i < 900; i++) {
      const a = rnd() * Math.PI * 2, y = 0.08 + rnd() * 0.92, r = Math.sqrt(1 - y * y);
      pos.push(Math.cos(a) * r * 1800, y * 1800, Math.sin(a) * r * 1800);
    }
    const sg = keep(new THREE.BufferGeometry());
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const st = new THREE.Points(sg, keep(new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 })));
    st.frustumCulled = false;
    sky.add(st);
  }
  if (renderer) {
    const pm = new THREE.PMREMGenerator(renderer);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = keep(env);
    scene.environmentIntensity = th.env;
    pm.dispose();
  }
  scene.add(new THREE.HemisphereLight(th.hemiSky, th.hemiGround, th.hemiI));
  const sun = new THREE.DirectionalLight(th.sunColor, th.sunI);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -45; sc.right = sc.top = 45; sc.near = 1; sc.far = 200;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // ----- sol (troué par le canal) -----
  const b = track.box;
  const cx = (b.minX + b.maxX) / 2 * S, cz = (b.minY + b.maxY) / 2 * S;
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY) * S + 1600;
  const groundMat = keep(new THREE.MeshStandardMaterial({ map: T.grass, roughness: 0.95 }));
  if (track.canal) {
    const sh = new THREE.Shape();
    sh.moveTo(cx - size / 2, -(cz - size / 2)); sh.lineTo(cx + size / 2, -(cz - size / 2)); sh.lineTo(cx + size / 2, -(cz + size / 2)); sh.lineTo(cx - size / 2, -(cz + size / 2)); sh.closePath();
    T.grass.repeat.set(1 / 30, 1 / 30);
    const ground = new THREE.Mesh(keep(flatShape(sh, -0.06, [polyShape(track.canal)])), groundMat);
    ground.receiveShadow = true;
    scene.add(ground);
  } else {
    T.grass.repeat.set(size / 30, size / 30);
    // Sol découpé en carreaux (et non 2 immenses triangles) et un peu plus bas que la route :
    // sinon, près de la caméra, la profondeur de l'herbe est mal calculée et un aplat vert
    // passe par-dessus la route en bas de l'écran (surtout en accélérant, vue capot).
    const seg = Math.min(96, Math.max(8, Math.round(size / 25)));
    const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(size, size, seg, seg)), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(cx, -0.06, cz);
    ground.receiveShadow = true;
    scene.add(ground);
  }

  // ----- eau : mer (plage + écume) et canal (quais) -----
  let waterTex = null;
  if (fancy && waters.length) {
    waterTex = T.water;
    waterTex.repeat.set(1 / 14, 1 / 14);
    if (track.sea) {
      const sea = new THREE.Mesh(keep(flatShape(polyShape(track.sea), 0.09)), keep(new THREE.MeshStandardMaterial({ color: th.sea, map: waterTex, roughness: 0.15, metalness: 0.05, polygonOffset: true, polygonOffsetFactor: -1 })));
      sea.receiveShadow = true;
      scene.add(sea);
      const far = (p) => p[1] > b.maxY + 1500 || p[0] > b.maxX + 1500 || p[0] < b.minX - 1500;
      const shore = (a, c) => !(far(a) && far(c)) && !(a[1] === c[1] && far(a));
      const sand = new THREE.Mesh(keep(polyBand(track.sea, 0, 95, 0.11, 0.07, shore)), keep(new THREE.MeshStandardMaterial({ color: th.sand ?? 0xf1e2b8, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })));
      sand.receiveShadow = true;
      scene.add(sand);
      const foam = new THREE.Mesh(keep(polyBand(track.sea, -22, 0, 0.12, 0.12, shore)), keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, transparent: true, opacity: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 })));
      scene.add(foam);
    }
    if (track.canal) {
      const water = new THREE.Mesh(keep(flatShape(polyShape(track.canal), th.canalGlow ? 0.07 : -1.9)), keep(new THREE.MeshStandardMaterial({ color: th.canal, map: waterTex, roughness: 0.1, metalness: 0.2, emissive: th.canalGlow ? th.canal : 0x0a1630, emissiveMap: th.canalGlow ? waterTex : null, emissiveIntensity: th.canalGlow ?? 1 })));
      scene.add(water);
      const quay = new THREE.Mesh(keep(polyBand(track.canal, 0, 0, 0, -2.6)), keep(new THREE.MeshStandardMaterial({ color: 0x5a5b6e, roughness: 0.9, side: THREE.DoubleSide })));
      scene.add(quay);
      const edge = new THREE.Mesh(keep(polyBand(track.canal, 0, 14, 0.05, 0.05)), keep(new THREE.MeshStandardMaterial({ color: 0x8c8ea3, roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })));
      scene.add(edge);
    }
  }

  // ----- route, vibreurs, bas-côtés (sur le relief) -----
  const roadMat = keep(new THREE.MeshStandardMaterial({ color: th.roadTint ?? 0xffffff, map: T.road, roughness: th.roadRough ?? 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  const scRoadMat = keep(roadMat.clone()); scRoadMat.polygonOffsetFactor = -4; scRoadMat.polygonOffsetUnits = -4;
  const kerbMat = keep(new THREE.MeshStandardMaterial({ map: T.kerb, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 }));
  if (th.kerbGlow) { kerbMat.emissive.set(0xffffff); kerbMat.emissiveMap = T.kerb; kerbMat.emissiveIntensity = th.kerbGlow; }
  const shoulderMat = keep(new THREE.MeshStandardMaterial({ color: th.shoulder, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
  const mats = {};
  if (fancy) {
    mats.dirt = keep(new THREE.MeshStandardMaterial({ map: T.dirt, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    mats.planks = keep(new THREE.MeshStandardMaterial({ map: T.planks, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    mats.verge = keep(new THREE.MeshStandardMaterial({ map: keep(tex(T.grass.image)), roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
    mats.hazard = keep(new THREE.MeshStandardMaterial({ map: T.hazard, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
    mats.ramp = keep(new THREE.MeshStandardMaterial({ map: T.ramp, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
    mats.landing = keep(new THREE.MeshStandardMaterial({ map: T.landing, transparent: true, depthWrite: false, roughness: 0.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    mats.skirt = keep(new THREE.MeshStandardMaterial({ map: T.skirt, roughness: 1, side: THREE.DoubleSide }));
    mats.deck = keep(new THREE.MeshStandardMaterial({ color: th.props === 'city' ? 0x4b4d61 : 0xb9b4a8, roughness: 0.85, side: THREE.DoubleSide }));
    mats.wood = keep(new THREE.MeshStandardMaterial({ color: 0x7a5434, roughness: 0.9, side: THREE.DoubleSide }));
    mats.pillar = keep(new THREE.MeshStandardMaterial({ color: th.props === 'city' ? 0x55576c : th.props === 'canyon' ? 0x9c5a3c : 0xd8d2c4, roughness: 0.8 }));
  }
  const add = (geo, mat, shadow = false) => { const m = new THREE.Mesh(keep(geo), mat); m.receiveShadow = true; if (shadow) m.castShadow = true; scene.add(m); return m; };

  // informations par portion : sur l'eau, près de la piste principale (bouts du raccourci)
  const info = new Map();
  for (const p of paths) {
    const half = p.W + p.band;
    const water = new Array(p.N), mainD = new Array(p.N).fill(Infinity);
    for (let k = 0; k < p.N; k++) {
      const [x, y] = p.pts[k];
      const [lx, ly] = offsetPt(p, k, half), [rx, ry] = offsetPt(p, k, -half);
      water[k] = waters.length > 0 && (inWater(x, y) || inWater(lx, ly) || inWater(rx, ry));
      if (p !== track) mainD[k] = nearestFn(track, x, y, k < p.N / 2 ? p.from : p.to, 60).dist;
    }
    const deck = (k) => p.bridge[k] || water[k];
    // les bouts du raccourci dépassent un peu l'axe de la piste : tout ce qui précède la vraie sortie ne se dessine pas
    if (p !== track) {
      const on = (k) => mainD[k] <= track.W * 0.6, mid = p.N >> 1;
      let a = mid, b = mid;
      while (a > 0 && !on(a)) a--;
      while (b < p.N - 1 && !on(b)) b++;
      mainD.fill(0, 0, a + 1); mainD.fill(0, b);
    }
    info.set(p, { half, water, mainD, deck, pier: p !== track && (th.pier || th.props === 'villa') });
  }
  const solid = (p, a, c) => !p.void[a] && !p.void[c];

  for (const p of paths) {
    const { half, mainD, pier } = info.get(p);
    const W2 = p.W;
    const away = (d) => (a, c) => mainD[a] > d && mainD[c] > d; // raccourci : seulement une fois sorti de la piste
    const roadOk = away(track.W * 0.6);
    const isSc = p !== track;
    // bordures du raccourci : seulement là où CE bord est sorti de la piste (sinon elles se posent sur la route)
    const outAt = (o, d) => {
      if (!isSc) { // piste : ni bordure ni herbe en travers de la bouche du raccourci
        const sc = track.sc;
        if (!sc) return () => true;
        const shut = p.pts.map((_, k) => { const [x, y] = offsetPt(p, k, o); return sc.pts.some((q, j) => !sc.void[j] && info.get(sc).mainD[j] > 0 && Math.abs(sc.h[j] - p.h[k]) < 1.5 && Math.hypot(q[0] - x, q[1] - y) < sc.W * 0.85); });
        return (a, c) => !shut[a] && !shut[c];
      }
      const ok = p.pts.map((_, k) => { const [x, y] = offsetPt(p, k, o); return mainD[k] > 0 && nearestFn(track, x, y, k < p.N / 2 ? p.from : p.to, 60).dist > d; });
      return (a, c) => ok[a] && ok[c];
    };
    // chaussée : asphalte / terre / planches
    if (pier) add(band(p, W2, -W2, 0.025, { vScale: 6, segOk: (a, c) => solid(p, a, c) && roadOk(a, c) }), mats.planks);
    else {
      add(band(p, W2, -W2, 0.02, { vScale: 12, segOk: (a, c) => solid(p, a, c) && roadOk(a, c) && !(p.surf[a] && p.surf[c]) }), isSc ? scRoadMat : roadMat);
      if (p.surf.some(Boolean)) add(band(p, W2, -W2, 0.021, { vScale: 10, segOk: (a, c) => solid(p, a, c) && roadOk(a, c) && p.surf[a] && p.surf[c] }), mats.dirt);
    }
    // vibreurs, ou rayures de danger si le bas-côté est trop étroit (jetée, ruelle)
    if (p.band >= 16) {
      for (const [o0, o1] of [[W2, W2 + 14], [-W2 - 14, -W2]]) {
        const edgeOk = outAt((o0 + o1) / 2, track.W + 14);
        add(band(p, o0, o1, 0.035, { vScale: 3, segOk: (a, c) => solid(p, a, c) && edgeOk(a, c) && !(p.surf[a] && p.surf[c]) }), kerbMat);
      }
      const sw = Math.min(W2 + 40, half);
      for (const [o0, o1] of [[W2 + 14, sw], [-sw, -W2 - 14]]) { const edgeOk = outAt((o0 + o1) / 2, track.W + 30); add(band(p, o0, o1, 0.015, { vScale: 10, segOk: (a, c) => solid(p, a, c) && edgeOk(a, c) }), shoulderMat); }
      if (fancy && half > W2 + 40) {
        for (const [o0, o1] of [[W2 + 40, half], [-half, -W2 - 40]]) { const vergeOk = outAt((o0 + o1) / 2, track.W + track.band); add(band(p, o0, o1, 0.012, { vScale: 7.5, segOk: (a, c) => solid(p, a, c) && vergeOk(a, c) }), mats.verge); }
      }
    } else if (fancy) {
      for (const [o0, o1] of [[W2, half], [-half, -W2]]) { const edgeOk = outAt((o0 + o1) / 2, track.W + 14); add(band(p, o0, o1, 0.03, { vScale: 2, segOk: (a, c) => solid(p, a, c) && edgeOk(a, c) }), mats.hazard); }
    }
    // bord « vide » assez large : rayures de danger au bord
    if (fancy && p.band >= 16) {
      for (const side of [1, -1]) {
        if (!p.edge[side].includes('d')) continue;
        const o = side * half, i0 = side * (half - 12);
        const out = outAt(i0, track.W + track.band);
        add(band(p, Math.min(o, i0), Math.max(o, i0), 0.03, { vScale: 2, segOk: (a, c) => solid(p, a, c) && p.edge[side][a] === 'd' && out(a, c) }), mats.hazard);
      }
    }
  }

  // ----- murs de protection (suivent la route ; ouverts aux bouts du raccourci) -----
  const wallMat = keep(new THREE.MeshStandardMaterial({ map: T.wall, roughness: 0.7, side: THREE.DoubleSide }));
  const capMat = keep(new THREE.MeshStandardMaterial({ color: th.capGlow ? th.capGlow : 0x8b8f99, roughness: 0.6, side: THREE.DoubleSide }));
  if (th.capGlow) { capMat.emissive.set(th.capGlow); capMat.emissiveIntensity = 1.4; }
  const wallCodes = new Map();
  for (const p of paths) {
    const half = p.W + p.band;
    const code = wallKeep(p, paths, index);
    // anciens circuits : comme avant, le mur enjambe tous les trous (ligne fermée)
    if (!fancy) for (const sd of [1, -1]) code[sd] = code[sd].map((c) => (c ? 1 : 0));
    wallCodes.set(p, code);
    for (const side of [1, -1]) {
      for (const run of wallRuns(p, code[side], side, fancy ? 12 : Infinity)) {
        if (run.idx.length < (run.closed ? 8 : 2)) continue;
        const line = run.idx.map((i) => {
          const [x, y] = offsetPt(p, i, side * half), h = heightAt(p, i, 0, side * half);
          return [x * S, y * S, h - (fancy ? 0.3 : 0), h + 0.95];
        });
        const w = add(wallStrip(line, run.closed, 3), wallMat, true);
        w.castShadow = true;
        add(wallStrip(line.map(([x, z, , y1]) => [x, z, y1, y1 + (th.capGlow ? 0.14 : 0.08)]), run.closed, 4), capMat);
      }
    }
  }

  // ----- talus sous la route surélevée, ponts, jetée, tunnels -----
  if (fancy) {
    for (const p of paths) {
      const { half, water, mainD, deck } = info.get(p);
      const isSc = p !== track;
      const near = (q, j, k) => (q === p && (p.closed ? Math.min(Math.abs(j - k), p.N - Math.abs(j - k)) : Math.abs(j - k)) < 25);
      // largeur du talus de chaque côté : rétrécie s'il descendrait sur une portion plus basse (croisement en 8)
      for (const side of [1, -1]) {
        const hE = [], wid = [];
        for (let k = 0; k < p.N; k++) {
          const h = heightAt(p, k, 0, side * half);
          hE.push(h);
          let w = h > 0.08 ? h * th.slope / S : 0;
          if (w > 0) {
            let f = 1;
            for (const t of [0.15, 0.35, 0.55, 0.75, 1]) {
              const [x, y] = offsetPt(p, k, side * (half + w * t));
              if (overLower(index, x, y, h * (1 - t) + 1.2, (q, j) => near(q, j, k), 8)) { f = Math.max(0.02, t - 0.2); break; }
            }
            w *= f;
          }
          wid.push(w);
        }
        const w2 = wid.map((_, k) => Math.min(wid[k], wid[(k + 1) % p.N], wid[(k - 1 + p.N) % p.N]));
        const jag = (k) => ((Math.sin(k * 12.9898 + side * 78.233) * 43758.5453) % 1 + 1) % 1; // relief irrégulier
        const prof = [
          (k) => [side * half, hE[k] + 0.012],
          (k) => [side * (half + w2[k] * (0.45 + jag(k) * 0.1)), hE[k] * (0.5 + (jag(k + 7) - 0.5) * 0.18)],
          (k) => [side * (half + w2[k]), -0.05],
        ];
        const ok = (k) => !deck(k) && !p.tunnel[k] && !p.void[k] && (hE[k] > 0.08) && mainD[k] > track.W + track.band;
        const g = sweep(p, prof, { vScale: 6, segOk: (a, c) => (ok(a) || ok(c)) && !deck(a) && !deck(c) && !p.void[a] && !p.void[c] && mainD[a] > track.W + track.band && mainD[c] > track.W + track.band });
        add(facets(g), mats.skirt, true);
      }
      // ponts et jetée : tablier (dessous + côtés), piles
      const pier = info.get(p).pier;
      const deckOk = (a, c) => deck(a) && deck(c) && !p.tunnel[a] && solid(p, a, c) && mainD[a] > track.W + track.band * 0.5;
      const th0 = pier ? 0.35 : 0.9;
      const dprof = [(k) => [half, heightAt(p, k, 0, half) + 0.01], (k) => [half, heightAt(p, k, 0, half) - th0], (k) => [-half, heightAt(p, k, 0, -half) - th0], (k) => [-half, heightAt(p, k, 0, -half) + 0.01]];
      add(sweep(p, dprof, { vScale: 8, segOk: deckOk }), pier ? mats.wood : mats.deck, true);
      const pillars = [];
      for (let k = 0; k < p.N; k++) {
        if (!deck(k) || p.tunnel[k] || p.void[k] || k % (pier ? 4 : 7) !== 0 || mainD[k] < track.W + track.band) continue;
        for (const f of pier ? [0.92, -0.92] : [0.55, -0.55]) {
          const [x, y] = offsetPt(p, k, f * half);
          const top = heightAt(p, k, 0, f * half) - th0;
          if (overLower(index, x, y, top, (q, j) => near(q, j, k), 12)) continue;
          const bottom = water[k] ? (inPoly(track.canal || [], x, y) ? -2.4 : -1.5) : -0.2;
          if (top - bottom < 0.4) continue;
          pillars.push([x * S, y * S, bottom, top]);
        }
      }
      if (pillars.length) {
        const pg = keep(pier ? new THREE.CylinderGeometry(0.16, 0.18, 1, 8) : facets(new THREE.CylinderGeometry(0.75, 0.95, 1, 8)));
        const im = new THREE.InstancedMesh(pg, pier ? mats.wood : mats.pillar, pillars.length);
        const m = new THREE.Matrix4();
        pillars.forEach(([x, z, y0, y1], i) => im.setMatrixAt(i, m.makeScale(1, y1 - y0, 1).setPosition(x, (y0 + y1) / 2, z)));
        im.castShadow = true;
        scene.add(im);
      }
      // tunnels : voûte intérieure, masse au-dessus (rocher, colline, ou immeuble en ville), portails, lampes
      const runs = [];
      for (let k = 0; k < p.N; k++) {
        if (!p.tunnel[k]) continue;
        if (runs.length && runs[runs.length - 1].end === k - 1) runs[runs.length - 1].end = k;
        else runs.push({ start: k, end: k });
      }
      const city = th.props === 'city';
      const hC = (k) => heightAt(p, k, 0, 0);
      const arch = [
        (k) => [half, heightAt(p, k, 0, half) - 0.3], (k) => [half, hC(k) + 4.2], (k) => [half * 0.72, hC(k) + 6.2], (k) => [0, hC(k) + 7],
        (k) => [-half * 0.72, hC(k) + 6.2], (k) => [-half, hC(k) + 4.2], (k) => [-half, heightAt(p, k, 0, -half) - 0.3],
      ];
      const L1 = city ? half + 45 : half + 170, L2 = city ? half + 45 : half + 70, L3 = city ? half + 45 : half * 0.6;
      const mound = [
        (k) => [L1, Math.min(0, hC(k)) - 0.2], (k) => [L2, hC(k) + (city ? 12 : 5.5)], (k) => [L3, hC(k) + (city ? 19 : 9.5)], (k) => [0, hC(k) + (city ? 19 : 11)],
        (k) => [-L3, hC(k) + (city ? 19 : 9.5)], (k) => [-L2, hC(k) + (city ? 12 : 5.5)], (k) => [-L1, Math.min(0, hC(k)) - 0.2],
      ];
      const tunMat = keep(new THREE.MeshStandardMaterial({ map: T.tunnel, roughness: 0.8, side: THREE.DoubleSide }));
      T.tunnel.repeat.set(1, 1);
      const massMat = city
        ? keep(new THREE.MeshStandardMaterial({ map: T.windows, emissive: 0xffffff, emissiveMap: T.windows, emissiveIntensity: 0.9, roughness: 0.6, side: THREE.DoubleSide }))
        : keep(new THREE.MeshStandardMaterial({ map: T.skirt, roughness: 1, side: THREE.DoubleSide }));
      const lamps = [];
      for (const r of runs) {
        const seg = (a, c) => cyc(a, r.start, r.end, p.N) && cyc(c, r.start, r.end, p.N) && a !== r.end;
        add(sweep(p, arch, { vScale: 4, segOk: seg }), tunMat);
        const mg = sweep(p, mound, { vScale: 10, segOk: seg });
        if (city) cityUV(mg);
        add(city ? mg : facets(mg), massMat, true);
        // portails : faces entre la voûte et la masse aux deux bouts
        for (const k of [r.start, r.end]) {
          const pos = [], uv = [];
          const P = (f) => { const [lat, y] = f(k); const [x, z] = offsetPt(p, k, lat); return [x * S, y, z * S, lat * S]; };
          for (let q = 0; q < arch.length - 1; q++) {
            const a0 = P(arch[q]), a1 = P(arch[q + 1]), m0 = P(mound[q]), m1 = P(mound[q + 1]);
            for (const v of [a0, m0, a1, a1, m0, m1]) { pos.push(v[0], v[1], v[2]); uv.push(v[3] / 16, v[1] / 14); }
          }
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
          g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
          g.computeVertexNormals();
          add(g, massMat, true);
        }
        for (let k = r.start; cyc(k, r.start, r.end, p.N); k = (k + 4) % p.N) {
          const [x, y] = p.pts[k];
          lamps.push([x * S, hC(k) + 6.85, y * S, Math.atan2(p.tangents[k][1], p.tangents[k][0])]);
          if (k === r.end || lamps.length > 400) break;
        }
      }
      if (lamps.length) {
        const lg = keep(new THREE.BoxGeometry(1.6, 0.12, 0.5));
        const lm = keep(new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe6a0, emissiveIntensity: 2.2 }));
        const im = new THREE.InstancedMesh(lg, lm, lamps.length);
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
        lamps.forEach(([x, y, z, a], i) => { q.setFromAxisAngle(up, -a); im.setMatrixAt(i, m.compose(v.set(x, y, z), q, one)); });
        scene.add(im);
      }
      // tremplins (chevrons) et zones d'atterrissage balisées
      for (const kk of p.kicks) {
        add(band(p, p.W, -p.W, 0.045, { vScale: 2.5, segOk: (a, c) => cyc(a, kk.first, (kk.lip - 1 + p.N) % p.N, p.N) && c !== kk.first }), mats.ramp);
        // début de la zone : juste après le vide s'il y en a un après la lèvre, sinon un peu après la lèvre
        let L0 = (kk.lip + 5) % p.N;
        for (let d = 1; d < 40; d++) {
          const k = (kk.lip + d) % p.N;
          if (!p.void[k]) continue;
          let e = k, guard = 0;
          while (p.void[e] && guard++ < 200) e = (e + 1) % p.N;
          L0 = (e + 1) % p.N;
          break;
        }
        const L1b = (L0 + 24) % p.N;
        add(band(p, p.W, -p.W, 0.05, { vScale: 3.4, segOk: (a, c) => cyc(a, L0, (L1b - 1 + p.N) % p.N, p.N) && c !== L0 && solid(p, a, c) }), mats.landing);
      }
    }
  }

  // UV « façade » pour les masses d'immeubles : u = distance horizontale (16 m par motif), v = hauteur (14 m par motif)
  function cityUV(g) {
    const pos = g.attributes.position, uv = g.attributes.uv;
    const along = [];
    for (let i = 0; i < pos.count; i++) along.push(uv.getY(i) * 10);
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (along[i] + uv.getX(i) * 30) / 16, pos.getY(i) / 14);
  }

  // ----- ligne d'arrivée + portique -----
  {
    const [x0, y0] = track.pts[0], [tx, ty] = track.tangents[0];
    const ang = Math.atan2(ty, tx);
    const g = new THREE.Group();
    g.position.set(x0 * S, track.h[0], y0 * S);
    g.rotation.y = -ang;
    scene.add(g);
    const line = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.2, (W * 2) * S)), keep(new THREE.MeshStandardMaterial({ map: T.checker, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4 })));
    T.checker.repeat.set(1, 1);
    line.rotation.x = -Math.PI / 2;
    line.position.y = 0.04;
    line.receiveShadow = true;
    g.add(line);
    const half = (W + 22) * S;
    const pillarMat = keep(new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.5, metalness: 0.4 }));
    for (const s of [1, -1]) {
      const p = new THREE.Mesh(keep(new RoundedBoxGeometry(0.7, 7, 0.7, 2, 0.12)), pillarMat);
      p.position.set(0, 3.5, s * half);
      p.castShadow = true;
      g.add(p);
    }
    const ban = new THREE.Mesh(keep(new RoundedBoxGeometry(0.5, 1.6, half * 2 + 0.7, 2, 0.1)),
      [keep(new THREE.MeshStandardMaterial({ map: T.banner, roughness: 0.6, emissive: th.stars ? 0xffffff : 0x000000, emissiveMap: th.stars ? T.banner : null, emissiveIntensity: 0.6 })),
        keep(new THREE.MeshStandardMaterial({ map: T.banner, roughness: 0.6, emissive: th.stars ? 0xffffff : 0x000000, emissiveMap: th.stars ? T.banner : null, emissiveIntensity: 0.6 })),
        pillarMat, pillarMat, pillarMat, pillarMat]);
    ban.position.set(0, 7.2, 0);
    ban.castShadow = true;
    g.add(ban);
  }

  // Le décor peut-il aller en (x, y) ? Loin de toute portion de piste (talus compris) et hors de l'eau.
  const spinners = []; // pièces animées du décor (ailes des moulins)
  const occupied = []; // [x, y, rayon] en unités : tribune, maisons (les arbres les évitent)
  // Talus : le point de piste le plus proche ne suffit pas (une rampe de pont voisine d'une rue au niveau 0) ;
  // on teste aussi chaque point en hauteur, son talus s'élargit avec la hauteur.
  const raised = fancy ? paths.map((p) => { const r = []; for (let i = 0; i < p.N; i += 2) if (p.h[i] > 0.3) r.push(i); return r; }) : [];
  // occ : écart voulu avec le décor déjà posé (maisons, buttes, champs, monuments) ; par défaut 30 % de la marge
  const clear = (x, y, margin, occ = Math.max(0, margin) * 0.3) => {
    if (waters.length && inWater(x, y)) return false;
    for (const [ox, oy, r] of occupied) if (Math.hypot(x - ox, y - oy) < r + occ) return false;
    for (const [j, p] of paths.entries()) {
      const nr = nearestFn(p, x, y);
      if (nr.dist < p.W + p.band + margin + (fancy ? Math.max(0, p.h[nr.i]) * th.slope / S : 0)) return false;
      if (fancy) for (const i of raised[j]) {
        const need = p.W + p.band + margin + p.h[i] * th.slope / S;
        const dx = x - p.pts[i][0], dy = y - p.pts[i][1];
        if (dx * dx + dy * dy < need * need) return false;
      }
    }
    return true;
  };

  // ----- tribune le long de la ligne droite de départ -----
  {
    const i0 = 4;
    const [x0, y0] = track.pts[i0], [tx, ty] = track.tangents[i0];
    let off = W + BAND + 70;
    if (fancy && !clear(x0 - ty * (off + 80), y0 + tx * (off + 80), 30)) off = -off;
    const g = new THREE.Group();
    g.position.set((x0 - ty * off) * S, 0, (y0 + tx * off) * S);
    g.rotation.y = -Math.atan2(ty, tx) + (off < 0 ? Math.PI : 0);
    if (!fancy || clear(x0 - ty * (off * 1.3), y0 + tx * (off * 1.3), 10)) {
      scene.add(g);
      // place réservée seulement pour les circuits habités (le décor des autres reste tiré à l'identique)
      if (track.town || track.hamlets || track.marks) occupied.push([x0 - ty * off * 1.15, y0 + tx * off * 1.15, 380]);
    }
    const seatMat = keep(new THREE.MeshStandardMaterial({ color: 0xd8dbe2, roughness: 0.8 }));
    const roofMat = keep(new THREE.MeshStandardMaterial({ color: 0x2f6fd8, roughness: 0.5, metalness: 0.2 }));
    const len = 36;
    for (let r = 0; r < 6; r++) {
      const step = new THREE.Mesh(keep(new THREE.BoxGeometry(len, 0.5 + r * 0.6, 1.1)), seatMat);
      step.position.set(len / 2 - 4, (0.5 + r * 0.6) / 2, 1.2 + r * 1.1);
      step.castShadow = step.receiveShadow = true;
      g.add(step);
    }
    // public (petits blocs de couleur)
    const fan = keep(new THREE.BoxGeometry(0.45, 0.7, 0.4));
    const fanMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.8 }));
    const count = 160;
    const fans = new THREE.InstancedMesh(fan, fanMat, count);
    const m = new THREE.Matrix4(), col = new THREE.Color();
    const palette = [0xe5484d, 0x3b82f6, 0xf2b705, 0x22c55e, 0xffffff, 0xa855f7, 0xf97316];
    for (let i = 0; i < count; i++) {
      const r = Math.floor(rnd() * 6);
      m.makeTranslation(-3.5 + rnd() * (len - 1), 0.5 + r * 0.6 + 0.35, 1.2 + r * 1.1);
      fans.setMatrixAt(i, m);
      fans.setColorAt(i, col.setHex(palette[Math.floor(rnd() * palette.length)]));
    }
    g.add(fans);
    const roof = new THREE.Mesh(keep(new THREE.BoxGeometry(len + 1, 0.25, 8)), roofMat);
    roof.position.set(len / 2 - 4, 6.4, 3.6);
    roof.rotation.x = -0.08;
    roof.castShadow = true;
    g.add(roof);
    for (const x of [-4, len / 2 - 4, len - 4.5]) {
      const post = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.12, 0.12, 6.4, 8)), roofMat);
      post.position.set(x, 3.2, 7.4);
      g.add(post);
    }
  }

  // ----- plaques d'accélération (suivent la route) -----
  {
    const padMat = keep(new THREE.MeshStandardMaterial({ map: T.pad, emissive: 0xff9a10, emissiveMap: T.pad, emissiveIntensity: 0.9, roughness: 0.5, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    T.pad.repeat.set(1, 1);
    for (const p of paths) {
      for (const pad of p.pads || []) {
        const last = (pad.i + pad.len) % p.N;
        add(band(p, pad.off - pad.hw, pad.off + pad.hw, 0.05, { vScale: pad.len * 25 * S / 2, segOk: (a, c) => cyc(a, pad.i, (last - 1 + p.N) % p.N, p.N) && c !== pad.i }), padMat);
      }
    }
    scrollTex = T.pad;
  }

  // ----- cubes surprise -----
  const cubeMeshes = [];
  {
    const geo = keep(new RoundedBoxGeometry(2.1, 2.1, 2.1, 3, 0.25));
    const mat = keep(new THREE.MeshStandardMaterial({ map: T.cube, emissive: 0xffffff, emissiveMap: T.cube, emissiveIntensity: 0.45, roughness: 0.25, transparent: true, opacity: 0.9 }));
    for (const q of track.cubes || []) {
      const m = new THREE.Mesh(geo, mat);
      m.userData.y0 = (q.h || 0) + 1.5;
      m.position.set(q.x * S, m.userData.y0, q.y * S);
      m.castShadow = true;
      scene.add(m);
      cubeMeshes.push(m);
    }
  }
  const oilGeo = keep(new THREE.PlaneGeometry(3.6, 3.6));
  oilGeo.rotateX(-Math.PI / 2);
  const oilMat = keep(new THREE.MeshStandardMaterial({ map: T.oil, transparent: true, roughness: 0.1, metalness: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }));
  // Peau de banane : 4 lanières jaunes posées en étoile + la queue
  const peelGeo = keep(new THREE.SphereGeometry(0.5, 10, 6));
  peelGeo.scale(0.9, 0.22, 0.38); peelGeo.translate(0.45, 0.1, 0);
  const peelMat = keep(new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.6 }));
  const stemGeo = keep(new THREE.CylinderGeometry(0.06, 0.09, 0.28, 6));
  stemGeo.translate(0, 0.22, 0);
  const stemMat = keep(new THREE.MeshStandardMaterial({ color: 0x5a3b12, roughness: 0.9 }));

  // ----- arches au-dessus de la piste et panneaux dans les virages -----
  const signAt = (p, k, side) => !p.tunnel[k] && !p.void[k] && !info.get(p).deck(k) && heightAt(p, k, 0, side * (p.W + p.band)) < 0.3;
  {
    const pillarMat = keep(new THREE.MeshStandardMaterial({ color: 0xf4f6fb, roughness: 0.5 }));
    const archMat = keep(new THREE.MeshStandardMaterial({ map: T.arch, roughness: 0.5 }));
    T.arch.repeat.set(4, 1);
    const half = (W + BAND - 6) * S;
    for (const f of [0.22, 0.5, 0.74]) {
      let i = Math.floor(N * f), guard = 0;
      // circuits en relief : pas dans un tunnel, ni sur un pont, ni à l'entrée du raccourci
      while (fancy && guard++ < 60 && (track.tunnel[i] || track.void[i] || info.get(track).deck(i) || wallCodes.get(track)[1][i] === 2 || wallCodes.get(track)[-1][i] === 2 || track.kicks.some((q) => cyc(i, q.first - 6, q.lip + 30, N)))) i = (i + 3) % N;
      const [x, y] = track.pts[i], [tx, ty] = track.tangents[i];
      const g = new THREE.Group();
      g.position.set(x * S, 0, y * S);
      g.rotation.y = -Math.atan2(ty, tx);
      let top = 0;
      for (const sd of [1, -1]) {
        const h = heightAt(track, i, 0, sd * (W + BAND - 6));
        top = Math.max(top, h);
        const p = new THREE.Mesh(keep(new RoundedBoxGeometry(0.8, 6.5, 0.8, 2, 0.15)), pillarMat);
        p.position.set(0, 3.25 + h, sd * half);
        p.castShadow = true;
        g.add(p);
      }
      const beam = new THREE.Mesh(keep(new RoundedBoxGeometry(0.9, 1.1, half * 2 + 0.8, 2, 0.2)), archMat);
      beam.position.set(0, 6.6 + top, 0);
      beam.castShadow = true;
      g.add(beam);
      scene.add(g);
    }
    const signGeo = keep(new THREE.PlaneGeometry(6, 1.5));
    const signMat = keep(new THREE.MeshStandardMaterial({ map: T.chevron, roughness: 0.6, side: THREE.DoubleSide }));
    const postGeo = keep(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6));
    const postMat = keep(new THREE.MeshStandardMaterial({ color: 0x777b85, roughness: 0.5, metalness: 0.5 }));
    let lastSign = -99;
    for (let i = 0; i < N; i += 3) {
      const [t0x, t0y] = track.tangents[i], [t1x, t1y] = track.tangents[(i + 8) % N];
      const turn = t0x * t1y - t0y * t1x;
      if (Math.abs(turn) < 0.35 || i - lastSign < 14) continue;
      lastSign = i;
      const k = (i + 4) % N;
      const [x, y] = track.pts[k], [tx, ty] = track.tangents[k];
      const side = turn > 0 ? -1 : 1; // extérieur du virage
      const off = side * (W + BAND + 4);
      const px = x - ty * off, py = y + tx * off;
      if (nearestFn(track, px, py).dist < W + BAND) continue;
      if (fancy && (!signAt(track, k, side) || !clear(px, py, -BAND + 2))) continue;
      const g = new THREE.Group();
      g.position.set(px * S, 0, py * S);
      g.rotation.y = -Math.atan2(ty, tx);
      const sgn = new THREE.Mesh(signGeo, signMat);
      sgn.position.y = 2.0;
      if (turn < 0) sgn.scale.x = -1; // chevrons dans le sens du virage
      g.add(sgn);
      for (const dx of [-2.4, 2.4]) { const pst = new THREE.Mesh(postGeo, postMat); pst.position.set(dx, 0.7, 0); g.add(pst); }
      scene.add(g);
    }
  }

  // ----- circuits en relief : portiques des points de contrôle, panneaux (danger, saut, raccourci) -----
  const gates = [];
  if (fancy) {
    const postMat = keep(new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.5, metalness: 0.4 }));
    const postGeo = keep(new THREE.CylinderGeometry(0.14, 0.16, 1, 8));
    const barGeo = keep(new RoundedBoxGeometry(0.35, 0.45, 1, 2, 0.08));
    track.cps.forEach((i, k) => {
      if (k === 0) { gates.push(null); return; } // le premier est la ligne de départ
      const half = W + BAND - 8;
      const mat = keep(new THREE.MeshStandardMaterial({ color: 0x3fd4ff, emissive: 0x3fd4ff, emissiveIntensity: 0.6, roughness: 0.4 }));
      const g = new THREE.Group();
      const [x, y] = track.pts[i];
      const hl = heightAt(track, i, 0, half), hr = heightAt(track, i, 0, -half), top = Math.max(hl, hr, track.h[i]) + 5.6;
      g.position.set(x * S, 0, y * S);
      g.rotation.y = -Math.atan2(track.tangents[i][1], track.tangents[i][0]);
      for (const [sd, h] of [[1, hl], [-1, hr]]) {
        const pst = new THREE.Mesh(postGeo, postMat);
        pst.scale.y = top - h;
        pst.position.set(0, (top + h) / 2, sd * half * S);
        pst.castShadow = true;
        g.add(pst);
      }
      const bar = new THREE.Mesh(barGeo, mat);
      bar.scale.z = half * 2 * S + 0.3;
      bar.position.y = top;
      g.add(bar);
      scene.add(g);
      gates.push(mat);
    });
    // panneaux tournés vers les pilotes qui arrivent
    const panel = keep(new THREE.PlaneGeometry(2.4, 2.4));
    const sPost = keep(new THREE.CylinderGeometry(0.07, 0.07, 1, 6));
    const sPostMat = keep(new THREE.MeshStandardMaterial({ color: 0x8a8e98, roughness: 0.5, metalness: 0.5 }));
    const signMats = {};
    // Renvoie false (sans rien poser) si le panneau tomberait sur la piste principale, ou dans le vide.
    const signOk = (p, k, lat) => {
      if (!p.closed && (k < 0 || k > p.N - 1)) return false;
      if (p.void[k] || p.tunnel[k]) return false; // (au-dessus de l'eau, le raccourci est un ponton : le panneau y tient)
      if (p === track) return true;
      const [x, y] = offsetPt(p, k, lat);
      return nearestFn(track, x, y, k < p.N / 2 ? p.from : p.to, 60).dist > track.W + track.band + 6;
    };
    const putSign = (p, k, side, kind) => {
      if (p.closed) k = ((k % p.N) + p.N) % p.N;
      const lat = side * (p.W + p.band - 9);
      if (!signOk(p, k, lat)) return false;
      const [x, y] = offsetPt(p, k, lat), h = heightAt(p, k, 0, lat);
      const [tx, ty] = p.tangents[k];
      signMats[kind] ??= keep(new THREE.MeshStandardMaterial({ map: T[kind], roughness: 0.6, side: THREE.DoubleSide, emissive: th.stars ? 0xffffff : 0x000000, emissiveMap: th.stars ? T[kind] : null, emissiveIntensity: 0.5 }));
      const g = new THREE.Group();
      g.position.set(x * S, h, y * S);
      g.rotation.y = Math.atan2(-tx, -ty);
      const pl = new THREE.Mesh(panel, signMats[kind]);
      pl.position.y = 3.0;
      g.add(pl);
      const ps = new THREE.Mesh(sPost, sPostMat);
      ps.scale.y = 1.9; ps.position.y = 0.95;
      g.add(ps);
      scene.add(g);
      return true;
    };
    for (const p of paths) for (const kk of p.kicks) { putSign(p, kk.first - 30, 1, 'signJump'); putSign(p, kk.first - 30, -1, 'signJump'); }
    if (track.sc) {
      const s = track.sc;
      const nr = nearestFn(track, s.pts[Math.min(s.N - 1, 18)][0], s.pts[Math.min(s.N - 1, 18)][1], s.from, 60);
      const side = nr.lat >= 0 ? 1 : -1;
      putSign(track, s.from - 45, side, 'signShortcut');
      // « danger » juste avant le premier tremplin ou le premier vide du raccourci (en reculant si la place manque)
      let k0 = s.kicks.length ? s.kicks[0].first : s.N - 1;
      for (let k = 0; k < s.N; k++) if (s.void[k]) { k0 = Math.min(k0, k); break; }
      for (const side of [1, -1]) for (let k = k0 - 2; k >= 0 && !putSign(s, k, side, 'signDanger'); k--);
    }
  }

  // ----- grand repère du circuit (pagode sur le lac, gâteau, volcan) : [x, y, genre, rayon en m, échelle], à l'endroit choisi -----
  for (const [x, y, kind, r, k = 1] of track.isles || []) {
    const g = LANDMARKS[kind](keep, spinners); g.userData.mark = kind;
    g.position.set(x * SCALE * S, 0, y * SCALE * S);
    g.scale.setScalar(k);
    scene.add(g);
    occupied.push([x * SCALE, y * SCALE, r / S]);
  }

  // ----- maisons et bâtiments : rues de village le long de la route, hameaux à l'écart -----
  if (th.town && (track.town || track.hamlets)) {
    const sites = streetSites(track, track.town || [], clear, rnd, S, th.town);
    for (const s of sites) occupied.push([s.x / S, s.z / S, Math.max(s.w, s.d) * 0.75 / S]);
    for (const [hx, hy, n] of track.hamlets || []) {
      const hs = hamletSites(hx * SCALE * S, hy * SCALE * S, n, rnd, th.town, clear, S);
      for (const s of hs) occupied.push([s.x / S, s.z / S, Math.max(s.w, s.d) * 0.75 / S]);
      sites.push(...hs);
    }
    scene.add(buildTown(sites, th.town, rnd, keep));
  }
  // monuments (moulins, église, grange, château d'eau…) : au bord de la route, face à elle
  for (const [u, side, kind, far = 0] of track.marks || []) {
    const i = track.idxOfU(u), [x, y] = track.pts[i], [tx, ty] = track.tangents[i];
    let done = false;
    // du côté demandé d'abord, puis de l'autre ; de plus en plus loin de la route
    for (const sd of [side, -side]) for (let off = W + BAND + 260 + far; off < W + BAND + 2600 + far && !done; off += 40) {
      const px = x - ty * off * sd, py = y + tx * off * sd;
      if (!clear(px, py, 220, 160)) continue;
      const g = LANDMARKS[kind](keep, spinners); g.userData.mark = kind;
      g.position.set(px * S, 0, py * S);
      g.rotation.y = Math.atan2(ty * sd, -tx * sd);
      scene.add(g);
      occupied.push([px, py, 300]);
      done = true;
    }
  }
  // buttes : la campagne n'est pas plate (jamais sur la piste ni ses talus)
  if (track.mounds) {
    const mg = moundGeo(keep);
    let placed = 0;
    for (let k = 0; k < track.mounds * 12 && placed < track.mounds; k++) {
      const r = 15 + rnd() * 30, hgt = 4 + rnd() * 9;
      // près de la route (on doit les voir en roulant), d'un côté ou de l'autre
      const i = Math.floor(rnd() * N), [qx, qy] = track.pts[i], [tx, ty] = track.tangents[i];
      const off = (rnd() < 0.5 ? -1 : 1) * (W + BAND + r / S + 120 + rnd() * 900);
      const px = qx - ty * off, py = qy + tx * off;
      if (!clear(px, py, r / S + 60, r / S * 1.3 + 10)) continue;
      const m = new THREE.Mesh(mg, groundMat);
      m.position.set(px * S, -0.3, py * S); m.scale.set(r, hgt, r * (0.7 + rnd() * 0.6)); m.rotation.y = rnd() * 6.28;
      m.receiveShadow = true;
      scene.add(m);
      occupied.push([px, py, r / S]);
      placed++;
    }
  }

  // champs cultivés : rectangles à sillons de couleur (blé, colza, labours, lavande…)
  if (track.fields && th.fields) {
    const [c, g] = canvas(64, 64);
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(0,0,0,0.22)'; for (let x = 0; x < 64; x += 8) g.fillRect(x, 0, 3, 64);
    const ft = keep(tex(c, 1, 1));
    const mats = th.fields.map((col) => keep(new THREE.MeshStandardMaterial({ color: col, map: ft, roughness: 1 })));
    let placed = 0;
    for (let k = 0; k < track.fields * 40 && placed < track.fields; k++) {
      const w = 30 + rnd() * 45, d = 25 + rnd() * 35;
      const i = Math.floor(rnd() * N), [qx, qy] = track.pts[i], [tx, ty] = track.tangents[i];
      const off = (rnd() < 0.5 ? -1 : 1) * (W + BAND + Math.max(w, d) / S * 0.6 + 80 + rnd() * 2400); // jusqu'à ~170 m : la campagne autour du bourg
      const px = qx - ty * off, py = qy + tx * off;
      if (!clear(px, py, Math.max(w, d) / S * 0.6 + 30, Math.hypot(w, d) / 2 / S + 8)) continue;
      const geo = keep(new THREE.PlaneGeometry(w, d));
      const uvs = geo.attributes.uv; for (let j = 0; j < uvs.count; j++) uvs.setXY(j, uvs.getX(j) * w / 4, uvs.getY(j) * d / 4);
      const m = new THREE.Mesh(geo, mats[placed % mats.length]);
      m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(ty, tx) + (rnd() < 0.5 ? 0 : Math.PI / 2);
      m.position.set(px * S, 0.01 + placed * 0.002, py * S); m.receiveShadow = true;
      scene.add(m);
      occupied.push([px, py, Math.max(w, d) / S * 0.75]);
      placed++;
    }
  }
  // ----- décor à thème près de la piste -----
  {
    const props = [];
    let tries = 0;
    const nProps = th.props === 'city' ? 0 : 70;
    while (props.length < nProps && tries < 5000) {
      tries++;
      const i = Math.floor(rnd() * N), [x, y] = track.pts[i], [tx, ty] = track.tangents[i];
      const off = (rnd() < 0.5 ? -1 : 1) * (W + BAND + 140 + rnd() * 450);
      const px = x - ty * off, py = y + tx * off;
      if (fancy ? !clear(px, py, 120) : nearestFn(track, px, py).dist < W + BAND + 120) continue;
      if (props.some(([qx, qy]) => Math.hypot(qx - px, qy - py) < 120)) continue;
      props.push([px, py, rnd() * 6.28, 0.8 + rnd() * 0.6]);
    }
    const put = (geo, mat, x, y, z, rot, sc) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y * sc, z); m.rotation.y = rot; m.scale.setScalar(sc); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m; };
    if (th.props === 'farm' || th.props === 'villa') {
      // maisons de campagne et bottes de foin ; sur la côte : villas blanches aux toits de tuiles, parasols
      const villa = th.props === 'villa';
      const wallG = keep(new THREE.BoxGeometry(5, 3.2, 4)), roofG = keep(facets(new THREE.ConeGeometry(4.1, villa ? 1.6 : 2.4, 4)));
      roofG.rotateY(Math.PI / 4); roofG.scale(1.15, 1, 0.95);
      const hayG = keep(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 16)); hayG.rotateZ(Math.PI / 2);
      const walls = (villa ? [0xfffaf0, 0xf6efe2, 0xfff3d6] : [0xfff4e0, 0xf7d9c4, 0xe7f0ff]).map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 })));
      const roofs = (villa ? [0xc8553a, 0xd8663f, 0xb94a33] : [0xd2553f, 0x3f6fd2, 0x6b4a2f]).map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })));
      const hayM = keep(new THREE.MeshStandardMaterial({ color: 0xe8c45a, roughness: 0.9 }));
      const poleG = keep(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6)), umbG = keep(facets(new THREE.ConeGeometry(1.4, 0.5, 8)));
      const umbM = [0xff5a5a, 0x2f9cf6, 0xffc21f].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 })));
      props.forEach(([x, y, r, sc], i) => {
        if (i % 3 === 2) {
          if (villa) { for (let k = 0; k < 3; k++) { put(poleG, umbM[0], x * S + k * 3, 1.1, y * S + (k % 2) * 2, 0, 1); put(umbG, umbM[k], x * S + k * 3, 2.3, y * S + (k % 2) * 2, 0, 1); } return; }
          for (let k = 0; k < 3; k++) put(hayG, hayM, x * S + k * 2.1, 0.9, y * S + (k % 2) * 1.2, r, 1);
          return;
        }
        if (track.town || track.hamlets) return; // circuits refaits : les maisons sont celles des rues et hameaux
        put(wallG, walls[i % 3], x * S, 1.6, y * S, r, sc * 1.3);
        put(roofG, roofs[i % 3], x * S, villa ? 4.0 : 4.4, y * S, r, sc * 1.3);
        if (villa && i % 2) { put(wallG, walls[(i + 1) % 3], x * S + Math.cos(r) * 3.5, 4.8, y * S - Math.sin(r) * 3.5, r, sc * 0.9); }
      });
      // phare au bord de la mer
      if (villa && track.sea) {
        let best = null;
        for (let i = 0; i < track.sea.length && !best; i++) {
          const a = track.sea[i], c = track.sea[(i + 1) % track.sea.length];
          for (let t = 0.1; t < 1; t += 0.1) {
            const x = a[0] + (c[0] - a[0]) * t, y = a[1] + (c[1] - a[1]) * t - 140;
            if (y > b.maxY + 600 || Math.abs(x - (b.minX + b.maxX) / 2) > (b.maxX - b.minX) / 2 + 400) continue;
            if (clear(x, y, 260)) { best = [x, y]; break; }
          }
        }
        if (best) {
          const g = new THREE.Group();
          g.position.set(best[0] * S, 0, best[1] * S);
          const body = keep(facets(new THREE.CylinderGeometry(1.5, 2.3, 16, 10, 4)));
          const col = [];
          const pa = body.attributes.position;
          for (let i = 0; i < pa.count; i++) { const red = Math.floor((pa.getY(i) + 8.001) / 4) % 2 === 1; col.push(...(red ? [0.85, 0.2, 0.18] : [0.97, 0.97, 0.95])); }
          body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
          const bm = new THREE.Mesh(body, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 })));
          bm.position.y = 8; bm.castShadow = true; g.add(bm);
          const lan = new THREE.Mesh(keep(new THREE.CylinderGeometry(1.3, 1.3, 1.8, 10)), keep(new THREE.MeshStandardMaterial({ color: 0xfff1b0, emissive: 0xffd65a, emissiveIntensity: 1.6 })));
          lan.position.y = 17; g.add(lan);
          const cap = new THREE.Mesh(keep(facets(new THREE.ConeGeometry(1.8, 1.6, 10))), keep(new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.5 })));
          cap.position.y = 18.7; g.add(cap);
          const glow = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map: T.glow, color: 0xffe08a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
          glow.position.y = 17; glow.scale.setScalar(9); g.add(glow);
          scene.add(g);
        }
      }
    } else if (th.props === 'rocks' || th.props === 'canyon') {
      const big = th.props === 'canyon';
      const rockG = keep(facets(new THREE.DodecahedronGeometry(2.2, 0)));
      const rockM = (big ? [0xa8452e, 0xbf5636, 0x8f3a25] : th.rocks || [0xc4643a, 0xb5582f, 0xd98a52]).map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 1 })));
      const mesaG = keep(facets(new THREE.CylinderGeometry(5, 6.5, 9, 7)));
      const spireG = keep(facets(new THREE.ConeGeometry(2.6, 14, 6, 3)));
      const strataM = big ? keep(new THREE.MeshStandardMaterial({ map: T.skirt, roughness: 1 })) : null;
      props.forEach(([x, y, r, sc], i) => {
        if (i % 4 === 0) put(mesaG, big ? strataM : rockM[i % 3], x * S, 4.5, y * S, r, sc * (big ? 2.2 : th.rocks ? 0.6 : 1.4));
        else if (big && i % 4 === 1) put(spireG, rockM[i % 3], x * S, 7, y * S, r, sc);
        else { const m = put(rockG, rockM[i % 3], x * S, 1.2, y * S, r, sc); m.scale.y *= 0.7; }
      });
    } else if (th.props === 'snowmen') {
      const ball = [1.1, 0.8, 0.55].map((rr) => keep(new THREE.SphereGeometry(rr, 16, 12)));
      const snowM = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
      const noseG = keep(new THREE.ConeGeometry(0.12, 0.5, 8)); noseG.rotateX(Math.PI / 2);
      const noseM = keep(new THREE.MeshStandardMaterial({ color: 0xff7a1a }));
      const hatG = keep(new THREE.CylinderGeometry(0.35, 0.4, 0.5, 12));
      const hatM = keep(new THREE.MeshStandardMaterial({ color: 0x2b2f3a }));
      const rockG = keep(facets(new THREE.DodecahedronGeometry(2, 0)));
      const rockM = keep(new THREE.MeshStandardMaterial({ color: 0x8f9db0, roughness: 1 }));
      props.forEach(([x, y, r, sc], i) => {
        if (i % 2) { const m = put(rockG, rockM, x * S, 1, y * S, r, sc); m.scale.y *= 0.6; return; }
        const g = new THREE.Group();
        g.position.set(x * S, 0, y * S); g.rotation.y = r; g.scale.setScalar(sc * 1.3);
        [[0, 1.0], [1, 2.6], [2, 3.7]].forEach(([k, yy]) => { const m = new THREE.Mesh(ball[k], snowM); m.position.y = yy; m.castShadow = true; g.add(m); });
        const nose = new THREE.Mesh(noseG, noseM); nose.position.set(0, 3.7, -0.6); g.add(nose);
        const hat = new THREE.Mesh(hatG, hatM); hat.position.y = 4.35; g.add(hat);
        scene.add(g);
      });
    } else if (th.props === 'lantern') {
      // lanternes de pierre et rochers ; lanternes de papier qui flottent sur le lac
      const stone = keep(new THREE.MeshStandardMaterial({ color: 0x8d8a9c, roughness: 1 })), lit = keep(new THREE.MeshStandardMaterial({ color: 0xffb25a, emissive: 0xff9a3c, emissiveIntensity: 1.6 }));
      const sg = keep(facets(mergeGeos([new THREE.BoxGeometry(1.3, 0.4, 1.3).translate(0, 0.2, 0), new THREE.CylinderGeometry(0.3, 0.36, 1.5, 8).translate(0, 1.1, 0), new THREE.BoxGeometry(1.1, 0.2, 1.1).translate(0, 1.9, 0), new THREE.ConeGeometry(1.1, 0.7, 4).rotateY(Math.PI / 4).translate(0, 3.05, 0)])));
      const lg = keep(new THREE.BoxGeometry(0.75, 0.75, 0.75)), rockG = keep(facets(new THREE.DodecahedronGeometry(1.8, 0)));
      props.forEach(([x, y, r, sc], i) => { if (i % 3 === 2) { put(rockG, stone, x * S, 0.8, y * S, r, sc).scale.y *= 0.7; return; } put(sg, stone, x * S, 0, y * S, r, sc * 1.3); put(lg, lit, x * S, 2.36, y * S, r, sc * 1.3); });
      if (track.sea) {
        const list = [], xs = track.sea.map((q) => q[0]), ys = track.sea.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys);
        for (let k = 0; k < 900 && list.length < 170; k++) {
          const x = x0 + rnd() * (Math.max(...xs) - x0), y = y0 + rnd() * (Math.max(...ys) - y0);
          if (inWater(x, y) && paths.every((q) => nearestFn(q, x, y).dist > q.W + q.band + 25)) list.push([x, y]);
        }
        const im = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(0.9, 1.1, 0.9)), lit, list.length), m = new THREE.Matrix4();
        list.forEach(([x, y], i) => im.setMatrixAt(i, m.makeRotationY(rnd() * 6).setPosition(x * S, 0.65, y * S)));
        scene.add(im);
      }
    } else if (th.props === 'candy') {
      // dragées, macarons et sucres d'orge couchés
      const cols = [0xff5f9e, 0x38c6b4, 0xffc233, 0x9b6bff, 0xff8a3c].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 }))), cream = keep(new THREE.MeshStandardMaterial({ color: 0xfff6e6, roughness: 0.7 }));
      const gum = keep(new THREE.SphereGeometry(1.9, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.35, 1)), shell = keep(new THREE.SphereGeometry(2, 18, 10).scale(1, 0.42, 1)), fill = keep(new THREE.CylinderGeometry(1.85, 1.85, 0.5, 18));
      props.forEach(([x, y, r, sc], i) => {
        const c = cols[i % cols.length], X = x * S, Z = y * S;
        if (i % 2) { put(shell, c, X, 0.7, Z, r, sc); put(fill, cream, X, 1.25, Z, r, sc); put(shell, c, X, 1.8, Z, r, sc); } else for (let k = 0; k < 3; k++) put(gum, cols[(i + k) % 5], X + Math.cos(r + k * 2.1) * 2.4, 0, Z + Math.sin(r + k * 2.1) * 2.4, r, sc * (0.7 + k * 0.2));
      });
    } else if (th.props === 'city') {
      buildCity();
    }
  }

  // ----- ville : immeubles en îlots, néons, enseignes, lampadaires et flaques de lumière -----
  function buildCity() {
    const pos = [], nrm = [], uv = [];
    const neonPos = [[], []];
    const box = (x, z, w, d, y0, y1, arr = { pos, nrm, uv }, uvOn = true) => {
      const X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2;
      const quad = (a, b2, c, d2, n, us) => {
        for (const [v, t] of [[a, us[0]], [b2, us[1]], [c, us[2]], [a, us[0]], [c, us[2]], [d2, us[3]]]) { arr.pos.push(...v); arr.nrm.push(...n); arr.uv?.push(...t); }
      };
      const U = (u0, u1, v0, v1) => (uvOn ? [[u0, v0], [u1, v0], [u1, v1], [u0, v1]] : [[0, 0], [0, 0], [0, 0], [0, 0]]);
      const vy0 = y0 / 14, vy1 = y1 / 14;
      quad([X0, y0, Z1], [X1, y0, Z1], [X1, y1, Z1], [X0, y1, Z1], [0, 0, 1], U(X0 / 16, X1 / 16, vy0, vy1));
      quad([X1, y0, Z0], [X0, y0, Z0], [X0, y1, Z0], [X1, y1, Z0], [0, 0, -1], U(X1 / 16, X0 / 16, vy0, vy1));
      quad([X1, y0, Z1], [X1, y0, Z0], [X1, y1, Z0], [X1, y1, Z1], [1, 0, 0], U(Z1 / 16, Z0 / 16, vy0, vy1));
      quad([X0, y0, Z0], [X0, y0, Z1], [X0, y1, Z1], [X0, y1, Z0], [-1, 0, 0], U(Z0 / 16, Z1 / 16, vy0, vy1));
      quad([X0, y1, Z1], [X1, y1, Z1], [X1, y1, Z0], [X0, y1, Z0], [0, 1, 0], [[0.002, 0.002], [0.002, 0.002], [0.002, 0.002], [0.002, 0.002]]);
    };
    const cell = 34;
    const x0 = b.minX * S - 170, x1 = b.maxX * S + 170, z0 = b.minY * S - 170, z1 = b.maxY * S + 170;
    const signs = [];
    for (let gx = x0; gx < x1; gx += cell) {
      for (let gz = z0; gz < z1; gz += cell) {
        if (rnd() < 0.12) continue;
        const w = 12 + rnd() * 16, d = 12 + rnd() * 16;
        const x = gx + cell / 2 + (rnd() - 0.5) * 4, z = gz + cell / 2 + (rnd() - 0.5) * 4;
        const r = Math.hypot(w, d) / 2 / S;
        if (!clear(x / S, z / S, r + 25)) continue;
        if (waters.length && [[-1, -1], [1, -1], [1, 1], [-1, 1]].some(([sx, sz]) => inWater((x + sx * w / 2) / S, (z + sz * d / 2) / S))) continue;
        const nearT = nearestFn(track, x / S, z / S).dist * S;
        const h = 10 + rnd() * (nearT < 80 ? 26 : 60);
        box(x, z, w, d, -0.1, h);
        if (rnd() < 0.45) box(x + (rnd() - 0.5) * w * 0.3, z + (rnd() - 0.5) * d * 0.3, w * 0.6, d * 0.6, h, h + 4 + rnd() * 14);
        // néons verticaux aux coins
        if (rnd() < 0.5) {
          const c = rnd() < 0.5 ? 0 : 1, sx = rnd() < 0.5 ? -1 : 1, sz = rnd() < 0.5 ? -1 : 1;
          box(x + sx * (w / 2 + 0.15), z + sz * (d / 2 + 0.15), 0.3, 0.3, 2, h * 0.9, { pos: neonPos[c], nrm: neonPos[c].n ??= [] }, false);
        }
        if (rnd() < 0.22 && signs.length < 40) signs.push([x, z, w, d, h]);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    T.windows.repeat.set(1, 1);
    const bm = add(g, keep(new THREE.MeshStandardMaterial({ map: T.windows, emissive: 0xffffff, emissiveMap: T.windows, emissiveIntensity: 0.95, roughness: 0.6 })), true);
    bm.castShadow = true;
    [0xff2fa8, 0x2ff3ff].forEach((col, c) => {
      if (!neonPos[c].length) return;
      const ng = new THREE.BufferGeometry();
      ng.setAttribute('position', new THREE.Float32BufferAttribute(neonPos[c], 3));
      ng.setAttribute('normal', new THREE.Float32BufferAttribute(neonPos[c].n, 3));
      add(ng, keep(new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 2.2 })));
    });
    // enseignes lumineuses sur les façades
    const sg = keep(new THREE.PlaneGeometry(8, 3));
    const smats = T.neon.map((t) => keep(new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.3, side: THREE.DoubleSide })));
    signs.forEach(([x, z, w, d, h], i) => {
      const m = new THREE.Mesh(sg, smats[i % smats.length]);
      const face = i % 4;
      const [nx, nz] = [[0, 1], [0, -1], [1, 0], [-1, 0]][face];
      m.position.set(x + nx * (w / 2 + 0.2), Math.min(h - 3, 8 + (i % 3) * 4), z + nz * (d / 2 + 0.2));
      m.rotation.y = Math.atan2(nx, nz);
      scene.add(m);
    });
  }

  // ----- lampadaires le long de la piste (rue, lanterne, torche, sucre d'orge), avec leur flaque de lumière -----
  if (th.lamps) {
    const lamps = [];
    for (const p of paths) {
      const half = p.W + p.band;
      for (let k = 0; k < p.N; k += 20) {
        const side = (k / 20) % 2 ? 1 : -1;
        if (p.tunnel[k] || p.void[k] || info.get(p).mainD[k] < track.W + track.band || wallCodes.get(p)[side][k] !== 0) continue;
        const lat = side * (half - 4);
        const [x, y] = offsetPt(p, k, lat);
        const [tx, ty] = p.tangents[k];
        const bank = (p.bank[k] || 0);
        lamps.push({ x: x * S, z: y * S, y: heightAt(p, k, 0, lat), side, tx, ty, pool: offsetPt(p, k, side * p.W * 0.45), py: heightAt(p, k, 0, side * p.W * 0.45), bank });
      }
    }
    if (lamps.length) {
      const L0 = LAMPS[th.lamps], post = keep(L0.post()), head = keep(L0.head());
      const pool = keep(new THREE.CircleGeometry(4.6, 24)); pool.rotateX(-Math.PI / 2);
      const pm = new THREE.InstancedMesh(post, keep(new THREE.MeshStandardMaterial({ color: L0.color, vertexColors: !!post.attributes.color, roughness: 0.6, metalness: L0.metal ?? 0 })), lamps.length);
      const hm = new THREE.InstancedMesh(head, keep(new THREE.MeshStandardMaterial({ color: L0.light, emissive: L0.light, emissiveIntensity: L0.power })), lamps.length);
      const poolMat = keep(new THREE.MeshBasicMaterial({ map: T.glow, color: 0xffc977, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }));
      const pl = new THREE.InstancedMesh(pool, poolMat, lamps.length);
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3();
      lamps.forEach((L, i) => {
        // le bras pointe vers la route : rotation telle que +z local = vers le centre de la piste
        const ix = L.ty * L.side, iz = -L.tx * L.side;
        q.setFromAxisAngle(up, Math.atan2(ix, iz));
        pm.setMatrixAt(i, m.compose(v.set(L.x, L.y, L.z), q, one));
        hm.setMatrixAt(i, m.compose(v.set(L.x, L.y, L.z), q, one));
        // flaque inclinée comme la route (dévers)
        n.set(L.ty * L.bank, 1, -L.tx * L.bank).normalize();
        q.setFromUnitVectors(up, n);
        pl.setMatrixAt(i, m.compose(v.set(L.pool[0] * S, L.py + 0.07, L.pool[1] * S), q, one));
      });
      pm.castShadow = true;
      scene.add(pm, hm, pl);
    }
  }

  // ----- collines / montagnes au loin (en ville : silhouettes d'immeubles) -----
  {
    const cx0 = (b.minX + b.maxX) / 2 * S, cz0 = (b.minY + b.maxY) / 2 * S;
    const R = Math.max(b.maxX - b.minX, b.maxY - b.minY) * S / 2 + 260;
    const city = th.props === 'city', mesa = th.trees === 'cactus';
    const hillGeo = keep(city ? new THREE.BoxGeometry(1, 1, 1) : th.hillShape === 'scoop' ? new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, -0.5, 0) : facets(mesa ? new THREE.CylinderGeometry(0.75, 1, 1, 7, 1) : new THREE.ConeGeometry(1, 1, 7, 2)));
    const capGeo = keep(facets(new THREE.ConeGeometry(0.42, 0.42, 7, 1)));
    capGeo.translate(0, 0.29, 0);
    let hillMat;
    if (city) {
      const wt = keep(tex(T.windows.image, 3, 8));
      hillMat = keep(new THREE.MeshStandardMaterial({ color: 0x0c0d18, map: wt, emissive: 0xffffff, emissiveMap: wt, emissiveIntensity: 0.55, roughness: 0.8, fog: false }));
    } else hillMat = keep(new THREE.MeshStandardMaterial({ roughness: 1, map: th.props === 'canyon' ? T.skirt : null }));
    const snowMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
    const n = city ? 70 : 34;
    const hills = new THREE.InstancedMesh(hillGeo, hillMat, n);
    const caps = new THREE.InstancedMesh(capGeo, snowMat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    let used = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.15, r = R + rnd() * 220;
      const h = (city ? 60 + rnd() * 140 : mesa ? 40 + rnd() * 70 : 70 + rnd() * 120) * (th.hillH ?? 1), w = city ? 30 + rnd() * 40 : mesa ? 60 + rnd() * 90 : 90 + rnd() * 90;
      q.setFromAxisAngle(v.set(0, 1, 0), city ? 0 : rnd() * 6.28);
      const hx = cx0 + Math.cos(a) * r, hz = cz0 + Math.sin(a) * r;
      if (waters.length && inWater(hx / S, hz / S)) continue; // pas de colline dans la mer
      m.compose(v.set(hx, h / 2 - 2, hz), q, sc.set(w, h, w));
      hills.setMatrixAt(used, m);
      hills.setColorAt(used, col.setHex(city ? 0xffffff : th.hills[i % th.hills.length]));
      caps.setMatrixAt(used, m);
      used++;
    }
    hills.count = used; caps.count = used;
    scene.add(hills);
    if (th.hillsSnow) scene.add(caps); else caps.dispose();
  }

  // ----- arbres (ou cactus / sapins / palmiers) et piles de pneus autour du circuit -----
  {
    const trunk = keep(new THREE.CylinderGeometry(0.18, 0.26, 1.6, 7));
    trunk.translate(0, 0.8, 0);
    let leaves, leafColor, trunkGeo = trunk;
    if (th.trees === 'cactus') {
      // cactus : tronc + deux bras
      const parts = [new THREE.CylinderGeometry(0.34, 0.38, 3.2, 8).translate(0, 1.6, 0),
        new THREE.CylinderGeometry(0.22, 0.22, 1.2, 8).translate(0.62, 2.0, 0), new THREE.CylinderGeometry(0.22, 0.22, 0.5, 8).rotateZ(Math.PI / 2).translate(0.38, 1.45, 0),
        new THREE.CylinderGeometry(0.2, 0.2, 0.9, 8).translate(-0.58, 2.3, 0), new THREE.CylinderGeometry(0.2, 0.2, 0.45, 8).rotateZ(Math.PI / 2).translate(-0.36, 1.9, 0)];
      leaves = mergeGeos(parts);
      leafColor = [0.3, 0.45, 0.32];
    } else if (th.trees === 'pine') {
      leaves = mergeGeos([new THREE.ConeGeometry(1.6, 2.4, 8).translate(0, 2.4, 0), new THREE.ConeGeometry(1.2, 2.0, 8).translate(0, 3.6, 0), new THREE.ConeGeometry(0.8, 1.6, 8).translate(0, 4.6, 0)]);
      leafColor = [0.36, 0.42, 0.24];
    } else if (th.trees === 'palm') {
      // palmier : tronc courbé en tronçons, palmes qui retombent
      const segs = [];
      for (let k = 0; k < 6; k++) segs.push(new THREE.CylinderGeometry(0.2 - k * 0.012, 0.24 - k * 0.012, 1.05, 7).translate(k * k * 0.035, 0.5 + k * 1.0, 0));
      trunkGeo = keep(facets(mergeGeos(segs)));
      const fr = [];
      for (let k = 0; k < 7; k++) {
        const f = new THREE.ConeGeometry(0.42, 3.4, 4, 1);
        f.scale(1, 1, 0.25); f.translate(0, 1.7, 0); f.rotateZ(-1.15 - (k % 2) * 0.25); f.rotateY((k / 7) * Math.PI * 2);
        fr.push(f.translate(0.9, 6.0, 0));
      }
      leaves = mergeGeos(fr);
      leafColor = [0.29, 0.55, 0.36];
    } else if (th.trees === 'lolly') {
      // sucette géante : disque épais sur un bâton
      trunkGeo = keep(new THREE.CylinderGeometry(0.14, 0.14, 3.2, 8).translate(0, 1.6, 0));
      leaves = mergeGeos([new THREE.CylinderGeometry(1.5, 1.5, 0.45, 14).rotateX(Math.PI / 2).translate(0, 4.4, 0), new THREE.TorusGeometry(0.85, 0.16, 4, 12).translate(0, 4.4, 0.2), new THREE.TorusGeometry(0.85, 0.16, 4, 12).translate(0, 4.4, -0.2)]);
      leafColor = [0, 0.85, 0.62];
    } else {
      leaves = mergeGeos([new THREE.IcosahedronGeometry(1.6, 1).translate(0, 2.9, 0), new THREE.IcosahedronGeometry(1.1, 1).translate(0.7, 3.8, 0.3)]);
      leafColor = th.trees === 'cherry' ? [0.92, 0.85, 0.62] : [0.27, 0.5, 0.38];
    }
    leaves = keep(facets(leaves));
    const trunkMat = keep(new THREE.MeshStandardMaterial({ color: th.trees === 'palm' ? 0x9a7b55 : th.trees === 'lolly' ? 0xffffff : 0x6b4a2f, roughness: 0.9 }));
    const leafMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.8, side: th.trees === 'palm' ? THREE.DoubleSide : THREE.FrontSide }));
    const want = th.treeCount;
    const spots = [];
    let tries = 0;
    while (spots.length < want && tries < want * 30) {
      tries++;
      const x = b.minX - 1200 + rnd() * (b.maxX - b.minX + 2400);
      const y = b.minY - 1200 + rnd() * (b.maxY - b.minY + 2400);
      const d = nearestFn(track, x, y).dist;
      if (d < W + BAND + 60 || d > W + BAND + 2200) continue;
      if (fancy && !clear(x, y, 60)) continue;
      spots.push([x * S, y * S, 0.8 + rnd() * 0.8]);
    }
    const noTrunk = th.trees === 'cactus';
    const tr = new THREE.InstancedMesh(trunkGeo, trunkMat, noTrunk ? 0 : spots.length);
    const lf = new THREE.InstancedMesh(leaves, leafMat, spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    spots.forEach(([x, z, s], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      m.compose(v.set(x, 0, z), q, sc.set(s, s * (0.9 + rnd() * 0.3), s));
      if (!noTrunk) tr.setMatrixAt(i, m);
      lf.setMatrixAt(i, m);
      lf.setColorAt(i, col.setHSL(leafColor[0] + rnd() * (th.trees === 'lolly' ? 1 : 0.05), leafColor[1], leafColor[2] + rnd() * 0.08));
    });
    if (spots.length) for (const im of [tr, lf]) { im.castShadow = true; scene.add(im); }
    if (th.trees === 'pine') {
      // neige sur les sapins
      const snow = keep(facets(mergeGeos([new THREE.ConeGeometry(0.9, 0.8, 8).translate(0, 3.0, 0), new THREE.ConeGeometry(0.62, 0.7, 8).translate(0, 4.1, 0), new THREE.ConeGeometry(0.4, 0.6, 8).translate(0, 5.1, 0)])));
      const sn = new THREE.InstancedMesh(snow, keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })), spots.length);
      for (let i = 0; i < spots.length; i++) { lf.getMatrixAt(i, m); sn.setMatrixAt(i, m); }
      scene.add(sn);
    }
    // ballons colorés au-dessus de la ligne droite de départ
    {
      const bal = keep(new THREE.SphereGeometry(1.1, 16, 12));
      bal.scale(1, 1.2, 1);
      const balMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.35, emissive: th.lamps === 'lantern' ? 0xff5a1e : 0x000000, emissiveIntensity: 0.7 }));
      const pal = th.lamps === 'lantern' ? [0xff8a3c, 0xff5a3c, 0xffb25a] : [0xff5a36, 0x2f7cf6, 0xffc21f, 0x22c55e, 0xa855f7, 0xffffff];
      const list = [];
      for (let i = 0; i < 26; i++) {
        const k = (track.N - 30 + i * 3) % track.N;
        const [x, y] = track.pts[k], [tx, ty] = track.tangents[k];
        for (const sd of [1, -1]) {
          const off = sd * (W + BAND + 25 + rnd() * 30);
          list.push([(x - ty * off) * S, track.h[k] + 6 + rnd() * 6, (y + tx * off) * S]);
        }
      }
      const bi = new THREE.InstancedMesh(bal, balMat, list.length);
      list.forEach(([x, y, z], i) => { bi.setMatrixAt(i, m.makeTranslation(x, y, z)); bi.setColorAt(i, col.setHex(pal[i % pal.length])); });
      scene.add(bi);
      balloons = { mesh: bi, list };
    }
    // piles de pneus juste derrière le mur, dans les virages
    const tire = keep(new THREE.TorusGeometry(0.36, 0.16, 8, 16));
    tire.rotateX(Math.PI / 2);
    const tireMat = keep(new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.9 }));
    const piles = [];
    for (let i = 0; i < N; i += 6) {
      const [t0x, t0y] = track.tangents[i], [t1x, t1y] = track.tangents[(i + 4) % N];
      const turn = t0x * t1y - t0y * t1x;
      if (Math.abs(turn) < 0.12) continue;
      const side = turn > 0 ? -1 : 1; // extérieur du virage
      const off = side * (W + BAND + 14);
      const [x, y] = track.pts[i];
      const px = x - t0y * off, py = y + t0x * off;
      if (nearestFn(track, px, py).dist < W + BAND + 8) continue;
      if (fancy && (!signAt(track, i, side) || track.edge[side][i] !== 'w' || !clear(px, py, -BAND + 2))) continue;
      for (let h = 0; h < 3; h++) piles.push([px * S, 0.16 + h * 0.3, py * S]);
    }
    if (piles.length) {
      const ti = new THREE.InstancedMesh(tire, tireMat, piles.length);
      piles.forEach(([x, y, z], i) => ti.setMatrixAt(i, m.makeTranslation(x, y, z)));
      ti.castShadow = true;
      scene.add(ti);
    }
  }

  let lastCp = -1;
  return {
    scene,
    showCube(i, v) { const m = cubeMeshes[i]; if (!m || m.visible === v) return; m.visible = v; if (v) m.userData.back = time; }, // retour : il regrossit (recharge)
    addOil(x, z, y = 0, k) {
      let m;
      if (k === 'banane') {
        m = new THREE.Group();
        for (let i = 0; i < 4; i++) { const p = new THREE.Mesh(peelGeo, peelMat); p.rotation.set(0, i * Math.PI / 2 + 0.3, -0.25); m.add(p); }
        m.add(new THREE.Mesh(stemGeo, stemMat));
        m.scale.setScalar(2.6);
      } else m = new THREE.Mesh(oilGeo, oilMat);
      m.position.set(x, y + 0.06, z); m.rotation.y = Math.random() * 6; scene.add(m); return m;
    },
    removeOil(m) { scene.remove(m); },
    // portique du dernier point de contrôle franchi : vert
    setCheckpoint(k) {
      if (k === lastCp) return;
      lastCp = k;
      gates.forEach((mat, i) => {
        if (!mat) return;
        const on = i === k;
        mat.color.set(on ? 0x46ff7a : 0x3fd4ff);
        mat.emissive.set(on ? 0x46ff7a : 0x3fd4ff);
        mat.emissiveIntensity = on ? 1.8 : 0.6;
      });
    },
    // l'ombre du soleil suit la voiture
    followSun(x, z, dt = 0, y = 0) {
      sun.position.set(x + SUN_DIR.x * 80, y + SUN_DIR.y * 80, z + SUN_DIR.z * 80);
      sun.target.position.set(x, y, z);
      sky.position.set(x, 0, z);
      time += dt;
      if (scrollTex) scrollTex.offset.y = -time * 1.5;
      for (const sp of spinners) sp.o.rotation[sp.axis] += sp.v * dt;
      if (waterTex) { waterTex.offset.x = time * 0.004; waterTex.offset.y = Math.sin(time * 0.3) * 0.01; }
      cubeMeshes.forEach((m, i) => {
        m.rotation.set(time * 0.7 + i, time * 1.1 + i, 0); m.position.y = m.userData.y0 + Math.sin(time * 2 + i) * 0.25;
        const k = m.userData.back === undefined ? 1 : Math.min(1, (time - m.userData.back) / 0.45); // 0 → 1 en 0,45 s, petit dépassement
        m.scale.setScalar(k >= 1 ? 1 : 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2);
      });
      if (balloons) {
        const m = new THREE.Matrix4();
        balloons.list.forEach(([bx, by, bz], i) => balloons.mesh.setMatrixAt(i, m.makeTranslation(bx, by + Math.sin(time * 1.3 + i) * 0.4, bz)));
        balloons.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
      for (const d of disposables) d.dispose?.();
    },
  };
}

// ---------------------------------------------------------------------------
// Kart stylisé (environ 2,4 m × 1,6 m) avec son pilote. L'avant pointe vers -z.
// ---------------------------------------------------------------------------
function side(pts, width, mat, bevel = 0.04) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p[0] === 'q') s.quadraticCurveTo(p[1], p[2], p[3], p[4]);
    else s.lineTo(p[0], p[1]);
  }
  const depth = Math.max(0.01, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 12 });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2); // u (avant) -> -z, épaisseur -> x
  return new THREE.Mesh(geo, mat);
}

// Contour sombre (coque inversée), commun avec l'Arène.
function inkMaterial(hex) {
  const m = new THREE.MeshBasicMaterial({ color: hex, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
      vec3 inkN = normalize( normalMatrix * normal );
      mvPosition.xyz += inkN * 0.0042 * clamp( -mvPosition.z, 1.5, 30.0 );
      gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'turbo-ink-1';
  return m;
}
// Version « contour » d'une forme : sommets fusionnés, normales lissées (le contour reste fermé aux arêtes vives).
function hullOf(geo) {
  const c = new THREE.BufferGeometry();
  c.setAttribute('position', geo.attributes.position.clone());
  if (geo.index) c.setIndex(geo.index.clone());
  const h = mergeVertices(c, 1e-3);
  h.computeVertexNormals();
  c.dispose();
  return h;
}

const CAR_MATS = {};
function carMats() {
  if (CAR_MATS.dark) return CAR_MATS;
  const flat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0, ...o });
  Object.assign(CAR_MATS, {
    dark: flat(0x2a2c35, { roughness: 0.6 }),
    metal: flat(0xd5dbe4, { roughness: 0.22, metalness: 0.7 }),
    tire: flat(0x24252b, { roughness: 0.85 }),
    tread: flat(0x3a3c45, { roughness: 0.9 }),
    white: flat(0xf3f1ea),
    face: new THREE.MeshBasicMaterial({ color: 0x15171c }),
    glass: flat(0x1fd0ff, { roughness: 0.15, emissive: 0x0b5d78, emissiveIntensity: 0.6 }),
    head: new THREE.MeshStandardMaterial({ color: 0xfff3c4, emissive: 0xffe08a, emissiveIntensity: 1.2, flatShading: true }),
    tail: new THREE.MeshStandardMaterial({ color: 0xff3a3a, emissive: 0xff1a1a, emissiveIntensity: 1.1, flatShading: true }),
    ink: inkMaterial(0x15161c),
    flame: new THREE.MeshBasicMaterial({ color: 0x6fd4ff, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }),
    flame2: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
  });
  return CAR_MATS;
}
const SPARK_COLORS = [0, 0xfff1b0, 0x4ade80, 0xffd23f, 0xff3b2f]; // dérapage, puis paliers vert, jaune, rouge
const OLIVE = 0x4f5a3a, TAN = 0xb39468;

// Kart tout rond (environ 2,9 m × 2 m) : grosses roues, coque brillante, siège baquet, deux gros pots, et un pilote
// trapu à grosse tête, bien visible de dos. L'avant pointe vers -z.
// color : couleur du joueur (kart et veste) · number : numéro de départ
// opts.name : pseudo · opts.look : apparence choisie dans l'écran Personnage (la même que dans l'Arène).
export function buildCar(color, number = '', opts = {}) {
  const M = carMats();
  const base = new THREE.Color(color);
  const paint = new THREE.MeshStandardMaterial({ color: base, roughness: 0.24, metalness: 0.08 });
  const paintDark = new THREE.MeshStandardMaterial({ color: base.clone().multiplyScalar(0.55), roughness: 0.45 });
  // le personnage de l'Arène : mêmes couleurs (skins.js), mêmes cheveux, coiffes et motifs (attire.js)
  const st = lookStyle(opts.look, opts.name ?? String(number));
  const skin = new THREE.MeshStandardMaterial({ color: st.skin, roughness: st.skinMetal ? 0.3 : 0.75, metalness: st.skinMetal * 0.4 });
  const hairMat = new THREE.MeshStandardMaterial({ color: st.hair, roughness: 0.85 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: st.eyes });
  const gloveMat = st.glove === 'skin' ? M.white : st.glove === 'team' ? paintDark
    : new THREE.MeshStandardMaterial({ color: st.glove, roughness: st.gloveMetal ? 0.3 : 0.8, metalness: st.gloveMetal * 0.4 });
  const olive = new THREE.MeshStandardMaterial({ color: OLIVE, roughness: 0.8 });
  const tan = new THREE.MeshStandardMaterial({ color: TAN, roughness: 0.85 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc23d, roughness: 0.3, metalness: 0.35, emissive: 0x6a4300, emissiveIntensity: 0.35 });
  const owned = [paint, paintDark, skin, hairMat, eyeMat, olive, tan, gold];
  if (gloveMat !== M.white && gloveMat !== paintDark) owned.push(gloveMat);
  const root = new THREE.Group(); // position au sol
  const body = new THREE.Group(); // caisse (roulis / tangage)
  root.add(body);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 3.1), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.6 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  root.add(shadow);
  const noInk = new Set([shadow]);
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  const rb = (w, h, d, r = 0.05, seg = 2) => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
  const deco = (m) => { noInk.add(m); return m; }; // petites pièces plates : pas de contour

  // ---------- caisse ----------
  const egg = (x, y, z) => { const k = Math.max(x, y, z); return new THREE.SphereGeometry(1, k > 0.3 ? 26 : 14, k > 0.3 ? 14 : 9).scale(x, y, z); };
  const tube = (pts, rad, seg = 16) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q))), seg, rad, 9);
  add(rb(1.16, 0.12, 1.9, 0.05), M.dark, 0, 0.2, 0.1); // plancher
  add(egg(0.52, 0.27, 0.86), paint, 0, 0.36, -0.68); // museau
  add(rb(1.02, 0.36, 1.35, 0.17, 3), paint, 0, 0.37, 0.32);
  add(egg(0.4, 0.12, 0.52), M.dark, 0, 0.53, 0.12); // ouverture du cockpit
  deco(add(egg(0.13, 0.272, 0.865), M.white, 0, 0.363, -0.68)); // bande blanche du museau
  for (const sx of [-1, 1]) {
    add(new THREE.CapsuleGeometry(0.2, 0.66, 5, 16).rotateX(Math.PI / 2), paint, sx * 0.68, 0.36, 0.02); // ponton
    deco(add(new THREE.CapsuleGeometry(0.05, 0.72, 4, 10).rotateX(Math.PI / 2), M.white, sx * 0.86, 0.26, 0.02));
    deco(add(egg(0.11, 0.11, 0.075), M.head, sx * 0.27, 0.47, -1.17)).rotation.x = -0.5; // phares ronds
    deco(add(egg(0.08, 0.08, 0.04), M.tail, sx * 0.43, 0.42, 1.0));
  }
  // pare-chocs en tube
  add(tube([[-0.5, 0.26, -1.0], [-0.46, 0.24, -1.4], [0, 0.23, -1.56], [0.46, 0.24, -1.4], [0.5, 0.26, -1.0]], 0.075), M.white, 0, 0, 0);
  add(tube([[-0.5, 0.26, 0.95], [-0.44, 0.24, 1.26], [0, 0.23, 1.36], [0.44, 0.24, 1.26], [0.5, 0.26, 0.95]], 0.065), M.metal, 0, 0, 0);
  // siège baquet : coque à la couleur du joueur, dossier sombre
  add(rb(0.78, 0.6, 0.17, 0.085, 3), paint, 0, 0.76, 0.68).rotation.x = 0.16;
  add(rb(0.62, 0.48, 0.1, 0.05, 2), M.dark, 0, 0.77, 0.59).rotation.x = 0.16;
  // moteur sous le siège, deux gros pots relevés
  add(rb(0.56, 0.3, 0.4, 0.09, 3), M.metal, 0, 0.44, 1.05);
  add(new THREE.CapsuleGeometry(0.1, 0.3, 6, 14).rotateZ(Math.PI / 2), M.dark, 0, 0.6, 1.02);
  const exhausts = [];
  for (const sx of [-1, 1]) {
    add(tube([[sx * 0.2, 0.44, 0.95], [sx * 0.34, 0.45, 1.12], [sx * 0.4, 0.55, 1.26], [sx * 0.42, 0.66, 1.42]], 0.075, 8), M.metal, 0, 0, 0);
    const bell = add(new THREE.CylinderGeometry(0.135, 0.08, 0.18, 20), M.metal, sx * 0.425, 0.7, 1.47); bell.rotation.x = 0.97;
    const hole = deco(add(new THREE.CylinderGeometry(0.105, 0.105, 0.01, 20), M.face, sx * 0.425, 0.752, 1.548)); hole.rotation.x = 0.97;
    exhausts.push([sx * 0.425, 0.75, 1.54]);
  }
  // flammes du boost
  const flameGeo = new THREE.ConeGeometry(0.12, 0.75, 8);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.375);
  const flames = exhausts.map(([x, y, z]) => {
    const f = add(flameGeo, M.flame, x, y, z);
    const inner = new THREE.Mesh(flameGeo, M.flame2);
    inner.scale.set(0.5, 0.5, 0.6);
    f.add(inner);
    f.rotation.x = -0.35;
    f.visible = false;
    noInk.add(f); noInk.add(inner);
    return f;
  });
  // volant
  const col = new THREE.Group();
  col.position.set(0, 0.7, -0.22);
  col.rotation.x = -1.05;
  body.add(col);
  col.add(new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 7, 18), M.dark));
  col.add(new THREE.Mesh(rb(0.24, 0.04, 0.04, 0.01), M.dark));

  // ---------- numéro (dos du siège, ronds sur les côtés) ----------
  if (number !== '') {
    const [c, g] = canvas(128);
    g.fillStyle = '#f3f1ea'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
    g.lineWidth = 8; g.strokeStyle = '#15161c'; g.stroke();
    g.fillStyle = '#15161c'; g.font = '700 78px Archivo, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(number), 64, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const nm = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6 });
    owned.push(t, nm);
    const disc = new THREE.CircleGeometry(0.17, 28);
    for (const sx of [-1, 1]) {
      const d = deco(add(disc, nm, sx * 0.884, 0.4, 0.02));
      d.rotation.set(0, sx * Math.PI / 2, 0);
    }
    const back = deco(add(new THREE.CircleGeometry(0.21, 32), nm, 0, 0.8, 0.782)); // dos du siège, vu par la caméra de poursuite
    back.rotation.x = 0.16;
  }

  // ---------- pilote : le personnage de l'Arène, assis ----------
  const driver = new THREE.Group();
  driver.position.set(0, 0.5, 0.3);
  body.add(driver);
  const put = (parent, geo, mat, x, y, z) => add(geo, mat, x, y, z, parent);
  const cloth = paint.clone(), clothDark = paintDark.clone(); // la veste est lisse, la caisse à facettes
  for (const m of [cloth, clothDark]) { m.flatShading = false; owned.push(m); }
  const attire = { team: cloth, teamDark: clothDark, white: M.white, dark: M.dark, olive, tan, gold, glass: M.glass, hair: hairMat };
  // veste à la couleur du joueur, col sombre, motif choisi dans l'écran Personnage
  const torso = new THREE.Group();
  torso.position.set(0, 0.02, 0);
  torso.rotation.x = -0.12;
  driver.add(torso);
  torso.scale.set(1.3, 0.68, 1.45);
  put(torso, torsoGeometry(), cloth, 0, 0, 0);
  put(torso, torsoGeometry(0.88, 1, 0.012), clothDark, 0, 0, 0); // col
  const motif = new THREE.Group();
  torso.add(motif);
  buildMotif(motif, st.motif, attire, (...a) => deco(put(...a)));
  // bras vers le volant (manche, poignet sombre, gant), articulés à l'épaule (bras levés à l'arrivée)
  const shoulders = [-1, 1].map((sx) => {
    const a = new THREE.Vector3(sx * 0.32, 0.36, -0.02), d = new THREE.Vector3(sx * 0.17, 0.25, -0.5).sub(a);
    const sh = new THREE.Group();
    sh.position.copy(a);
    sh.rotation.order = 'ZXY';
    sh.userData.sx = sx;
    driver.add(sh);
    const arm = add(new THREE.CapsuleGeometry(0.09, d.length() - 0.1, 6, 16), cloth, 0, 0, 0, sh);
    arm.position.copy(d).multiplyScalar(0.5);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize());
    add(new THREE.SphereGeometry(0.12, 14, 10), gloveMat, d.x, d.y, d.z, sh);
    return sh;
  });
  // jambes repliées de chaque côté du volant
  const pants = new THREE.MeshStandardMaterial({ color: st.pants, roughness: 0.8 });
  owned.push(pants);
  for (const sx of [-1, 1]) add(tube([[sx * 0.13, 0.06, -0.02], [sx * 0.23, 0.17, -0.3], [sx * 0.2, 0.0, -0.55]], 0.095, 7), pants, 0, 0, 0, driver);
  // tête : mêmes couleurs, cheveux et coiffe que dans l'Arène, mais plus grosse et avec un vrai visage.
  // Sans coiffe choisie (« selon la classe »), le pilote porte un casque de course à sa couleur, lunettes sur le front.
  const head = new THREE.Group();
  head.position.set(0, 0.45, 0);
  driver.add(head);
  const headA = new THREE.Group();
  headA.scale.setScalar(1.24);
  head.add(headA);
  put(headA, new THREE.SphereGeometry(0.26, 24, 16).scale(1.04, 1, 1), skin, 0, 0.27, 0);
  const hat = st.hat;
  if (hat !== 'pilot') {
    const face = (geo, mat, x, y, z) => deco(put(headA, geo, mat, x, y, z));
    for (const sx of [-1, 1]) {
      face(egg(0.064, 0.092, 0.024), M.white, sx * 0.092, 0.3, -0.236).rotation.y = sx * 0.38;
      face(egg(0.038, 0.062, 0.016), eyeMat, sx * 0.08, 0.292, -0.256).rotation.y = sx * 0.34;
      face(egg(0.011, 0.015, 0.008), M.white, sx * 0.082 + 0.012, 0.32, -0.27);
      if (hat !== 'auto') face(egg(0.052, 0.013, 0.014), hairMat, sx * 0.1, 0.402, -0.228).rotation.set(0.4, sx * 0.4, sx * 0.16); // sourcils
      put(headA, egg(0.05, 0.065, 0.035), skin, sx * 0.272, 0.26, 0.01); // oreilles
    }
    if (hat !== 'mask') {
      put(headA, egg(0.052, 0.046, 0.05), skin, 0, 0.235, -0.275); // nez
      face(new THREE.TorusGeometry(0.095, 0.014, 5, 14, Math.PI * 0.74).rotateZ(Math.PI * 1.13), M.face, 0, 0.205, -0.243).rotation.x = -0.32; // sourire
    }
  }
  if (hat === 'auto') {
    const helm = new THREE.Group(); helm.position.set(0, 0.275, 0.008); helm.rotation.x = 0.36; headA.add(helm);
    put(helm, new THREE.SphereGeometry(0.302, 26, 10, 0, Math.PI * 2, 0, 1.62), cloth, 0, 0, 0);
    deco(put(helm, new THREE.TorusGeometry(0.3, 0.02, 6, 28).rotateX(Math.PI / 2), M.white, 0, -0.012, 0)); // liseré
    for (const dx of [-0.055, 0.055]) deco(put(helm, new THREE.TorusGeometry(0.301, 0.016, 5, 20, Math.PI * 1.04).rotateY(Math.PI / 2), M.white, dx, 0, 0)); // deux bandes
    deco(put(helm, new THREE.TorusGeometry(0.285, 0.022, 6, 26).rotateX(Math.PI / 2), M.dark, 0, 0.115, 0)); // sangle
    for (const sx of [-1, 1]) {
      put(helm, egg(0.088, 0.068, 0.04), M.dark, sx * 0.092, 0.125, -0.27).rotation.set(0.35, sx * 0.32, 0);
      deco(put(helm, egg(0.066, 0.048, 0.03), M.glass, sx * 0.092, 0.13, -0.295)).rotation.set(0.35, sx * 0.32, 0);
    }
  } else {
    buildHair(headA, hat, attire, put);
    buildHat(headA, hat, attire, put);
  }
  add(new THREE.TorusGeometry(0.17, 0.06, 8, 20).rotateX(Math.PI / 2), M.white, 0, 0.45, 0.02, driver); // foulard

  // ---------- roues : petites devant, larges derrière ----------
  const wheels = [];
  for (const [x, z, front] of [[-0.76, -0.84, true], [0.76, -0.84, true], [-0.82, 0.8, false], [0.82, 0.8, false]]) {
    const r = front ? 0.31 : 0.38, w = front ? 0.32 : 0.46, h = w / 2;
    // pneu ballon : profil arrondi, tourné autour de l'essieu
    const prof = [[0.5, -0.8], [0.72, -1], [0.88, -0.96], [0.97, -0.74], [1, -0.4], [1, 0.4], [0.97, 0.74], [0.88, 0.96], [0.72, 1], [0.5, 0.8]].map(([a, b]) => new THREE.Vector2(a * r, b * h));
    const steer = new THREE.Group();
    steer.position.set(x, r, z);
    const spin = new THREE.Group();
    steer.add(spin);
    spin.add(new THREE.Mesh(new THREE.LatheGeometry(prof, 24).rotateZ(Math.PI / 2), M.tire));
    // jante à la couleur du joueur, étoile blanche à cinq branches, moyeu
    const on = (geo, mat) => { const m = new THREE.Mesh(geo, mat); noInk.add(m); spin.add(m); };
    on(new THREE.CylinderGeometry(r * 0.6, r * 0.6, w * 0.86, 20).rotateZ(Math.PI / 2), paint);
    on(mergeGeos([0, 1, 2, 3, 4].map((k) => new THREE.BoxGeometry(w * 0.94, r * 0.5, r * 0.15).translate(0, r * 0.27, 0).rotateX(k * Math.PI * 0.4))), M.white);
    on(new THREE.CylinderGeometry(r * 0.2, r * 0.2, w * 1.04, 12).rotateZ(Math.PI / 2), M.dark);
    // crampons sur la bande de roulement (on voit la roue tourner)
    on(mergeGeos([...Array(9).keys()].map((k) => new THREE.BoxGeometry(w * 0.72, 0.024, r * 0.24).translate(0, r, 0).rotateX(k * Math.PI * 2 / 9))), M.tread);
    root.add(steer);
    wheels.push({ steer, spin, front, r });
  }

  // ---------- étincelles de dérapage sous les roues arrière ----------
  const sparkMat = new THREE.SpriteMaterial({ map: sparkTexture(), color: 0xffffff, transparent: true, depthWrite: false });
  owned.push(sparkMat);
  const sparks = [];
  for (const sx of [-0.8, 0.8]) for (let k = 0; k < 3; k++) {
    const sp = new THREE.Sprite(sparkMat);
    sp.position.set(sx, 0.12, 1.05 + k * 0.12);
    sp.visible = false;
    root.add(sp);
    sparks.push(sp);
  }

  // ---------- contours (coque inversée), ombres portées ----------
  const inked = [];
  root.traverse((o) => { if (o.isMesh && !noInk.has(o)) inked.push(o); });
  for (const o of inked) {
    o.castShadow = true;
    const h = new THREE.Mesh(hullOf(o.geometry), M.ink);
    o.add(h);
  }
  // bulle du bouclier
  const shieldMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x2bd46a, emissiveIntensity: 0.6, transparent: true, opacity: 0.28, depthWrite: false });
  owned.push(shieldMat);
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1.8, 24, 16), shieldMat);
  shield.position.y = 0.75;
  shield.visible = false;
  root.add(shield);

  let roll = 0, pitch = 0, t = 0, cheer = 0;
  return {
    root,
    // vitesse (m/s), braquage (-1..1), glisse latérale, accélération, effets { drift: 0..4 (palier + 1), boost }
    animate(speed, steer, slip, accel, dt, fx = null) {
      t += dt;
      for (const w of wheels) {
        w.spin.rotation.x -= (speed / w.r) * dt;
        if (w.front) w.steer.rotation.y += (-steer * 0.5 - w.steer.rotation.y) * Math.min(1, dt * 10);
      }
      col.rotation.z = steer * 0.9;
      head.rotation.y = -steer * 0.3;
      head.rotation.z = steer * 0.06;
      // arrivée : les deux bras en l'air qui s'agitent, la tête qui hoche (monte en 0,4 s)
      cheer += ((fx?.cheer ? 1 : 0) - cheer) * Math.min(1, dt * 6);
      for (const sh of shoulders) {
        sh.rotation.x = cheer * (2 + Math.sin(t * 9 + sh.userData.sx) * 0.3);
        sh.rotation.z = -sh.userData.sx * cheer * (0.35 + Math.sin(t * 9 + sh.userData.sx) * 0.15);
      }
      head.rotation.x = cheer * Math.sin(t * 9) * 0.12;
      driver.rotation.z = -roll * 1.5; // le pilote se penche dans les virages
      roll += (-slip * 0.012 - roll) * Math.min(1, dt * 6);
      pitch += (accel * 0.004 - pitch) * Math.min(1, dt * 5);
      body.rotation.z = Math.max(-0.07, Math.min(0.07, roll));
      body.rotation.x = Math.max(-0.05, Math.min(0.05, pitch));
      body.position.y = Math.abs(speed) > 3 ? Math.sin(t * 38) * 0.008 : 0; // vibration du moteur
      shield.visible = !!fx?.shield;
      if (shield.visible) shield.scale.setScalar(1 + Math.sin(t * 6) * 0.04);
      const boost = !!fx?.boost;
      for (const f of flames) {
        f.visible = boost;
        if (boost) f.scale.set(1, 1, 0.8 + Math.random() * 0.6);
      }
      const lvl = fx?.drift || 0;
      sparks.forEach((sp, i) => {
        sp.visible = lvl > 0 && Math.random() < 0.8;
        if (!sp.visible) return;
        const s = 0.2 + Math.random() * (0.2 + 0.12 * lvl); // halo brillant sous la roue (la gerbe est dans course/fx.js)
        sp.scale.set(s, s, 1);
        sp.position.y = 0.08 + Math.random() * 0.15;
        sp.position.z = 1.0 + (i % 3) * 0.12 + Math.random() * 0.1;
      });
      if (lvl) sparkMat.color.setHex(SPARK_COLORS[lvl]);
    },
    dispose() {
      root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o === shadow) o.material.dispose(); } });
      for (const d of owned) d.dispose();
    },
  };
}

let SPARK = null;
function sparkTexture() {
  if (SPARK) return SPARK;
  const [c, g] = canvas(64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  SPARK = new THREE.CanvasTexture(c);
  return SPARK;
}

let BLOB = null;
function blobTexture() {
  if (BLOB) return BLOB;
  const [c, g] = canvas(64, 128);
  // ellipse douce qui s'efface complètement avant les bords
  g.setTransform(1, 0, 0, 2, 0, 0);
  const grd = g.createRadialGradient(32, 32, 3, 32, 32, 30);
  grd.addColorStop(0, 'rgba(0,0,0,0.7)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  BLOB = new THREE.CanvasTexture(c);
  return BLOB;
}

// ---------- obstacles : caisses en bois et Bougons (voir course/hazards.js) ----------
let CRATE_TEX = null;
function crateTexture() {
  if (CRATE_TEX) return CRATE_TEX;
  const [c, g] = canvas(128);
  g.fillStyle = '#b8783a'; g.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 21) { g.fillStyle = y % 42 ? '#a86a30' : '#c4843f'; g.fillRect(0, y, 128, 19); g.fillStyle = '#6e4218'; g.fillRect(0, y + 19, 128, 2); }
  g.strokeStyle = '#7a4a1c'; g.lineWidth = 14; g.strokeRect(7, 7, 114, 114);
  g.beginPath(); g.moveTo(12, 12); g.lineTo(116, 116); g.stroke();
  g.fillStyle = '#3a2a1a';
  for (const [x, y] of [[12, 12], [116, 12], [12, 116], [116, 116]]) { g.beginPath(); g.arc(x, y, 3.5, 0, 7); g.fill(); }
  CRATE_TEX = tex(c);
  return CRATE_TEX;
}

// Bougon : boule ronchonne à piquants, grands yeux, sourcils froncés, petits pieds (création du jeu).
function buildCritter(mats) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  add(mats.ball, mats.fur, 0, 0.62, 0).scale.set(1, 0.9, 1);
  add(mats.belly, mats.skin, 0, 0.52, 0.3).scale.set(1, 0.9, 0.55);
  // piquants sur le dos et le dessus
  for (let k = 0; k < 11; k++) {
    const a = -1.2 + (k % 6) * 0.48, el = k < 6 ? 0.55 : 1.05;
    const dir = new THREE.Vector3(Math.sin(a) * Math.cos(el), Math.sin(el), -Math.cos(a) * Math.cos(el)).normalize();
    const sp = add(mats.spike, mats.spikeM, dir.x * 0.5, 0.62 + dir.y * 0.45, dir.z * 0.5);
    sp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  }
  for (const s of [-1, 1]) {
    add(mats.eye, mats.white, s * 0.17, 0.78, 0.44);
    add(mats.pupil, mats.black, s * 0.15, 0.78, 0.57);
    const brow = add(mats.brow, mats.black, s * 0.17, 0.98, 0.45);
    brow.rotation.z = s * 0.45; // sourcils froncés
  }
  add(mats.mouth, mats.black, 0, 0.5, 0.6);
  const feet = [-1, 1].map((s) => add(mats.foot, mats.feet, s * 0.22, 0.1, 0.12, root));
  return { root, body, feet };
}

export function buildHazards(scene, hz) {
  const owned = [];
  const keep = (x) => { owned.push(x); return x; };
  const crateMat = keep(new THREE.MeshStandardMaterial({ map: crateTexture(), roughness: 0.85 }));
  const crateGeo = keep(new RoundedBoxGeometry(1.4, 1.4, 1.4, 2, 0.06));
  const crates = hz.crates.map((c) => {
    const m = new THREE.Mesh(crateGeo, crateMat);
    m.position.set(c.x * S, c.h + 0.7, c.y * S);
    m.rotation.y = c.rot * Math.PI;
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  });
  const mats = {
    ball: keep(new THREE.IcosahedronGeometry(0.55, 2)), belly: keep(new THREE.SphereGeometry(0.36, 16, 12)),
    spike: keep(new THREE.ConeGeometry(0.1, 0.32, 6).translate(0, 0.16, 0)), eye: keep(new THREE.SphereGeometry(0.15, 14, 10)),
    pupil: keep(new THREE.SphereGeometry(0.065, 10, 8)), brow: keep(new RoundedBoxGeometry(0.24, 0.06, 0.06, 1, 0.02)),
    mouth: keep(new RoundedBoxGeometry(0.2, 0.04, 0.04, 1, 0.015)), foot: keep(new RoundedBoxGeometry(0.24, 0.16, 0.34, 2, 0.06)),
    fur: keep(new THREE.MeshStandardMaterial({ color: 0x5b3fa8, roughness: 0.7 })),
    skin: keep(new THREE.MeshStandardMaterial({ color: 0xf0c9ff, roughness: 0.8 })),
    spikeM: keep(new THREE.MeshStandardMaterial({ color: 0xffd23f, roughness: 0.5 })),
    white: keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 })),
    black: keep(new THREE.MeshStandardMaterial({ color: 0x14141c, roughness: 0.4 })),
    feet: keep(new THREE.MeshStandardMaterial({ color: 0xff8a1f, roughness: 0.6 })),
  };
  const critters = hz.critters.map((_, k) => { const c = buildCritter(mats); c.root.userData.critter = k; scene.add(c.root); return c; });
  // Caisse qui explose : planches (même bois que la caisse) et copeaux projetés, qui rebondissent puis s'effacent.
  const PL = 14, CH = 10, MAXB = 4; // planches et copeaux par caisse, caisses qui volent en éclats en même temps
  const plankGeo = keep(new RoundedBoxGeometry(0.85, 0.12, 0.3, 1, 0.03));
  const chipGeo = keep(new THREE.BoxGeometry(0.18, 0.12, 0.16));
  const chipMat = keep(new THREE.MeshStandardMaterial({ color: 0x8a5524, roughness: 0.9 }));
  const planks = new THREE.InstancedMesh(plankGeo, crateMat, PL * MAXB);
  const chips = new THREE.InstancedMesh(chipGeo, chipMat, CH * MAXB);
  const bits = [];
  for (const [mesh, per] of [[planks, PL], [chips, CH]]) {
    mesh.frustumCulled = false; mesh.castShadow = true;
    for (let i = 0; i < per * MAXB; i++) bits.push({ mesh, i, life: 9, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Euler(), w: new THREE.Vector3(), g: 0 });
    scene.add(mesh);
  }
  let nextBurst = 0;
  const pop = new Map(); // caisse qui revient : petit « pop » d'apparition
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(), zero = new THREE.Vector3(0, 0, 0);
  const hideAll = () => { for (const b of bits) { mtx.compose(b.p, q.identity(), zero); b.mesh.setMatrixAt(b.i, mtx); } planks.instanceMatrix.needsUpdate = chips.instanceMatrix.needsUpdate = true; };
  hideAll();
  return {
    showCrate(k, v) {
      if (!crates[k]) return;
      crates[k].visible = v;
      if (v) { pop.set(k, 0); crates[k].scale.setScalar(0.01); }
    },
    // la caisse k vole en éclats ; (vx, vz) : vitesse du kart (m/s), les morceaux partent un peu dans son sens
    breakCrate(k, vx = 0, vz = 0) {
      const c = crates[k];
      if (!c) return;
      c.visible = false;
      const slot = nextBurst++ % MAXB;
      const sel = bits.filter((b) => (b.mesh === planks ? Math.floor(b.i / PL) : Math.floor(b.i / CH)) === slot);
      const sp = Math.min(30, Math.hypot(vx, vz)), dx = sp > 0.1 ? vx / Math.hypot(vx, vz) : 0, dz = sp > 0.1 ? vz / Math.hypot(vx, vz) : 0;
      for (const b of sel) {
        const big = b.mesh === planks;
        b.life = 0; b.g = c.position.y - 0.7;
        b.p.set(c.position.x + (Math.random() - 0.5) * 1.1, c.position.y + (Math.random() - 0.3) * 1.0, c.position.z + (Math.random() - 0.5) * 1.1);
        const a = Math.random() * Math.PI * 2, out = (big ? 3 : 4.5) + Math.random() * 4;
        b.v.set(Math.cos(a) * out + dx * sp * (0.35 + Math.random() * 0.3), (big ? 4 : 5) + Math.random() * 5, Math.sin(a) * out + dz * sp * (0.35 + Math.random() * 0.3));
        b.r.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
        b.w.set((Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18, (Math.random() - 0.5) * 18);
      }
    },
    update(dt) {
      for (const [k, t] of pop) {
        const nt = t + dt / 0.25;
        if (nt >= 1) { crates[k].scale.setScalar(1); pop.delete(k); continue; }
        pop.set(k, nt);
        crates[k].scale.setScalar(Math.max(0.01, 1 + Math.sin(nt * Math.PI) * 0.18 - (1 - nt) * (1 - nt)));
      }
      let dirty = false;
      for (const b of bits) {
        if (b.life > 1.8) continue;
        dirty = true;
        b.life += dt;
        b.v.y -= 16 * dt;
        b.p.addScaledVector(b.v, dt);
        b.r.x += b.w.x * dt; b.r.y += b.w.y * dt; b.r.z += b.w.z * dt;
        if (b.p.y < b.g + 0.06) { // rebond sur la route
          b.p.y = b.g + 0.06;
          if (b.v.y < 0) b.v.y *= -0.3;
          b.v.x *= 0.55; b.v.z *= 0.55; b.w.multiplyScalar(0.5);
        }
        const s = b.life > 1.8 ? 0 : b.life > 1.3 ? (1.8 - b.life) / 0.5 : 1;
        mtx.compose(b.p, q.setFromEuler(b.r), one.setScalar(s));
        b.mesh.setMatrixAt(b.i, mtx);
      }
      if (dirty) planks.instanceMatrix.needsUpdate = chips.instanceMatrix.needsUpdate = true;
    },
    // squash : 0 = normal, 1 = aplati (écrasé par un kart en méga turbo)
    setCritter(k, x, y, z, a, walk, squash = 0) {
      const c = critters[k];
      if (!c) return;
      c.root.position.set(x, y, z);
      c.root.rotation.y = Math.PI / 2 - a;
      const step = Math.sin(walk * 9);
      c.body.position.y = Math.abs(step) * 0.08;
      c.body.rotation.z = step * 0.08;
      c.feet[0].position.z = 0.12 + step * 0.16; c.feet[1].position.z = 0.12 - step * 0.16;
      c.root.scale.set(1 + squash * 0.4, 1 - squash * 0.8, 1 + squash * 0.4);
    },
    dispose() {
      for (const m of crates) scene.remove(m);
      for (const c of critters) scene.remove(c.root);
      scene.remove(planks); scene.remove(chips); planks.dispose(); chips.dispose();
      for (const d of owned) d.dispose();
    },
  };
}

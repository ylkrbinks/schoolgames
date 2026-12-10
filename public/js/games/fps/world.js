// Arène : construction du décor 3D. Style « jouet » : textures en gros pixels dessinées par le code,
// couleurs vives, grand soleil. Les blocs de collision de la carte (boîtes et pentes) sont habillés ici,
// et chaque carte a son décor lointain (ville, désert, océan) qu'on ne peut pas atteindre.
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry, mergeGeometries } from '../../../vendor/three-addons.js';
import { buildStation } from './maps/station.view.js';
import { nuance } from './nuance.js';

// ---------- textures en pixels ----------
let seed = 12345;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}
const hex = (n) => `#${n.toString(16).padStart(6, '0')}`;
// Couleur éclaircie (k > 0) ou assombrie (k < 0)
function tint(c, k) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  const f = (v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k))));
  return (f(r) << 16) | (f(g) << 8) | f(b);
}
function pixTex(px, meters, draw) {
  const [c0, g0] = canvas(px);
  draw(g0, px);
  // Agrandi x2 sans lissage (les traits restent nets), puis filtré en douceur : fini les gros pixels.
  const [c, g] = canvas(px * 2);
  g.imageSmoothingEnabled = false;
  g.drawImage(c0, 0, 0, px * 2, px * 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.userData.meters = meters;
  return t;
}
// Fond uni avec un léger grain pixel par pixel
function grain(g, px, base, amt = 0.05) {
  for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) {
    g.fillStyle = hex(tint(base, (rnd() - 0.5) * 2 * amt));
    g.fillRect(x, y, 1, 1);
  }
}
const rect = (g, c, x, y, w, h) => { g.fillStyle = hex(c); g.fillRect(x, y, w, h); };

function makeTextures() {
  seed = 12345;
  const T = {};
  // Béton clair du skatepark : dalles de 2 m
  T.park = pixTex(64, 4, (g, s) => {
    grain(g, s, 0xd3d7db, 0.035);
    rect(g, 0xaeb4ba, 0, 0, s, 1); rect(g, 0xaeb4ba, 0, 0, 1, s);
    rect(g, 0xaeb4ba, 0, 32, s, 1); rect(g, 0xaeb4ba, 32, 0, 1, s);
  });
  // Mur peint : soubassement turquoise, formes colorées, liseré rouge en haut
  T.mural = pixTex(96, 6, (g, s) => {
    grain(g, s, 0xf6f1e6, 0.03);
    const cols = [0xff5a5f, 0x3fa7ff, 0xffd23f, 0x4cd38a, 0xb57bff, 0xff9f43];
    for (let i = 0; i < 9; i++) {
      const c = cols[i % cols.length], x = Math.floor(rnd() * s), y = 26 + Math.floor(rnd() * 46), r = 4 + Math.floor(rnd() * 7);
      const kind = i % 3;
      for (let yy = -r; yy <= r; yy++) for (let xx = -r; xx <= r; xx++) {
        const inside = kind === 0 ? xx * xx + yy * yy <= r * r : kind === 1 ? Math.abs(xx) + Math.abs(yy) <= r : Math.abs(yy) <= 1 || Math.abs(xx) <= 1;
        if (inside) rect(g, c, (x + xx + s) % s, y + yy, 1, 1);
      }
    }
    for (let x = 0; x < s; x++) rect(g, tint(0x2ec4b6, (rnd() - 0.5) * 0.08), x, 80, 1, 16);
    rect(g, 0x1f9e93, 0, 79, s, 1);
    rect(g, 0xff5a5f, 0, 16, s, 4);
  });
  // Peintures des modules (panneaux de 2 m)
  const paint = (c) => pixTex(32, 2, (g, s) => {
    grain(g, s, c, 0.04);
    rect(g, tint(c, -0.25), 0, 0, s, 1); rect(g, tint(c, -0.25), 0, 0, 1, s);
    rect(g, tint(c, 0.25), 0, 1, s, 1);
  });
  T.paintR = paint(0xff5a5f); T.paintB = paint(0x3fa7ff); T.paintY = paint(0xffcf3a); T.paintG = paint(0x45cf86);
  // Planches (horizontales), 2 m
  const planks = (c, vertical = false) => pixTex(32, 2, (g, s) => {
    for (let r = 0; r < s / 4; r++) {
      const base = tint(c, (rnd() - 0.5) * 0.18);
      for (let i = 0; i < 4; i++) for (let x = 0; x < s; x++) {
        const col = i === 3 ? tint(c, -0.35) : tint(base, (rnd() - 0.5) * 0.06);
        if (vertical) rect(g, col, r * 4 + i, x, 1, 1); else rect(g, col, x, r * 4 + i, 1, 1);
      }
      const cut = Math.floor(rnd() * s);
      if (vertical) rect(g, tint(c, -0.35), r * 4, cut, 3, 1); else rect(g, tint(c, -0.35), cut, r * 4, 1, 3);
    }
  });
  T.deck = planks(0xd08f55); T.plank = planks(0xb47a43); T.hut = planks(0xa86f3c, true);
  T.ledge = pixTex(32, 2, (g, s) => { grain(g, s, 0xbcc2c8, 0.05); rect(g, 0x9aa1a8, 0, 0, s, 1); });
  // Caisse (texture entière sur chaque face)
  T.crate = pixTex(32, 1, (g, s) => {
    grain(g, s, 0xc98e4e, 0.06);
    for (let y = 0; y < s; y += 6) rect(g, 0xa8733d, 0, y, s, 1);
    for (let i = 0; i < s; i++) { rect(g, 0x8a5a2b, i, i, 2, 1); }
    rect(g, 0x7a4e25, 0, 0, s, 3); rect(g, 0x7a4e25, 0, s - 3, s, 3);
    rect(g, 0x7a4e25, 0, 0, 3, s); rect(g, 0x7a4e25, s - 3, 0, 3, s);
  });
  T.sand = pixTex(32, 2, (g, s) => {
    grain(g, s, 0xf1d49b, 0.04);
    for (let i = 0; i < 40; i++) rect(g, rnd() < 0.5 ? 0xe2c084 : 0xfae6bd, Math.floor(rnd() * s), Math.floor(rnd() * s), 1, 1);
  });
  T.grass = pixTex(32, 2, (g, s) => {
    grain(g, s, 0x7cc35b, 0.06);
    for (let i = 0; i < 50; i++) rect(g, rnd() < 0.5 ? 0x5fa845 : 0x9bd877, Math.floor(rnd() * s), Math.floor(rnd() * s), 1, 2);
  });
  // Carreaux de terre cuite (50 cm)
  T.tile = pixTex(32, 2, (g, s) => {
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
      const c = (tx + ty) % 2 ? 0xd9825b : 0xcc744f;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) rect(g, tint(c, (rnd() - 0.5) * 0.08), tx * 8 + x, ty * 8 + y, 1, 1);
      rect(g, 0xb0613f, tx * 8, ty * 8, 8, 1); rect(g, 0xb0613f, tx * 8, ty * 8, 1, 8);
    }
  });
  // Enduits (murs des maisons) : grain + quelques taches
  const stucco = (c) => pixTex(32, 2, (g, s) => {
    grain(g, s, c, 0.035);
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(rnd() * s), y = Math.floor(rnd() * s), col = tint(c, -0.06);
      rect(g, col, x, y, 3, 2); rect(g, col, x + 1, y + 2, 2, 1);
    }
  });
  T.stuccoA = stucco(0xefd3a4); T.stuccoB = stucco(0xe0936a); T.stuccoC = stucco(0xa8cfe3); T.roof = stucco(0xe2c493);
  // Mosaïque bleue (fontaine)
  T.fountain = pixTex(32, 1, (g, s) => {
    for (let ty = 0; ty < 4; ty++) for (let tx = 0; tx < 4; tx++) {
      rect(g, (tx + ty) % 2 ? 0x2f9fd0 : 0x48c1e0, tx * 8, ty * 8, 8, 8);
      rect(g, 0xf4f4f0, tx * 8, ty * 8, 8, 1); rect(g, 0xf4f4f0, tx * 8, ty * 8, 1, 8);
    }
  });
  // Pierres taillées (tour de guet)
  T.stone = pixTex(32, 2, (g, s) => {
    rect(g, 0xa99f8a, 0, 0, s, s);
    for (let r = 0; r < 4; r++) for (let k = -1; k < 3; k++) {
      const x = k * 16 + (r % 2) * 8;
      const c = tint(0xd3cab6, (rnd() - 0.5) * 0.12);
      for (let y = 1; y < 8; y++) for (let xx = 1; xx < 16; xx++) if (x + xx >= 0 && x + xx < s) rect(g, tint(c, (rnd() - 0.5) * 0.05), x + xx, r * 8 + y, 1, 1);
    }
  });
  // Roche (falaises autour de l'île) : gros blocs de nuances
  T.rock = pixTex(32, 3, (g, s) => {
    for (let y = 0; y < s; y += 4) for (let x = 0; x < s; x += 4) {
      const c = tint(0x8d857a, (rnd() - 0.5) * 0.22);
      for (let yy = 0; yy < 4; yy++) for (let xx = 0; xx < 4; xx++) rect(g, tint(c, (rnd() - 0.5) * 0.05), x + xx, y + yy, 1, 1);
    }
  });
  T.thatch = pixTex(32, 1, (g, s) => {
    for (let x = 0; x < s; x++) { const c = tint(0xd8b25a, (rnd() - 0.5) * 0.2); rect(g, c, x, 0, 1, s); }
    for (let y = 0; y < s; y += 8) rect(g, 0xb08a3e, 0, y, s, 1);
  });
  // Abris d'équipe : rayures diagonales
  const team = (c) => pixTex(32, 2, (g, s) => {
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) rect(g, ((x + y) >> 3) % 2 ? c : 0xffffff, x, y, 1, 1);
  });
  T.teamA = team(0xff4d5e); T.teamB = team(0x3f86ff);
  // Neige, glace, rondins, toit rouge, pierre moussue
  T.snow = pixTex(32, 2, (g, s) => {
    grain(g, s, 0xf4f8fc, 0.025);
    for (let i = 0; i < 40; i++) rect(g, rnd() < 0.5 ? 0xdde8f3 : 0xffffff, Math.floor(rnd() * s), Math.floor(rnd() * s), 2, 1);
  });
  T.ice = pixTex(32, 2, (g, s) => {
    grain(g, s, 0xa9e3f5, 0.04);
    for (let i = 0; i < 7; i++) { const x = Math.floor(rnd() * s), y = Math.floor(rnd() * s); for (let k = 0; k < 9; k++) rect(g, 0xe8faff, (x + k) % s, (y + (k >> 1)) % s, 1, 1); }
  });
  T.log = pixTex(32, 2, (g, s) => {
    for (let r = 0; r < s / 8; r++) for (let i = 0; i < 8; i++) {
      const c = tint(0x9a6436, (i === 0 || i === 7 ? -0.3 : i === 3 ? 0.12 : 0) + (rnd() - 0.5) * 0.05);
      for (let x = 0; x < s; x++) rect(g, tint(c, (rnd() - 0.5) * 0.05), x, r * 8 + i, 1, 1);
    }
  });
  T.roofRed = pixTex(32, 2, (g, s) => { grain(g, s, 0xc9453b, 0.05); for (let y = 0; y < s; y += 4) rect(g, 0xa3352d, 0, y, s, 1); });
  T.mossy = pixTex(32, 2, (g, s) => {
    rect(g, 0x8d8a72, 0, 0, s, s);
    for (let r = 0; r < 4; r++) for (let k = -1; k < 3; k++) {
      const x = k * 16 + (r % 2) * 8, c = tint(0xb9b393, (rnd() - 0.5) * 0.14);
      for (let y = 1; y < 8; y++) for (let xx = 1; xx < 16; xx++) if (x + xx >= 0 && x + xx < s) rect(g, tint(c, (rnd() - 0.5) * 0.06), x + xx, r * 8 + y, 1, 1);
    }
    for (let i = 0; i < 60; i++) { const x = Math.floor(rnd() * s), y = Math.floor(rnd() * s); rect(g, rnd() < 0.5 ? 0x5f9a3c : 0x76b04a, x, y, 1 + Math.floor(rnd() * 2), 1); }
  });
  // Briques des immeubles de la Ville
  T.brick = pixTex(32, 2, (g, s) => {
    grain(g, s, 0xb5553e, 0.06);
    for (let y = 0; y < s; y += 4) {
      rect(g, 0xd9c7b8, 0, y, s, 1);
      for (let x = (y / 4) % 2 ? 4 : 0; x < s; x += 8) rect(g, 0xd9c7b8, x, y, 1, 4);
    }
  });
  // Asphalte des rues de la Ville
  T.asphalt = pixTex(32, 4, (g, s) => {
    grain(g, s, 0x55595f, 0.06);
    for (let i = 0; i < 18; i++) rect(g, 0x4a4e54, Math.floor(rnd() * s), Math.floor(rnd() * s), 2, 1);
  });
  // Fenêtres des immeubles du décor
  T.windows = pixTex(16, 3, (g, s) => {
    rect(g, 0xffffff, 0, 0, s, s);
    rect(g, 0xb9d7ea, 3, 3, 4, 5); rect(g, 0xb9d7ea, 10, 3, 4, 5);
    rect(g, 0xb9d7ea, 3, 10, 4, 4); rect(g, 0xb9d7ea, 10, 10, 4, 4);
  });
  // Ombre de contact (dégradé doux)
  {
    const S = 64;
    const [c, g] = canvas(S);
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = Math.max(0, Math.abs(x - S / 2 + 0.5) / (S / 2) - 0.55) / 0.45;
      const dy = Math.max(0, Math.abs(y - S / 2 + 0.5) / (S / 2) - 0.55) / 0.45;
      const d = Math.min(1, Math.hypot(dx, dy));
      const i = (y * S + x) * 4;
      img.data[i + 3] = Math.pow(1 - d, 1.8) * 255;
    }
    g.putImageData(img, 0, 0);
    T.ao = new THREE.CanvasTexture(c);
  }
  return T;
}

// Coordonnées de texture « au mètre » calculées à partir de la position.
function meterUV(geo, meters, center) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + center.x, y = pos.getY(i) + center.y, z = pos.getZ(i) + center.z;
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u / meters;
    uv[i * 2 + 1] = v / meters;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
// Texture entière sur chaque face (caisses).
function faceUV(geo, size) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / size.x + 0.5, y = pos.getY(i) / size.y + 0.5, z = pos.getZ(i) / size.z + 0.5;
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
// Pente (prisme) centrée sur l'origine : L le long de la pente, H de haut, W de large ; monte vers +x.
function wedgeGeo(L, H, W, dir) {
  const x0 = -L / 2, x1 = L / 2, y0 = -H / 2, y1 = H / 2, z0 = -W / 2, z1 = W / 2;
  const v = [];
  const quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); // dessous
  quad([x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0]); // pente
  quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]); // face haute
  v.push(x0, y0, z0, x1, y1, z0, x1, y0, z0); // côtés
  v.push(x0, y0, z1, x1, y0, z1, x1, y1, z1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.rotateY({ '+x': 0, '-x': Math.PI, '+z': -Math.PI / 2, '-z': Math.PI / 2 }[dir]);
  geo.computeVertexNormals();
  return geo;
}

export function buildWorld(map, quality, renderer) {
  // Cartes à rendu dédié (intérieur, éclairage et dangers propres)
  if (map.view === 'station') return buildStation(map, quality, renderer);
  const scene = new THREE.Scene();
  const T = makeTextures();
  const lam = (o) => new THREE.MeshLambertMaterial(o);
  const M = {
    ao: new THREE.MeshBasicMaterial({ map: T.ao, color: 0x000000, transparent: true, opacity: 0.4, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    white: lam({ color: 0xffffff }),
    dark: lam({ color: 0x3a3f47 }),
    rail: new THREE.MeshStandardMaterial({ color: 0x9aa6b4, roughness: 0.35, metalness: 0.8 }),
    soil: lam({ color: 0x6b4a2e }),
    leaf: lam({ color: 0x3fae55, side: THREE.DoubleSide }),
    leaf2: lam({ color: 0x2f9446, side: THREE.DoubleSide }),
    bark: lam({ color: 0x9b7046 }),
    bark2: lam({ color: 0x86603b }),
    nut: lam({ color: 0x6d4a26 }),
    jar: lam({ color: 0xc8693f }),
    post: lam({ color: 0x6b4a2b }),
    hull: lam({ color: 0xf4f1ea }),
    hullStripe: lam({ color: 0xff5a5f }),
    cloud: lam({ color: 0xffffff, emissive: 0x9fb4c8, emissiveIntensity: 0.35 }),
  };
  for (const k of ['park', 'mural', 'paintR', 'paintB', 'paintY', 'paintG', 'deck', 'plank', 'hut', 'ledge', 'crate', 'sand', 'grass', 'tile',
    'stuccoA', 'stuccoB', 'stuccoC', 'roof', 'fountain', 'stone', 'rock', 'thatch', 'teamA', 'teamB', 'windows', 'snow', 'log', 'roofRed', 'mossy', 'asphalt', 'brick']) M[k] = lam({ map: T[k] });
  // façades de couleurs différentes (même texture de fenêtres)
  M.winB = lam({ map: T.windows, color: 0xffd2b0 }); M.winC = lam({ map: T.windows, color: 0xc9e2ff }); M.winD = lam({ map: T.windows, color: 0xd8f5c8 });
  M.carPaint = [0xe5484d, 0x3b82f6, 0xf2b705, 0x22a06b, 0xf4f4f5, 0x2b2f3a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.3 }));
  M.glass = new THREE.MeshStandardMaterial({ color: 0x24384d, roughness: 0.1, metalness: 0.5 });
  M.tyre = lam({ color: 0x1c1c1f });
  M.lampOn = new THREE.MeshBasicMaterial({ color: 0xfff2c4 });
  M.binGreen = lam({ color: 0x2f6b4a });
  M.red = lam({ color: 0xd23b33 });
  M.orange = lam({ color: 0xff7a1a });
  M.metal = new THREE.MeshStandardMaterial({ color: 0xaab2bc, roughness: 0.4, metalness: 0.7 });
  M.ice = new THREE.MeshStandardMaterial({ map: T.ice, roughness: 0.12, metalness: 0.05 });
  M.column = M.mossy;
  M.pineLeaf = lam({ color: 0x2f7d4f }); M.snowCap = lam({ color: 0xffffff }); M.bushLeaf = lam({ color: 0x3c9a46 }); M.crown = lam({ color: 0x3f9b4a }); M.crown2 = lam({ color: 0x2f8541 });
  M.planter = lam({ map: T.tile, color: 0xffd0b8 });
  const trim = { stuccoA: lam({ color: 0xc9a26b }), stuccoB: lam({ color: 0xb86a45 }), stuccoC: lam({ color: 0x6f9fbb }) };
  // Facettes nettes sans « flatShading » (qui s'affichait en noir sur certaines cartes graphiques)
  const facets = (geo) => { const g = geo.toNonIndexed(); g.computeVertexNormals(); return g; };
  const cloudGeo = facets(new THREE.IcosahedronGeometry(1, 0));
  const AWNING = [0xff5a5f, 0x3fa7ff, 0xffcf3a, 0x45cf86];
  let awningK = 0;

  const solid = new THREE.Group();
  scene.add(solid);
  const addMesh = (geo, mat, x, y, z, cast = true, parent = solid) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const contact = (x0, z0, x1, z1, y, pad = 0.35) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + pad * 2, z1 - z0 + pad * 2), M.ao);
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y + 0.006, (z0 + z1) / 2);
    m.renderOrder = 1;
    scene.add(m);
  };
  const rounded = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.05, h / 2.05, d / 2.05));
  const textured = (mat) => mat.map?.userData.meters || 2;

  // Palmier : tronc légèrement courbé fait d'anneaux, palmes qui retombent, noix de coco.
  const leafGeo = new THREE.BoxGeometry(2.3, 0.03, 0.55);
  leafGeo.translate(1.15, 0, 0);
  const palmTree = (x, y, z, h = 4.6, s = 1, parent = solid) => {
    const g = new THREE.Group();
    const n = 7, lean = (rnd() - 0.5) * 0.5, dirA = rnd() * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, r = 0.19 - 0.06 * t;
      const seg = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.92, r, h / n + 0.02, 7), i % 2 ? M.bark : M.bark2);
      seg.position.set(Math.cos(dirA) * lean * t * t, h * t, Math.sin(dirA) * lean * t * t);
      seg.castShadow = true;
      g.add(seg);
    }
    const top = new THREE.Vector3(Math.cos(dirA) * lean, h, Math.sin(dirA) * lean);
    for (let i = 0; i < 8; i++) {
      const leaf = new THREE.Mesh(leafGeo, i % 2 ? M.leaf : M.leaf2);
      leaf.position.copy(top);
      leaf.rotation.set(0, (i / 8) * Math.PI * 2 + rnd() * 0.3, -0.35 - rnd() * 0.35, 'YZX');
      leaf.castShadow = true;
      g.add(leaf);
    }
    for (let i = 0; i < 3; i++) {
      const nut = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 0), M.nut);
      nut.position.set(top.x + Math.cos(i * 2.1) * 0.18, h - 0.15, top.z + Math.sin(i * 2.1) * 0.18);
      g.add(nut);
    }
    g.position.set(x, y, z);
    g.scale.setScalar(s);
    parent.add(g);
    return g;
  };
  // Sapin : tronc et trois étages de cônes avec un peu de neige
  const pineTree = (x, y, z, h = 5.5, parent = solid) => {
    const g = new THREE.Group();
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.22, h * 0.4, 7), M.bark2);
    trunk.position.y = h * 0.2; g.add(trunk);
    for (let i = 0; i < 3; i++) {
      const r = 1.7 - i * 0.45, ch = h * 0.38, y1 = h * 0.3 + i * h * 0.22;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(r, ch, 8), M.pineLeaf); cone.position.y = y1 + ch / 2; g.add(cone);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.45, ch * 0.4, 8), M.snowCap); cap.position.y = y1 + ch * 0.8; g.add(cap);
    }
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };
  // Toit de chaume en pyramide au-dessus d'un rectangle
  const thatchRoof = (x0, z0, x1, z1, y, over = 0.5, rise = 1.4) => {
    const w = x1 - x0 + over * 2, d = z1 - z0 + over * 2;
    const geo = new THREE.ConeGeometry(Math.SQRT1_2, 1, 4, 1);
    geo.rotateY(Math.PI / 4);
    meterUV(geo, 1, new THREE.Vector3());
    const m = addMesh(geo, M.thatch, (x0 + x1) / 2, y + rise / 2, (z0 + z1) / 2);
    m.scale.set(w, rise, d);
  };

  // ---------- habillage des blocs de la carte ----------
  for (const b of map.boxes) {
    const [x0, y0, z0, x1, y1, z1, m, dir] = b;
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const mat = M[m] || M.ledge;

    if (dir) {
      const along = dir[1] === 'x';
      const geo = meterUV(wedgeGeo(along ? w : d, h, along ? d : w, dir), textured(mat), c);
      addMesh(geo, mat, c.x, c.y, c.z, m !== 'sand');
      // Bord de pente en métal (skatepark) ou poteaux sous les pentes en bois qui flottent
      if (m.startsWith('paint')) {
        const up = dir[0] === '+' ? 1 : -1;
        const ex = along ? c.x + up * w / 2 : c.x, ez = along ? c.z : c.z + up * d / 2;
        const coping = new THREE.CylinderGeometry(0.05, 0.05, along ? d : w, 8);
        coping.rotateZ(Math.PI / 2);
        if (along) coping.rotateY(Math.PI / 2);
        addMesh(coping, M.rail, ex, y1, ez, false);
      }
      if (m === 'plank' && y0 > -0.01) {
        for (let k = 0.25; k < 1; k += 0.25) {
          const t = dir[0] === '+' ? k : 1 - k;
          const px = along ? x0 + w * t : x0 + 0.15, pz = along ? z0 + 0.15 : z0 + d * t;
          const hh = y0 + h * k + 1.3;
          for (const off of [0, along ? d - 0.3 : w - 0.3]) {
            addMesh(new THREE.BoxGeometry(0.16, hh, 0.16), M.post, along ? px : px + off, y0 + h * k - hh / 2, along ? pz + off : pz, true);
          }
        }
      }
      continue;
    }
    if (m === 'park' || m === 'sand' || m === 'grass' || m === 'snow' || m === 'asphalt') {
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), textured(mat), c), mat, c.x, c.y, c.z, false);
      continue;
    }
    // ----- mobilier et véhicules de la Ville -----
    if (m === 'winB' || m === 'winC' || m === 'winD') {
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 3, c), M[m], c.x, c.y, c.z);
      continue;
    }
    if (/^car\d$/.test(m)) {
      // voiture : la boîte de collision couvre la caisse ; l'avant est sur le grand axe
      const along = w >= d, L = along ? w : d, Wd = along ? d : w;
      const g = new THREE.Group();
      g.position.set(c.x, y0, c.z);
      if (!along) g.rotation.y = Math.PI / 2;
      solid.add(g);
      const paint = M.carPaint[(Number(m.slice(3)) || 0) % M.carPaint.length];
      const part = (geo, mat, x, y, z) => { const o = new THREE.Mesh(geo, mat); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
      part(rounded(L, h * 0.45, Wd, 0.18), paint, 0, 0.3 + h * 0.225, 0);
      part(rounded(L * 0.52, h * 0.38, Wd * 0.9, 0.15), M.glass, -L * 0.04, 0.3 + h * 0.45 + h * 0.18, 0);
      part(rounded(L * 0.48, 0.06, Wd * 0.86, 0.03), paint, -L * 0.04, 0.3 + h * 0.45 + h * 0.38, 0);
      const tyre = new THREE.CylinderGeometry(0.34, 0.34, 0.26, 14); tyre.rotateX(Math.PI / 2);
      for (const sx of [-L * 0.32, L * 0.32]) for (const sz of [-Wd / 2 + 0.12, Wd / 2 - 0.12]) part(tyre, M.tyre, sx, 0.34, sz);
      for (const sz of [-Wd * 0.33, Wd * 0.33]) { part(new THREE.BoxGeometry(0.05, 0.12, 0.3), M.lampOn, L / 2 + 0.005, 0.55, sz); part(new THREE.BoxGeometry(0.05, 0.12, 0.3), M.red, -L / 2 - 0.005, 0.6, sz); }
      contact(x0, z0, x1, z1, 0, 0.3);
      continue;
    }
    if (m === 'bus' || m === 'van') {
      const along = w >= d;
      addMesh(rounded(w, h - 0.35, d, 0.25), m === 'bus' ? M.carPaint[2] : M.carPaint[4], c.x, y0 + 0.35 + (h - 0.35) / 2, c.z);
      // bande de vitres
      const gw = along ? w * (m === 'bus' ? 0.9 : 0.35) : d + 0.04, gd = along ? d + 0.04 : d * (m === 'bus' ? 0.9 : 0.35);
      addMesh(new THREE.BoxGeometry(along ? gw : w + 0.04, h * 0.25, along ? gd : gd), M.glass, c.x + (m === 'van' && along ? w * 0.3 : 0), y1 - h * 0.3, c.z + (m === 'van' && !along ? d * 0.3 : 0), false);
      const tyre = new THREE.CylinderGeometry(0.45, 0.45, 0.3, 14);
      if (along) tyre.rotateX(Math.PI / 2); else tyre.rotateZ(Math.PI / 2);
      const Lh = (along ? w : d) * 0.34;
      for (const a of [-Lh, Lh]) for (const b of [-1, 1]) addMesh(tyre, M.tyre, c.x + (along ? a : b * (w / 2 - 0.1)), y0 + 0.45, c.z + (along ? b * (d / 2 - 0.1) : a), false);
      contact(x0, z0, x1, z1, 0, 0.35);
      continue;
    }
    if (m === 'lamp') {
      addMesh(new THREE.CylinderGeometry(0.08, 0.12, h, 8), M.dark, c.x, c.y, c.z);
      addMesh(new THREE.BoxGeometry(0.1, 0.1, 1.2), M.dark, c.x, y1 - 0.1, c.z + 0.55, false);
      addMesh(new THREE.BoxGeometry(0.4, 0.12, 0.5), M.dark, c.x, y1 - 0.15, c.z + 1.1, false);
      addMesh(new THREE.BoxGeometry(0.32, 0.04, 0.42), M.lampOn, c.x, y1 - 0.22, c.z + 1.1, false);
      continue;
    }
    if (m === 'ctree') {
      addMesh(new THREE.CylinderGeometry(0.14, 0.2, h * 0.55, 8), M.bark, c.x, y0 + h * 0.275, c.z);
      const crown = addMesh(facets(new THREE.IcosahedronGeometry(1.6, 1)), (Math.round(c.x + c.z) & 1) ? M.crown : M.crown2, c.x, y0 + h * 0.7, c.z);
      crown.scale.y = 1.15;
      addMesh(new THREE.BoxGeometry(1.2, 0.04, 1.2), M.dark, c.x, y0 + 0.02, c.z, false);
      continue;
    }
    if (m === 'bin') {
      addMesh(new THREE.CylinderGeometry(w / 2, w / 2 * 0.9, h - 0.08, 12), M.binGreen, c.x, y0 + (h - 0.08) / 2, c.z);
      addMesh(new THREE.CylinderGeometry(w / 2 + 0.04, w / 2 + 0.04, 0.08, 12), M.dark, c.x, y1 - 0.04, c.z, false);
      continue;
    }
    if (m === 'dumpster') {
      addMesh(rounded(w, h - 0.1, d, 0.06), M.binGreen, c.x, y0 + (h - 0.1) / 2, c.z);
      addMesh(new THREE.BoxGeometry(w + 0.06, 0.1, d + 0.06), M.dark, c.x, y1 - 0.05, c.z, false);
      contact(x0, z0, x1, z1, 0, 0.25);
      continue;
    }
    if (m === 'hydrant') {
      addMesh(new THREE.CylinderGeometry(w / 2 * 0.7, w / 2 * 0.8, h * 0.8, 10), M.red, c.x, y0 + h * 0.4, c.z);
      addMesh(new THREE.SphereGeometry(w / 2 * 0.72, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), M.red, c.x, y0 + h * 0.8, c.z, false);
      addMesh(new THREE.CylinderGeometry(0.06, 0.06, w, 8).rotateZ(Math.PI / 2), M.red, c.x, y0 + h * 0.55, c.z, false);
      continue;
    }
    if (m === 'cone') {
      addMesh(new THREE.ConeGeometry(w / 2, h, 12), M.orange, c.x, c.y, c.z);
      addMesh(new THREE.CylinderGeometry(w * 0.33, w * 0.38, 0.1, 12), M.white, c.x, y0 + h * 0.55, c.z, false);
      continue;
    }
    if (m === 'acunit') {
      addMesh(rounded(w, h, d, 0.05), M.metal, c.x, c.y, c.z);
      addMesh(new THREE.CylinderGeometry(Math.min(w, d) * 0.3, Math.min(w, d) * 0.3, 0.04, 16), M.dark, c.x, y1 + 0.01, c.z, false);
      continue;
    }
    if (m === 'crate') {
      addMesh(faceUV(rounded(w, h, d, 0.03), new THREE.Vector3(w, h, d)), mat, c.x, c.y, c.z);
      if (y0 < 0.01) contact(x0, z0, x1, z1, 0, 0.25);
      continue;
    }
    if (m === 'trunk') {
      palmTree(c.x, y0, c.z, h);
      continue;
    }
    if (m === 'planter') {
      addMesh(meterUV(rounded(w, h, d, 0.06), 2, c), mat, c.x, c.y, c.z);
      addMesh(new THREE.BoxGeometry(w - 0.2, 0.04, d - 0.2), M.soil, c.x, y1 + 0.005, c.z, false);
      contact(x0, z0, x1, z1, y0, 0.25);
      continue;
    }
    if (m === 'rail') {
      addMesh(new THREE.BoxGeometry(w, 0.08, d + 0.04), M.rail, c.x, y1 - 0.04, c.z);
      for (const px of [x0 + 0.3, x1 - 0.3]) addMesh(new THREE.BoxGeometry(0.08, h, 0.08), M.rail, px, y0 + h / 2, c.z);
      continue;
    }
    if (m === 'ledge') {
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 2, c), mat, c.x, c.y, c.z);
      addMesh(new THREE.BoxGeometry(w + 0.02, 0.06, d + 0.02), M.rail, c.x, y1 - 0.02, c.z, false);
      if (y0 < 0.01) contact(x0, z0, x1, z1, 0, 0.25);
      continue;
    }
    if (m === 'jar') {
      const r = Math.min(w, d) / 2;
      const pts = [[0, 0], [r * 0.55, 0], [r * 0.95, h * 0.35], [r * 0.8, h * 0.75], [r * 0.4, h * 0.88], [r * 0.45, h], [0, h]].map(([a, bb]) => new THREE.Vector2(a, bb));
      addMesh(new THREE.LatheGeometry(pts, 10), M.jar, c.x, y0, c.z);
      contact(x0, z0, x1, z1, 0, 0.15);
      continue;
    }
    if (m === 'barrels') {
      const r = Math.min(w, d) / 4 - 0.02;
      for (const fx of [0.25, 0.75]) for (const fz of [0.25, 0.75]) {
        addMesh(new THREE.CylinderGeometry(r, r, h, 10), M.post, x0 + w * fx, h / 2, z0 + d * fz);
        addMesh(new THREE.CylinderGeometry(r + 0.01, r + 0.01, 0.06, 10), M.dark, x0 + w * fx, h * 0.7, z0 + d * fz, false);
      }
      contact(x0, z0, x1, z1, 0, 0.2);
      continue;
    }
    if (m === 'cart') {
      const along = w > d;
      addMesh(meterUV(new THREE.BoxGeometry(w, h - 0.45, d), 2, c), M.plank, c.x, y0 + 0.45 + (h - 0.45) / 2, c.z);
      for (const s of [-1, 1]) {
        const wh = new THREE.CylinderGeometry(0.42, 0.42, 0.1, 12);
        wh.rotateX(Math.PI / 2);
        if (along) { /* roues sur les côtés z */ } else wh.rotateY(Math.PI / 2);
        addMesh(wh, M.post, along ? c.x : c.x + s * (w / 2 + 0.02), 0.42, along ? c.z + s * (d / 2 + 0.02) : c.z);
      }
      contact(x0, z0, x1, z1, 0, 0.3);
      continue;
    }
    if (m === 'stall') {
      // Étal : comptoir en bois + quatre poteaux + auvent rayé
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 2, c), M.plank, c.x, c.y, c.z);
      const col = AWNING[awningK++ % AWNING.length];
      for (const px of [x0 + 0.06, x1 - 0.06]) for (const pz of [z0 + 0.06, z1 - 0.06]) addMesh(new THREE.BoxGeometry(0.08, 2.5 - h, 0.08), M.post, px, h + (2.5 - h) / 2, pz);
      const n = 6;
      for (let i = 0; i < n; i++) {
        const along = w > d;
        const sw = (along ? w + 0.6 : d + 0.6) / n;
        const geo = new THREE.BoxGeometry(along ? sw : d + 1.2, 0.06, along ? d + 1.2 : sw);
        const off = -((along ? w : d) + 0.6) / 2 + sw * (i + 0.5);
        addMesh(geo, i % 2 ? M.white : lam({ color: col }), along ? c.x + off : c.x, 2.5, along ? c.z : c.z + off);
      }
      contact(x0, z0, x1, z1, 0, 0.3);
      continue;
    }
    if (m === 'boat') {
      // Barque : coque blanche à liseré rouge, intérieur en bois, proue en pointe
      const along = w > d, L = along ? w : d, Wd = along ? d : w;
      const g = new THREE.Group();
      const hull = new THREE.Mesh(rounded(L * 0.8, h, Wd, 0.12), M.hull); hull.position.set(-L * 0.1, h / 2, 0); g.add(hull);
      const bow = new THREE.Mesh(new THREE.CylinderGeometry(0.02, Wd / 2, L * 0.25, 4, 1), M.hull);
      bow.rotation.set(0, 0, -Math.PI / 2); bow.scale.set(1, 1, 1); bow.position.set(L * 0.38, h / 2, 0); g.add(bow);
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(L * 0.8 + 0.02, 0.12, Wd + 0.02), M.hullStripe); stripe.position.set(-L * 0.1, h - 0.18, 0); g.add(stripe);
      const inner = new THREE.Mesh(new THREE.BoxGeometry(L * 0.7, 0.04, Wd - 0.24), M.plank); inner.position.set(-L * 0.1, h - 0.02, 0); g.add(inner);
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      g.position.set(c.x, y0, c.z);
      if (!along) g.rotation.y = Math.PI / 2;
      if ((x0 + z0) > 0) g.rotation.y += Math.PI;
      solid.add(g);
      continue;
    }
    if (m === 'tower') {
      // Base en pierre, quatre poteaux et toit de chaume haut au-dessus (hors de portée)
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 2, c), M.stone, c.x, c.y, c.z);
      for (const px of [x0 + 0.12, x1 - 0.12]) for (const pz of [z0 + 0.12, z1 - 0.12]) addMesh(new THREE.BoxGeometry(0.2, 3.2, 0.2), M.post, px, y1 + 1.6, pz);
      thatchRoof(x0, z0, x1, z1, y1 + 3.2, 0.6, 1.6);
      continue;
    }
    if (m === 'thatch') {
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 2, c), M.plank, c.x, c.y, c.z);
      thatchRoof(x0, z0, x1, z1, y1, 0.5, 1.5);
      continue;
    }
    if (m === 'pine') {
      pineTree(c.x, y0, c.z, h);
      continue;
    }
    if (m === 'snowpile' || m === 'bush') {
      if (m === 'snowpile') addMesh(rounded(w, h, d, Math.min(h, w, d) * 0.45), M.snowCap, c.x, c.y, c.z);
      else for (let k = 0; k < 4; k++) {
        const r = Math.min(w, d) * (0.32 + rnd() * 0.1);
        const bsh = addMesh(facets(new THREE.IcosahedronGeometry(r, 1)), k % 2 ? M.bushLeaf : M.leaf2, x0 + w * (0.3 + 0.4 * (k % 2)), y0 + r * 0.9 + (k > 1 ? h * 0.3 : 0), z0 + d * (0.3 + 0.4 * (k >> 1)));
        bsh.scale.y = 0.85;
      }
      contact(x0, z0, x1, z1, 0, 0.25);
      continue;
    }
    if (m === 'column') {
      const lying = Math.max(w, d) > h * 1.5;
      if (lying) {
        const L = Math.max(w, d), r = Math.min(Math.min(w, d), h) / 2;
        const geo = new THREE.CylinderGeometry(r, r, L, 12);
        geo.rotateZ(Math.PI / 2);
        if (d > w) geo.rotateY(Math.PI / 2);
        addMesh(meterUV(geo, 2, c), M.mossy, c.x, y0 + r, c.z);
      } else {
        const r = Math.min(w, d) / 2 - 0.05;
        addMesh(meterUV(new THREE.CylinderGeometry(r, r * 1.05, h, 12), 2, c), M.mossy, c.x, c.y, c.z);
        addMesh(new THREE.BoxGeometry(w, 0.25, d), M.mossy, c.x, y0 + 0.125, c.z);
        if (h > 2.5) addMesh(new THREE.BoxGeometry(w + 0.1, 0.3, d + 0.1), M.mossy, c.x, y1 - 0.15, c.z);
      }
      contact(x0, z0, x1, z1, 0, 0.3);
      continue;
    }
    if (m === 'bigtree') {
      const r = Math.min(w, d) / 2;
      addMesh(new THREE.CylinderGeometry(r * 0.8, r * 1.3, h, 10), M.bark, c.x, c.y, c.z);
      for (let k = 0; k < 5; k++) {
        const cr = 3 + rnd() * 1.5;
        const blob = addMesh(facets(new THREE.IcosahedronGeometry(cr, 1)), k % 2 ? M.crown : M.crown2, c.x + Math.cos(k * 1.3) * 2.4, y1 + 0.8 + rnd() * 1.6, c.z + Math.sin(k * 1.3) * 2.4);
        blob.scale.y = 0.7;
      }
      continue;
    }
    if (m === 'idol') {
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 2, c), M.mossy, c.x, c.y, c.z);
      const face = c.x < 0 ? 1 : -1; // regarde le centre
      for (const ez of [-0.4, 0.4]) addMesh(new THREE.BoxGeometry(0.06, 0.25, 0.35), M.dark, c.x + face * (w / 2 + 0.02), y1 - 0.7, c.z + ez, false);
      addMesh(new THREE.BoxGeometry(0.06, 0.18, 1.1), M.dark, c.x + face * (w / 2 + 0.02), y1 - 1.35, c.z, false);
      contact(x0, z0, x1, z1, 0, 0.3);
      continue;
    }
    if (m === 'post') {
      addMesh(new THREE.BoxGeometry(w, h, d), M.post, c.x, c.y, c.z);
      continue;
    }
    if (m === 'fountain') {
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 1, c), M.fountain, c.x, c.y, c.z);
      if (h < 1) {
        const water = new THREE.Mesh(new THREE.BoxGeometry(w - 0.4, 0.04, d - 0.4), new THREE.MeshStandardMaterial({ color: 0x3fc6e0, roughness: 0.1, metalness: 0.1 }));
        water.position.set(c.x, y1 + 0.01, c.z);
        scene.add(water);
        contact(x0, z0, x1, z1, 0, 0.3);
      }
      continue;
    }
    if (m === 'rock') {
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 3, c), M.rock, c.x, c.y, c.z);
      // Rochers en plus sur le dessus (silhouette moins droite, hors de portée)
      const along = w > d, L = along ? w : d;
      for (let s = -L / 2 + 2; s < L / 2 - 1; s += 3 + rnd() * 3) {
        const r = 1.2 + rnd() * 1.6;
        const geo = new THREE.DodecahedronGeometry(r, 0);
        meterUV(geo, 3, new THREE.Vector3());
        const rock = addMesh(geo, M.rock, along ? c.x + s : c.x + (rnd() - 0.5), y1 + r * 0.3, along ? c.z + (rnd() - 0.5) : c.z + s);
        rock.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
        rock.scale.y = 0.7;
      }
      continue;
    }
    // Murs, modules, toits, planches… : bloc texturé au mètre
    const geo = meterUV(new THREE.BoxGeometry(w, h, d), textured(mat), c);
    addMesh(geo, mat, c.x, c.y, c.z, h > 0.3);
    if (m === 'mural') addMesh(new THREE.BoxGeometry(w + 0.04, 0.12, d + 0.04), M.rail, c.x, y1 - 0.05, c.z, false);
    // Enduits : liseré plus foncé en haut des murs (on lit mieux les volumes)
    if (m.startsWith('stucco') && h > 0.8) addMesh(new THREE.BoxGeometry(w + 0.05, 0.1, d + 0.05), trim[m], c.x, y1 - 0.04, c.z, false);
    if ((m === 'paintR' || m === 'paintG' || m === 'paintY' || m === 'paintB') && h > 0.5) {
      // Arêtes en métal sur le dessus des modules
      addMesh(new THREE.BoxGeometry(w + 0.04, 0.06, 0.08), M.rail, c.x, y1 - 0.02, z0, false);
      addMesh(new THREE.BoxGeometry(w + 0.04, 0.06, 0.08), M.rail, c.x, y1 - 0.02, z1, false);
      addMesh(new THREE.BoxGeometry(0.08, 0.06, d + 0.04), M.rail, x0, y1 - 0.02, c.z, false);
      addMesh(new THREE.BoxGeometry(0.08, 0.06, d + 0.04), M.rail, x1, y1 - 0.02, c.z, false);
    }
    if (y0 < 0.01 && h > 0.4 && w < 12 && d < 12 && m !== 'mural') contact(x0, z0, x1, z1, 0, 0.3);
  }

  // ---------- fusion des objets fixes par matériau (beaucoup moins d'appels de dessin) ----------
  {
    solid.updateMatrixWorld(true);
    const buckets = new Map(), drop = [];
    solid.traverse((o) => {
      if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material)) return;
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.applyMatrix4(o.matrixWorld);
      for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.clearGroups();
      const key = o.material.uuid + (o.castShadow ? '+' : '-');
      if (!buckets.has(key)) buckets.set(key, { mat: o.material, cast: o.castShadow, list: [] });
      buckets.get(key).list.push(g);
      drop.push(o);
    });
    for (const o of drop) { o.removeFromParent(); o.geometry.dispose(); }
    for (const { mat, cast, list } of buckets.values()) {
      const geo = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      if (!geo) continue;
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = cast; m.receiveShadow = true;
      solid.add(m);
    }
    for (const c of [...solid.children]) if (c.isGroup && c.children.length === 0) c.removeFromParent();
  }

  // ---------- décor lointain (hors de portée) ----------
  const [bx0, bz0, bx1, bz1] = map.bounds;
  const cx = (bx0 + bx1) / 2, cz = (bz0 + bz1) / 2;
  const R0 = Math.hypot(bx1 - bx0, bz1 - bz0) / 2;
  const deco = new THREE.Group();
  scene.add(deco);
  const outside = (x, z, margin) => x < bx0 - margin || x > bx1 + margin || z < bz0 - margin || z > bz1 + margin;
  const ringPoint = (rMin, rMax) => {
    const a = rnd() * Math.PI * 2, r = rMin + rnd() * (rMax - rMin);
    return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
  };
  const ground = (mat, y, size = Math.max(700, R0 * 2 + 500)) => {
    const g = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    g.rotation.x = -Math.PI / 2;
    g.position.set(cx, y, cz);
    g.receiveShadow = true;
    deco.add(g);
    return g;
  };
  const tiled = (tex, meters, repeat) => { const t = tex.clone(); t.needsUpdate = true; t.repeat.set(repeat / meters, repeat / meters); return t; };

  if (map.theme === 'park' || map.theme === 'city') {
    const city = map.theme === 'city';
    ground(lam({ map: tiled(city ? T.park : T.grass, city ? 4 : 2, 1200) }), -0.02, 1200);
    // Immeubles colorés tout autour
    const pastel = [0xffb4a2, 0xa0c4ff, 0xffe29a, 0xb9fbc0, 0xd0bfff, 0xffc6ff, 0xf1f1f1];
    for (let i = 0; i < (city ? 90 : 46); i++) {
      const [x, z] = ringPoint(R0 + 22, R0 + 85);
      const w = 8 + rnd() * 10, d = 8 + rnd() * 10, h = (city ? 22 : 10) + rnd() * (city ? 45 : 28);
      const geo = meterUV(new THREE.BoxGeometry(w, h, d), 3, new THREE.Vector3(x, h / 2, z));
      addMesh(geo, lam({ map: T.windows, color: pastel[i % pastel.length] }), x, h / 2, z, false, deco);
      addMesh(new THREE.BoxGeometry(w + 0.4, 0.5, d + 0.4), lam({ color: tint(pastel[i % pastel.length], -0.2) }), x, h + 0.25, z, false, deco);
    }
    // Palmiers le long des murs, à l'extérieur
    if (!city) for (let x = bx0 + 3; x < bx1; x += 7) for (const z of [bz0 - 3.5, bz1 + 3.5]) palmTree(x + rnd(), 0, z, 6 + rnd() * 2, 1, deco);
    if (!city) for (let z = bz0 + 3; z < bz1; z += 8) for (const x of [bx0 - 3.5, bx1 + 3.5]) palmTree(x, 0, z + rnd(), 6 + rnd() * 2, 1, deco);
  }
  if (map.theme === 'desert') {
    ground(lam({ map: tiled(T.sand, 2, 700) }), -0.02);
    // Maisons de la ville qui dépassent des remparts, quelques coupoles
    const walls = [M.stuccoA, M.stuccoB, M.stuccoC];
    for (let i = 0; i < 70; i++) {
      const [x, z] = ringPoint(R0 + 3, R0 + 40);
      if (!outside(x, z, 2)) continue;
      const w = 5 + rnd() * 7, d = 5 + rnd() * 7, h = 7 + rnd() * 9;
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 2, new THREE.Vector3(x, h / 2, z)), walls[i % 3], x, h / 2, z, false, deco);
      if (i % 4 === 0) {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(Math.min(w, d) * 0.35, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), lam({ color: i % 8 ? 0xf4f0e6 : 0x3aa0c8 }));
        dome.position.set(x, h, z);
        deco.add(dome);
      }
      if (i % 9 === 0) {
        // Minaret-tour
        addMesh(meterUV(new THREE.BoxGeometry(2.2, h + 12, 2.2), 2, new THREE.Vector3(x, (h + 12) / 2, z)), M.stuccoA, x, (h + 12) / 2, z, false, deco);
        addMesh(new THREE.ConeGeometry(1.6, 3, 4), lam({ color: 0x3aa0c8 }), x, h + 13.5, z, false, deco);
      }
    }
    // Dunes et plateaux rocheux au loin
    for (let i = 0; i < 18; i++) {
      const [x, z] = ringPoint(R0 + 70, R0 + 160);
      const r = 25 + rnd() * 35;
      const dune = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 8), lam({ color: i % 2 ? 0xe9c98d : 0xdfb978 }));
      dune.scale.y = 0.22 + rnd() * 0.12;
      dune.position.set(x, -2, z);
      deco.add(dune);
    }
    for (let i = 0; i < 6; i++) {
      const [x, z] = ringPoint(R0 + 120, R0 + 200);
      const r = 14 + rnd() * 18, h = 18 + rnd() * 20;
      addMesh(facets(new THREE.CylinderGeometry(r, r * 1.25, h, 7)), lam({ color: 0xc9774f }), x, h / 2, z, false, deco);
    }
    for (let i = 0; i < 16; i++) { const [x, z] = ringPoint(R0 + 45, R0 + 70); palmTree(x, 0, z, 6 + rnd() * 3, 1, deco); }
  }
  if (map.theme === 'island') {
    // Océan, plage autour des falaises, îles au loin ; eau du lagon (on y marche jusqu'à la taille)
    const sea = new THREE.MeshStandardMaterial({ color: 0x1fa3c4, roughness: 0.15, metalness: 0.1 });
    ground(sea, -0.6, Math.max(900, R0 * 2 + 700));
    const beach = new THREE.Mesh(new THREE.BoxGeometry(bx1 - bx0 + 40, 1, bz1 - bz0 + 40), lam({ map: tiled(T.sand, 2, 1) }));
    meterUV(beach.geometry, 2, new THREE.Vector3(cx, -0.5, cz));
    beach.position.set(cx, -0.52, cz);
    beach.receiveShadow = true;
    deco.add(beach);
    const lagoon = new THREE.Mesh(new THREE.PlaneGeometry(28 * (map.scale || 1), 16 * (map.scale || 1)), new THREE.MeshStandardMaterial({ color: 0x35d0d6, roughness: 0.1, metalness: 0.05, transparent: true, opacity: 0.72 }));
    lagoon.rotation.x = -Math.PI / 2;
    lagoon.position.set(0, -0.55, 0);
    lagoon.renderOrder = 2;
    scene.add(lagoon);
    for (let x = bx0 - 4; x <= bx1 + 4; x += 9) for (const z of [bz0 - 6, bz1 + 6]) palmTree(x + rnd() * 2, 0, z + rnd() * 2, 6 + rnd() * 3, 1, deco);
    for (let z = bz0; z <= bz1; z += 9) for (const x of [bx0 - 6, bx1 + 6]) palmTree(x + rnd() * 2, 0, z, 6 + rnd() * 3, 1, deco);
    for (let i = 0; i < 9; i++) {
      const [x, z] = ringPoint(R0 + 70, R0 + 190);
      const r = 10 + rnd() * 18;
      const isle = new THREE.Mesh(facets(new THREE.SphereGeometry(r, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), lam({ color: 0x4caf50 }));
      isle.scale.y = 0.35 + rnd() * 0.4;
      isle.position.set(x, -0.6, z);
      deco.add(isle);
      const sandR = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.12, r * 1.15, 0.6, 18), lam({ color: 0xf1d49b }));
      sandR.position.set(x, -0.5, z);
      deco.add(sandR);
    }
  }
  if (map.theme === 'snow') {
    ground(lam({ map: tiled(T.snow, 2, 700) }), -0.02);
    for (let i = 0; i < 70; i++) { const [x, z] = ringPoint(R0 + 4, R0 + 60); if (outside(x, z, 2)) pineTree(x, 0, z, 6 + rnd() * 5, deco); }
    for (let i = 0; i < 14; i++) {
      const [x, z] = ringPoint(R0 + 90, R0 + 200);
      const r = 30 + rnd() * 30, h = 50 + rnd() * 50;
      addMesh(facets(new THREE.ConeGeometry(r, h, 7)), lam({ color: 0x8b95a5 }), x, h / 2 - 2, z, false, deco);
      addMesh(facets(new THREE.ConeGeometry(r * 0.42, h * 0.42, 7)), M.snowCap, x, h - 2 - h * 0.21 + 0.5, z, false, deco);
    }
  }
  if (map.theme === 'jungle') {
    ground(lam({ map: tiled(T.grass, 2, 700) }), -0.02);
    for (let i = 0; i < 55; i++) {
      const [x, z] = ringPoint(R0 + 4, R0 + 55);
      if (!outside(x, z, 2)) continue;
      const h = 10 + rnd() * 8;
      addMesh(new THREE.CylinderGeometry(0.5, 0.9, h, 8), M.bark, x, h / 2, z, false, deco);
      const blob = addMesh(facets(new THREE.IcosahedronGeometry(4 + rnd() * 2, 1)), i % 2 ? M.crown : M.crown2, x, h + 1, z, false, deco);
      blob.scale.y = 0.7;
    }
    for (let i = 0; i < 12; i++) {
      const [x, z] = ringPoint(R0 + 80, R0 + 190);
      const r = 30 + rnd() * 30;
      const hill = new THREE.Mesh(facets(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2)), lam({ color: i % 2 ? 0x4d9a48 : 0x3f8a3f }));
      hill.scale.y = 0.45 + rnd() * 0.3;
      hill.position.set(x, -1, z);
      deco.add(hill);
    }
  }
  // Nuages (gros flocons blancs à facettes)
  for (let i = 0; i < 16; i++) {
    const [x, z] = ringPoint(R0 * 0.4, R0 + 240);
    const g = new THREE.Group();
    const n = 4 + Math.floor(rnd() * 4);
    for (let k = 0; k < n; k++) {
      const s = 4 + rnd() * 6;
      const puff = new THREE.Mesh(cloudGeo, M.cloud);
      puff.scale.setScalar(s);
      puff.position.set((k - n / 2) * 5 + rnd() * 2, rnd() * 2, rnd() * 4);
      puff.scale.y = s * 0.65;
      g.add(puff);
    }
    g.position.set(x, 55 + rnd() * 35, z);
    g.rotation.y = rnd() * Math.PI;
    deco.add(g);
  }

  // ---------- ciel ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP;
      void main(){
        float h = vP.y;
        vec3 top = vec3(0.30,0.53,0.80);
        vec3 hor = vec3(0.80,0.88,0.94);
        vec3 c = mix(hor, top, smoothstep(-0.02, 0.6, h));
        vec3 sd = normalize(vec3(0.45, 0.8, 0.25));
        float s = max(dot(vP, sd), 0.0);
        c += vec3(1.0,0.95,0.8) * (pow(s, 900.0) * 3.0 + pow(s, 16.0) * 0.15);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const skyR = Math.max(480, R0 * 2 + 420);
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(skyR, 32, 16), skyMat));
  scene.fog = new THREE.Fog(0xcbdbe8, Math.max(90, R0 * 1.1), Math.max(330, R0 * 3.2));
  if (renderer) {
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMat));
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.02).texture;
    scene.environmentIntensity = 0.6;
    pm.dispose();
  }

  // ---------- lumières ----------
  scene.add(new THREE.HemisphereLight(0xe3f1ff, 0xc9a77a, 1.2));
  const sun = new THREE.DirectionalLight(0xfff2dc, 2.7);
  sun.position.set(18, 32, 10);
  sun.target.position.set(cx, 0, cz);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'basse' ? 1024 : 2048, quality === 'basse' ? 1024 : 2048);
  const sc = sun.shadow.camera;
  const big = bx1 - bx0 > 50;
  const R = big ? 34 : Math.ceil(R0) + 2;
  sc.left = -R; sc.right = R; sc.top = R; sc.bottom = -R; sc.near = 5; sc.far = 120;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // Grandes cartes : la zone d'ombre suit le joueur (ombres nettes sans énorme texture).
  const sunOff = sun.position.clone();
  const follow = (x, z) => {
    if (!big) return;
    const sx = Math.round(x / 2) * 2, sz = Math.round(z / 2) * 2;
    sun.position.set(sx + sunOff.x, sunOff.y, sz + sunOff.z);
    sun.target.position.set(sx, 0, sz);
  };
  nuance(scene, 0.68);
  return { scene, mats: M, follow };
}

// Petite texture ronde floue (flash du tir, étincelles).
export function glowTexture(inner = 'rgba(255,240,180,1)', outer = 'rgba(255,140,0,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.35, 'rgba(255,200,80,0.8)');
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

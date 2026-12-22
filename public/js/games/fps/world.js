// Arène : construction du décor 3D. Style arcade stylisé et assumé : couleurs franches tirées d'une
// palette courte par carte (looks.js), ombrage « peint » dans les sommets (bas des murs plus sombre,
// dessus plus clair), ombres de contact au sol, liserés clairs sur les plateformes, bandes lumineuses
// d'accent, contours dessinés (coque inversée, coupés en qualité basse), ciel en dégradé et brume légère.
//
// Tout le décor fixe est fusionné en quelques maillages par zone de 40 m (un par motif) : quelques
// dizaines d'appels de dessin au lieu de près d'un millier, et la caméra ne dessine que les zones visibles.
// Aucun hasard non reproductible : le même décor pour tout le monde, à chaque chargement.
import * as THREE from '../../../vendor/three.min.js';
import { mergeVertices } from '../../../vendor/three-addons.js';
import { buildStation } from './maps/station.view.js';
import { LOOKS, matLook } from './looks.js';

// ---------- outils ----------
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Valeur pseudo-aléatoire fixe pour une position (0..1)
function hash2(x, z) {
  let h = Math.imul((Math.round(x * 10) | 0) ^ 0x9e3779b9, 73856093) ^ Math.imul(Math.round(z * 10) | 0, 19349663);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// Bruit doux (valeurs sur une grille, interpolées)
function vnoise(x, z) {
  const i = Math.floor(x), k = Math.floor(z), fx = x - i, fz = z - k;
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
  const a = hash2(i, k), b = hash2(i + 1, k), c = hash2(i, k + 1), d = hash2(i + 1, k + 1);
  return a + (b - a) * sx + (c - a) * sz + (a - b - c + d) * sx * sz;
}
const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const color = (hex) => new THREE.Color(hex);
const lighten = (c, k) => c.clone().lerp(new THREE.Color(1, 1, 1), k);
const WHITE = new THREE.Color(1, 1, 1);

// ---------- motifs discrets (niveaux de gris, multipliés par la couleur des sommets) ----------
function patternTextures() {
  const R = rng(97);
  const gray = (v) => { const k = Math.round(Math.max(0, Math.min(1, v)) * 255); return `rgb(${k},${k},${k})`; };
  const mk = (px, meters, draw) => {
    const c = document.createElement('canvas');
    c.width = c.height = px;
    const g = c.getContext('2d');
    draw(g, px);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
    t.colorSpace = THREE.NoColorSpace; // simple multiplicateur
    t.userData.meters = meters;
    return t;
  };
  // Taches douces qui se raccordent d'un bord à l'autre
  const blotch = (g, s, lo, hi, cells) => {
    const c = document.createElement('canvas');
    c.width = c.height = cells + 2;
    const cg = c.getContext('2d');
    const v = [];
    for (let y = 0; y < cells; y++) for (let x = 0; x < cells; x++) v.push(lo + R() * (hi - lo));
    for (let y = -1; y <= cells; y++) for (let x = -1; x <= cells; x++) {
      cg.fillStyle = gray(v[((y + cells) % cells) * cells + ((x + cells) % cells)]);
      cg.fillRect(x + 1, y + 1, 1, 1);
    }
    const k = s / cells;
    g.imageSmoothingEnabled = true;
    g.drawImage(c, -k * 1.5, -k * 1.5, k * (cells + 2), k * (cells + 2));
  };
  const dots = (g, s, n, lo, hi, size = 2) => {
    for (let i = 0; i < n; i++) { g.fillStyle = gray(lo + R() * (hi - lo)); g.fillRect(Math.floor(R() * s), Math.floor(R() * s), size, size); }
  };
  const P = {};
  P.plain = mk(128, 4, (g, s) => { blotch(g, s, 0.86, 1, 6); dots(g, s, 220, 0.84, 1, 1); });
  P.rough = mk(128, 3, (g, s) => { blotch(g, s, 0.86, 1, 5); dots(g, s, 420, 0.8, 1, 2); });
  P.tile = mk(128, 2, (g, s) => {
    blotch(g, s, 0.93, 1, 4);
    const t = s / 2;
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      g.globalAlpha = 0.5; g.fillStyle = gray(0.9 + R() * 0.1); g.fillRect(x * t, y * t, t, t); g.globalAlpha = 1;
    }
    g.fillStyle = gray(0.7);
    for (let i = 0; i < 2; i++) { g.fillRect(i * t, 0, 2, s); g.fillRect(0, i * t, s, 2); }
  });
  P.plank = mk(128, 2.4, (g, s) => {
    const n = 6, bh = s / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = gray(0.84 + R() * 0.16); g.fillRect(0, i * bh, s, bh);
      for (let k = 0; k < 5; k++) { g.fillStyle = gray(0.78 + R() * 0.1); g.globalAlpha = 0.35; g.fillRect(0, i * bh + 2 + R() * (bh - 4), s, 1); g.globalAlpha = 1; }
      g.fillStyle = gray(0.58); g.fillRect(0, i * bh, s, 2);
      g.fillRect(Math.floor(R() * s), i * bh, 2, bh); // joint de bout
    }
  });
  P.brick = mk(128, 2, (g, s) => {
    g.fillStyle = gray(0.98); g.fillRect(0, 0, s, s);
    const bh = 16, bw = 32;
    for (let y = 0; y < s / bh; y++) for (let x = -1; x < s / bw + 1; x++) {
      g.fillStyle = gray(0.76 + R() * 0.2);
      g.fillRect(x * bw + (y % 2) * (bw / 2) + 1, y * bh + 1, bw - 2, bh - 2);
    }
  });
  P.win = mk(128, 3, (g, s) => {
    blotch(g, s, 0.94, 1, 4);
    g.fillStyle = gray(0.3); g.fillRect(30, 26, 68, 62); // vitre
    g.fillStyle = gray(0.46); g.fillRect(30, 26, 68, 14); // reflet du ciel en haut
    g.fillStyle = gray(0.7); g.fillRect(62, 26, 4, 62); // montant
    g.fillStyle = gray(0.82); g.fillRect(26, 88, 76, 6); // appui
  });
  return P;
}

// Ombres de contact : à gauche une tache sous les objets, à droite un dégradé au pied des murs.
function contactTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 64;
  const g = c.getContext('2d');
  const img = g.createImageData(128, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 128; x++) {
    let a;
    if (x < 64) {
      const u = Math.abs((x + 0.5) / 32 - 1), v = Math.abs((y + 0.5) / 32 - 1);
      const d = Math.max(0, Math.hypot(Math.max(0, u - 0.55), Math.max(0, v - 0.55)) / 0.45);
      a = (1 - smooth01(d)) * 0.62;
    } else {
      const v = (y + 0.5) / 64; // 0 contre le mur, 1 loin
      a = Math.pow(1 - v, 2.2) * 0.5;
    }
    const i = (y * 128 + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
    img.data[i + 3] = Math.round(a * 255);
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

// Contour : on redessine la forme en sombre, faces arrière, gonflée le long de ses normales lissées.
// L'épaisseur suit la distance (environ 1,5 pixel jusqu'à 30 m, plus fine au-delà).
function inkMaterial(hex) {
  const m = new THREE.MeshBasicMaterial({ color: hex, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
      vec3 inkN = normalize( normalMatrix * normal );
      mvPosition.xyz += inkN * 0.0042 * clamp( -mvPosition.z, 1.5, 30.0 );
      gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'arene-ink-1';
  return m;
}

// Pente (prisme) centrée sur l'origine : L le long de la pente, H de haut, W de large ; monte vers +x.
function wedgeGeo(L, H, W, dir) {
  const x0 = -L / 2, x1 = L / 2, y0 = -H / 2, y1 = H / 2, z0 = -W / 2, z1 = W / 2;
  const v = [];
  const quad = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
  quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  quad([x0, y0, z0], [x0, y0, z1], [x1, y1, z1], [x1, y1, z0]);
  quad([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
  v.push(x0, y0, z0, x1, y1, z0, x1, y0, z0);
  v.push(x0, y0, z1, x1, y0, z1, x1, y1, z1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  geo.rotateY({ '+x': 0, '-x': Math.PI, '+z': -Math.PI / 2, '-z': Math.PI / 2 }[dir]);
  geo.computeVertexNormals();
  return geo;
}

// ---------- le « peintre » : accumule la géométrie par motif, par usage et par zone ----------
const CHUNK = 40;
function painter() {
  const buckets = new Map();
  const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), nm = new THREE.Matrix3(), rm = new THREE.Matrix4();
  const get = (key, x, z) => {
    const k = key + '#' + Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK);
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = { key, P: [], N: [], C: [], U: [] }));
    return b;
  };
  // geo : géométrie, mtx : placement (ou null), col : THREE.Color ou fonction (p, n, out),
  // shade : assombrissement (p, n, out), meters : taille du motif.
  function add(key, geo, mtx, col, shade, meters = 2) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const pos = g.attributes.position, nor = g.attributes.normal;
    if (mtx) nm.getNormalMatrix(mtx);
    // contour : la coque est gonflée le long de sa normale ; on ne garde que la rotation, sinon une dalle
    // fine et large (échelle très inégale) n'est presque pas gonflée sur les côtés
    if (mtx && key === 'ink') rm.extractRotation(mtx);
    v.fromBufferAttribute(pos, 0);
    if (mtx) v.applyMatrix4(mtx);
    const B = get(key, v.x, v.z);
    const ink = key === 'ink';
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      if (mtx) { v.applyMatrix4(mtx); if (ink) n.transformDirection(rm); else n.applyMatrix3(nm).normalize(); }
      B.P.push(v.x, v.y, v.z);
      B.N.push(n.x, n.y, n.z);
      if (ink) continue;
      const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
      if (ay >= ax && ay >= az) B.U.push(v.x / meters, v.z / meters);
      else if (ax >= az) B.U.push(v.z / meters, v.y / meters);
      else B.U.push(v.x / meters, v.y / meters);
      if (typeof col === 'function') col(v, n, c); else c.copy(col);
      if (shade) shade(v, n, c);
      B.C.push(c.r, c.g, c.b);
    }
    if (g !== geo) g.dispose();
  }
  // Quadrilatère a-b-c-d (sens trigonométrique vu de la normale), uv donnés ou nuls
  function quad(key, a, b, cc, d, nrm, col, uv) {
    const B = get(key, a[0], a[2]);
    const pts = [a, b, cc, a, cc, d];
    const uvs = uv ? [uv[0], uv[1], uv[2], uv[0], uv[2], uv[3]] : null;
    for (let i = 0; i < 6; i++) {
      B.P.push(pts[i][0], pts[i][1], pts[i][2]);
      B.N.push(nrm[0], nrm[1], nrm[2]);
      B.U.push(uvs ? uvs[i][0] : 0, uvs ? uvs[i][1] : 0);
      B.C.push(col.r, col.g, col.b);
    }
  }
  return { buckets, add, quad };
}

// Assombrissement « peint » d'un bloc : pied des faces verticales plus sombre, dessous sombre,
// léger dégradé vers le haut.
const blockShade = (y0, h) => (p, n, c) => {
  let k;
  if (n.y > 0.6) k = 1;
  else if (n.y < -0.6) k = 0.5;
  else k = (0.72 + 0.28 * smooth01((p.y - y0) / 1.1)) * (0.94 + 0.06 * Math.min(1, (p.y - y0) / Math.max(h, 1)));
  c.multiplyScalar(k);
};
const propShade = (y0, h) => (p, n, c) => {
  let k = 0.8 + 0.2 * smooth01((p.y - y0) / Math.max(h, 0.3));
  if (n.y > 0.6) k *= 1.06; else if (n.y < -0.6) k *= 0.6;
  c.multiplyScalar(k);
};

// ---------- formes de base (facettes nettes) ----------
function shapes() {
  const facets = (g) => { const f = g.index ? g.toNonIndexed() : g; f.computeVertexNormals(); if (f !== g) g.dispose(); return f; };
  const S = {
    box: new THREE.BoxGeometry(1, 1, 1),
    cyl6: facets(new THREE.CylinderGeometry(0.5, 0.5, 1, 6)),
    cyl8: facets(new THREE.CylinderGeometry(0.5, 0.5, 1, 8)),
    cyl12: new THREE.CylinderGeometry(0.5, 0.5, 1, 12),
    taper8: facets(new THREE.CylinderGeometry(0.38, 0.5, 1, 8)),
    cone6: facets(new THREE.ConeGeometry(0.5, 1, 6)),
    cone8: facets(new THREE.ConeGeometry(0.5, 1, 8)),
    pyr4: facets(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)),
    ico0: facets(new THREE.IcosahedronGeometry(0.5, 0)),
    ico1: facets(new THREE.IcosahedronGeometry(0.5, 1)),
    dode: facets(new THREE.DodecahedronGeometry(0.5, 0)),
    dome: facets(new THREE.SphereGeometry(0.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2)),
  };
  // Version « contour » (sommets fusionnés, normales lissées) calculée une fois par forme
  const hulls = new Map();
  S.hull = (g) => {
    let h = hulls.get(g);
    if (!h) {
      const c = new THREE.BufferGeometry();
      c.setAttribute('position', g.attributes.position.clone());
      if (g.index) c.setIndex(g.index.clone());
      h = mergeVertices(c, 1e-3);
      h.computeVertexNormals();
      c.dispose();
      hulls.set(g, h);
    }
    return h;
  };
  return S;
}

// ---------- construction ----------
export function buildWorld(map, quality, renderer) {
  if (map.view === 'station') return buildStation(map, quality, renderer);
  const look = LOOKS[map.id] || LOOKS.skatepark;
  const scene = new THREE.Scene();
  const PAT = patternTextures();
  const S = shapes();
  const { buckets, add, quad } = painter();
  const R = rng(map.id.length * 131 + 7);
  const pal = { dom: color(look.pal.dom), sec: color(look.pal.sec), sec2: color(look.pal.sec2), acc: color(look.pal.acc) };
  const glowEdges = new Set(look.glowEdges || []);
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
  const place = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) => mtx.compose(pv.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), sv.set(sx, sy, sz));
  const meters = (pat) => PAT[pat]?.userData.meters || 2;

  // Pièce d'un objet : forme de base placée, couleur, contour éventuel
  const part = (g, x, y, z, col, o = {}) => {
    const m = place(x, y, z, o.sx ?? 1, o.sy ?? 1, o.sz ?? 1, o.ry || 0, o.rx || 0, o.rz || 0);
    const pat = o.pat || 'plain';
    add(o.key || `${pat}|cast`, g, m, col, o.shade === null ? null : (o.shade || propShade(o.y0 ?? y - (o.sy ?? 1) / 2, o.h ?? (o.sy ?? 1))), meters(pat));
    if (o.ink !== false) add('ink', S.hull(g), m);
  };
  const boxPart = (x0, y0, z0, x1, y1, z1, col, o = {}) => part(S.box, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, col, { ...o, sx: x1 - x0, sy: y1 - y0, sz: z1 - z0, y0: o.y0 ?? y0, h: o.h ?? y1 - y0 });
  const glowBox = (x0, y0, z0, x1, y1, z1, col) => add('glow', S.box, place((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0), col);
  const flatBox = (x0, y0, z0, x1, y1, z1, col, glow) => {
    if (glow) glowBox(x0, y0, z0, x1, y1, z1, col);
    else add('plain|flat', S.box, place((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0), col);
  };

  // Ombres de contact
  const aoBlob = (x0, z0, x1, z1, y, pad = 0.35) => {
    const Y = y + 0.012;
    quad('ao', [x0 - pad, Y, z1 + pad], [x1 + pad, Y, z1 + pad], [x1 + pad, Y, z0 - pad], [x0 - pad, Y, z0 - pad], [0, 1, 0], WHITE, [[0, 0], [0.5, 0], [0.5, 1], [0, 1]]);
  };
  const aoWall = (x0, z0, x1, z1, y, side, w = 0.9) => {
    const Y = y + 0.012;
    // (sens trigonométrique vu d'en haut ; la texture est retournée à l'envoi : v = 1 contre le mur)
    const U = [[0.75, 1], [0.75, 1], [0.75, 0], [0.75, 0]];
    if (side === 's') quad('ao', [x0, Y, z0], [x1, Y, z0], [x1, Y, z0 - w], [x0, Y, z0 - w], [0, 1, 0], WHITE, U);
    if (side === 'n') quad('ao', [x1, Y, z1], [x0, Y, z1], [x0, Y, z1 + w], [x1, Y, z1 + w], [0, 1, 0], WHITE, U);
    if (side === 'w') quad('ao', [x0, Y, z1], [x0, Y, z0], [x0 - w, Y, z0], [x0 - w, Y, z1], [0, 1, 0], WHITE, U);
    if (side === 'e') quad('ao', [x1, Y, z0], [x1, Y, z1], [x1 + w, Y, z1], [x1 + w, Y, z0], [0, 1, 0], WHITE, U);
  };
  // Liseré clair (ou lumineux) sur le pourtour du dessus d'une plateforme
  const rim = (x0, z0, x1, z1, y, col, key = 'plain|flat', W = 0.07) => {
    const Y = y + 0.012, o = 0.008, B = y - 0.05;
    quad(key, [x0, Y, z0 + W], [x1, Y, z0 + W], [x1, Y, z0], [x0, Y, z0], [0, 1, 0], col);
    quad(key, [x0, Y, z1], [x1, Y, z1], [x1, Y, z1 - W], [x0, Y, z1 - W], [0, 1, 0], col);
    quad(key, [x0, Y, z1 - W], [x0 + W, Y, z1 - W], [x0 + W, Y, z0 + W], [x0, Y, z0 + W], [0, 1, 0], col);
    quad(key, [x1 - W, Y, z1 - W], [x1, Y, z1 - W], [x1, Y, z0 + W], [x1 - W, Y, z0 + W], [0, 1, 0], col);
    quad(key, [x1, B, z0 - o], [x0, B, z0 - o], [x0, Y, z0 - o], [x1, Y, z0 - o], [0, 0, -1], col);
    quad(key, [x0, B, z1 + o], [x1, B, z1 + o], [x1, Y, z1 + o], [x0, Y, z1 + o], [0, 0, 1], col);
    quad(key, [x0 - o, B, z0], [x0 - o, B, z1], [x0 - o, Y, z1], [x0 - o, Y, z0], [-1, 0, 0], col);
    quad(key, [x1 + o, B, z1], [x1 + o, B, z0], [x1 + o, Y, z0], [x1 + o, Y, z1], [1, 0, 0], col);
  };

  // Couleur d'un bloc : celle de la palette, avec une infime variation fixe (rien n'est parfaitement uni)
  const tone = (hex, x, z, amt = 0.07) => color(hex).multiplyScalar(1 + (hash2(x, z) - 0.5) * amt);
  // Grandes surfaces : teinte qui varie doucement (évite les aplats morts)
  const mottled = (base) => (p, n, out) => out.copy(base).multiplyScalar(0.9 + 0.13 * vnoise(p.x / 4.5 + p.y / 6, p.z / 4.5 - p.y / 6));

  // ---------- objets ----------
  const P = {};
  const bark = color(0x8a5c36), bark2 = color(0x74492a), leafA = color(map.id === 'sommet' ? 0x2f6e4f : 0x3fa34d), leafB = color(map.id === 'sommet' ? 0x285f45 : 0x2d8a45);
  const palm = (x, y, z, h = 4.6, s = 1) => {
    const n = 6, lean = (hash2(x, z) - 0.5) * 0.7, dirA = hash2(z, x) * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, r = (0.4 - 0.12 * t) * s;
      part(S.taper8, x + Math.cos(dirA) * lean * t * t, y + h * t, z + Math.sin(dirA) * lean * t * t, i % 2 ? bark : bark2,
        { sx: r, sy: h / n + 0.03, sz: r, ink: false, shade: null });
    }
    const tx = x + Math.cos(dirA) * lean, tz = z + Math.sin(dirA) * lean;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + hash2(x + i, z) * 0.4;
      const ca = Math.cos(a), sa = Math.sin(a);
      // palme en deux morceaux : elle monte puis retombe
      part(S.box, tx + ca * 0.75 * s, y + h + 0.2 * s, tz - sa * 0.75 * s, i % 2 ? leafA : leafB, { sx: 1.6 * s, sy: 0.06, sz: 0.62 * s, ry: a, rz: 0.25, ink: false, shade: null });
      part(S.box, tx + ca * 2.05 * s, y + h - 0.25 * s, tz - sa * 2.05 * s, i % 2 ? leafB : leafA, { sx: 1.3 * s, sy: 0.05, sz: 0.5 * s, ry: a, rz: -0.55, ink: false, shade: null });
    }
    for (let i = 0; i < 3; i++) part(S.ico0, tx + Math.cos(i * 2.1) * 0.22, y + h - 0.12, tz + Math.sin(i * 2.1) * 0.22, color(0x5a3a1e), { sx: 0.26, sy: 0.26, sz: 0.26, ink: false, shade: null });
  };
  const pine = (x, y, z, h = 5.5, snowy = true) => {
    part(S.cyl6, x, y + h * 0.15, z, bark2, { sx: 0.34, sy: h * 0.3, sz: 0.34, ink: false });
    for (let i = 0; i < 3; i++) {
      const r = 3.2 - i * 0.85, ch = h * 0.36, yb = y + h * 0.22 + i * h * 0.2;
      // pas de contour : la caméra peut entrer dans le feuillage (contour vu de l'intérieur = écran plein)
      part(S.cone8, x, yb + ch / 2, z, leafA, { sx: r, sy: ch, sz: r, ry: i * 0.4, ink: false });
      if (snowy) part(S.cone8, x, yb + ch * 0.78, z, color(0xf6f9ff), { sx: r * 0.5, sy: ch * 0.45, sz: r * 0.5, ry: i * 0.4, ink: false });
    }
  };
  const bushBlob = (x0, y0, z0, x1, y1, z1, k = 4) => {
    const w = x1 - x0, d = z1 - z0, h = y1 - y0;
    for (let i = 0; i < k; i++) {
      const fx = 0.3 + 0.4 * (i % 2), fz = 0.3 + 0.4 * ((i >> 1) % 2), r = Math.min(w, d) * (0.55 + hash2(x0 + i, z0) * 0.2);
      part(S.ico1, x0 + w * fx, y0 + r * 0.42 + (i > 1 ? h * 0.25 : 0), z0 + d * fz, i % 2 ? leafA : leafB, { sx: r, sy: r * 0.8, sz: r, ry: i });
    }
  };
  const tyre = color(0x26262b), glass = color(0x2b3a4f), lamp = color(0xfff1c2);
  const car = (x0, y0, z0, x1, y1, z1, paint) => {
    const along = x1 - x0 >= z1 - z0, L = along ? x1 - x0 : z1 - z0, W = along ? z1 - z0 : x1 - x0, h = y1 - y0;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, ry = along ? 0 : Math.PI / 2;
    const at = (u, w) => (along ? [cx + u, cz + w] : [cx + w, cz - u]);
    let [px, pz] = at(0, 0);
    part(S.box, px, y0 + 0.3 + h * 0.2, pz, paint, { sx: L, sy: h * 0.42, sz: W, ry, y0: y0 + 0.3, h: h * 0.42 });
    [px, pz] = at(-L * 0.06, 0);
    part(S.box, px, y0 + 0.3 + h * 0.56, pz, glass, { sx: L * 0.5, sy: h * 0.32, sz: W * 0.86, ry, shade: null });
    part(S.box, px, y0 + 0.3 + h * 0.74, pz, paint, { sx: L * 0.52, sy: 0.06, sz: W * 0.9, ry, ink: false });
    for (const u of [-L * 0.32, L * 0.32]) for (const w of [-W / 2 + 0.12, W / 2 - 0.12]) {
      [px, pz] = at(u, w);
      part(S.cyl8, px, y0 + 0.34, pz, tyre, { sx: 0.68, sy: 0.26, sz: 0.68, rx: Math.PI / 2, ry, shade: null, ink: false });
    }
    for (const w of [-W * 0.32, W * 0.32]) {
      [px, pz] = at(L / 2 + 0.01, w); add('glow', S.box, place(px, y0 + 0.62, pz, 0.04, 0.12, 0.32, ry), lamp);
      [px, pz] = at(-L / 2 - 0.01, w); add('glow', S.box, place(px, y0 + 0.66, pz, 0.04, 0.12, 0.32, ry), color(0xff3b3b));
    }
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  const CAR_PAINT = [0xe5484d, 0x3b82f6, 0xf2b705, 0x22a06b, 0xf4f4f5, 0x2b2f3a];
  const roofPyr = (x0, z0, x1, z1, y, over, rise, col, ink = true) => {
    part(S.pyr4, (x0 + x1) / 2, y + rise / 2, (z0 + z1) / 2, col, { sx: x1 - x0 + over * 2, sy: rise, sz: z1 - z0 + over * 2, pat: 'plank', y0: y, h: rise, ink });
  };

  P.crate = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, col, { pat: 'plank' });
    const dark = col.clone().multiplyScalar(0.62), f = 0.07;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) boxPart(x - f, y0, z - f, x + f, y1, z + f, dark, { ink: false });
    for (const a of [z0, z1]) boxPart(x0, y1 - f, a - f, x1, y1 + 0.01, a + f, dark, { ink: false });
    for (const a of [x0, x1]) boxPart(a - f, y1 - f, z0, a + f, y1 + 0.01, z1, dark, { ink: false });
    if (y0 < 0.05) aoBlob(x0, z0, x1, z1, y0, 0.25);
  };
  P.barrels = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, h = y1 - y0, r = Math.min(w, d) / 4 - 0.02;
    for (const fx of [0.25, 0.75]) for (const fz of [0.25, 0.75]) {
      const x = x0 + w * fx, z = z0 + d * fz;
      part(S.cyl8, x, y0 + h / 2, z, color(fx === fz ? look.pal.sec2 : 0x8a5a35), { sx: r * 2, sy: h, sz: r * 2, y0, h });
      for (const t of [0.22, 0.78]) part(S.cyl8, x, y0 + h * t, z, color(0x3a3a40), { sx: r * 2 + 0.03, sy: 0.06, sz: r * 2 + 0.03, ink: false, shade: null });
    }
    aoBlob(x0, z0, x1, z1, y0, 0.2);
  };
  P.jar = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, r = Math.min(x1 - x0, z1 - z0) / 2, h = y1 - y0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    const pts = [[0, 0], [0.55, 0], [0.95, 0.35], [0.8, 0.75], [0.4, 0.88], [0.45, 1], [0, 1]].map(([a, c]) => new THREE.Vector2(a * r, c * h));
    const g = new THREE.LatheGeometry(pts, 8).toNonIndexed(); g.computeVertexNormals();
    part(g, x, y0, z, col, { y0, h, ink: false });
    g.dispose();
    aoBlob(x0, z0, x1, z1, y0, 0.15);
  };
  P.cart = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, along = x1 - x0 > z1 - z0;
    boxPart(x0, y0 + 0.45, z0, x1, y1, z1, color(0x9a6a43), { pat: 'plank' });
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    for (const s of [-1, 1]) part(S.cyl12, along ? x : x + s * ((x1 - x0) / 2 + 0.05), y0 + 0.42, along ? z + s * ((z1 - z0) / 2 + 0.05) : z, color(0x5b3b22),
      { sx: 0.84, sy: 0.1, sz: 0.84, rx: Math.PI / 2, ry: along ? 0 : Math.PI / 2 });
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  P.stall = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, along = w > d;
    boxPart(x0, y0, z0, x1, y1, z1, color(0x9a6a43), { pat: 'plank' });
    for (const px of [x0 + 0.06, x1 - 0.06]) for (const pz of [z0 + 0.06, z1 - 0.06]) boxPart(px - 0.05, y1, pz - 0.05, px + 0.05, y0 + 2.5, pz + 0.05, color(0x5b3b22), { ink: false });
    const n = 6, cols = [pal.sec2, color(0xf4efe6)];
    for (let i = 0; i < n; i++) {
      const L = (along ? w : d) + 0.6, sw = L / n, off = -L / 2 + sw * (i + 0.5);
      const cx = along ? (x0 + x1) / 2 + off : (x0 + x1) / 2, cz = along ? (z0 + z1) / 2 : (z0 + z1) / 2 + off;
      part(S.box, cx, y0 + 2.5, cz, cols[i % 2], { sx: along ? sw : d + 1.2, sy: 0.07, sz: along ? w + 1.2 : sw, rx: along ? 0.12 : 0, rz: along ? 0 : -0.12, ink: i === 0, shade: null });
    }
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  P.boat = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, along = x1 - x0 > z1 - z0, L = along ? x1 - x0 : z1 - z0, W = along ? z1 - z0 : x1 - x0, h = y1 - y0;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, flip = (x0 + z0) > 0 ? -1 : 1, ry = along ? 0 : Math.PI / 2;
    const at = (u) => (along ? [cx + u * flip, cz] : [cx, cz + u * flip]);
    let [px, pz] = at(-L * 0.1);
    part(S.box, px, y0 + h / 2, pz, color(0xf4f1ea), { sx: L * 0.8, sy: h, sz: W, ry, y0, h });
    part(S.box, px, y1 - 0.15, pz, pal.acc, { sx: L * 0.8 + 0.02, sy: 0.12, sz: W + 0.02, ry, ink: false, shade: null });
    part(S.box, px, y1 - 0.01, pz, color(0xa86b3c), { sx: L * 0.7, sy: 0.04, sz: W - 0.24, ry, ink: false, pat: 'plank' });
    [px, pz] = at(L * 0.4);
    part(S.cyl6, px, y0 + h / 2, pz, color(0xf4f1ea), { sx: W, sy: h, sz: W, y0, h });
  };
  P.bush = (b) => { const [x0, y0, z0, x1, y1, z1] = b; bushBlob(x0, y0, z0, x1, y1, z1); aoBlob(x0, z0, x1, z1, y0, 0.25); };
  P.snowpile = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, h = y1 - y0;
    part(S.ico1, (x0 + x1) / 2, y0 + h * 0.45, (z0 + z1) / 2, col, { sx: w * 1.05, sy: h * 1.4, sz: d * 1.05, y0, h });
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  P.pine = (b) => pine((b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2, b[4] - b[1], look.far === 'snow');
  P.trunk = (b) => palm((b[0] + b[3]) / 2, b[1], (b[2] + b[5]) / 2, b[4] - b[1]);
  P.column = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, h = y1 - y0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    if (Math.max(w, d) > h * 1.5) {
      const L = Math.max(w, d), r = Math.min(Math.min(w, d), h) / 2;
      part(S.cyl8, x, y0 + r, z, col, { sx: r * 2, sy: L, sz: r * 2, rz: w > d ? Math.PI / 2 : 0, rx: w > d ? 0 : Math.PI / 2, pat: 'tile', y0, h });
    } else {
      part(S.cyl8, x, y0 + h / 2, z, col, { sx: w - 0.12, sy: h, sz: d - 0.12, pat: 'tile', y0, h });
      boxPart(x0, y0, z0, x1, y0 + 0.25, z1, col.clone().multiplyScalar(0.9), { pat: 'tile' });
      if (h > 2.5) boxPart(x0 - 0.05, y1 - 0.3, z0 - 0.05, x1 + 0.05, y1, z1 + 0.05, col.clone().multiplyScalar(1.05), { pat: 'tile' });
      else part(S.ico0, x, y1, z, col.clone().multiplyScalar(0.95), { sx: w * 0.9, sy: 0.4, sz: d * 0.9, ry: hash2(x, z) * 3 }); // cassure
    }
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  P.idol = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, face = (x0 + x1) / 2 < 0 ? 1 : -1, cz = (z0 + z1) / 2;
    boxPart(x0, y0, z0, x1, y1, z1, col, { pat: 'tile' });
    boxPart(x0 - 0.15, y1, z0 - 0.15, x1 + 0.15, y1 + 0.35, z1 + 0.15, pal.acc.clone().multiplyScalar(0.8));
    const fx = (x0 + x1) / 2 + face * (w / 2 + 0.02);
    for (const ez of [-0.4, 0.4]) glowBox(fx - 0.03, y1 - 0.85, cz + ez - 0.17, fx + 0.03, y1 - 0.6, cz + ez + 0.17, pal.acc);
    boxPart(fx - 0.04, y1 - 1.5, cz - 0.55, fx + 0.04, y1 - 1.32, cz + 0.55, color(0x2a2a22), { ink: false });
    aoBlob(x0, z0, x1, z1, y0, 0.4);
  };
  P.bigtree = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, r = Math.min(x1 - x0, z1 - z0) / 2, h = y1 - y0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    part(S.taper8, x, y0 + h / 2, z, bark, { sx: r * 2.2, sy: h, sz: r * 2.2, y0, h });
    for (let k = 0; k < 6; k++) {
      const cr = 5 + hash2(x + k, z) * 2.5, a = k * 1.05;
      part(S.ico1, x + Math.cos(a) * 2.6, y1 + 0.8 + (k % 3) * 0.9, z + Math.sin(a) * 2.6, k % 2 ? leafA : leafB, { sx: cr, sy: cr * 0.7, sz: cr, ry: k });
    }
    for (let k = 0; k < 4; k++) { // racines
      const a = k * Math.PI / 2 + 0.4;
      part(S.box, x + Math.cos(a) * r * 1.3, y0 + 0.25, z + Math.sin(a) * r * 1.3, bark2, { sx: 1.4, sy: 0.5, sz: 0.35, ry: -a, ink: false });
    }
  };
  P.tower = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, color(matLook(look, 'tower')[0]), { pat: 'tile' });
    rim(x0, z0, x1, z1, y1, pal.acc, 'glow');
    // toit au-dessus du plus haut saut (œil à ~3,4 m au-dessus du plancher), poteaux sans contour
    for (const px of [x0 + 0.12, x1 - 0.12]) for (const pz of [z0 + 0.12, z1 - 0.12]) boxPart(px - 0.1, y1, pz - 0.1, px + 0.1, y1 + 3.9, pz + 0.1, color(0x7a5233), { ink: false });
    roofPyr(x0, z0, x1, z1, y1 + 3.9, 0.6, 1.8, color(matLook(look, 'thatch')[0]), false);
  };
  P.thatch = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, color(matLook(look, 'plank')[0]), { pat: 'plank' });
    roofPyr(x0, z0, x1, z1, y1, 0.5, 1.6, color(matLook(look, 'thatch')[0]), false);
  };
  P.planter = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, col);
    boxPart(x0 + 0.1, y1 - 0.02, z0 + 0.1, x1 - 0.1, y1 + 0.03, z1 - 0.1, color(0x5a3c24), { ink: false, shade: null });
    rim(x0, z0, x1, z1, y1, lighten(col, 0.4));
    aoBlob(x0, z0, x1, z1, y0, 0.25);
  };
  P.post = (b, col) => boxPart(b[0], b[1], b[2], b[3], b[4], b[5], col, { pat: 'plank' });
  P.rail = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0;
    if (y1 - y0 > 3) { boxPart(x0, y0, z0, x1, y1, z1, col); return; } // poteau d'échafaudage
    const along = w >= d;
    boxPart(x0, y1 - 0.08, z0, x1, y1, z1, col);
    for (const t of [0.15, 0.85]) {
      const x = along ? x0 + w * t : (x0 + x1) / 2, z = along ? (z0 + z1) / 2 : z0 + d * t;
      boxPart(x - 0.04, y0, z - 0.04, x + 0.04, y1 - 0.08, z + 0.04, col, { ink: false });
    }
  };
  P.ledge = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, col);
    rim(x0, z0, x1, z1, y1, color(0xe8edf2));
    if (y0 < 0.06) aoBlob(x0, z0, x1, z1, y0, 0.25);
  };
  P.fountain = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    if (y1 - y0 < 1) {
      boxPart(x0, y0, z0, x1, y1, z1, col, { pat: 'tile' });
      rim(x0, z0, x1, z1, y1, lighten(col, 0.5));
      quad('water', [x0 + 0.2, y1 + 0.02, z1 - 0.2], [x1 - 0.2, y1 + 0.02, z1 - 0.2], [x1 - 0.2, y1 + 0.02, z0 + 0.2], [x0 + 0.2, y1 + 0.02, z0 + 0.2], [0, 1, 0], color(0x5fe0ea));
      aoBlob(x0, z0, x1, z1, y0, 0.4);
    } else {
      part(S.cyl8, x, (y0 + y1) / 2, z, col, { sx: x1 - x0, sy: y1 - y0, sz: z1 - z0, pat: 'tile', y0, h: y1 - y0 });
      part(S.dome, x, y1, z, pal.acc, { sx: 0.9, sy: 0.6, sz: 0.9 });
    }
  };
  P.rock = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, along = w > d, L = along ? w : d;
    boxPart(x0, y0, z0, x1, y1, z1, col);
    // gros rochers sur le dessus (silhouette moins droite, hors de portée)
    if (Math.min(w, d) > 2.5) return;
    for (let s = -L / 2 + 2; s < L / 2 - 1; s += 3.2 + hash2(s, x0) * 2.5) {
      const r = 1.8 + hash2(s, z0) * 2.2;
      const x = along ? (x0 + x1) / 2 + s : (x0 + x1) / 2 + (hash2(s, 1) - 0.5), z = along ? (z0 + z1) / 2 + (hash2(s, 2) - 0.5) : (z0 + z1) / 2 + s;
      part(S.dode, x, y1 + r * 0.15, z, col.clone().multiplyScalar(0.85 + hash2(s, 3) * 0.25), { sx: r * 2, sy: r * 1.3, sz: r * 2, ry: hash2(s, 4) * 6, rx: hash2(s, 5), ink: false });
    }
  };
  P.ctree = (b) => {
    const [x0, y0, z0, , y1] = b, x = (x0 + b[3]) / 2, z = (z0 + b[5]) / 2, h = y1 - y0;
    part(S.cyl6, x, y0 + h * 0.3, z, bark, { sx: 0.3, sy: h * 0.6, sz: 0.3, ink: false });
    part(S.ico1, x, y0 + h * 0.72, z, hash2(x, z) > 0.5 ? leafA : leafB, { sx: 3.2, sy: 3.4, sz: 3.2, ry: x, ink: false });
    boxPart(x - 0.6, y0, z - 0.6, x + 0.6, y0 + 0.04, z + 0.6, color(0x4a4f58), { ink: false, shade: null });
  };
  P.lamp = (b) => {
    const [, y0, , , y1] = b, x = (b[0] + b[3]) / 2, z = (b[2] + b[5]) / 2, dark = color(0x3a3f4a);
    part(S.cyl6, x, (y0 + y1) / 2, z, dark, { sx: 0.2, sy: y1 - y0, sz: 0.2 });
    boxPart(x - 0.05, y1 - 0.15, z, x + 0.05, y1 - 0.05, z + 1.1, dark, { ink: false });
    boxPart(x - 0.22, y1 - 0.22, z + 0.85, x + 0.22, y1 - 0.08, z + 1.35, dark);
    glowBox(x - 0.17, y1 - 0.25, z + 0.9, x + 0.17, y1 - 0.21, z + 1.3, color(0xffe7a0));
  };
  P.bin = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, r = (x1 - x0) / 2;
    part(S.cyl8, x, (y0 + y1) / 2, z, pal.sec2, { sx: r * 2, sy: y1 - y0, sz: r * 2, y0, h: y1 - y0 });
    part(S.cyl8, x, y1, z, color(0x3a3f4a), { sx: r * 2 + 0.08, sy: 0.08, sz: r * 2 + 0.08, ink: false, shade: null });
  };
  P.dumpster = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1 - 0.1, z1, color(0x2f6b4a));
    boxPart(x0 - 0.03, y1 - 0.1, z0 - 0.03, x1 + 0.03, y1, z1 + 0.03, color(0x3a3f4a), { ink: false });
    aoBlob(x0, z0, x1, z1, y0, 0.25);
  };
  P.hydrant = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, h = y1 - y0, red = color(0xd23b33);
    part(S.cyl8, x, y0 + h * 0.4, z, red, { sx: w * 0.75, sy: h * 0.8, sz: w * 0.75, y0, h });
    part(S.dome, x, y0 + h * 0.8, z, red, { sx: w * 0.75, sy: w * 0.5, sz: w * 0.75, ink: false });
  };
  P.cone = (b) => {
    const [x0, y0, z0, x1, y1] = b, x = (x0 + x1) / 2, z = (z0 + b[5]) / 2, w = x1 - x0, h = y1 - y0;
    part(S.cone8, x, y0 + h / 2, z, color(0xff7a1a), { sx: w, sy: h, sz: w });
    part(S.cyl8, x, y0 + h * 0.55, z, WHITE, { sx: w * 0.5, sy: 0.09, sz: w * 0.5, ink: false, shade: null });
  };
  P.acunit = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, color(0xb9c1cb));
    part(S.cyl12, (x0 + x1) / 2, y1 + 0.01, (z0 + z1) / 2, color(0x3a3f4a), { sx: Math.min(x1 - x0, z1 - z0) * 0.6, sy: 0.03, sz: Math.min(x1 - x0, z1 - z0) * 0.6, ink: false, shade: null });
  };
  P.bus = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, h = y1 - y0, along = x1 - x0 >= z1 - z0, isBus = b[6] === 'bus';
    const body = color(isBus ? look.pal.acc : 0xf4f4f5);
    boxPart(x0, y0 + 0.35, z0, x1, y1, z1, body);
    const g = 0.03;
    if (along) {
      const u0 = isBus ? x0 + 0.4 : x0 + (x1 - x0) * 0.55, u1 = x1 - 0.3;
      boxPart(u0, y1 - h * 0.42, z0 - g, u1, y1 - h * 0.12, z1 + g, glass, { ink: false, shade: null });
    } else {
      const u0 = isBus ? z0 + 0.4 : z0 + (z1 - z0) * 0.55, u1 = z1 - 0.3;
      boxPart(x0 - g, y1 - h * 0.42, u0, x1 + g, y1 - h * 0.12, u1, glass, { ink: false, shade: null });
    }
    boxPart(x0 - 0.02, y0 + 0.35, z0 - 0.02, x1 + 0.02, y0 + 0.55, z1 + 0.02, color(0x3a3f4a), { ink: false, shade: null });
    const Lh = (along ? x1 - x0 : z1 - z0) * 0.34, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (const a of [-Lh, Lh]) for (const s of [-1, 1]) {
      part(S.cyl8, along ? cx + a : cx + s * ((x1 - x0) / 2 - 0.1), y0 + 0.45, along ? cz + s * ((z1 - z0) / 2 - 0.1) : cz + a, tyre,
        { sx: 0.9, sy: 0.3, sz: 0.9, rx: Math.PI / 2, ry: along ? 0 : Math.PI / 2, ink: false, shade: null });
    }
    aoBlob(x0, z0, x1, z1, y0, 0.35);
  };
  P.van = P.bus;
  for (let i = 0; i < 6; i++) P['car' + i] = (b) => car(b[0], b[1], b[2], b[3], b[4], b[5], color(CAR_PAINT[i]));

  // Marquage au sol des rues : pointillés au milieu
  const roadMarks = (x0, z0, x1, z1, y) => {
    const along = x1 - x0 >= z1 - z0, L = along ? x1 - x0 : z1 - z0, W = along ? z1 - z0 : x1 - x0;
    if (W < 6) return;
    const c = color(0xf2efe6), Y = y + 0.008;
    for (let s = 1; s + 2 < L; s += 5) {
      if (along) { const a = x0 + s, m = (z0 + z1) / 2; quad('plain|flat', [a, Y, m + 0.1], [a + 2.2, Y, m + 0.1], [a + 2.2, Y, m - 0.1], [a, Y, m - 0.1], [0, 1, 0], c); }
      else { const a = z0 + s, m = (x0 + x1) / 2; quad('plain|flat', [m - 0.1, Y, a + 2.2], [m + 0.1, Y, a + 2.2], [m + 0.1, Y, a], [m - 0.1, Y, a], [0, 1, 0], c); }
    }
  };

  // ---------- habillage des blocs de la carte ----------
  const GROUND = new Set(['park', 'sand', 'grass', 'snow', 'asphalt']);
  const NO_RIM = new Set(['windows', 'winB', 'winC', 'winD', 'brick', 'rock', 'mural']);
  const band = look.band;
  for (const b of map.boxes) {
    const [x0, y0, z0, x1, y1, z1, m, dir] = b;
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    const [hex, pat] = matLook(look, m);
    const col = tone(hex, cx, cz);

    // Pentes
    if (dir) {
      const along = dir[1] === 'x';
      const geo = wedgeGeo(along ? w : d, h, along ? d : w, dir);
      const mm = place(cx, cy, cz).clone();
      add(`${pat}|${m === 'sand' || m === 'snow' ? 'flat' : 'cast'}`, geo, mm, mottled(col), blockShade(y0, h), meters(pat));
      if (!GROUND.has(m)) add('ink', S.hull(geo), mm);
      geo.dispose();
      // Bord haut de la pente : liseré (lumineux pour les pentes d'accent)
      const up = dir[0] === '+' ? 1 : -1, glow = glowEdges.has(m);
      const ec = glow ? pal.acc : lighten(col, 0.45);
      if (along) { const ex = up > 0 ? x1 : x0; flatBox(ex - 0.05, y1 - 0.04, z0, ex + 0.05, y1 + 0.02, z1, ec, glow); }
      else { const ez = up > 0 ? z1 : z0; flatBox(x0, y1 - 0.04, ez - 0.05, x1, y1 + 0.02, ez + 0.05, ec, glow); }
      // Poteaux sous les pentes en bois qui flottent
      if (m === 'plank' && y0 > -0.01 && h > 1) {
        for (let k = 0.25; k < 1; k += 0.25) {
          const t = up > 0 ? k : 1 - k, hy = y0 + h * k;
          for (const off of [0.15, (along ? d : w) - 0.15]) {
            const px = along ? x0 + w * t : x0 + off, pz = along ? z0 + off : z0 + d * t;
            boxPart(px - 0.08, 0, pz - 0.08, px + 0.08, hy, pz + 0.08, color(0x6b4a2b), { pat: 'plank' });
          }
        }
      }
      continue;
    }
    // Sols : grande dalle, couleur légèrement nuageuse
    if (GROUND.has(m) && (w > 10 || d > 10)) {
      const nx = Math.min(60, Math.ceil(w / 4)), nz = Math.min(60, Math.ceil(d / 4));
      const geo = new THREE.BoxGeometry(w, h, d, nx, 1, nz);
      const base = color(hex);
      add(`${pat}|flat`, geo, place(cx, cy, cz).clone(), (p, n, out) => {
        out.copy(base).multiplyScalar(0.92 + 0.12 * vnoise(p.x / 11, p.z / 11) + 0.04 * vnoise(p.x / 2.3, p.z / 2.3));
      }, (p, n, out) => { if (n.y < 0.6) out.multiplyScalar(0.8); }, meters(pat));
      geo.dispose();
      if (y1 > 0.1) add('ink', S.hull(S.box), place(cx, cy, cz, w, h, d).clone());
      if (m === 'asphalt') roadMarks(x0, z0, x1, z1, y1);
      continue;
    }
    // Repères d'équipe : panneaux lumineux aux couleurs du camp
    if (m === 'teamA' || m === 'teamB') {
      boxPart(x0, y0, z0, x1, y1, z1, col.clone().multiplyScalar(0.55));
      const inset = 0.05, along = w > d;
      if (along) glowBox(x0 + 0.15, y0 + 0.3, z0 - inset, x1 - 0.15, y1 - 0.3, z1 + inset, col);
      else glowBox(x0 - inset, y0 + 0.3, z0 + 0.15, x1 + inset, y1 - 0.3, z1 - 0.15, col);
      continue;
    }
    if (P[m]) { P[m](b, col); continue; }

    // Bloc d'architecture
    const tall = h > 8;
    const hs = Math.max(1, Math.min(8, Math.ceil(h / 1.1)));
    const key = `${pat}|${h > 0.3 ? 'cast' : 'flat'}`;
    if (band && band.mats.includes(m) && h > band.h + 0.4 && y0 < 0.5) {
      // Soubassement d'une autre couleur (panneau de couleur au pied des murs)
      const bh = band.h - y0, bcol = color(band.color);
      const g1 = new THREE.BoxGeometry(w, bh, d, 1, 1, 1), g2 = new THREE.BoxGeometry(w, h - bh, d, 1, Math.max(1, hs - 1), 1);
      add(key, g1, place(cx, y0 + bh / 2, cz).clone(), mottled(bcol), blockShade(y0, h), meters(pat));
      add(key, g2, place(cx, y0 + bh + (h - bh) / 2, cz).clone(), mottled(col), blockShade(y0, h), meters(pat));
      g1.dispose(); g2.dispose();
      if (band.stripe) flatBox(x0 - 0.012, y0 + bh - 0.05, z0 - 0.012, x1 + 0.012, y0 + bh + 0.05, z1 + 0.012, pal.acc, false);
    } else {
      const geo = new THREE.BoxGeometry(w, h, d, 1, hs, 1);
      add(key, geo, place(cx, cy, cz).clone(), mottled(col), blockShade(y0, h), meters(pat));
      geo.dispose();
    }
    if (h > 0.12) add('ink', S.hull(S.box), place(cx, cy, cz, w, h, d).clone());
    // Liseré sur le dessus des plateformes où l'on marche (lumineux sur les repères de la carte)
    if (!NO_RIM.has(m) && !tall && w * d > 0.3) {
      if (glowEdges.has(m)) rim(x0, z0, x1, z1, y1, pal.acc, 'glow', 0.09);
      else rim(x0, z0, x1, z1, y1, lighten(col, 0.42));
    }
    if (tall && (m === 'windows' || m.startsWith('win') || m === 'brick')) {
      // toit des immeubles : corniche et petits volumes techniques
      flatBox(x0 - 0.15, y1 - 0.4, z0 - 0.15, x1 + 0.15, y1, z1 + 0.15, col.clone().multiplyScalar(0.7), false);
      if (w > 6 && d > 6) boxPart(cx - 1.2, y1, cz - 1, cx + 1.2, y1 + 1.6, cz + 1, color(0xb9c1cb));
    }
    // Ombres de contact au pied
    // (seulement pour un bloc posé au sol : sous un linteau ou une passerelle, ce serait une bande flottante)
    if (m !== 'step' && h >= 0.4 && y0 > -0.6 && y0 < 0.05) {
      if (w < 3.5 && d < 3.5) aoBlob(x0, z0, x1, z1, y0, 0.3);
      else for (const s of ['s', 'n', 'w', 'e']) aoWall(x0, z0, x1, z1, y0, s);
    }
  }

  // ---------- décor lointain (hors de portée) ----------
  const [bx0, bz0, bx1, bz1] = map.bounds;
  const mcx = (bx0 + bx1) / 2, mcz = (bz0 + bz1) / 2;
  const R0 = Math.hypot(bx1 - bx0, bz1 - bz0) / 2;
  const outside = (x, z, margin) => x < bx0 - margin || x > bx1 + margin || z < bz0 - margin || z > bz1 + margin;
  const ring = (rMin, rMax) => { const a = R() * Math.PI * 2, r = rMin + R() * (rMax - rMin); return [mcx + Math.cos(a) * r, mcz + Math.sin(a) * r]; };
  const far = (g, x, y, z, col, o = {}) => add(o.key || 'plain|far', g, place(x, y, z, o.sx ?? 1, o.sy ?? 1, o.sz ?? 1, o.ry || 0), col, o.shade === null ? null : propShade(y - (o.sy ?? 1) / 2, o.sy ?? 1), meters(o.pat || 'plain'));
  const groundCol = color(matLook(look, { park: 'park', city: 'park', desert: 'sand', island: 'sand', snow: 'snow', jungle: 'grass' }[look.far] || 'sand')[0]);
  const GS = Math.max(900, R0 * 2 + 700);
  if (look.far !== 'island') add('rough|far', new THREE.PlaneGeometry(GS, GS, 24, 24).rotateX(-Math.PI / 2), place(mcx, -0.03, mcz).clone(),
    (p, n, out) => out.copy(groundCol).multiplyScalar(0.88 + 0.14 * vnoise(p.x / 40, p.z / 40)), null, 6);
  const palmFar = (x, z, h) => palm(x, 0, z, h, 1.1);
  const pineFar = (x, z, h) => pine(x, 0, z, h, true);

  if (look.far === 'park' || look.far === 'city') {
    const city = look.far === 'city';
    const tints = city ? [0xd8dde6, 0xe7b494, 0x9fc0e6, 0xc4d9a8, 0xb5634a, 0xf0dcc0] : [look.pal.sec, look.pal.sec2, look.pal.acc, 0xf4ede1, 0xd8cfbf];
    for (let i = 0; i < (city ? 110 : 46); i++) {
      const [x, z] = ring(R0 + 18, R0 + (city ? 110 : 80));
      const w = 9 + R() * 12, d = 9 + R() * 12, h = (city ? 20 : 9) + R() * (city ? 55 : 22);
      const c = color(tints[i % tints.length]);
      far(S.box, x, h / 2, z, c, { sx: w, sy: h, sz: d, key: 'win|far', pat: 'win' });
      far(S.box, x, h + 0.3, z, c.clone().multiplyScalar(0.7), { sx: w + 0.6, sy: 0.6, sz: d + 0.6, shade: null });
    }
    if (!city) for (let x = bx0 + 4; x < bx1; x += 7.5) for (const z of [bz0 - 4, bz1 + 4]) palmFar(x + R(), z, 6.5 + R() * 2);
  }
  if (look.far === 'desert') {
    const walls = [0xe6bf94, 0xd9a074, 0xc4643a, 0xf0d8b8];
    for (let i = 0; i < 80; i++) {
      const [x, z] = ring(R0 + 4, R0 + 45);
      if (!outside(x, z, 3)) continue;
      const w = 5 + R() * 7, d = 5 + R() * 7, h = 6 + R() * 9;
      far(S.box, x, h / 2, z, color(walls[i % 4]), { sx: w, sy: h, sz: d });
      if (i % 4 === 0) far(S.dome, x, h, z, color(i % 8 ? 0xf4f0e6 : look.pal.acc), { sx: Math.min(w, d) * 0.7, sy: Math.min(w, d) * 0.45, sz: Math.min(w, d) * 0.7 });
      if (i % 11 === 0) { far(S.box, x, (h + 12) / 2, z, color(0xf0d8b8), { sx: 2.2, sy: h + 12, sz: 2.2 }); far(S.pyr4, x, h + 13.5, z, color(look.pal.acc), { sx: 2.4, sy: 3, sz: 2.4 }); }
    }
    for (let i = 0; i < 16; i++) { const [x, z] = ring(R0 + 90, R0 + 200); const r = 20 + R() * 25, h = 16 + R() * 22; far(S.cyl8, x, h / 2, z, color(0xc9774f), { sx: r * 2, sy: h, sz: r * 2.4, ry: R() * 3 }); }
    for (let i = 0; i < 18; i++) { const [x, z] = ring(R0 + 50, R0 + 80); palmFar(x, z, 6 + R() * 3); }
  }
  if (look.far === 'island') {
    // Mer, plage autour des falaises, îles au loin ; eau du lagon
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(1400, R0 * 2 + 900), Math.max(1400, R0 * 2 + 900)).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: look.water[1] }));
    sea.position.set(mcx, -0.6, mcz);
    scene.add(sea);
    // plage autour de la carte seulement (un cadre) : à l'intérieur, l'eau du lagon reste visible
    const bw = bx1 - bx0, bd = bz1 - bz0, E = 23;
    for (const [cx, cz, sx, sz] of [[mcx, bz0 - E / 2, bw + E * 2, E], [mcx, bz1 + E / 2, bw + E * 2, E], [bx0 - E / 2, mcz, E, bd], [bx1 + E / 2, mcz, E, bd]]) {
      add('rough|far', new THREE.BoxGeometry(sx, 1, sz), place(cx, -0.52, cz).clone(), groundCol, null, 3);
    }
    for (let x = bx0 - 6; x <= bx1 + 6; x += 9) for (const z of [bz0 - 7, bz1 + 7]) palmFar(x + R() * 2, z + R() * 2, 6 + R() * 3);
    for (let z = bz0; z <= bz1; z += 9) for (const x of [bx0 - 7, bx1 + 7]) palmFar(x + R() * 2, z, 6 + R() * 3);
    for (let i = 0; i < 10; i++) {
      const [x, z] = ring(R0 + 80, R0 + 220), r = 12 + R() * 20;
      far(S.dome, x, -0.6, z, color(0x4caf50), { sx: r * 2, sy: r * (0.5 + R() * 0.5), sz: r * 2 });
      far(S.cyl12, x, -0.5, z, color(0xf1d49b), { sx: r * 2.3, sy: 0.6, sz: r * 2.3, shade: null });
    }
  }
  if (look.far === 'snow') {
    for (let i = 0; i < 80; i++) { const [x, z] = ring(R0 + 4, R0 + 70); if (outside(x, z, 3)) pineFar(x, z, 6 + R() * 6); }
    for (let i = 0; i < 16; i++) {
      const [x, z] = ring(R0 + 100, R0 + 230), r = 35 + R() * 35, h = 55 + R() * 55;
      far(S.cone6, x, h / 2 - 2, z, color(0x7d8aa0), { sx: r * 2, sy: h, sz: r * 2, ry: R() * 3 });
      far(S.cone6, x, h * 0.79 - 2, z, color(0xf6f9ff), { sx: r * 0.86, sy: h * 0.43, sz: r * 0.86, ry: 0, shade: null });
    }
  }
  if (look.far === 'jungle') {
    for (let i = 0; i < 60; i++) {
      const [x, z] = ring(R0 + 4, R0 + 60);
      if (!outside(x, z, 3)) continue;
      const h = 10 + R() * 9;
      far(S.cyl6, x, h / 2, z, bark, { sx: 1.2, sy: h, sz: 1.2 });
      far(S.ico1, x, h + 1, z, i % 2 ? leafA : leafB, { sx: 9 + R() * 4, sy: 6.5, sz: 9 + R() * 4, ry: R() * 3 });
    }
    for (let i = 0; i < 12; i++) { const [x, z] = ring(R0 + 90, R0 + 210), r = 30 + R() * 30; far(S.dome, x, -1, z, color(i % 2 ? 0x4d9a48 : 0x3f8a3f), { sx: r * 2, sy: r * (0.8 + R() * 0.5), sz: r * 2 }); }
    // Une grande pyramide en ruine au loin (repère du thème)
    for (let k = 0; k < 5; k++) far(S.box, mcx + R0 + 120, k * 7 + 3.5, mcz - 60, color(0x8f9a7e), { sx: 70 - k * 13, sy: 7, sz: 70 - k * 13 });
  }

  // Nuages : volumes blancs à facettes, ombrés à la main (plus clairs dessus)
  for (let i = 0; i < 18; i++) {
    const [x, z] = ring(R0 * 0.3, R0 + 260), y = 60 + R() * 40, n = 3 + Math.floor(R() * 4), ry = R() * Math.PI;
    for (let k = 0; k < n; k++) {
      const s = 9 + R() * 12, ox = (k - n / 2) * 8 + R() * 3;
      add('cloud', S.ico0, place(x + Math.cos(ry) * ox, y + R() * 3, z + Math.sin(ry) * ox, s * 1.4, s * 0.75, s, R() * 3), (p, nn, out) => out.setRGB(1, 1, 1).multiplyScalar(0.84 + 0.16 * Math.max(0, nn.y)));
    }
  }

  // ---------- matériaux et maillages ----------
  const matCache = new Map();
  const ink = inkMaterial(look.ink);
  const aoMat = new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const matFor = (key) => {
    if (matCache.has(key)) return matCache.get(key);
    let m;
    if (key === 'ink') m = ink;
    else if (key === 'ao') m = aoMat;
    else if (key === 'glow') m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    else if (key === 'cloud') m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
    else if (key === 'water') m = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.8, emissive: 0x0b3b44 });
    else m = new THREE.MeshLambertMaterial({ vertexColors: true, map: PAT[key.split('|')[0]] || PAT.plain });
    matCache.set(key, m);
    return m;
  };
  const inkMeshes = [];
  let vertices = 0, meshes = 0;
  for (const B of buckets.values()) {
    if (!B.P.length) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(B.P, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(B.N, 3));
    if (B.key !== 'ink') {
      geo.setAttribute('color', new THREE.Float32BufferAttribute(B.C, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(B.U, 2));
    }
    geo.computeBoundingSphere();
    vertices += B.P.length / 3;
    meshes++;
    const mesh = new THREE.Mesh(geo, matFor(B.key));
    const mode = B.key.split('|')[1];
    mesh.castShadow = mode === 'cast';
    mesh.receiveShadow = mode === 'cast' || mode === 'flat' || B.key === 'water';
    if (B.key === 'ao') mesh.renderOrder = 1;
    if (B.key === 'water') mesh.renderOrder = 2;
    if (B.key === 'ink') inkMeshes.push(mesh);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
  }
  buckets.clear();

  // Eau du lagon (on y marche jusqu'aux chevilles)
  if (look.far === 'island') {
    const k = map.scale || 1;
    const lag = new THREE.Mesh(new THREE.PlaneGeometry(28 * k, 16 * k).rotateX(-Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: look.water[0], transparent: true, opacity: 0.72, depthWrite: false }));
    lag.position.set(0, -0.55, 0);
    lag.renderOrder = 2;
    scene.add(lag);
  }

  // ---------- ciel en dégradé ----------
  const sunDir = new THREE.Vector3(...look.sun[2]).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: color(look.sky[0]) }, hor: { value: color(look.sky[1]) }, bot: { value: color(look.sky[2]) }, sd: { value: sunDir }, sc: { value: color(look.sun[0]) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 bot; uniform vec3 sd; uniform vec3 sc; varying vec3 vP;
      void main(){
        float h = vP.y;
        vec3 c = h > 0.0 ? mix(hor, top, pow(smoothstep(0.0, 0.5, h), 0.6)) : mix(hor, bot, smoothstep(0.0, -0.25, h));
        float s = max(dot(vP, sd), 0.0);
        c += sc * (smoothstep(0.9993, 0.9996, s) * 1.6 + pow(s, 12.0) * 0.22);
        c = mix(c, hor * 1.04, exp(-abs(h) * 16.0) * 0.35);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const skyR = Math.max(520, R0 * 2 + 460);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(skyR, 32, 16), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
  scene.fog = new THREE.Fog(look.fog, Math.max(70, R0 * 0.9), Math.max(300, R0 * 3.4));
  if (renderer) {
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMat));
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.02).texture;
    scene.environmentIntensity = 0.55;
    pm.dispose();
  }

  // ---------- lumières : ciel (hémisphère) + soleil avec ombres ----------
  scene.add(new THREE.HemisphereLight(look.hemi[0], look.hemi[1], look.hemi[2]));
  const sun = new THREE.DirectionalLight(look.sun[0], look.sun[1]);
  const sunOff = sunDir.clone().multiplyScalar(40);
  sun.position.set(mcx + sunOff.x, sunOff.y, mcz + sunOff.z);
  sun.target.position.set(mcx, 0, mcz);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'basse' ? 1024 : 2048, quality === 'basse' ? 1024 : 2048);
  const sc = sun.shadow.camera;
  const big = bx1 - bx0 > 50;
  const SR = big ? 36 : Math.ceil(R0) + 2;
  sc.left = -SR; sc.right = SR; sc.top = SR; sc.bottom = -SR; sc.near = 2; sc.far = 120;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  // Grandes cartes : la zone d'ombre suit le joueur (ombres nettes sans énorme texture)
  const follow = (x, z) => {
    if (!big) return;
    const sx = Math.round(x / 2) * 2, sz = Math.round(z / 2) * 2;
    sun.position.set(sx + sunOff.x, sunOff.y, sz + sunOff.z);
    sun.target.position.set(sx, 0, sz);
  };
  // Qualité basse : pas de contours (un dessin de moins de toute la carte)
  const setQuality = (q) => { for (const m of inkMeshes) m.visible = q !== 'basse'; };
  setQuality(quality);
  scene.userData.stats = { vertices, meshes };
  return { scene, follow, setQuality };
}

// Petite texture ronde floue (flash du tir, étincelles).
export function glowTexture(inner = 'rgba(255,240,180,1)', outer = 'rgba(255,140,0,0)', mid = 'rgba(255,200,80,0.8)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.35, mid);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

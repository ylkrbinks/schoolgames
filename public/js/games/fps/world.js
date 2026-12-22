// Arène : construction du décor 3D, style « Nuit des lanternes » (looks.js) : matières en relief (surfaces.js),
// lune froide, lanternes chaudes dont la lumière et les ombres sont calculées une fois au chargement (light.js),
// sol mouillé, ciel étoilé. Qualité basse : mêmes couleurs et même lumière, sans relief, reflets ni ombres mobiles.
//
// Tout le décor fixe est fusionné en quelques maillages par zone de 40 m (un par matière) : quelques
// dizaines d'appels de dessin au lieu de près d'un millier, et la caméra ne dessine que les zones visibles.
// Aucun hasard non reproductible : le même décor pour tout le monde, à chaque chargement.
import * as THREE from '../../../vendor/three.min.js';
import { LOOKS, NIGHT, matLook } from './looks.js';
import { surface, TINT } from './surfaces.js';
import { makeTracer, wallSpots, placeLanterns, bake } from './light.js';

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
  const v = new THREE.Vector3(), n = new THREE.Vector3(), c = new THREE.Color(), nm = new THREE.Matrix3();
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
    v.fromBufferAttribute(pos, 0);
    if (mtx) v.applyMatrix4(mtx);
    const B = get(key, v.x, v.z);
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i);
      n.fromBufferAttribute(nor, i);
      if (mtx) { v.applyMatrix4(mtx); n.applyMatrix3(nm).normalize(); }
      B.P.push(v.x, v.y, v.z);
      B.N.push(n.x, n.y, n.z);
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
    cyl6: new THREE.CylinderGeometry(0.5, 0.5, 1, 10),
    cyl8: new THREE.CylinderGeometry(0.5, 0.5, 1, 18),
    cyl12: new THREE.CylinderGeometry(0.5, 0.5, 1, 24),
    taper8: new THREE.CylinderGeometry(0.38, 0.5, 1, 14),
    cone6: facets(new THREE.ConeGeometry(0.5, 1, 6)),
    cone8: new THREE.ConeGeometry(0.5, 1, 16),
    pyr4: facets(new THREE.ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)),
    ico0: facets(new THREE.IcosahedronGeometry(0.5, 0)),
    ico1: facets(new THREE.IcosahedronGeometry(0.5, 1)),
    dode: facets(new THREE.DodecahedronGeometry(0.5, 0)),
    dome: new THREE.SphereGeometry(0.5, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2),
  };
  return S;
}

// Feuillages : une palme recourbée (bord en dents) et une boule de petites feuilles.
const LEAVES = (() => {
  const blade = (rise, fall) => {
    const n = 9, v = [];
    const at = (i, s) => { const t = i / n, w = 0.13 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.06)) * (i % 2 ? 1 : 0.55); return [t * (1 - 0.18 * t), rise * t - fall * t * t - (s ? w * 0.5 : 0), s * w]; };
    for (let i = 0; i < n; i++) for (const s of [-1, 1]) {
      const a = at(i, 0), b = at(i + 1, 0), c = at(i + 1, s), d = at(i, s);
      v.push(...(s < 0 ? [a, b, c, a, c, d] : [a, c, b, a, d, c]).flat());
    }
    return tris(v);
  };
  const tris = (v) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g; };
  const ball = () => {
    const v = [], R = rng(5), p = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 0; i < 70; i++) {
      const y = 1 - (2 * (i + 0.5)) / 70, r = Math.sqrt(1 - y * y), t = i * 2.39996;
      p.set(Math.cos(t) * r, y, Math.sin(t) * r);
      a.set(R() - 0.5, R() - 0.5, R() - 0.5).cross(p).normalize().multiplyScalar(0.1);
      b.crossVectors(p, a).normalize().multiplyScalar(0.17).addScaledVector(p, 0.05);
      p.multiplyScalar(0.38 + R() * 0.1);
      v.push(p.x - b.x, p.y - b.y, p.z - b.z, p.x + a.x, p.y + a.y, p.z + a.z, p.x + b.x, p.y + b.y, p.z + b.z, p.x - b.x, p.y - b.y, p.z - b.z, p.x + b.x, p.y + b.y, p.z + b.z, p.x - a.x, p.y - a.y, p.z - a.z);
    }
    return tris(v);
  };
  return { up: blade(0.55, 0.75), down: blade(0.3, 1.05), ball: ball() };
})();

// ---------- construction ----------
export function buildWorld(map, quality, renderer) {
  const look = LOOKS[map.id] || LOOKS.skatepark;
  const scene = new THREE.Scene();
  const S = shapes();
  const { buckets, add, quad } = painter();
  const R = rng(map.id.length * 131 + 7);
  const bigMap = (map.bounds[2] - map.bounds[0]) * (map.bounds[3] - map.bounds[1]) > 6000;
  const fine = bigMap ? 1.7 : 0.9; // finesse de la lumière sur les sols et les murs
  const pal = { dom: color(look.pal.dom), sec: color(look.pal.sec), sec2: color(look.pal.sec2), acc: color(look.pal.acc) };
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), pv = new THREE.Vector3(), sv = new THREE.Vector3();
  const place = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rx = 0, rz = 0) => mtx.compose(pv.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), sv.set(sx, sy, sz));
  const meters = (pat) => surface(pat).meters;

  // Pièce d'un objet : forme de base placée, couleur
  const part = (g, x, y, z, col, o = {}) => {
    const m = place(x, y, z, o.sx ?? 1, o.sy ?? 1, o.sz ?? 1, o.ry || 0, o.rx || 0, o.rz || 0);
    const pat = o.pat || 'plain';
    add(o.key || `${pat}|cast`, g, m, col, o.shade === null ? null : (o.shade || propShade(o.y0 ?? y - (o.sy ?? 1) / 2, o.h ?? (o.sy ?? 1))), meters(pat));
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
  const bark = color(0x8a5c36), bark2 = color(0x74492a), leafA = color(look.leaf?.[0] ?? (look.far === 'snow' ? 0x2f6e4f : 0x3fa34d)), leafB = color(look.leaf?.[1] ?? (look.far === 'snow' ? 0x285f45 : 0x2d8a45));
  // Boule de feuilles : un cœur sombre et des feuilles tout autour
  const foliage = (x, y, z, col, o) => { part(S.ico1, x, y, z, col.clone().multiplyScalar(0.35), { ...o, sx: o.sx * 0.8, sy: o.sy * 0.8, sz: o.sz * 0.8, key: 'leaf|cast', shade: null }); part(LEAVES.ball, x, y, z, col, { ...o, key: 'leaf|cast', shade: null }); };
  const palm = (x, y, z, h = 4.6, s = 1) => {
    const n = 6, lean = (hash2(x, z) - 0.5) * 0.7, dirA = hash2(z, x) * Math.PI * 2;
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, r = (0.4 - 0.12 * t) * s;
      part(S.taper8, x + Math.cos(dirA) * lean * t * t, y + h * t, z + Math.sin(dirA) * lean * t * t, i % 2 ? bark : bark2,
        { sx: r, sy: h / n + 0.03, sz: r, shade: null });
    }
    const tx = x + Math.cos(dirA) * lean, tz = z + Math.sin(dirA) * lean;
    for (let i = 0; i < 17; i++) part(i < 8 ? LEAVES.up : LEAVES.down, tx, y + h - 0.05, tz, i % 2 ? leafA : leafB, { key: 'leaf|cast', sx: (i < 8 ? 2.2 : 2.6) * s, sy: 2.4 * s, sz: 2.4 * s, ry: i * 2.4 + hash2(x + i, z) * 0.5, shade: null });
    for (let i = 0; i < 3; i++) part(S.ico0, tx + Math.cos(i * 2.1) * 0.22, y + h - 0.12, tz + Math.sin(i * 2.1) * 0.22, color(0x5a3a1e), { sx: 0.26, sy: 0.26, sz: 0.26, shade: null });
  };
  const pine = (x, y, z, h = 5.5, snowy = true) => {
    part(S.cyl6, x, y + h * 0.15, z, bark2, { sx: 0.34, sy: h * 0.3, sz: 0.34 });
    for (let i = 0; i < 3; i++) {
      const r = 3.2 - i * 0.85, ch = h * 0.36, yb = y + h * 0.22 + i * h * 0.2;
      part(S.cone8, x, yb + ch / 2, z, leafA, { sx: r, sy: ch, sz: r, ry: i * 0.4 });
      if (snowy) part(S.cone8, x, yb + ch * 0.78, z, color(0xf6f9ff), { sx: r * 0.5, sy: ch * 0.45, sz: r * 0.5, ry: i * 0.4 });
    }
  };
  const bushBlob = (x0, y0, z0, x1, y1, z1, k = 4) => {
    const w = x1 - x0, d = z1 - z0, h = y1 - y0;
    for (let i = 0; i < k; i++) {
      const fx = 0.3 + 0.4 * (i % 2), fz = 0.3 + 0.4 * ((i >> 1) % 2), r = Math.min(w, d) * (0.55 + hash2(x0 + i, z0) * 0.2);
      foliage(x0 + w * fx, y0 + r * 0.42 + (i > 1 ? h * 0.25 : 0), z0 + d * fz, i % 2 ? leafA : leafB, { sx: r, sy: r * 0.8, sz: r, ry: i });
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
    part(S.box, px, y0 + 0.3 + h * 0.74, pz, paint, { sx: L * 0.52, sy: 0.06, sz: W * 0.9, ry });
    for (const u of [-L * 0.32, L * 0.32]) for (const w of [-W / 2 + 0.12, W / 2 - 0.12]) {
      [px, pz] = at(u, w);
      part(S.cyl8, px, y0 + 0.34, pz, tyre, { sx: 0.68, sy: 0.26, sz: 0.68, rx: Math.PI / 2, ry, shade: null });
    }
    for (const w of [-W * 0.32, W * 0.32]) {
      [px, pz] = at(L / 2 + 0.01, w); add('glow', S.box, place(px, y0 + 0.62, pz, 0.04, 0.12, 0.32, ry), lamp);
      [px, pz] = at(-L / 2 - 0.01, w); add('glow', S.box, place(px, y0 + 0.66, pz, 0.04, 0.12, 0.32, ry), color(0xff3b3b));
    }
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  const CAR_PAINT = [0xe5484d, 0x3b82f6, 0xf2b705, 0x22a06b, 0xf4f4f5, 0x2b2f3a];
  const roofPyr = (x0, z0, x1, z1, y, over, rise, col) => {
    part(S.pyr4, (x0 + x1) / 2, y + rise / 2, (z0 + z1) / 2, col, { sx: x1 - x0 + over * 2, sy: rise, sz: z1 - z0 + over * 2, pat: 'wood', y0: y, h: rise });
  };

  P.crate = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, col, { pat: 'wood' });
    const dark = col.clone().multiplyScalar(0.62), f = 0.07;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) boxPart(x - f, y0, z - f, x + f, y1, z + f, dark);
    for (const a of [z0, z1]) boxPart(x0, y1 - f, a - f, x1, y1 + 0.01, a + f, dark);
    for (const a of [x0, x1]) boxPart(a - f, y1 - f, z0, a + f, y1 + 0.01, z1, dark);
    if (y0 < 0.05) aoBlob(x0, z0, x1, z1, y0, 0.25);
  };
  P.barrels = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, h = y1 - y0, r = Math.min(w, d) / 4 - 0.02;
    for (const fx of [0.25, 0.75]) for (const fz of [0.25, 0.75]) {
      const x = x0 + w * fx, z = z0 + d * fz;
      part(S.cyl8, x, y0 + h / 2, z, color(fx === fz ? look.pal.sec2 : 0x8a5a35), { sx: r * 2, sy: h, sz: r * 2, y0, h });
      for (const t of [0.22, 0.78]) part(S.cyl8, x, y0 + h * t, z, color(0x3a3a40), { sx: r * 2 + 0.03, sy: 0.06, sz: r * 2 + 0.03, shade: null });
    }
    aoBlob(x0, z0, x1, z1, y0, 0.2);
  };
  P.jar = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, r = Math.min(x1 - x0, z1 - z0) / 2, h = y1 - y0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    const pts = [[0, 0], [0.5, 0], [0.7, 0.12], [0.98, 0.4], [0.85, 0.7], [0.5, 0.86], [0.42, 0.92], [0.56, 1], [0.4, 0.99]].map(([a, c]) => new THREE.Vector2(a * r, c * h));
    const g = new THREE.LatheGeometry(new THREE.SplineCurve(pts).getPoints(18), 20);
    part(g, x, y0, z, col, { y0, h });
    g.dispose();
    aoBlob(x0, z0, x1, z1, y0, 0.15);
  };
  P.cart = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, along = x1 - x0 > z1 - z0;
    boxPart(x0, y0 + 0.45, z0, x1, y1, z1, color(0x9a6a43), { pat: 'wood' });
    const x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    for (const s of [-1, 1]) part(S.cyl12, along ? x : x + s * ((x1 - x0) / 2 + 0.05), y0 + 0.42, along ? z + s * ((z1 - z0) / 2 + 0.05) : z, color(0x5b3b22),
      { sx: 0.84, sy: 0.1, sz: 0.84, rx: Math.PI / 2, ry: along ? 0 : Math.PI / 2 });
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  P.stall = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, along = w > d;
    boxPart(x0, y0, z0, x1, y1, z1, color(0x9a6a43), { pat: 'wood' });
    for (const px of [x0 + 0.06, x1 - 0.06]) for (const pz of [z0 + 0.06, z1 - 0.06]) boxPart(px - 0.05, y1, pz - 0.05, px + 0.05, y0 + 2.5, pz + 0.05, color(0x5b3b22));
    const n = 6, cols = [pal.sec2, color(0xf4efe6)];
    for (let i = 0; i < n; i++) {
      const L = (along ? w : d) + 0.6, sw = L / n, off = -L / 2 + sw * (i + 0.5);
      const cx = along ? (x0 + x1) / 2 + off : (x0 + x1) / 2, cz = along ? (z0 + z1) / 2 : (z0 + z1) / 2 + off;
      part(S.box, cx, y0 + 2.5, cz, cols[i % 2], { sx: along ? sw : d + 1.2, sy: 0.07, sz: along ? w + 1.2 : sw, rx: along ? 0.12 : 0, rz: along ? 0 : -0.12, shade: null });
    }
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  P.boat = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, along = x1 - x0 > z1 - z0, L = along ? x1 - x0 : z1 - z0, W = along ? z1 - z0 : x1 - x0, h = y1 - y0;
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, flip = (x0 + z0) > 0 ? -1 : 1, ry = along ? 0 : Math.PI / 2;
    const at = (u) => (along ? [cx + u * flip, cz] : [cx, cz + u * flip]);
    let [px, pz] = at(-L * 0.1);
    part(S.box, px, y0 + h / 2, pz, color(0xf4f1ea), { sx: L * 0.8, sy: h, sz: W, ry, y0, h });
    part(S.box, px, y1 - 0.15, pz, pal.acc, { sx: L * 0.8 + 0.02, sy: 0.12, sz: W + 0.02, ry, shade: null });
    part(S.box, px, y1 - 0.01, pz, color(0xa86b3c), { sx: L * 0.7, sy: 0.04, sz: W - 0.24, ry, pat: 'wood' });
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
      part(S.cyl8, x, y0 + r, z, col, { sx: r * 2, sy: L, sz: r * 2, rz: w > d ? Math.PI / 2 : 0, rx: w > d ? 0 : Math.PI / 2, pat: 'blocks', y0, h });
    } else {
      part(S.cyl8, x, y0 + h / 2, z, col, { sx: w - 0.12, sy: h, sz: d - 0.12, pat: 'blocks', y0, h });
      boxPart(x0, y0, z0, x1, y0 + 0.25, z1, col.clone().multiplyScalar(0.9), { pat: 'blocks' });
      if (h > 2.5) boxPart(x0 - 0.05, y1 - 0.3, z0 - 0.05, x1 + 0.05, y1, z1 + 0.05, col.clone().multiplyScalar(1.05), { pat: 'blocks' });
      else part(S.ico0, x, y1, z, col.clone().multiplyScalar(0.95), { sx: w * 0.9, sy: 0.4, sz: d * 0.9, ry: hash2(x, z) * 3 }); // cassure
    }
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  P.idol = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, face = (x0 + x1) / 2 < 0 ? 1 : -1, cz = (z0 + z1) / 2;
    boxPart(x0, y0, z0, x1, y1, z1, col, { pat: 'blocks' });
    boxPart(x0 - 0.15, y1, z0 - 0.15, x1 + 0.15, y1 + 0.35, z1 + 0.15, pal.acc.clone().multiplyScalar(0.8));
    const fx = (x0 + x1) / 2 + face * (w / 2 + 0.02);
    for (const ez of [-0.4, 0.4]) glowBox(fx - 0.03, y1 - 0.85, cz + ez - 0.17, fx + 0.03, y1 - 0.6, cz + ez + 0.17, pal.acc);
    boxPart(fx - 0.04, y1 - 1.5, cz - 0.55, fx + 0.04, y1 - 1.32, cz + 0.55, color(0x2a2a22));
    aoBlob(x0, z0, x1, z1, y0, 0.4);
  };
  P.bigtree = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, r = Math.min(x1 - x0, z1 - z0) / 2, h = y1 - y0, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    part(S.taper8, x, y0 + h / 2, z, bark, { sx: r * 2.2, sy: h, sz: r * 2.2, y0, h });
    for (let k = 0; k < 6; k++) {
      const cr = 5 + hash2(x + k, z) * 2.5, a = k * 1.05;
      foliage(x + Math.cos(a) * 2.6, y1 + 0.8 + (k % 3) * 0.9, z + Math.sin(a) * 2.6, k % 2 ? leafA : leafB, { sx: cr, sy: cr * 0.7, sz: cr, ry: k });
    }
    for (let k = 0; k < 4; k++) { // racines
      const a = k * Math.PI / 2 + 0.4;
      part(S.box, x + Math.cos(a) * r * 1.3, y0 + 0.25, z + Math.sin(a) * r * 1.3, bark2, { sx: 1.4, sy: 0.5, sz: 0.35, ry: -a });
    }
  };
  P.tower = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, color(matLook(look, 'tower')[0]), { pat: 'blocks' });
    rim(x0, z0, x1, z1, y1, pal.acc, 'glow');
    // toit au-dessus du plus haut saut (œil à ~3,4 m au-dessus du plancher)
    for (const px of [x0 + 0.12, x1 - 0.12]) for (const pz of [z0 + 0.12, z1 - 0.12]) boxPart(px - 0.1, y1, pz - 0.1, px + 0.1, y1 + 3.9, pz + 0.1, color(0x7a5233));
    roofPyr(x0, z0, x1, z1, y1 + 3.9, 0.6, 1.8, color(matLook(look, 'thatch')[0]));
  };
  P.thatch = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, color(matLook(look, 'plank')[0]), { pat: 'wood' });
    roofPyr(x0, z0, x1, z1, y1, 0.5, 1.6, color(matLook(look, 'thatch')[0]));
  };
  P.planter = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, col);
    boxPart(x0 + 0.1, y1 - 0.02, z0 + 0.1, x1 - 0.1, y1 + 0.03, z1 - 0.1, color(0x5a3c24), { shade: null });
    rim(x0, z0, x1, z1, y1, lighten(col, 0.4));
    aoBlob(x0, z0, x1, z1, y0, 0.25);
  };
  P.post = (b, col) => boxPart(b[0], b[1], b[2], b[3], b[4], b[5], col, { pat: 'wood' });
  P.rail = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0;
    if (y1 - y0 > 3) { boxPart(x0, y0, z0, x1, y1, z1, col); return; } // poteau d'échafaudage
    const along = w >= d;
    boxPart(x0, y1 - 0.08, z0, x1, y1, z1, col);
    for (const t of [0.15, 0.85]) {
      const x = along ? x0 + w * t : (x0 + x1) / 2, z = along ? (z0 + z1) / 2 : z0 + d * t;
      boxPart(x - 0.04, y0, z - 0.04, x + 0.04, y1 - 0.08, z + 0.04, col);
    }
  };
  P.ledge = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, col);
    rim(x0, z0, x1, z1, y1, color(0xe8edf2));
    if (y0 < 0.06) aoBlob(x0, z0, x1, z1, y0, 0.25);
  };
  // Pilier : fût rond, socle et chapiteau (la boîte de collision est carrée : le socle la remplit)
  P.pillar = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, h = y1 - y0, pat = matLook(look, 'pillar')[1], pale = lighten(col, 0.2);
    part(S.cyl12, x, y0 + h / 2, z, col, { sx: x1 - x0 - 0.12, sy: h, sz: z1 - z0 - 0.12, pat, y0, h });
    boxPart(x0, y0, z0, x1, y0 + 0.45, z1, pale, { pat: 'blocks' });
    boxPart(x0, y1 - 0.35, z0, x1, y1, z1, pale, { pat: 'blocks' });
    aoBlob(x0, z0, x1, z1, y0, 0.3);
  };
  // Mur à arcades aveugles : pilastres et arcs en relief de quelques centimètres
  P.arcade = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, h = y1 - y0, dark = col.clone().multiplyScalar(0.55), pale = lighten(col, 0.15);
    const segs = (l) => Math.max(1, Math.ceil(l / fine)), g = new THREE.BoxGeometry(x1 - x0, h, z1 - z0, segs(x1 - x0), segs(h), segs(z1 - z0));
    add('blocks|cast', g, place((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).clone(), mottled(col), null, meters('blocks')); g.dispose();
    boxPart(x0 - 0.1, y1 - 0.3, z0 - 0.1, x1 + 0.1, y1, z1 + 0.1, pale, { pat: 'blocks', shade: null });
    for (const [along, face, s] of [[true, z0, -1], [true, z1, 1], [false, x0, -1], [false, x1, 1]]) {
      const a = along ? x0 : z0, L = (along ? x1 : z1) - a, n = Math.max(1, Math.round(L / 2.4)), w = L / n, r = 0.78;
      const put = (u0, v0, u1, v1, d, c) => (along ? boxPart(u0, v0, Math.min(face, face + s * d), u1, v1, Math.max(face, face + s * d), c, { pat: 'blocks', shade: null }) : boxPart(Math.min(face, face + s * d), v0, u0, Math.max(face, face + s * d), v1, u1, c, { pat: 'blocks', shade: null }));
      for (let i = 0; i < n; i++) {
        const c = a + w * (i + 0.5);
        put(c - r, y0 + 0.5, c + r, y0 + 2.4, 0.012, dark);
        for (let k = 0; k < 6; k++) { const t = (k + 0.5) / 6, q = r * Math.sqrt(1 - t * t); put(c - q, y0 + 2.4 + (r * k) / 6, c + q, y0 + 2.4 + (r * (k + 1)) / 6, 0.012, dark); }
        for (const k of [-1, 1]) put(c + k * (r + 0.14) - 0.14, y0, c + k * (r + 0.14) + 0.14, y0 + 2.5, 0.05, pale);
      }
    }
    for (const s of ['s', 'n', 'w', 'e']) aoWall(x0, z0, x1, z1, y0, s);
  };
  P.hedge = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, n = Math.max(2, Math.round(Math.max(w, d) / 0.5));
    boxPart(x0 + 0.06, y0, z0 + 0.06, x1 - 0.06, y1 - 0.06, z1 - 0.06, col.clone().multiplyScalar(0.7), { pat: 'grass' });
    for (let i = 0; i < n; i++) for (const s of [0.3, 0.7]) { const t = (i + 0.5) / n; part(LEAVES.ball, w > d ? x0 + w * t : x0 + w * s, y1 - 0.35, w > d ? z0 + d * s : z0 + d * t, col, { key: 'leaf|cast', sx: 0.85, sy: 0.9, sz: 0.85, ry: i * 1.7, shade: null }); }
    aoBlob(x0, z0, x1, z1, y0, 0.25);
  };
  // Arbre en fleurs : tronc penché, couronne au-dessus des têtes, pétales au sol
  P.arbre = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, h = y1 - y0;
    part(S.taper8, x, y0 + h * 0.4, z, bark2, { sx: 0.75, sy: h * 0.8, sz: 0.75, y0, h });
    for (let k = 0; k < 6; k++) { const a = k * 1.05 + x, r = k ? 1.35 : 0; foliage(x + Math.cos(a) * r, y1 + 0.1 + (k % 3) * 0.45, z + Math.sin(a) * r, k % 2 ? leafA : leafB, { sx: 2.5, sy: 1.8, sz: 2.5, ry: k }); }
    for (let k = 0; k < 26; k++) { const a = k * 2.4, r = 0.7 + hash2(x + k, z) * 2.2; part(S.box, x + Math.cos(a) * r, y0 + 0.012, z + Math.sin(a) * r, leafA, { sx: 0.1, sy: 0.012, sz: 0.07, ry: a, shade: null }); }
    aoBlob(x0, z0, x1, z1, y0, 0.5);
  };
  // Pagode : trois toits à bords relevés au-dessus de la place (hors de portée)
  P.pagode = (b, col) => {
    const [x0, y0, , x1, y1] = b, H = (y1 - y0) / 3, tile = color(look.roof), red = pal.sec;
    for (let k = 0; k < 3; k++) {
      const R = ((x1 - x0) / 2) * (1 - k * 0.22), r = R * 0.66, y = y0 + H * k;
      boxPart(-R, y, -R, R, y + 0.22, R, red, { pat: 'wood' });
      for (const [i, f] of [[0, 1.08], [1, 0.82], [2, 0.64]]) boxPart(-R * f, y + 0.22 + i * 0.42, -R * f, R * f, y + 0.64 + i * 0.42, R * f, tile, { pat: 'wood' });
      for (const a of [-1, 1]) for (const c of [-1, 1]) {
        part(S.pyr4, a * R * 1.04, y + 0.95, c * R * 1.04, tile, { sx: 0.7, sy: 1.1, sz: 0.7 });
        add('lantern', S.cyl8, place(a * R * 0.98, y - 0.4, c * R * 0.98, 0.42, 0.55, 0.42), new THREE.Color(3.6, 0.7, 0.4));
      }
      boxPart(-r, y + 1.4, -r, r, y + H, r, col, { pat: 'plaster' });
      for (const s of [-1, 1]) for (const u of [-0.5, 0.5]) { glowBox(u * r - 0.5, y + 2, s * (r + 0.02) - 0.02, u * r + 0.5, y + 3.3, s * (r + 0.02) + 0.02, color(0xffb45a)); glowBox(s * (r + 0.02) - 0.02, y + 2, u * r - 0.5, s * (r + 0.02) + 0.02, y + 3.3, u * r + 0.5, color(0xffb45a)); }
    }
    part(S.pyr4, 0, y1 + 0.9, 0, tile, { sx: 6.4, sy: 2.4, sz: 6.4 });
    part(S.cyl6, 0, y1 + 3, 0, color(0xd9a53a), { sx: 0.25, sy: 2.8, sz: 0.25 });
  };
  // Tour de l'horloge : quatre cadrans allumés, clocher
  P.horloge = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, r = (x1 - x0) / 2, stone = color(matLook(look, 'marbre')[0]), ink = color(0x22262e);
    boxPart(x0, y0, z0, x1, y1, z1, col, { pat: 'brick' });
    for (const y of [y0, y0 + 4, y1 - 5.2, y1 - 0.4]) boxPart(x0 - 0.25, y, z0 - 0.25, x1 + 0.25, y + 0.4, z1 + 0.25, stone, { pat: 'blocks' });
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const disc = (d, s, c, key) => { const o = { sx: s, sy: 0.08, sz: s, rx: nz ? Math.PI / 2 : 0, rz: nx ? Math.PI / 2 : 0, shade: null }; if (key) add('glow', S.cyl12, place(nx * (r + d), y1 - 2.7, nz * (r + d), s, 0.08, s, 0, o.rx, o.rz), c); else part(S.cyl12, nx * (r + d), y1 - 2.7, nz * (r + d), c, o); };
      disc(0.05, 4, stone); disc(0.1, 3.5, color(0xffdf9e), true);
      const hand = (l, a) => { const m = r + 0.17; part(S.box, nx * m + Math.abs(nz) * Math.sin(a) * l * 0.5, y1 - 2.7 + Math.cos(a) * l * 0.5, nz * m + Math.abs(nx) * Math.sin(a) * l * 0.5, ink, { sx: nx ? 0.05 : 0.14, sy: l, sz: nz ? 0.05 : 0.14, rz: nz ? -a : 0, rx: nx ? a : 0, shade: null }); };
      hand(1.5, 0.6); hand(1, -0.9);
    }
    for (const a of [-1, 1]) for (const c of [-1, 1]) boxPart(a * (r - 0.3) - 0.3, y1, c * (r - 0.3) - 0.3, a * (r - 0.3) + 0.3, y1 + 3, c * (r - 0.3) + 0.3, stone, { pat: 'blocks' });
    add('lantern', S.ico1, place(0, y1 + 1.4, 0, 1.3, 1.3, 1.3), new THREE.Color(4, 2, 0.7));
    roofPyr(x0, z0, x1, z1, y1 + 3, 0.4, 5, color(look.roof));
  };
  // Donjon : créneaux, meurtrières éclairées, brasiers et étendards aux couleurs de la carte
  P.donjon = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, r = (x1 - x0) / 2;
    boxPart(x0, y0, z0, x1, y1, z1, col, { pat: 'blocks' });
    boxPart(x0 - 0.35, y1 - 0.5, z0 - 0.35, x1 + 0.35, y1 + 0.3, z1 + 0.35, col.clone().multiplyScalar(0.85), { pat: 'blocks' });
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) { const u = -r + ((i + 0.5) * r) / 2; for (const [x, z] of [[u, s * (r + 0.15)], [s * (r + 0.15), u]]) boxPart(x - 0.32, y1 + 0.3, z - 0.32, x + 0.32, y1 + 1.1, z + 0.32, col, { pat: 'blocks' }); }
    for (const s of [-1, 1]) {
      glowBox(-0.18, y1 - 3.4, s * (r + 0.02) - 0.02, 0.18, y1 - 1.9, s * (r + 0.02) + 0.02, color(0xffb45a));
      glowBox(s * (r + 0.02) - 0.02, y1 - 3.4, -0.18, s * (r + 0.02) + 0.02, y1 - 1.9, 0.18, color(0xffb45a));
      boxPart(-0.75, y1 - 8, s * (r + 0.06) - 0.03, 0.75, y1 - 4, s * (r + 0.06) + 0.03, pal.sec2, { shade: null });
      boxPart(s * (r + 0.06) - 0.03, y1 - 8, -0.75, s * (r + 0.06) + 0.03, y1 - 4, 0.75, pal.sec2, { shade: null });
    }
    add('lantern', S.ico1, place(0, y1 + 1.1, 0, 1.4, 1.2, 1.4), new THREE.Color(5, 2, 0.5));
  };
  P.minaret = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, r = (x1 - x0) / 2, wall = pal.dom, band = pal.acc;
    boxPart(x0, y0, z0, x1, y1 - 3, z1, wall, { pat: 'blocks' });
    for (const y of [y0 + 2.4, y1 - 4]) boxPart(x0 - 0.05, y, z0 - 0.05, x1 + 0.05, y + 0.7, z1 + 0.05, band, { pat: 'zellige', shade: null });
    boxPart(x0 - 0.6, y1 - 3, z0 - 0.6, x1 + 0.6, y1 - 2.6, z1 + 0.6, wall, { pat: 'blocks' });
    for (const s of [-1, 1]) for (const [a, c] of [[0, s], [s, 0]]) glowBox(x + a * r - 0.25 - 0.02 * Math.abs(a), y1 - 6.4, z + c * r - 0.25, x + a * r + 0.25, y1 - 5, z + c * r + 0.25, color(0xffb45a));
    part(S.cyl12, x, y1 - 1.4, z, wall, { sx: r * 1.2, sy: 2.4, sz: r * 1.2 });
    part(S.dome, x, y1 - 0.2, z, band, { sx: r * 1.6, sy: r * 2.2, sz: r * 1.6 });
    part(S.cyl6, x, y1 + 2, z, color(0xd9a53a), { sx: 0.12, sy: 1.6, sz: 0.12 });
    add('lantern', S.ico1, place(x, y1 - 2.1, z + r * 0.9, 0.4, 0.5, 0.4), new THREE.Color(5, 2, 0.5));
  };
  P.citerne = (b) => { // château d'eau sur quatre pieds
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, steel = color(0x4a5260), tank = color(0xb9573a);
    for (const a of [-1, 1]) for (const c of [-1, 1]) boxPart(x + a * w * 0.36 - 0.12, y0, z + c * w * 0.36 - 0.12, x + a * w * 0.36 + 0.12, y0 + 3.4, z + c * w * 0.36 + 0.12, steel);
    boxPart(x0, y0 + 3.3, z0, x1, y0 + 3.5, z1, steel);
    part(S.cyl12, x, (y0 + 3.5 + y1) / 2, z, tank, { sx: w * 0.95, sy: y1 - y0 - 3.5, sz: w * 0.95, pat: 'metal' });
    part(S.cyl12, x, y1 - 1.6, z, color(0xf4ead8), { sx: w * 0.96, sy: 0.7, sz: w * 0.96, shade: null });
    part(S.cone8, x, y1 + 0.7, z, steel, { sx: w * 1.05, sy: 1.5, sz: w * 1.05 });
    add('lantern', S.ico1, place(x, y1 + 1.7, z, 0.5, 0.5, 0.5), new THREE.Color(5, 0.5, 0.3));
  };
  P.coupole = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0;
    part(S.cyl12, x, y0 + 0.9, z, pal.dom, { sx: w * 0.9, sy: 1.8, sz: w * 0.9, pat: 'plaster' });
    for (let i = 0; i < 8; i++) { const a = i * 0.785; add('glow', S.box, place(x + Math.sin(a) * w * 0.45, y0 + 1, z + Math.cos(a) * w * 0.45, 0.5, 0.9, 0.06, a), color(0xffb45a)); }
    part(S.dome, x, y0 + 1.8, z, pal.sec2, { sx: w * 0.95, sy: (y1 - y0 - 1.8) * 2, sz: w * 0.95, pat: 'zellige', shade: null });
    part(S.cyl6, x, y1 + 0.7, z, color(0xd9a53a), { sx: 0.14, sy: 1.8, sz: 0.14 });
  };
  P.beffroi = (b) => {
    P.tower(b);
    add('lantern', S.cone8, place((b[0] + b[3]) / 2, b[4] + 2.2, (b[2] + b[5]) / 2, 1.4, 1.6, 1.4), new THREE.Color(3.4, 1.7, 0.5));
  };
  // Manège : socle et mât au centre, chevaux de bois et ampoules
  P.manege = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, col);
    for (const y of [y0 + 0.2, y0 + 1.6, y1 - 0.5]) boxPart(x0 - 0.02, y, z0 - 0.02, x1 + 0.02, y + 0.22, z1 + 0.02, pal.sec2, { shade: null });
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const u = x0 + ((i + 0.5) * (x1 - x0)) / 4, m = (x1 - x0) / 2 + 0.03; for (const [x, z] of [[u, s * m], [s * m, u]]) glowBox(x - (z === s * m ? 0.35 : 0.02), y0 + 2.1, z - (z === s * m ? 0.02 : 0.35), x + (z === s * m ? 0.35 : 0.02), y0 + 3.5, z + (z === s * m ? 0.02 : 0.35), i % 2 ? color(0xffc45e) : color(0xff8fb0)); }
    aoBlob(x0, z0, x1, z1, y0, 0.4);
  };
  P.chapiteau = (b, col) => {
    const [x0, y0, , x1, y1] = b, R = (x1 - x0) / 2, bulbs = [new THREE.Color(4, 2, 0.6), new THREE.Color(3.4, 0.7, 1.1), new THREE.Color(0.7, 2.2, 3)];
    for (let i = 0; i < 16; i++) { // cône à bandes : une part sur deux en crème
      const g = new THREE.ConeGeometry(R, y1 - y0, 3, 1, true, (i * Math.PI) / 8, Math.PI / 8);
      add('leaf|cast', g, place(0, (y0 + y1) / 2 + 0.6, 0).clone(), i % 2 ? color(0xf4ead8) : col); g.dispose();
      const a = ((i + 0.5) * Math.PI) / 8, x = Math.sin(a) * R * 0.985, z = Math.cos(a) * R * 0.985;
      part(S.box, x, y0 + 0.35, z, i % 2 ? pal.sec2 : col, { sx: R * 0.4, sy: 0.6, sz: 0.1, ry: a, shade: null });
      add('lantern', S.ico1, place(x * 1.02, y0 + 0.05, z * 1.02, 0.24, 0.24, 0.24), bulbs[i % 3]);
    }
    part(S.cyl6, 0, y1 + 1.6, 0, pal.sec2, { sx: 0.16, sy: 2.6, sz: 0.16 });
    part(S.box, 0.7, y1 + 2.5, 0, pal.sec, { sx: 1.3, sy: 0.7, sz: 0.04, shade: null });
  };
  P.fountain = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2;
    if (y1 - y0 < 1) {
      boxPart(x0, y0, z0, x1, y1, z1, col, { pat: 'blocks' });
      rim(x0, z0, x1, z1, y1, lighten(col, 0.5));
      quad('water', [x0 + 0.2, y1 + 0.02, z1 - 0.2], [x1 - 0.2, y1 + 0.02, z1 - 0.2], [x1 - 0.2, y1 + 0.02, z0 + 0.2], [x0 + 0.2, y1 + 0.02, z0 + 0.2], [0, 1, 0], color(0x5fe0ea));
      aoBlob(x0, z0, x1, z1, y0, 0.4);
    } else {
      part(S.cyl8, x, (y0 + y1) / 2, z, col, { sx: x1 - x0, sy: y1 - y0, sz: z1 - z0, pat: 'blocks', y0, h: y1 - y0 });
      part(S.dome, x, y1, z, pal.acc, { sx: 0.9, sy: 0.6, sz: 0.9 });
    }
  };
  P.rock = (b, col) => {
    const [x0, y0, z0, x1, y1, z1] = b, w = x1 - x0, d = z1 - z0, along = w > d, L = along ? w : d;
    const g = new THREE.BoxGeometry(w, y1 - y0, d, Math.min(60, Math.ceil(w / fine)), Math.ceil((y1 - y0) / fine), Math.min(60, Math.ceil(d / fine)));
    add('rock|cast', g, place((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).clone(), mottled(col), null, meters('rock'));
    g.dispose();
    // gros rochers sur le dessus (silhouette moins droite, hors de portée)
    if (Math.min(w, d) > 2.5) return;
    for (let s = -L / 2 + 2; s < L / 2 - 1; s += 3.2 + hash2(s, x0) * 2.5) {
      const r = 1.8 + hash2(s, z0) * 2.2;
      const x = along ? (x0 + x1) / 2 + s : (x0 + x1) / 2 + (hash2(s, 1) - 0.5), z = along ? (z0 + z1) / 2 + (hash2(s, 2) - 0.5) : (z0 + z1) / 2 + s;
      part(S.dode, x, y1 + r * 0.15, z, col.clone().multiplyScalar(0.85 + hash2(s, 3) * 0.25), { pat: 'rock', sx: r * 2, sy: r * 1.3, sz: r * 2, ry: hash2(s, 4) * 6, rx: hash2(s, 5) });
    }
  };
  P.ctree = (b) => {
    const [x0, y0, z0, , y1] = b, x = (x0 + b[3]) / 2, z = (z0 + b[5]) / 2, h = y1 - y0;
    part(S.cyl6, x, y0 + h * 0.3, z, bark, { sx: 0.3, sy: h * 0.6, sz: 0.3 });
    foliage(x, y0 + h * 0.72, z, hash2(x, z) > 0.5 ? leafA : leafB, { sx: 3.2, sy: 3.4, sz: 3.2, ry: x });
    boxPart(x - 0.6, y0, z - 0.6, x + 0.6, y0 + 0.04, z + 0.6, color(0x4a4f58), { shade: null });
  };
  P.lamp = (b) => {
    const [, y0, , , y1] = b, x = (b[0] + b[3]) / 2, z = (b[2] + b[5]) / 2, dark = color(0x3a3f4a);
    part(S.cyl6, x, (y0 + y1) / 2, z, dark, { sx: 0.2, sy: y1 - y0, sz: 0.2 });
    boxPart(x - 0.05, y1 - 0.15, z, x + 0.05, y1 - 0.05, z + 1.1, dark);
    boxPart(x - 0.22, y1 - 0.22, z + 0.85, x + 0.22, y1 - 0.08, z + 1.35, dark);
    glowBox(x - 0.17, y1 - 0.25, z + 0.9, x + 0.17, y1 - 0.21, z + 1.3, color(0xffe7a0));
  };
  P.bin = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, r = (x1 - x0) / 2;
    part(S.cyl8, x, (y0 + y1) / 2, z, pal.sec2, { sx: r * 2, sy: y1 - y0, sz: r * 2, y0, h: y1 - y0 });
    part(S.cyl8, x, y1, z, color(0x3a3f4a), { sx: r * 2 + 0.08, sy: 0.08, sz: r * 2 + 0.08, shade: null });
  };
  P.dumpster = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1 - 0.1, z1, color(0x2f6b4a));
    boxPart(x0 - 0.03, y1 - 0.1, z0 - 0.03, x1 + 0.03, y1, z1 + 0.03, color(0x3a3f4a));
    aoBlob(x0, z0, x1, z1, y0, 0.25);
  };
  P.hydrant = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, x = (x0 + x1) / 2, z = (z0 + z1) / 2, w = x1 - x0, h = y1 - y0, red = color(0xd23b33);
    part(S.cyl8, x, y0 + h * 0.4, z, red, { sx: w * 0.75, sy: h * 0.8, sz: w * 0.75, y0, h });
    part(S.dome, x, y0 + h * 0.8, z, red, { sx: w * 0.75, sy: w * 0.5, sz: w * 0.75 });
  };
  P.cone = (b) => {
    const [x0, y0, z0, x1, y1] = b, x = (x0 + x1) / 2, z = (z0 + b[5]) / 2, w = x1 - x0, h = y1 - y0;
    part(S.cone8, x, y0 + h / 2, z, color(0xff7a1a), { sx: w, sy: h, sz: w });
    part(S.cyl8, x, y0 + h * 0.55, z, WHITE, { sx: w * 0.5, sy: 0.09, sz: w * 0.5, shade: null });
  };
  P.acunit = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b;
    boxPart(x0, y0, z0, x1, y1, z1, color(0xb9c1cb));
    part(S.cyl12, (x0 + x1) / 2, y1 + 0.01, (z0 + z1) / 2, color(0x3a3f4a), { sx: Math.min(x1 - x0, z1 - z0) * 0.6, sy: 0.03, sz: Math.min(x1 - x0, z1 - z0) * 0.6, shade: null });
  };
  P.bus = (b) => {
    const [x0, y0, z0, x1, y1, z1] = b, h = y1 - y0, along = x1 - x0 >= z1 - z0, isBus = b[6] === 'bus';
    const body = color(isBus ? look.pal.acc : 0xf4f4f5);
    boxPart(x0, y0 + 0.35, z0, x1, y1, z1, body);
    const g = 0.03;
    if (along) {
      const u0 = isBus ? x0 + 0.4 : x0 + (x1 - x0) * 0.55, u1 = x1 - 0.3;
      boxPart(u0, y1 - h * 0.42, z0 - g, u1, y1 - h * 0.12, z1 + g, glass, { shade: null });
    } else {
      const u0 = isBus ? z0 + 0.4 : z0 + (z1 - z0) * 0.55, u1 = z1 - 0.3;
      boxPart(x0 - g, y1 - h * 0.42, u0, x1 + g, y1 - h * 0.12, u1, glass, { shade: null });
    }
    boxPart(x0 - 0.02, y0 + 0.35, z0 - 0.02, x1 + 0.02, y0 + 0.55, z1 + 0.02, color(0x3a3f4a), { shade: null });
    const Lh = (along ? x1 - x0 : z1 - z0) * 0.34, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    for (const a of [-Lh, Lh]) for (const s of [-1, 1]) {
      part(S.cyl8, along ? cx + a : cx + s * ((x1 - x0) / 2 - 0.1), y0 + 0.45, along ? cz + s * ((z1 - z0) / 2 - 0.1) : cz + a, tyre,
        { sx: 0.9, sy: 0.3, sz: 0.9, rx: Math.PI / 2, ry: along ? 0 : Math.PI / 2, shade: null });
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
  const GROUND = new Set(['park', 'pave', 'sand', 'grass', 'snow', 'asphalt', 'gravier', 'dallage', 'planches']);
  const NO_RIM = new Set(['windows', 'winB', 'winC', 'winD', 'brick', 'rock', 'mural']);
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
      add(`${pat}|${m === 'sand' || m === 'snow' ? 'flat' : 'cast'}`, geo, mm, mottled(col), null, meters(pat));
      geo.dispose();
      // Bord haut de la pente : liseré (lumineux pour les pentes d'accent)
      const up = dir[0] === '+' ? 1 : -1, glow = false;
      const ec = glow ? pal.acc : lighten(col, 0.45);
      if (along) { const ex = up > 0 ? x1 : x0; flatBox(ex - 0.05, y1 - 0.04, z0, ex + 0.05, y1 + 0.02, z1, ec, glow); }
      else { const ez = up > 0 ? z1 : z0; flatBox(x0, y1 - 0.04, ez - 0.05, x1, y1 + 0.02, ez + 0.05, ec, glow); }
      // Poteaux sous les pentes en bois qui flottent
      if (m === 'plank' && y0 > -0.01 && h > 1) {
        for (let k = 0.25; k < 1; k += 0.25) {
          const t = up > 0 ? k : 1 - k, hy = y0 + h * k;
          for (const off of [0.15, (along ? d : w) - 0.15]) {
            const px = along ? x0 + w * t : x0 + off, pz = along ? z0 + off : z0 + d * t;
            boxPart(px - 0.08, 0, pz - 0.08, px + 0.08, hy, pz + 0.08, color(0x6b4a2b), { pat: 'wood' });
          }
        }
      }
      continue;
    }
    // Sols : grande dalle, couleur légèrement nuageuse
    if (GROUND.has(m) && (w > 10 || d > 10)) {
      const nx = Math.min(180, Math.ceil(w / fine)), nz = Math.min(130, Math.ceil(d / fine));
      const geo = new THREE.BoxGeometry(w, h, d, nx, 1, nz);
      const base = color(hex);
      add(`${pat}|flat${look.wet.includes(m) ? '|wet' : ''}`, geo, place(cx, cy, cz).clone(), (p, n, out) => {
        out.copy(base).multiplyScalar(0.92 + 0.12 * vnoise(p.x / 11, p.z / 11) + 0.04 * vnoise(p.x / 2.3, p.z / 2.3));
      }, (p, n, out) => { if (n.y < 0.6) out.multiplyScalar(0.8); }, meters(pat));
      geo.dispose();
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
    // assez de sommets pour que les halos des lanternes se dessinent sur les murs
    const seg = (l) => Math.max(1, Math.min(40, Math.ceil(l / (tall ? fine * 1.6 : fine))));
    const ws = seg(w), ds = seg(d), hs = seg(h);
    const wet = look.wet.includes(m) ? '|wet' : '';
    const key = `${pat}|${h > 0.3 ? 'cast' : 'flat'}${wet}`;
    {
      const geo = new THREE.BoxGeometry(w, h, d, ws, hs, ds);
      add(key, geo, place(cx, cy, cz).clone(), mottled(col), null, meters(pat));
      geo.dispose();
    }
    // Liseré clair sur le dessus des plateformes où l'on marche
    if (!NO_RIM.has(m) && !tall && w * d > 0.3) {
      rim(x0, z0, x1, z1, y1, lighten(col, 0.18));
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
  const groundCol = color(matLook(look, { park: 'park', city: 'park', desert: 'sand', island: 'sand', snow: 'snow', jungle: 'grass', jardin: 'hedge', ville: 'dallage', foire: 'planches' }[look.far] || 'sand')[0]);
  const GS = Math.max(900, R0 * 2 + 700);
  // (sous le fond des bassins quand il y en a, sinon il cacherait l'eau)
  if (look.far !== 'island') add('plain|far', new THREE.PlaneGeometry(GS, GS, 24, 24).rotateX(-Math.PI / 2), place(mcx, map.water?.length ? -1.25 : -0.03, mcz).clone(),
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
      new THREE.MeshBasicMaterial({ color: look.water[1] }));
    sea.position.set(mcx, -0.6, mcz);
    scene.add(sea);
    // plage autour de la carte seulement (un cadre) : à l'intérieur, l'eau du lagon reste visible
    const bw = bx1 - bx0, bd = bz1 - bz0, E = 23;
    for (const [cx, cz, sx, sz] of [[mcx, bz0 - E / 2, bw + E * 2, E], [mcx, bz1 + E / 2, bw + E * 2, E], [bx0 - E / 2, mcz, E, bd], [bx1 + E / 2, mcz, E, bd]]) {
      add('plain|far', new THREE.BoxGeometry(sx, 1, sz), place(cx, -0.52, cz).clone(), groundCol, null, 3);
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
  if (look.far === 'jardin') { // bois de cerisiers et de pins, montagne au loin
    for (let i = 0; i < 70; i++) {
      const [x, z] = ring(R0 + 2, R0 + 60), h = 7 + R() * 6;
      if (!outside(x, z, 5)) continue;
      if (i % 3) { far(S.cyl6, x, h / 2, z, bark2, { sx: 0.8, sy: h, sz: 0.8 }); far(S.ico1, x, h, z, i % 2 ? leafA : leafB, { sx: 7 + R() * 3, sy: 4.5, sz: 7 + R() * 3, ry: R() * 3 }); }
      else for (let k = 0; k < 3; k++) far(S.cone8, x, h * (0.4 + k * 0.28), z, color(0x23513c), { sx: 5 - k * 1.3, sy: h * 0.42, sz: 5 - k * 1.3 });
    }
    far(S.cone8, mcx - R0 - 190, 55, mcz - 120, color(0x4a4468), { sx: 260, sy: 120, sz: 260 });
    far(S.cone8, mcx - R0 - 190, 97, mcz - 120, color(0xe6e6f4), { sx: 81, sy: 37, sz: 81, shade: null });
  }
  if (look.far === 'ville') { // maisons serrées à toits de tuiles, campaniles
    const walls = [0xd98f7a, 0xe3b483, 0xc7705f, 0xd8c3a5];
    for (let i = 0; i < 90; i++) {
      const [x, z] = ring(R0 + 2, R0 + 50);
      if (!outside(x, z, 6)) continue;
      const w = 7 + R() * 6, d = 7 + R() * 6, h = 9 + R() * 8;
      far(S.box, x, h / 2, z, color(walls[i % 4]), { sx: w, sy: h, sz: d, key: 'win|far', pat: 'win' });
      far(S.pyr4, x, h + 1.2, z, color(look.roof), { sx: w + 1, sy: 2.4, sz: d + 1 });
      if (i % 14 === 0) { far(S.box, x, h / 2 + 8, z, color(0xb86450), { sx: 3.4, sy: h + 16, sz: 3.4 }); far(S.pyr4, x, h + 18.5, z, color(look.roof), { sx: 3.8, sy: 5, sz: 3.8 }); }
    }
  }
  if (look.far === 'foire') { // grande roue, chapiteaux, montagnes russes
    const wheel = (cx, cz, r, ry) => {
      const hub = r + 3, c = Math.cos(ry), s = Math.sin(ry), hues = [new THREE.Color(3.4, 1.6, 0.5), new THREE.Color(3, 0.6, 1.2), new THREE.Color(0.6, 2, 3)];
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2, u = Math.cos(a) * r, y = hub + Math.sin(a) * r;
        add('lantern', S.ico1, place(cx + u * c, y, cz - u * s, 0.7, 0.7, 0.7), hues[i % 3]);
        if (i % 4) continue;
        far(S.box, cx + (u / 2) * c, hub + (Math.sin(a) * r) / 2, cz - (u / 2) * s, color(0xb9b2d0), { sx: 0.3, sy: 0.3, sz: 0.3 });
        add('plain|far', S.box, place(cx + (u / 2) * c, (hub + y) / 2, cz - (u / 2) * s, r, 0.22, 0.22, ry, 0, a), color(0xb9b2d0));
        far(S.box, cx + u * c, y - 1.6, cz - u * s, color([0xcf3a44, 0x2f6fae, 0xf0b429][(i / 4) % 3]), { sx: 2.2, sy: 1.8, sz: 2.2, ry });
      }
      for (const k of [-1, 1]) add('plain|far', S.box, place(cx + k * r * 0.22 * c, hub / 2, cz - k * r * 0.22 * s, 0.6, hub * 1.05, 0.6, ry, 0, k * 0.4), color(0xd8d2e8));
    };
    wheel(mcx - 14, bz0 - 24, 17, 0); wheel(mcx + 26, bz1 + 34, 13, 0);
    for (let i = 0; i < 34; i++) {
      const [x, z] = ring(R0 + 4, R0 + 55);
      if (!outside(x, z, 8)) continue;
      const r = 8 + R() * 9, h = 4 + R() * 3, c = color([0xcf3a44, 0x2f6fae, 0xf0b429, 0x6a4aa0][i % 4]);
      far(S.cyl12, x, h / 2, z, c, { sx: r, sy: h, sz: r, shade: null });
      far(S.cone8, x, h + r * 0.22, z, i % 2 ? c : color(0xf4ead8), { sx: r * 1.15, sy: r * 0.45, sz: r * 1.15 });
      add('lantern', S.ico1, place(x, h + r * 0.47, z, 0.6, 0.6, 0.6), new THREE.Color(4, 2, 0.6));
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

  // ---------- façades, lanternes et guirlandes ----------
  // Tout ce qui est ici est plat contre un mur ou plus haut qu'un joueur : rien ne gêne le passage ni les tirs.
  const tracer = makeTracer(map.boxes, map.bounds);
  const spots = wallSpots(map, tracer, 3.2);
  const lamps = placeLanterns(map, spots);
  const HOT = new THREE.Color(5, 2.1, 0.6), iron = color(0x23262e), plank = color(0x7a5233), clothes = [pal.sec, pal.sec2, pal.acc];
  const BUILT = /^(stucco|brick|stone|wall|plaster|mossy|log|win|c1$|facade|blanc)/;
  // boîte posée contre un mur : u le long du mur, y, et de n0 à n1 vers l'extérieur
  const onWall = (s, u0, y0, u1, y1, n0, n1, col, o) => {
    const ax = Math.abs(s.nz), az = Math.abs(s.nx), a = [s.x + ax * u0 + s.nx * n0, s.z + az * u0 + s.nz * n0], b = [s.x + ax * u1 + s.nx * n1, s.z + az * u1 + s.nz * n1];
    const box = [Math.min(a[0], b[0]), y0, Math.min(a[1], b[1]), Math.max(a[0], b[0]), y1, Math.max(a[1], b[1])];
    if (o === 'glow') add('lantern', S.box, place((box[0] + box[3]) / 2, (y0 + y1) / 2, (box[2] + box[5]) / 2, box[3] - box[0], y1 - y0, box[5] - box[2]), col);
    else boxPart(...box, col, { shade: null, ...o });
  };
  for (const b of map.boxes) {
    if (b[7] || !BUILT.test(b[6]) || b[1] > 0.6 || b[4] - b[1] < 3 || b[4] > 8.5 || b[6] === 'c1') continue;
    const c = color(matLook(look, b[6])[0]);
    boxPart(b[0] - 0.1, b[4] - 0.22, b[2] - 0.1, b[3] + 0.1, b[4] + 0.02, b[5] + 0.1, c.clone().multiplyScalar(0.8), { pat: 'blocks', shade: null });
    boxPart(b[0] - 0.05, b[4] - 0.42, b[2] - 0.05, b[3] + 0.05, b[4] - 0.22, b[5] + 0.05, plank, { pat: 'wood', shade: null });
    boxPart(b[0] - 0.035, b[1], b[2] - 0.035, b[3] + 0.035, b[1] + 0.32, b[5] + 0.035, c.clone().multiplyScalar(0.6), { pat: 'blocks', shade: null });
  }
  const hung = [];
  for (const s of spots) {
    const k = hash2(s.x * 3.1, s.z * 1.7), wide = s.room > 2.4;
    // guirlande de petites lampes jusqu'au mur d'en face
    if (!s.lamp && s.top > 4 && hung.length < 40 && hung.every(([x, z]) => Math.hypot(x - s.x, z - s.z) > 7)) {
      let D = 1;
      while (D < 9 && !tracer.inside(s.x + s.nx * D, 3.7, s.z + s.nz * D)) D += 0.25;
      if (D > 3 && D < 9) {
        hung.push([s.x, s.z], [s.x + s.nx * D, s.z + s.nz * D]);
        for (let i = 0, n = Math.round(D / 0.62); i < n; i++) {
          const t = (i + 0.5) / n, y = 3.75 - Math.sin(Math.PI * t) * 0.4, x = s.x + s.nx * D * t, z = s.z + s.nz * D * t;
          part(S.box, x, y + 0.1, z, iron, { sx: s.nx ? D / n : 0.018, sy: 0.018, sz: s.nz ? D / n : 0.018, rz: s.nx * Math.atan(-Math.cos(Math.PI * t) * 1.26 / D), rx: -s.nz * Math.atan(-Math.cos(Math.PI * t) * 1.26 / D), shade: null });
          add('lantern', S.ico1, place(x, y, z, 0.13, 0.16, 0.13), i % 3 ? new THREE.Color(3.4, 1.7, 0.6) : clothes[i % 9 === 0 ? 0 : 1].clone().multiplyScalar(3));
        }
      }
    }
    if (!BUILT.test(s.m) || s.m === 'c1' || s.lamp || !wide) continue;
    // Mur plein derrière tout le décor (rien ne flotte devant une ouverture ou un angle), et rien devant.
    const full = (w, ys) => ys.every((y) => [-w, 0, w].every((u) => {
      const x = s.x + Math.abs(s.nz) * u, z = s.z + Math.abs(s.nx) * u;
      return tracer.inside(x - s.nx * 0.08, y, z - s.nz * 0.08) && !tracer.inside(x + s.nx * 0.08, y, z + s.nz * 0.08);
    }));
    if (k < 0.34) { // porte
      if (!full(0.7, [0.3, 1.3, 2.3])) continue;
      onWall(s, -0.72, 0, 0.72, 2.35, 0, 0.07, plank.clone().multiplyScalar(0.6), { pat: 'wood' });
      onWall(s, -0.58, 0, -0.02, 2.2, 0.05, 0.1, k < 0.17 ? pal.sec2 : plank, { pat: 'wood' });
      onWall(s, 0.02, 0, 0.58, 2.2, 0.05, 0.1, k < 0.17 ? pal.sec2 : plank, { pat: 'wood' });
      for (const y of [0.5, 1.75]) onWall(s, -0.56, y, 0.56, y + 0.07, 0.09, 0.115, iron);
    } else if (k < 0.8) { // fenêtre à volets, parfois éclairée
      if (!full(0.92, [1.1, 1.8, 2.4])) continue;
      const lit = k < 0.6;
      onWall(s, -0.52, 1.15, 0.52, 2.45, 0, 0.05, plank.clone().multiplyScalar(0.6), { pat: 'wood' });
      onWall(s, -0.42, 1.25, 0.42, 2.35, 0.04, 0.06, lit ? new THREE.Color(1.5, 0.62, 0.18) : color(0x10141c), lit ? 'glow' : {});
      for (const u of [-0.21, 0, 0.21]) onWall(s, u - 0.02, 1.25, u + 0.02, 2.35, 0.05, 0.085, plank);
      for (const y of [1.6, 1.97]) onWall(s, -0.42, y - 0.02, 0.42, y + 0.02, 0.05, 0.085, plank);
      for (const u of [-1, 1]) onWall(s, u * 0.94, 1.15, u * 0.52, 2.45, 0.01, 0.07, pal.sec2, { pat: 'wood' });
      onWall(s, -0.62, 1.03, 0.62, 1.15, 0, 0.12, plank);
    } else if (s.top > 4.2 && full(0.6, [1.75, 2.8, 3.95])) { // tenture
      const c = clothes[Math.floor(k * 97) % 3];
      onWall(s, -0.62, 4, 0.62, 4.07, 0.02, 0.12, iron);
      onWall(s, -0.52, 1.7, 0.52, 4, 0.04, 0.065, c);
      onWall(s, -0.52, 1.95, 0.52, 2.05, 0.06, 0.07, lighten(c, 0.5));
      onWall(s, -0.3, 2.9, 0.3, 3.3, 0.06, 0.07, lighten(c, 0.5));
    }
  }
  for (const l of lamps) {
    if (l.street) continue;
    const { x, y, z } = l;
    if (l.wall) {
      const s = l.wall;
      onWall(s, -0.03, y + 0.32, 0.03, y + 0.37, 0, 0.4, iron);
      onWall(s, -0.07, y - 0.05, 0.07, y + 0.42, 0, 0.04, iron);
    }
    add('lantern', S.cyl6, place(x, y, z, 0.19, 0.27, 0.19), HOT);
    for (const [h, r, g] of [[0.17, 0.32, 0.09], [-0.16, 0.26, 0.05]]) part(h > 0 ? S.cone8 : S.cyl8, x, y + h + (h > 0 ? 0.03 : 0), z, iron, { sx: r, sy: g + (h > 0 ? 0.06 : 0), sz: r, shade: null });
    for (let i = 0; i < 4; i++) part(S.box, x + Math.cos(i * 1.571 + 0.785) * 0.1, y, z + Math.sin(i * 1.571 + 0.785) * 0.1, iron, { sx: 0.018, sy: 0.3, sz: 0.018, shade: null });
  }

  // Nénuphars et lotus sur les bassins du jardin (sans eux, l'eau calme ressemble à un tapis)
  if (map.theme === 'japon') for (const [x0, z0, x1, z1, y] of map.water ?? []) for (let i = 0; i < ((x1 - x0) * (z1 - z0)) / 2.4; i++) {
    const x = x0 + 0.4 + hash2(i * 3.7 + x0, z0) * (x1 - x0 - 0.8), z = z0 + 0.4 + hash2(x0, i * 5.3 + z0) * (z1 - z0 - 0.8), r = 0.35 + hash2(i, 9.1) * 0.45;
    part(S.cyl8, x, y + 0.02, z, color(i % 2 ? 0x4f8f4a : 0x3b7a52), { sx: r, sy: 0.02, sz: r, ry: i, shade: null });
    if (i % 3 === 0) add('lantern', S.ico1, place(x, y + 0.09, z, 0.18, 0.13, 0.18), new THREE.Color(1.6, 0.55, 0.85));
  }

  // ---------- matériaux et maillages ----------
  // La lumière fixe est dans l'attribut aL : le ciel uniforme (HemisphereLight) n'éclaire donc que les
  // personnages, qui restent lisibles même dans les ruelles sombres.
  const N_LAMP = 6, U = { uLamp: { value: Array.from({ length: N_LAMP }, () => new THREE.Vector4(0, -99, 0, 0)) }, uCol: { value: new THREE.Vector3(...NIGHT.lamp) } };
  const nightMat = (m, wet) => {
    const rich = !!m.isMeshStandardMaterial;
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, U);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aL; varying vec3 vL; varying vec4 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = aL; vW = vec4(position, normal.y);');
      let f = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vL; varying vec4 vW; uniform vec4 uLamp[${N_LAMP}]; uniform vec3 uCol;`)
        .replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\nirradiance = vL;${rich ? ' iblIrradiance = vec3(0.); radiance *= clamp(dot(vL, vec3(.8)), .04, 1.);' : ''}`);
      if (rich) {
        // reflets des lanternes proches (seulement là où leur lumière arrive)
        f = f.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float lr = pow2(max(material.roughness, .12)), lit = smoothstep(.12, .7, vL.r);
          for (int i = 0; i < ${N_LAMP}; i++) {
            vec3 ld = (viewMatrix * vec4(uLamp[i].xyz, 1.)).xyz - geometryPosition; float d2 = dot(ld, ld);
            vec3 l = ld / sqrt(d2), hv = normalize(l + geometryViewDir);
            float nh = saturate(dot(geometryNormal, hv)), nl = saturate(dot(geometryNormal, l)), a2 = lr * lr, q = nh * nh * (a2 - 1.) + 1.;
            float fr = .04 + .96 * pow(1. - saturate(dot(geometryViewDir, hv)), 5.);
            reflectedLight.directSpecular += uCol * min(a2 / (PI * q * q), 60.) * fr * nl * .22 * lit * uLamp[i].w / (d2 + .6);
          }`);
        if (wet) f = f.replace('#include <normal_fragment_maps>', `vec3 flatN = normal;\n#include <normal_fragment_maps>
          vec2 pw = vW.xz * .55; float pq = sin(pw.x + sin(pw.y * 1.3) * 1.2) * sin(pw.y * .9 + sin(pw.x * 1.7)) + .25 * sin(pw.x * 4.1 + pw.y * 3.3);
          float wt = smoothstep(.1, .5, pq) * step(.5, vW.w);
          roughnessFactor = mix(roughnessFactor * .7, .07, wt); diffuseColor.rgb *= mix(.82, .45, wt); normal = normalize(mix(normal, flatN, wt * .95));`);
      }
      sh.fragmentShader = f;
    };
    m.customProgramCacheKey = () => `nuit${rich ? 1 : 0}${wet ? 1 : 0}`;
    return m;
  };
  const cache = { haute: new Map(), basse: new Map() };
  const matFor = (key, low) => {
    const [name, , wet] = key.split('|'), pool = cache[low ? 'basse' : 'haute'], id = `${name}|${wet || ''}`;
    if (pool.has(id)) return pool.get(id);
    let m;
    if (name === 'ao') m = new THREE.MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    else if (name === 'glow') m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    else if (name === 'lantern') m = new THREE.MeshBasicMaterial({ vertexColors: true });
    else {
      const leaf = name === 'leaf', water = name === 'water', T = leaf || water ? null : surface(name);
      const o = { vertexColors: true, color: T ? new THREE.Color(TINT, TINT, TINT) : 0xffffff };
      if (T) { o.map = T.map; if (T.emissiveMap) { o.emissiveMap = T.emissiveMap; o.emissive = 0xffffff; o.emissiveIntensity = 0.9; } }
      if (leaf) o.side = THREE.DoubleSide;
      if (water) Object.assign(o, { transparent: true, opacity: 0.85, emissive: 0x06262c });
      if (!low) Object.assign(o, { roughness: water ? 0.08 : leaf ? 0.6 : 1, metalness: 0 }, T && { normalMap: T.normalMap, roughnessMap: T.roughnessMap });
      m = nightMat(low ? new THREE.MeshLambertMaterial(o) : new THREE.MeshStandardMaterial(o), wet);
    }
    pool.set(id, m);
    return m;
  };
  const swap = []; // maillages dont la matière dépend de la qualité
  let vertices = 0, meshes = 0;
  for (const B of buckets.values()) {
    if (!B.P.length) continue;
    const [name, mode] = B.key.split('|'), lit = !['ao', 'glow', 'lantern'].includes(name);
    const geo = new THREE.BufferGeometry();
    const P3 = new Float32Array(B.P), N3 = new Float32Array(B.N);
    geo.setAttribute('position', new THREE.BufferAttribute(P3, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(B.C, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(B.U, 2));
    if (lit) geo.setAttribute('aL', new THREE.BufferAttribute(mode === 'far' ? P3.map((_, i) => NIGHT.sky[i % 3] * 0.8) : bake(tracer, lamps, P3, N3, NIGHT), 3));
    geo.computeBoundingSphere();
    vertices += P3.length / 3;
    meshes++;
    const mesh = new THREE.Mesh(geo, matFor(B.key, quality === 'basse'));
    if (lit) swap.push([mesh, B.key]);
    mesh.castShadow = mode === 'cast';
    mesh.receiveShadow = mode === 'cast' || mode === 'flat';
    if (name === 'ao') mesh.renderOrder = 1;
    if (name === 'water') mesh.renderOrder = 2;
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    scene.add(mesh);
  }
  buckets.clear();

  // Halos des lanternes : un seul dessin pour toute la carte
  const halo = new THREE.BufferGeometry();
  halo.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap((l) => [l.x, l.y, l.z]), 3));
  const halos = new THREE.Points(halo, new THREE.PointsMaterial({ map: glowTexture('rgba(255,190,110,0.9)', 'rgba(255,110,30,0)', 'rgba(255,140,50,0.22)'), size: 2.3, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  halos.frustumCulled = false;
  halos.renderOrder = 3;
  scene.add(halos);

  // Eau du lagon (on y marche jusqu'aux chevilles)
  if (look.far === 'island') {
    const k = map.scale || 1;
    const lag = new THREE.Mesh(new THREE.PlaneGeometry(28 * k, 16 * k).rotateX(-Math.PI / 2),
      nightMat(new THREE.MeshStandardMaterial({ color: look.water[0], emissive: look.water[0], emissiveIntensity: 0.22, roughness: 0.12, transparent: true, opacity: 0.72, depthWrite: false })));
    lag.position.set(0, -0.55, 0);
    lag.renderOrder = 2;
    scene.add(lag);
  }

  const waterMat = map.water?.length && new THREE.MeshStandardMaterial({ color: 0x04161c, emissive: 0x0e3f4e, roughness: 0.1, normalMap: surface('waves').normalMap, normalScale: new THREE.Vector2(2, 2), envMapIntensity: 0.7, transparent: true, opacity: 0.82, depthWrite: false });
  // Bassins et canaux : une seule surface par morceau, on marche au fond
  for (const [x0, z0, x1, z1, y] of map.water ?? []) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), waterMat);
    const uv = w.geometry.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, (x0 + uv.getX(i) * (x1 - x0)) / 5, (-z0 - (1 - uv.getY(i)) * (z1 - z0)) / 5);
    w.position.set((x0 + x1) / 2, y, (z0 + z1) / 2);
    w.renderOrder = 2;
    scene.add(w);
  }

  // ---------- ciel étoilé ----------
  const moonDir = new THREE.Vector3(...NIGHT.moon[2]).normalize();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: color(look.sky[0]) }, hor: { value: color(look.sky[1]) }, bot: { value: color(look.sky[2]) }, sd: { value: moonDir }, sc: { value: color(NIGHT.moon[0]) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 hor; uniform vec3 bot; uniform vec3 sd; uniform vec3 sc; varying vec3 vP;
      float h3(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      void main(){
        vec3 v = normalize(vP); float h = v.y;
        vec3 c = h > 0.0 ? mix(hor, top, pow(smoothstep(0.0, 0.55, h), 0.6)) : mix(hor, bot, smoothstep(0.0, -0.25, h));
        float s = max(dot(v, sd), 0.0);
        vec3 g = v * 150., id = floor(g); float k = h3(id);
        c += vec3(.8, .88, 1.) * step(.9965, k) * smoothstep(.45, .05, length(fract(g) - .5)) * smoothstep(.04, .3, h) * (.4 + 1.6 * fract(k * 971.));
        c += sc * (smoothstep(.9990, .9993, s) * 1.7 + pow(s, 90.) * .35 + pow(s, 9.) * .1);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const skyR = Math.max(520, R0 * 2 + 460);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(skyR, 32, 16), skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
  scene.fog = new THREE.Fog(look.fog, Math.max(26, R0 * 0.5), Math.max(210, R0 * 3));
  if (renderer) {
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMat));
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.02).texture;
    scene.environmentIntensity = 0.9;
    pm.dispose();
  }

  // ---------- lumières : ciel pour les personnages + lune avec ombres ----------
  scene.add(new THREE.HemisphereLight(0xc9d8ff, 0x8a6f66, 2.6));
  const moon = new THREE.DirectionalLight(NIGHT.moon[0], NIGHT.moon[1]);
  const moonOff = moonDir.clone().multiplyScalar(40);
  moon.position.set(mcx + moonOff.x, moonOff.y, mcz + moonOff.z);
  moon.target.position.set(mcx, 0, mcz);
  moon.castShadow = true;
  moon.shadow.mapSize.setScalar(quality === 'basse' ? 1024 : 2048);
  const sc = moon.shadow.camera;
  const big = bx1 - bx0 > 50;
  const SR = big ? 36 : Math.ceil(R0) + 2;
  sc.left = -SR; sc.right = SR; sc.top = SR; sc.bottom = -SR; sc.near = 2; sc.far = 120;
  moon.shadow.bias = -0.0004;
  moon.shadow.normalBias = 0.03;
  scene.add(moon, moon.target);
  let lx = Infinity, lz = Infinity;
  const follow = (x, z) => {
    // reflets : les lanternes les plus proches du joueur (la plus lointaine s'éteint en douceur)
    if (Math.hypot(x - lx, z - lz) > 0.5) {
      lx = x; lz = z;
      const near = lamps.map((l) => [Math.hypot(l.x - x, l.z - z), l]).sort((a, b) => a[0] - b[0]), edge = near[N_LAMP]?.[0] ?? 40;
      U.uLamp.value.forEach((v, i) => { const e = near[i]; if (e) v.set(e[1].x, e[1].y, e[1].z, Math.min(1, (edge - e[0]) / 3)); });
    }
    // Grandes cartes : la zone d'ombre suit le joueur (ombres nettes sans énorme texture)
    if (!big) return;
    const sx = Math.round(x / 2) * 2, sz = Math.round(z / 2) * 2;
    moon.position.set(sx + moonOff.x, moonOff.y, sz + moonOff.z);
    moon.target.position.set(sx, 0, sz);
  };
  const setQuality = (q) => { for (const [mesh, key] of swap) mesh.material = matFor(key, q === 'basse'); };
  scene.userData.stats = { vertices, meshes, lamps: lamps.length };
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

// Arène : matières des décors, fabriquées par le code (aucune image à télécharger).
// Chaque recette donne, pour un point (x, y) de la dalle : [relief en m, rouge, vert, bleu, rugosité].
// Le relief devient une carte de normales ; la couleur multiplie celle des sommets. Tout se raccorde bord à bord.
import * as THREE from '../../../vendor/three.min.js';

const S = 512, GAIN = 140; // une couleur de 1 est écrite 140/255 : TINT (world.js) compense
export const TINT = 255 / GAIN;
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const grids = new Map();
function grid(n, seed) {
  const k = n * 1000 + seed;
  if (!grids.has(k)) { const R = rng(seed * 7919 + n), a = new Float32Array(n * n); for (let i = 0; i < a.length; i++) a[i] = R(); grids.set(k, a); }
  return grids.get(k);
}
// Bruit doux sur n x m cases
function noise(x, y, n, seed, m = n) {
  const W = Math.max(n, m), a = grid(W, seed), fx = x * n, fy = y * m, i = Math.floor(fx), j = Math.floor(fy);
  let u = fx - i, v = fy - j; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const i0 = ((i % n) + n) % n, i1 = (i0 + 1) % n, j0 = (((j % m) + m) % m) * W, j1 = (((j + 1) % m + m) % m) * W;
  const p = a[j0 + i0], q = a[j0 + i1], r = a[j1 + i0], s = a[j1 + i1];
  return p + (q - p) * u + (r - p) * v + (p - q - r + s) * u * v;
}
function fbm(x, y, n, oct, seed) { let v = 0, a = 0.5, t = 0; for (let k = 0; k < oct; k++) { v += a * noise(x, y, n << k, seed + k); t += a; a *= 0.5; } return v / t; }
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
// Pierres irrégulières : [distance au centre, distance au joint, numéro 0..1]
function cells(x, y, n, seed) {
  const gx = x * n, gy = y * n, ci = Math.floor(gx), cj = Math.floor(gy), A = grid(n, seed), B = grid(n, seed + 91);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) {
    const k = (((cj + j) % n + n) % n) * n + ((ci + i) % n + n) % n;
    const d = Math.hypot(ci + i + 0.15 + 0.7 * A[k] - gx, cj + j + 0.15 + 0.7 * B[k] - gy);
    if (d < d1) { d2 = d1; d1 = d; id = k; } else if (d < d2) d2 = d;
  }
  return [d1, d2 - d1, A[(id * 7 + 3) % (n * n)]];
}
const gray = (h, t, r) => [h, t, t, t, r];

// Toile de fête : bandes crème et bandes de couleur, plis doux
const stripes = (r, g, b) => [2.4, (x, y) => { const c = Math.floor(x * 4) % 2, w = Math.sin(x * 6.2832 * 4), t = 0.9 + 0.08 * w + 0.05 * (noise(x, y, 160, 3) - 0.5); return [w * 0.02, c ? t : t * r, c ? t : t * g, c ? t : t * b, 0.85]; }];

// nom : [taille de la dalle en mètres, recette]
const RECIPES = {
  // enduit usé, briques apparentes par endroits
  plaster: [3.2, (x, y) => {
    const f = fbm(x, y, 6, 4, 1), g = noise(x, y, 60, 2), p = fbm(x, y, 3, 3, 5), c = ss(0.66, 0.69, fbm(x, y, 5, 4, 9));
    const row = Math.floor(y * 16), by = y * 16 - row, bx = x * 6 + (row & 1) * 0.5, bf = bx - Math.floor(bx);
    const joint = Math.min(by, 1 - by) < 0.09 || Math.min(bf, 1 - bf) < 0.04, t = 0.86 + 0.16 * p + 0.08 * (g - 0.5), k = 1 - c;
    return [(f * 0.012 + g * 0.002) * k - c * (joint ? 0.024 : 0.016), t * k + c * (joint ? 0.62 : 0.74), t * k + c * (joint ? 0.52 : 0.55), t * k + c * (joint ? 0.45 : 0.42), 0.86];
  }],
  plain: [4, (x, y) => gray(noise(x, y, 60, 2) * 0.001, 0.9 + 0.1 * fbm(x, y, 4, 3, 5), 0.6)],
  // gros blocs taillés
  blocks: [3, (x, y) => {
    const r = Math.floor(y * 6), gx = x * 4 + [0, 0.5, 0.2, 0.7, 0.35, 0.85][r % 6], i = Math.floor(gx), id = grid(16, 33)[((r * 5 + (i % 4)) * 3) % 256];
    const e = Math.min(Math.min(gx - i, 1 - gx + i) * 0.75, Math.min(y * 6 - r, 1 - y * 6 + r) * 0.5) - fbm(x, y, 12, 3, 4) * 0.02;
    const b = ss(0, 0.035, e), g = fbm(x, y, 24, 3, 7), t = (0.72 + 0.28 * id) * (0.86 + 0.24 * g) * (0.55 + 0.45 * b);
    return [b * 0.03 + g * 0.012 + id * 0.008, t, t, t * 0.97, 0.9 - 0.12 * b];
  }],
  // falaise : strates et fissures
  rock: [5, (x, y) => {
    const w = fbm(x, y, 4, 4, 1), st = Math.abs(((y * 7 + w * 3) % 1) - 0.5) * 2, cr = Math.abs(fbm(x, y, 5, 4, 31) - 0.5), c = ss(0, 0.035, cr), g = fbm(x, y, 26, 3, 7);
    return gray(w * 0.16 + st * 0.05 + c * 0.05 + g * 0.02, (0.62 + 0.3 * w + 0.14 * st + 0.12 * (g - 0.5)) * (0.6 + 0.4 * c), 0.92);
  }],
  sand: [3, (x, y) => {
    const wob = fbm(x, y, 4, 3, 3), rp = 0.5 + 0.5 * Math.sin((y * 26 + wob * 5) * 6.2832), f = fbm(x, y, 5, 4, 1), v = cells(x, y, 30, 12), peb = v[2] > 0.86 ? ss(0.3, 0.12, v[0]) : 0;
    return gray(f * 0.03 + rp * 0.005 * ss(0.35, 0.6, wob) + peb * 0.016, (0.86 + 0.14 * f + 0.05 * noise(x, y, 256, 6)) * (1 - peb * 0.25), 0.95 - peb * 0.25);
  }],
  // pavés irréguliers, joints creux
  pavers: [3, (x, y) => {
    const v = cells(x, y, 9, 21), e = ss(0.03, 0.14, v[1]), g = fbm(x, y, 22, 3, 6), t = (0.66 + 0.3 * v[2]) * (0.86 + 0.22 * g) * (0.5 + 0.5 * e);
    return gray(e * 0.022 + g * 0.006, t, 0.7 - 0.12 * e);
  }],
  asphalt: [3, (x, y) => { const f = fbm(x, y, 4, 3, 1), g = noise(x, y, 170, 6), c = ss(0.012, 0, Math.abs(fbm(x, y, 4, 4, 14) - 0.5)); return gray(g * 0.004 + f * 0.01 - c * 0.008, 0.72 + 0.2 * f + 0.2 * (g - 0.5) - c * 0.3, 0.8); }],
  // carreaux de faïence à étoiles
  zellige: [1.6, (x, y) => {
    const gx = x * 6, gy = y * 6, i = Math.floor(gx), j = Math.floor(gy), u = gx - i - 0.5, v = gy - j - 0.5, a = Math.max(Math.abs(u), Math.abs(v)), star = Math.min(a, (Math.abs(u) + Math.abs(v)) * 0.7071) - 0.3;
    const jo = ss(0.008, 0.028, Math.min(Math.abs(star), Math.abs(a - 0.5) * 0.9)), id = grid(16, 55)[((i + j * 7) * 3) % 256], t = (0.82 + 0.3 * id) * (0.45 + 0.55 * jo);
    const c = star > 0 ? [0.62, 0.86, 1] : star < -0.17 ? [1.5, 1.15, 0.6] : [1.7, 1.6, 1.5];
    return [jo * 0.008 + id * 0.003, c[0] * t, c[1] * t, c[2] * t, jo > 0.5 ? 0.3 : 0.85];
  }],
  wood: [1.6, (x, y) => {
    const r = Math.floor(y * 5), id = grid(16, 71)[(r * 5) % 256], e = Math.min(y * 5 - r, 1 - y * 5 + r), xx = x + id;
    const gr = noise(xx, y + fbm(xx, y, 3, 2, 40) * 0.012, 6, 42, 200) * 0.6 + noise(xx, y, 14, 43, 256) * 0.4, b = ss(0, 0.05, e), jt = Math.abs(((x + id * 0.77) % 1) - 0.5) < 0.003 ? 0 : 1;
    const t = (0.6 + 0.34 * id) * (0.66 + 0.6 * gr) * (0.35 + 0.65 * b) * (0.5 + 0.5 * jt);
    return [b * jt * 0.012 + gr * 0.004, t * 1.02, t * 0.98, t * 0.92, 0.75];
  }],
  brick: [2, (x, y) => {
    const row = Math.floor(y * 16), by = y * 16 - row, bx = x * 6 + (row & 1) * 0.5, i = Math.floor(bx), bf = bx - i, e = Math.min(Math.min(by, 1 - by) * 0.5, Math.min(bf, 1 - bf));
    const b = ss(0.02, 0.06, e), id = grid(16, 23)[((i % 6) * 13 + row * 5) % 256], g = fbm(x, y, 20, 3, 6), t = (0.7 + 0.35 * id) * (0.85 + 0.25 * g);
    return [b * 0.014 + g * 0.004, t * b + 0.62 * (1 - b), t * b + 0.6 * (1 - b), t * b + 0.58 * (1 - b), 0.85];
  }],
  // tôle ondulée (conteneurs)
  metal: [2, (x, y) => { const w = Math.sin(x * 6.2832 * 8), f = fbm(x, y, 5, 4, 62), ru = ss(0.6, 0.72, f), t = 0.9 + 0.08 * w; return [ss(-0.5, 0.5, w) * 0.03, t - ru * 0.3, t - ru * 0.5, t - ru * 0.62, 0.45 + ru * 0.45]; }],
  grass: [2.5, (x, y) => { const a = noise(x, y, 90, 3, 200), b = noise(x, y, 150, 4), f = fbm(x, y, 4, 3, 1), t = 0.5 + 0.35 * a + 0.2 * b + 0.25 * f; return [(a + b) * 0.012 + f * 0.03, t, t, t * 0.8, 0.95]; }],
  snow: [4, (x, y) => { const f = fbm(x, y, 4, 4, 1); return gray(f * 0.05 + noise(x, y, 180, 6) * 0.0015, 0.9 + 0.1 * f, 0.7); }],
  stripesR: stripes(0.95, 0.2, 0.22),
  stripesB: stripes(0.2, 0.45, 0.85),
  // gravier ratissé en vagues
  rake: [3.6, (x, y) => { const w = 0.5 + 0.5 * Math.sin((y * 14 + 0.35 * Math.sin(x * 6.2832)) * 6.2832), g = noise(x, y, 200, 8), f = fbm(x, y, 4, 3, 2), t = 0.8 + 0.1 * w + 0.16 * (g - 0.5) + 0.08 * f; return gray(w * 0.012 + g * 0.004, t, 0.9); }],
  waves: [5, (x, y) => gray(fbm(x, y, 9, 3, 77) * 0.16 + noise(x, y, 34, 8) * 0.014, 1, 0.1)],
  // treillis de bois sur papier
  lattice: [1.2, (x, y) => { const u = (x * 6) % 1, v = (y * 3) % 1, k = Math.min(u, 1 - u) < 0.12 || Math.min(v, 1 - v) < 0.06, g = noise(x, y, 90, 4); return k ? [0.012, 0.34 + 0.1 * g, 0.2 + 0.06 * g, 0.13, 0.7] : [0, 1.3 + 0.08 * g, 1.16 + 0.08 * g, 0.92, 0.9]; }],
  // façade : 4 x 4 fenêtres, quelques-unes éclairées (voir glow)
  win: [12, (x, y) => {
    const u = x * 4, v = y * 4, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, inw = a > 0.24 && a < 0.76 && b > 0.28 && b < 0.8, bar = Math.abs(a - 0.5) < 0.012 || Math.abs(b - 0.6) < 0.012;
    if (inw) return bar ? [-0.02, 0.5, 0.5, 0.5, 0.7] : [-0.05, 0.08, 0.1, 0.13, 0.15];
    const sill = a > 0.2 && a < 0.8 && b > 0.23 && b < 0.28; return gray(sill ? 0.03 : fbm(x, y, 24, 2, 7) * 0.004, sill ? 1.05 : 0.88 + 0.12 * fbm(x, y, 4, 4, 5), 0.85);
  }],
};
const LIT = [1, 4, 6, 11, 13]; // fenêtres éclairées (sur 16)

const cache = new Map();
export function surface(name) {
  if (cache.has(name)) return cache.get(name);
  const [meters, f] = RECIPES[name] || RECIPES.plain;
  const h = new Float32Array(S * S), col = new Uint8Array(S * S * 4), nor = new Uint8Array(S * S * 4), rou = new Uint8Array(S * S * 4), px = meters / S;
  const byte = (v) => Math.min(255, Math.max(0, v));
  for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) {
    const v = f(i / S, j / S), o = k * 4;
    h[k] = v[0];
    col[o] = byte(v[1] * GAIN); col[o + 1] = byte(v[2] * GAIN); col[o + 2] = byte(v[3] * GAIN); col[o + 3] = 255;
    rou[o + 1] = v[4] * 255; rou[o + 3] = 255;
  }
  for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) {
    const dx = (h[j * S + ((i + 1) % S)] - h[j * S + ((i + S - 1) % S)]) / (2 * px), dy = (h[((j + 1) % S) * S + i] - h[((j + S - 1) % S) * S + i]) / (2 * px), l = 1 / Math.hypot(dx, dy, 1), o = k * 4;
    nor[o] = (0.5 - 0.5 * dx * l) * 255; nor[o + 1] = (0.5 - 0.5 * dy * l) * 255; nor[o + 2] = (0.5 + 0.5 * l) * 255; nor[o + 3] = 255;
  }
  const tex = (d) => {
    const t = new THREE.DataTexture(d, S, S);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true;
    return t;
  };
  const out = { meters, map: tex(col), normalMap: tex(nor), roughnessMap: tex(rou) };
  if (name === 'win') {
    const e = new Uint8Array(S * S * 4);
    for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k++) {
      const lit = LIT.includes(Math.floor((i / S) * 4) + 4 * Math.floor((j / S) * 4)) && rou[k * 4 + 1] < 60;
      e[k * 4] = lit ? 255 : 0; e[k * 4 + 1] = lit ? 150 : 0; e[k * 4 + 2] = lit ? 62 : 0; e[k * 4 + 3] = 255;
    }
    out.emissiveMap = tex(e);
  }
  cache.set(name, out);
  return out;
}

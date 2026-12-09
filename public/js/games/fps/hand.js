// Arène : main gantée (mitaines) générée comme UNE surface lisse.
// On décrit la main par des « os » arrondis (paume, doigts, pouce) fondus entre eux,
// puis on en tire un maillage (méthode des « surface nets ») avec normales lisses et couleurs (gant / peau).
//
// Repère local de la main droite : la poignée suit +y (côté index vers le haut),
// le dos de la main est vers +x, le poignet part vers +z, les doigts s'enroulent par -z (devant) jusqu'à -x.

const CELL = 0.0015; // taille d'une case de la grille (m)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a) => Math.sqrt(dot(a, a));
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smooth = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

// Os arrondi de a à b, rayon r1 -> r2.
function bone(a, b, r1, r2 = r1) {
  const ba = sub(b, a);
  const l2 = dot(ba, ba) || 1e-9;
  const m = Math.max(r1, r2) + 0.012;
  return {
    a, b, ba, l2, r1, r2,
    lo: [Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.min(a[2], b[2]) - m],
    hi: [Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m, Math.max(a[2], b[2]) + m],
  };
}
const FAR = 1;
function boneDist(o, x, y, z) {
  if (x < o.lo[0] || y < o.lo[1] || z < o.lo[2] || x > o.hi[0] || y > o.hi[1] || z > o.hi[2]) return FAR;
  const px = x - o.a[0], py = y - o.a[1], pz = z - o.a[2];
  let t = (px * o.ba[0] + py * o.ba[1] + pz * o.ba[2]) / o.l2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - o.ba[0] * t, dy = py - o.ba[1] * t, dz = pz - o.ba[2] * t;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (o.r1 + (o.r2 - o.r1) * t);
}
function boneT(o, p) {
  const t = dot(sub(p, o.a), o.ba) / o.l2;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

// Squelette de la main selon la poignée tenue.
// o : hx, hz (demi-épaisseurs de la poignée), trigger (point local de la détente ou null),
//     wrap (angle max des bouts de doigts), thumb ('side' | 'wrap' | 'along').
function skeleton(o) {
  const hx = o.hx, hz = o.hz;
  const palm = [], fingers = [], thumb = [];
  const ys = [0.0282, 0.0094, -0.0094, -0.0272];
  const R = [0.0088, 0.0091, 0.0087, 0.0077]; // rayon de la première phalange
  const L = [[0.041, 0.025, 0.021], [0.045, 0.028, 0.022], [0.042, 0.027, 0.021], [0.034, 0.021, 0.019]];
  const knuckles = [];
  const maxT = o.wrap ?? 2.85;
  for (let i = 0; i < 4; i++) {
    const y = ys[i], r = R[i];
    const ax = hx + r * 0.95, az = hz + r * 0.95;
    const P = (t) => [ax * Math.cos(t), y, -az * Math.sin(t)];
    // jointure (tête du métacarpien), un peu en dehors du chemin des doigts
    const K = [hx + 0.0125, y, -hz * 0.55];
    knuckles.push(K);
    // métacarpien : du poignet vers la jointure (les os convergent vers le poignet)
    palm.push(bone([hx + 0.0135, y * 0.5 - 0.004, hz + 0.062], K, 0.0128, 0.0118));
    let pts;
    if (i === 0 && o.trigger) {
      const T = o.trigger;
      const q = [T[0] + r + 0.004, T[1] + 0.003, T[2] + 0.017];
      const d = sub(q, K);
      const p1 = add(K, mul(d, Math.min(1, L[0][0] / len(d))));
      const p2 = [T[0] + r * 0.75, T[1] - 0.001, T[2] + 0.002];
      const p3 = [T[0] - 0.003, T[1] - 0.004, T[2] - 0.008];
      pts = [K, p1, p2, p3];
    } else {
      // on enroule le doigt autour de la poignée en avançant phalange par phalange
      pts = [K];
      let t = 0.05;
      for (let s = 0; s < 3; s++) {
        const from = pts[pts.length - 1];
        while (t < maxT && len(sub(P(t), from)) < L[i][s]) t += 0.01;
        pts.push(P(Math.min(t, maxT)));
      }
    }
    const rr = [r, r * 0.93, r * 0.86, r * 0.74];
    const f = [];
    for (let s = 0; s < 3; s++) f.push(bone(pts[s], pts[s + 1], rr[s] * (s ? 0.98 : 1), rr[s + 1]));
    fingers.push(f);
  }
  // Poignet (ellipse ≈ deux os côte à côte), talon de la main, éminence du pouce
  const wz = hz + 0.068;
  palm.push(bone([hx * 0.5 + 0.009, 0.006, wz], [hx * 0.5 + 0.007, 0.006, wz + 0.05], 0.0175, 0.0185));
  palm.push(bone([hx * 0.5 + 0.009, -0.014, wz], [hx * 0.5 + 0.007, -0.014, wz + 0.05], 0.0175, 0.0185));
  palm.push(bone([hx * 0.15, -0.022, hz + 0.014], [hx + 0.01, -0.026, hz + 0.05], 0.012, 0.0135));
  const tb = [-hx * 0.35, ys[0] - 0.012, hz + 0.014];
  palm.push(bone([hx * 0.4 + 0.004, -0.002, hz + 0.05], tb, 0.0155, 0.0125));
  // Pouce
  let t1, t2, t3;
  if (o.thumb === 'wrap') {
    t1 = [-hx - 0.007, ys[0] - 0.004, hz * 0.2];
    t2 = [-hx * 0.7 - 0.006, ys[0] - 0.004, -hz * 0.6];
    t3 = [-hx * 0.15, ys[1] - 0.002, -hz - 0.011];
  } else if (o.thumb === 'along') {
    t1 = [-hx - 0.006, ys[0] - 0.002, hz * 0.55];
    t2 = [-hx - 0.007, ys[0] + 0.022, hz * 0.45];
    t3 = [-hx - 0.005, ys[0] + 0.043, hz * 0.4];
  } else {
    t1 = [-hx - 0.007, ys[0] - 0.003, hz * 0.25];
    t2 = [-hx - 0.0075, ys[0] + 0.001, -hz * 0.45];
    t3 = [-hx - 0.006, ys[0] + 0.002, -hz - 0.014];
  }
  thumb.push(bone(tb, t1, 0.0118, 0.0102), bone(t1, t2, 0.0098, 0.0091), bone(t2, t3, 0.0088, 0.0072));
  return { palm, fingers, thumb, knuckles, wrist: [hx * 0.5 + 0.008, -0.004, wz + 0.045] };
}

function makeSdf(sk) {
  const { palm, fingers, thumb } = sk;
  return (x, y, z) => {
    let dp = FAR;
    for (const b of palm) dp = smin(dp, boneDist(b, x, y, z), 0.011);
    let df = FAR;
    for (const f of fingers) {
      let d = boneDist(f[0], x, y, z);
      d = smin(d, boneDist(f[1], x, y, z), 0.0022);
      d = smin(d, boneDist(f[2], x, y, z), 0.0022);
      df = Math.min(df, d); // pas de fusion entre doigts : on garde le creux qui les sépare
    }
    let dt = smin(boneDist(thumb[0], x, y, z), boneDist(thumb[1], x, y, z), 0.003);
    dt = smin(dt, boneDist(thumb[2], x, y, z), 0.0025);
    // fingers/thumb rejoignent la paume en douceur
    return smin(dp, Math.min(df, smin(dt, dp, 0.009)), 0.0055);
  };
}

// Maillage d'une fonction de distance par « surface nets ».
function mesh(sdf, lo, hi) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / CELL) + 1);
  const [nx, ny, nz] = n;
  const v = new Float32Array(nx * ny * nz);
  const id = (i, j, k) => i + nx * (j + ny * k);
  // Grille grossière d'abord : loin de la surface, inutile de calculer finement (seul le signe compte).
  const S = 4, cx = Math.ceil(nx / S) + 1, cy = Math.ceil(ny / S) + 1, cz = Math.ceil(nz / S) + 1;
  const coarse = new Float32Array(cx * cy * cz);
  for (let k = 0; k < cz; k++) for (let j = 0; j < cy; j++) for (let i = 0; i < cx; i++) {
    coarse[i + cx * (j + cy * k)] = sdf(lo[0] + i * S * CELL, lo[1] + j * S * CELL, lo[2] + k * S * CELL);
  }
  const safe = S * CELL;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const c = coarse[Math.round(i / S) + cx * (Math.round(j / S) + cy * Math.round(k / S))];
    v[id(i, j, k)] = Math.abs(c) > safe ? c : sdf(lo[0] + i * CELL, lo[1] + j * CELL, lo[2] + k * CELL);
  }
  const cellVert = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos = [];
  const corners = [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1];
  const off = new Int32Array(8);
  for (let c = 0; c < 8; c++) off[c] = corners[c * 3] + nx * (corners[c * 3 + 1] + ny * corners[c * 3 + 2]);
  const edges = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
  const cv = new Float32Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) {
    let base = id(0, j, k);
    for (let i = 0; i < nx - 1; i++, base++) {
      let mask = 0;
      for (let c = 0; c < 8; c++) {
        const val = v[base + off[c]];
        cv[c] = val;
        if (val < 0) mask |= 1 << c;
      }
      if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, cnt = 0;
      for (let e = 0; e < 24; e += 2) {
        const e0 = edges[e], e1 = edges[e + 1];
        const a = cv[e0], b = cv[e1];
        if ((a < 0) === (b < 0)) continue;
        const t = a / (a - b);
        sx += corners[e0 * 3] + (corners[e1 * 3] - corners[e0 * 3]) * t;
        sy += corners[e0 * 3 + 1] + (corners[e1 * 3 + 1] - corners[e0 * 3 + 1]) * t;
        sz += corners[e0 * 3 + 2] + (corners[e1 * 3 + 2] - corners[e0 * 3 + 2]) * t;
        cnt++;
      }
      cellVert[cid(i, j, k)] = pos.length / 3;
      pos.push(lo[0] + (i + sx / cnt) * CELL, lo[1] + (j + sy / cnt) * CELL, lo[2] + (k + sz / cnt) * CELL);
    }
  }
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const inside = v[id(i, j, k)] < 0;
    if (inside !== (v[id(i + 1, j, k)] < 0)) quad(cellVert[cid(i, j - 1, k - 1)], cellVert[cid(i, j, k - 1)], cellVert[cid(i, j, k)], cellVert[cid(i, j - 1, k)], !inside);
    if (inside !== (v[id(i, j + 1, k)] < 0)) quad(cellVert[cid(i - 1, j, k - 1)], cellVert[cid(i - 1, j, k)], cellVert[cid(i, j, k)], cellVert[cid(i, j, k - 1)], !inside);
    if (inside !== (v[id(i, j, k + 1)] < 0)) quad(cellVert[cid(i - 1, j - 1, k)], cellVert[cid(i, j - 1, k)], cellVert[cid(i, j, k)], cellVert[cid(i - 1, j, k)], !inside);
  }
  return { pos, idx };
}

// Renvoie { position, normal, color, index, wrist } pour une main droite tenant la poignée décrite par o.
// colors : { glove, skin, strap } en [r, g, b] (espace linéaire).
const CACHE = new Map();
export function handMesh(o, colors) {
  const key = JSON.stringify([o, colors]);
  if (CACHE.has(key)) return CACHE.get(key);
  const sk = skeleton(o);
  const sdf = makeSdf(sk);
  const all = [...sk.palm, ...sk.fingers.flat(), ...sk.thumb];
  const lo = [0, 1, 2].map((i) => Math.min(...all.map((b) => b.lo[i])) + 0.006);
  const hi = [0, 1, 2].map((i) => Math.max(...all.map((b) => b.hi[i])) - 0.006);
  hi[2] = Math.min(hi[2], sk.wrist[2] + 0.004); // on coupe au poignet (la manche prend le relais)
  const { pos, idx } = mesh(sdf, lo, hi);
  const nv = pos.length / 3;
  const normal = new Float32Array(nv * 3);
  const color = new Float32Array(nv * 3);
  const e = CELL * 0.5;
  for (let q = 0; q < nv; q++) {
    const x = pos[q * 3], y = pos[q * 3 + 1], z = pos[q * 3 + 2];
    let gx = sdf(x + e, y, z) - sdf(x - e, y, z);
    let gy = sdf(x, y + e, z) - sdf(x, y - e, z);
    let gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const gl = Math.hypot(gx, gy, gz) || 1;
    normal[q * 3] = gx / gl; normal[q * 3 + 1] = gy / gl; normal[q * 3 + 2] = gz / gl;
    // Couleur : peau au bout des doigts (mitaines), gant ailleurs, sangle plus foncée au poignet.
    const p = [x, y, z];
    let best = FAR, skin = 0;
    sk.fingers.forEach((f) => f.forEach((b, s) => {
      const d = boneDist(b, x, y, z);
      if (d < best) { best = d; skin = s === 2 ? 1 : s === 1 ? smooth(0.3, 0.55, boneT(b, p)) : 0; }
    }));
    sk.thumb.forEach((b, s) => {
      const d = boneDist(b, x, y, z);
      if (d < best) { best = d; skin = s === 2 ? smooth(0.5, 0.75, boneT(b, p)) : 0; }
    });
    let dp = FAR;
    for (const b of sk.palm) dp = Math.min(dp, boneDist(b, x, y, z));
    if (dp < best - 0.001) skin = 0;
    const strap = smooth(0.006, 0.0, Math.abs(z - (sk.wrist[2] - 0.03))) * (1 - skin);
    for (let c = 0; c < 3; c++) {
      const g = colors.glove[c] * (1 - strap) + colors.strap[c] * strap;
      color[q * 3 + c] = g * (1 - skin) + colors.skin[c] * skin;
    }
  }
  const res = { position: new Float32Array(pos), normal, color, index: idx, wrist: sk.wrist };
  CACHE.set(key, res);
  return res;
}

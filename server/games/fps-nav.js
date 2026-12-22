// Arène : carte de navigation des ordinateurs. Une grille de points où l'on tient debout (un par étage), reliés
// à leurs voisins quand on peut y aller en marchant, en sautant (jusqu'à 1,5 m) ou en se laissant tomber.
// Calculée une fois par carte (≈ 0,5 s pour la plus grande), puis chemin le plus court par A*.
import { PLAYER, rampTop } from '../../public/js/games/fps/shared.js';

const BUCKET = 8; // index des blocs par cases de 8 m
const EPS = 1e-4;
const UP = 1.5, DOWN = 8; // marche la plus haute franchie en sautant, chute la plus haute acceptée
const cache = new Map();

export function navFor(map) {
  if (!cache.has(map)) cache.set(map, buildNav(map));
  return cache.get(map);
}

function buildNav(map) {
  const [x0, z0, x1, z1] = map.bounds;
  const CELL = map.cell ? map.cell / 2 : 1.25; // pas de la grille (m) : assez fin pour les couloirs ; cartes en grille : deux points par case
  // Index des blocs : chaque case de 8 m connaît les blocs qui la touchent.
  const bw = Math.ceil((x1 - x0) / BUCKET) + 1, bh = Math.ceil((z1 - z0) / BUCKET) + 1;
  const buckets = Array.from({ length: bw * bh }, () => []);
  for (const b of map.boxes) {
    for (let i = Math.max(0, Math.floor((b[0] - x0) / BUCKET)); i <= Math.min(bw - 1, Math.floor((b[3] - x0) / BUCKET)); i++)
      for (let j = Math.max(0, Math.floor((b[2] - z0) / BUCKET)); j <= Math.min(bh - 1, Math.floor((b[5] - z0) / BUCKET)); j++) buckets[j * bw + i].push(b);
  }
  const near = (x, z) => buckets[Math.min(bh - 1, Math.max(0, Math.floor((z - z0) / BUCKET))) * bw + Math.min(bw - 1, Math.max(0, Math.floor((x - x0) / BUCKET)))];
  const h = PLAYER.half;
  // Le corps (debout) tient-il à (x, y, z) ? Même test que move.js (overlaps).
  const fits = (x, y, z) => {
    if (x - h < x0 || x + h > x1 || z - h < z0 || z + h > z1) return false;
    for (const b of near(x, z)) {
      if (!(x - h < b[3] - EPS && x + h > b[0] + EPS && y + PLAYER.height > b[1] + EPS && z - h < b[5] - EPS && z + h > b[2] + EPS)) continue;
      if (y < (b[7] ? rampTop(b, x, z) : b[4]) - EPS) return false;
    }
    return true;
  };

  const nx = Math.floor((x1 - x0) / CELL), nz = Math.floor((z1 - z0) / CELL);
  const nodes = []; // { x, y, z, ix, iz, e: [[voisin, saut]] }
  const cells = new Map(); // ix,iz -> [nœuds]
  for (let ix = 0; ix < nx; ix++) for (let iz = 0; iz < nz; iz++) {
    const x = x0 + (ix + 0.5) * CELL, z = z0 + (iz + 0.5) * CELL;
    const tops = new Set();
    for (const b of near(x, z)) if (x > b[0] && x < b[3] && z > b[2] && z < b[5]) tops.add(+(b[7] ? rampTop(b, x, z) : b[4]).toFixed(3));
    const here = [];
    for (const y of tops) if (fits(x, y + 0.02, z)) { const n = { i: nodes.length, x, y, z, ix, iz, e: [] }; nodes.push(n); here.push(n); }
    if (here.length) cells.set(ix * 100000 + iz, here);
  }
  // Liens : on va du nœud a au nœud b voisin si le corps passe le long du trajet, à la hauteur du plus haut des deux.
  const pass = (a, b) => {
    const y = Math.max(a.y, b.y) + 0.05;
    // un essai tous les 30 cm au plus : plus espacés, on passerait à travers un parapet
    const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.3);
    for (let k = 1; k <= n; k++) if (!fits(a.x + ((b.x - a.x) * k) / n, y, a.z + ((b.z - a.z) * k) / n)) return false;
    return true;
  };
  // Voisins jusqu'à 2 cases : on franchit ainsi un rebord où l'on ne tient pas debout (bord de quai, muret).
  for (const a of nodes) for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
    if (!dx && !dz) continue;
    for (const b of cells.get((a.ix + dx) * 100000 + a.iz + dz) ?? []) {
      const dy = b.y - a.y;
      if (dy > UP || dy < -DOWN) continue;
      // à 2 cases : seulement pour monter ou descendre (sur le plat, les voisins proches suffisent)
      if ((Math.abs(dx) > 1 || Math.abs(dz) > 1) && Math.abs(dy) < 0.5) continue;
      if (!pass(a, b)) continue;
      a.e.push([b, dy > 0.5]);
    }
  }
  return { nodes, cells, nodeAt: (p) => nodeAt(cells, CELL, x0, z0, p), path: (a, b, lane) => astar(nodes, a, b, lane) };
}

// Nœud sous une position : celui de la case, au plus haut sous les pieds (sinon dans une case voisine).
function nodeAt(cells, CELL, x0, z0, p) {
  const ix = Math.floor((p[0] - x0) / CELL), iz = Math.floor((p[2] - z0) / CELL);
  let best = null, bd = Infinity;
  for (let r = 0; r <= 2 && !best; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    for (const n of cells.get((ix + dx) * 100000 + iz + dz) ?? []) {
      if (n.y > p[1] + 0.7) continue;
      const d = Math.hypot(n.x - p[0], n.z - p[2]) + (p[1] - n.y) * 0.5;
      if (d < bd) { bd = d; best = n; }
    }
  }
  return best;
}

// A* (tas binaire). Renvoie la liste des nœuds de a (exclu) à b (inclus), ou null.
// lane (numéro) : préfère certains quartiers à d'autres, pour que les ordinateurs ne prennent pas tous le même chemin.
function astar(nodes, a, b, lane = 0) {
  if (!a || !b) return null;
  const N = nodes.length;
  if (!nodes.g || nodes.g.length !== N) { nodes.g = new Float64Array(N); nodes.from = new Int32Array(N); nodes.stamp = new Uint32Array(N); nodes.gen = 0; }
  const G = nodes.g, from = nodes.from, stamp = nodes.stamp, gen = ++nodes.gen;
  const heap = [];
  const push = (f, n) => { heap.push([f, n]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) { heap[0] = last; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } }
    return top[1];
  };
  stamp[a.i] = gen; G[a.i] = 0; from[a.i] = -1;
  push(0, a);
  let budget = 8000; // garde-fou : une recherche ne coûte jamais plus de quelques millisecondes
  while (heap.length && budget-- > 0) {
    const n = pop();
    if (n === b) {
      const out = [];
      for (let c = b.i; c !== a.i; c = from[c]) out.push(nodes[c]);
      return out.reverse();
    }
    const gn = G[n.i];
    for (const [m, jump] of n.e) {
      const k = lane ? 1 + 1.4 * Math.abs(Math.sin(lane * 7.3 + Math.floor(m.x / 7) * 12.9 + Math.floor(m.z / 7) * 78.2 + (m.y > 1 ? 5 : 0))) : 1;
      const c = gn + Math.hypot(m.x - n.x, m.y - n.y, m.z - n.z) * k + (jump ? 1.5 : 0);
      if (stamp[m.i] !== gen || c < G[m.i]) {
        stamp[m.i] = gen; G[m.i] = c; from[m.i] = n.i;
        push(c + Math.hypot(m.x - b.x, m.y - b.y, m.z - b.z), m);
      }
    }
  }
  return null;
}

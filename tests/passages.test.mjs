// Test des passages de l'Arène : aucun objet ne bloque une porte, un passage ou un point d'apparition.
// Usage : node tests/passages.test.mjs [id de carte]
//
// La carte est découpée en cases de 20 cm. Pour chaque case on liste les surfaces où l'on peut se tenir
// debout (dessus d'un bloc ou d'une pente avec 1,8 m libre au-dessus). Une surface est « dégagée » si aucun
// obstacle (plus haut qu'une marche) ne se trouve à moins de 0,6 m : il reste donc au moins 1,2 m de largeur
// libre. On relie les surfaces dégagées voisines : à pied si la marche fait 55 cm au plus, en sautant
// jusqu'à 1,6 m, en descendant toujours. Puis on vérifie :
//  1. chaque point d'apparition est sur une surface dégagée ;
//  2. depuis chaque point d'apparition on atteint tous les autres (de la même équipe et des deux camps) ;
//  3. toute zone au sol (pièce, ruelle, cour) de plus de 4 m² est atteignable depuis les points d'apparition
//     (une porte bouchée isolerait la pièce derrière elle).
import { MAPS, PLAYER, rampTop } from '../public/js/games/fps/shared.js';

const CELL = 0.2, CLEAR = 0.6, STEP = 0.55, JUMP = 1.6, HEAD = PLAYER.height;
const only = process.argv[2];

function analyse(map) {
  const [bx0, bz0, bx1, bz1] = map.bounds;
  const X0 = bx0 - 1, Z0 = bz0 - 1;
  const NX = Math.ceil((bx1 - bx0 + 2) / CELL), NZ = Math.ceil((bz1 - bz0 + 2) / CELL);
  const cols = new Array(NX * NZ);
  const cx = (i) => X0 + (i + 0.5) * CELL, cz = (k) => Z0 + (k + 0.5) * CELL;
  // Intervalles pleins de chaque colonne
  for (const b of map.boxes) {
    const i0 = Math.max(0, Math.ceil((b[0] - X0) / CELL - 0.5)), i1 = Math.min(NX - 1, Math.floor((b[3] - X0) / CELL - 0.5));
    const k0 = Math.max(0, Math.ceil((b[2] - Z0) / CELL - 0.5)), k1 = Math.min(NZ - 1, Math.floor((b[5] - Z0) / CELL - 0.5));
    for (let i = i0; i <= i1; i++) for (let k = k0; k <= k1; k++) {
      const top = b[7] ? rampTop(b, cx(i), cz(k)) : b[4];
      const c = i + k * NX;
      (cols[c] ||= []).push([b[1], top]);
    }
  }
  // Fusion des intervalles, puis surfaces praticables (dessus d'un intervalle avec la tête libre)
  const surf = new Array(NX * NZ); // liste de hauteurs
  const solid = new Array(NX * NZ); // intervalles fusionnés
  for (let c = 0; c < cols.length; c++) {
    const L = cols[c];
    if (!L) continue;
    L.sort((p, q) => p[0] - q[0]);
    const M = [];
    for (const [a, b] of L) {
      const last = M[M.length - 1];
      if (last && a <= last[1] + 0.01) last[1] = Math.max(last[1], b); else M.push([a, b]);
    }
    solid[c] = M;
    const S = [];
    for (let j = 0; j < M.length; j++) {
      const h = M[j][1], above = M[j + 1]?.[0] ?? Infinity;
      if (above - h >= HEAD) S.push(h);
    }
    if (S.length) surf[c] = S;
  }
  // Obstacle pour quelqu'un debout à la hauteur h dans la colonne c ?
  const blocks = (c, h) => {
    const M = solid[c];
    if (!M) return false;
    for (const [a, b] of M) if (b > h + STEP + 0.001 && a < h + HEAD - 0.05) return true;
    return false;
  };
  // Dessus du plus haut bloc qui gêne quelqu'un debout à la hauteur h
  const topUnder = (c, h) => {
    let t = -Infinity;
    for (const [a, b] of solid[c] || []) if (a < h + HEAD - 0.05) t = Math.max(t, b);
    return t;
  };
  const R = Math.ceil(CLEAR / CELL);
  const disc = [];
  for (let di = -R; di <= R; di++) for (let dk = -R; dk <= R; dk++) if (Math.hypot(di, dk) * CELL < CLEAR - 1e-6) disc.push([di, dk]);
  // Nœuds : (case, indice de surface) dégagés
  const nodeId = new Map();
  const nodes = []; // [case, hauteur]
  for (let k = 0; k < NZ; k++) for (let i = 0; i < NX; i++) {
    const c = i + k * NX, S = surf[c];
    if (!S) continue;
    for (const h of S) {
      let ok = true;
      for (const [di, dk] of disc) {
        const ii = i + di, kk = k + dk;
        if (ii < 0 || kk < 0 || ii >= NX || kk >= NZ) { ok = false; break; }
        if (blocks(ii + kk * NX, h)) { ok = false; break; }
      }
      if (!ok) continue;
      nodeId.set(c * 8 + S.indexOf(h), nodes.length);
      nodes.push([c, h]);
    }
  }
  const neigh = (n, walkOnly) => {
    const [c, h] = nodes[n];
    const i = c % NX, k = (c / NX) | 0;
    const out = [];
    // Voisins jusqu'à 80 cm : on enjambe un interstice étroit, ou on saute sur un bloc dont le bord est trop près.
    for (const [di, dk] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (let d = 1; d <= R + 1; d++) {
      const ii = i + di * d, kk = k + dk * d;
      if (ii < 0 || kk < 0 || ii >= NX || kk >= NZ) break;
      const c2 = ii + kk * NX, S = surf[c2];
      let hit = false;
      if (S) for (let s = 0; s < S.length; s++) {
        const dh = S[s] - h;
        if (walkOnly ? Math.abs(dh) > STEP : dh > JUMP) continue;
        if (d > 1 && dh < -STEP) continue; // l'interstice ne sert qu'à passer d'un bord à l'autre au même niveau
        const id = nodeId.get(c2 * 8 + s);
        if (id !== undefined) { out.push(id); hit = true; }
      }
      if (hit) break;
      // Bloc plus haut qu'une marche : on continue seulement si on peut sauter dessus (on se pose sur son dessus).
      if (blocks(c2, h)) { if (walkOnly || topUnder(c2, h) > h + JUMP) break; }
    }
    return out;
  };
  const findNode = (p) => {
    const i = Math.floor((p[0] - X0) / CELL), k = Math.floor((p[2] - Z0) / CELL);
    let best = -1, bd = Infinity;
    for (let di = -1; di <= 1; di++) for (let dk = -1; dk <= 1; dk++) {
      const c = i + di + (k + dk) * NX, S = surf[c];
      if (!S) continue;
      for (let s = 0; s < S.length; s++) {
        if (Math.abs(S[s] - p[1]) > 0.3) continue;
        const id = nodeId.get(c * 8 + s);
        const d = Math.hypot(di, dk);
        if (id !== undefined && d < bd) { bd = d; best = id; }
      }
    }
    return best;
  };
  const reach = (start) => {
    const seen = new Uint8Array(nodes.length);
    const q = [start];
    seen[start] = 1;
    while (q.length) {
      const n = q.pop();
      for (const m of neigh(n, false)) if (!seen[m]) { seen[m] = 1; q.push(m); }
    }
    return seen;
  };
  const errors = [];
  const spawns = [...new Map(map.spawns.ffa.concat(map.spawns.a, map.spawns.b).map((p) => [p.slice(0, 3).join(','), p])).values()];
  const ids = spawns.map((p) => {
    const id = findNode(p);
    if (id < 0) errors.push(`point d'apparition bloqué ou trop serré : [${p.slice(0, 3).map((v) => +v.toFixed(2))}]`);
    return id;
  });
  const valid = ids.filter((id) => id >= 0);
  const union = new Uint8Array(nodes.length);
  for (let s = 0; s < valid.length; s++) {
    const seen = reach(valid[s]);
    for (let j = 0; j < nodes.length; j++) if (seen[j]) union[j] = 1;
    for (let t = 0; t < valid.length; t++) if (!seen[valid[t]]) {
      const a = spawns[ids.indexOf(valid[s])], b = spawns[ids.indexOf(valid[t])];
      errors.push(`pas de passage de [${a.slice(0, 3).map((v) => +v.toFixed(1))}] vers [${b.slice(0, 3).map((v) => +v.toFixed(1))}]`);
      if (errors.length > 12) return { errors, nodes: nodes.length };
    }
  }
  // Zones au sol isolées (pièce dont la porte est bouchée…)
  const comp = new Int32Array(nodes.length).fill(-1);
  let nc = 0;
  for (let n = 0; n < nodes.length; n++) {
    if (comp[n] >= 0 || nodes[n][1] > 0.6) continue;
    const q = [n], list = [n];
    comp[n] = nc;
    while (q.length) {
      const a = q.pop();
      for (const m of neigh(a, true)) if (comp[m] < 0 && nodes[m][1] <= 0.6) { comp[m] = nc; q.push(m); list.push(m); }
    }
    const area = list.length * CELL * CELL;
    if (area >= 4 && !list.some((m) => union[m])) {
      const [c] = nodes[list[0]];
      errors.push(`zone au sol de ${area.toFixed(0)} m² inaccessible près de [${cx(c % NX).toFixed(1)}, ${cz((c / NX) | 0).toFixed(1)}]`);
    }
    nc++;
  }
  return { errors, nodes: nodes.length };
}

let fail = 0;
for (const map of MAPS) {
  if (only && map.id !== only) continue;
  const t0 = Date.now();
  const { errors, nodes } = analyse(map);
  console.log(`${errors.length ? '✗' : '✓'} ${map.id} : ${nodes} surfaces dégagées, ${Date.now() - t0} ms`);
  for (const e of errors) console.log('    ' + e);
  if (errors.length) fail++;
}
process.exit(fail ? 1 : 0);

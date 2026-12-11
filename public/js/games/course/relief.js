// Turbo : géométrie 3D d'une piste en relief (route, bas-côtés, murs, remblais, ponts, tunnels, tremplins, eau).
// Tout est construit en « balayant » un profil (une coupe en travers de la route) le long du tracé.
// Repère : X = x * S, Z = y * S (mètres), Y = altitude (mètres). Côté lat > 0 = (−ty, tx) dans le plan.
import * as THREE from '../../../vendor/three.min.js';
import { S, heightAt } from './tracks.js';

// Point du tracé k décalé de lat (unités) : [x, y] en unités
export function offsetPt(path, k, lat) {
  const [x, y] = path.pts[k], [tx, ty] = path.tangents[k];
  return [x - ty * lat, y + tx * lat];
}

// Distance parcourue au point i (i peut dépasser N sur un circuit fermé : on ajoute un tour)
const distAt = (path, i) => (i < path.N ? path.s[i] : path.s[i % path.N] + path.length * Math.floor(i / path.N));

// Balaye un profil le long du tracé, des segments i0 à i1 (exclu). profile : liste de fonctions k -> [lat, y]
// (lat en unités, y en mètres). segOk(a, b) : garder le segment a -> b ? vScale : mètres par répétition de texture
// le long du tracé. Renvoie une BufferGeometry (uv : u = travers 0..1, v = le long).
export function sweep(path, profile, { segOk = null, i0 = 0, i1 = null, vScale = 10, flipUp = false } = {}) {
  const { N, closed } = path;
  const last = i1 ?? (closed ? N : N - 1);
  const P = profile.length;
  const pos = [], uv = [], idx = [];
  let open = false, base = 0;
  const pushRing = (i) => {
    const k = i % N;
    const v = (distAt(path, i) * S) / vScale;
    base = pos.length / 3;
    for (let p = 0; p < P; p++) {
      const [lat, y] = profile[p](k);
      const [x, z] = offsetPt(path, k, lat);
      pos.push(x * S, y, z * S);
      uv.push(P > 1 ? p / (P - 1) : 0, v);
    }
  };
  for (let i = i0; i < last; i++) {
    const a = i % N, b = (i + 1) % N;
    if (!closed && i + 1 >= N) break;
    if (segOk && !segOk(a, b)) { open = false; continue; }
    if (!open) pushRing(i);
    const prev = base;
    pushRing(i + 1);
    for (let p = 0; p < P - 1; p++) {
      const q0 = prev + p, q1 = prev + p + 1, r0 = base + p, r1 = base + p + 1;
      idx.push(q0, r0, q1, q1, r0, r1);
    }
    open = true;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  if (flipUp) {
    // surfaces de roulage : normales vers le haut quel que soit le sens de balayage
    const n = g.attributes.normal;
    for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  }
  return g;
}

// Bande de route entre les décalages o0 et o1 (unités), posée sur le relief (+ dy mètres)
export function band(path, o0, o1, dy, opts = {}) {
  return sweep(path, [(k) => [o0, heightAt(path, k, 0, o0) + dy], (k) => [o1, heightAt(path, k, 0, o1) + dy]], { flipUp: true, ...opts });
}

// ---------- index spatial des points de tous les chemins (pour les murs et le décor) ----------
export function spatialIndex(paths, cell = 240) {
  const grid = new Map();
  const key = (cx, cy) => cx * 100003 + cy;
  for (const path of paths) {
    for (let i = 0; i < path.N; i++) {
      const [x, y] = path.pts[i];
      const k = key(Math.floor(x / cell), Math.floor(y / cell));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push([path, i]);
    }
  }
  return {
    // appelle fn(path, i, d) pour chaque point à moins de r (unités) de (x, y)
    near(x, y, r, fn) {
      const c0 = Math.floor((x - r) / cell), c1 = Math.floor((x + r) / cell);
      const d0 = Math.floor((y - r) / cell), d1 = Math.floor((y + r) / cell);
      for (let cx = c0; cx <= c1; cx++) for (let cy = d0; cy <= d1; cy++) {
        const list = grid.get(key(cx, cy));
        if (!list) continue;
        for (const [p, i] of list) {
          const d = Math.hypot(p.pts[i][0] - x, p.pts[i][1] - y);
          if (d < r && fn(p, i, d) === false) return;
        }
      }
    },
  };
}

// Points de mur : le mur ne doit pas entrer dans le couloir d'une autre portion de piste au même niveau
// (intérieur des virages serrés, entrée et sortie du raccourci). Renvoie code[side][i] :
// 0 = mur, 1 = retiré à cause de la même portion (intérieur d'un virage serré : on peut relier par-dessus),
// 2 = retiré à cause d'une autre portion (raccourci, autre partie du tracé : vraie ouverture).
export function wallKeep(path, paths, index) {
  const half = path.W + path.band;
  const N = path.N;
  const code = { 1: new Uint8Array(N), [-1]: new Uint8Array(N) };
  const maxR = Math.max(...paths.map((p) => p.W + p.band)) + 4;
  for (const side of [1, -1]) {
    for (let i = 0; i < N; i++) {
      const [px, py] = offsetPt(path, i, side * half);
      const hi = heightAt(path, i, 0, side * half);
      index.near(px, py, maxR, (p, j, d) => {
        if (Math.abs(heightAt(p, j, 0, 0) - hi) > 2.5) return true;
        if (p === path) {
          const gap = path.closed ? Math.min(Math.abs(i - j), N - Math.abs(i - j)) : Math.abs(i - j);
          if (d < half * 0.97) code[side][i] = Math.max(code[side][i], gap < 60 ? 1 : 2);
        } else if (d < p.W + p.band - 4) code[side][i] = 2;
        return code[side][i] !== 2;
      });
    }
  }
  return code;
}

// Le point (x, y) (unités) tombe-t-il dans le couloir d'une portion de piste plus basse que h (mètres) ?
// skip(p, j) : points à ignorer (la portion elle-même). Sert aux piles de pont et aux talus.
export function overLower(index, x, y, h, skip, margin = 15) {
  let hit = false;
  index.near(x, y, 260, (p, j, d) => {
    if (skip(p, j)) return true;
    if (heightAt(p, j, 0, 0) < h - 1.2 && d < p.W + p.band + margin) { hit = true; return false; }
    return true;
  });
  return hit;
}

// Point dans un polygone (règle pair-impair)
export function inPoly(poly, x, y) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Polygone (unités) -> forme plane en mètres, à poser à plat (rotateX)
export function polyShape(poly) {
  const sh = new THREE.Shape();
  poly.forEach(([x, y], i) => (i ? sh.lineTo(x * S, -y * S) : sh.moveTo(x * S, -y * S)));
  sh.closePath();
  return sh;
}
// Géométrie plate horizontale d'une forme (en mètres), à la hauteur y
export function flatShape(shape, y, holes = []) {
  shape.holes.push(...holes);
  const g = new THREE.ShapeGeometry(shape, 1);
  g.rotateX(-Math.PI / 2); // (x, -z) -> (x, z)
  g.translate(0, y, 0);
  return g;
}

// Bande le long d'une polyligne fermée (unités), de off0 à off1 vers l'extérieur (unités), hauteurs y0 -> y1.
// Seuls les côtés retenus par edgeOk(a, b) sont construits. Sert à l'écume, à la plage, aux quais.
export function polyBand(poly, off0, off1, y0, y1, edgeOk = () => true) {
  const pos = [], idx = [];
  const n = poly.length;
  // sens du polygone : on décale vers l'extérieur
  let area = 0;
  for (let i = 0; i < n; i++) { const [ax, ay] = poly[i], [bx, by] = poly[(i + 1) % n]; area += ax * by - bx * ay; }
  const sgn = area > 0 ? -1 : 1;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    if (!edgeOk(a, b)) continue;
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const nx = (dy / l) * sgn, ny = (-dx / l) * sgn;
    const v = pos.length / 3;
    for (const [p, o, y] of [[a, off0, y0], [a, off1, y1], [b, off0, y0], [b, off1, y1]]) pos.push((p[0] + nx * o) * S, y, (p[1] + ny * o) * S);
    idx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

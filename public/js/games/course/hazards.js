// Turbo : obstacles sur la piste (caisses en bois) et « Bougons », petites boules à piquants qui
// traversent la route en marchant. Tout est calculé à partir du circuit et de l'heure de course :
// chaque joueur voit les mêmes obstacles aux mêmes endroits, sans rien échanger par le réseau.
import { heightAt } from './tracks.js';

export const CRATE_R = 16; // rayon de collision d'une caisse (unités)
export const CRITTER_R = 14; // rayon de collision d'un Bougon (unités)
const CRATE_AT = [0.17, 0.44, 0.7, 0.93]; // positions des groupes de caisses (fraction du tour)
const CRITTER_AT = [0.26, 0.53, 0.8]; // positions des Bougons

const inRange = (i, a, b, N) => ((i - a + N) % N) <= ((b - a + N) % N);

// Un endroit est libre s'il n'y a ni départ, ni cubes, ni plaque, ni tremplin, ni trou, ni pont qui commence.
function free(t, i) {
  const N = t.N;
  if (i < 30 || i > N - 20) return false;
  if (t.void?.[i]) return false;
  if (t.bridge && t.bridge[i] !== t.bridge[(i + 6) % N]) return false;
  if (t.bridge && t.bridge[i] !== t.bridge[(i - 6 + N) % N]) return false;
  if ((t.kicks || []).some((q) => inRange(i, q.first - 12, q.lip + 30, N))) return false;
  if ((t.cubes || []).some((c) => Math.abs(c.i - i) < 14)) return false;
  if ((t.pads || []).some((p) => Math.abs(p.i - i) < 12)) return false;
  return true;
}

function spot(t, f, taken) {
  const N = t.N;
  let i = Math.floor(N * f);
  for (let g = 0; g < N; g++, i = (i + 3) % N) {
    if (free(t, i) && !taken.some((j) => Math.min(Math.abs(i - j), N - Math.abs(i - j)) < 25)) { taken.push(i); return i; }
  }
  return -1;
}

// Point de la piste à l'indice i, décalé latéralement de lat (positif = à gauche)
function at(t, i, lat) {
  const [x, y] = t.pts[i], [tx, ty] = t.tangents[i];
  return { x: x - ty * lat, y: y + tx * lat, h: heightAt(t, i, 0, lat) };
}

export function placeHazards(t) {
  const taken = [];
  const crates = [];
  CRATE_AT.forEach((f, k) => {
    const i = spot(t, f, taken);
    if (i < 0) return;
    const side = k % 2 ? 1 : -1;
    // deux caisses côte à côte, d'un côté de la route (on passe de l'autre côté)
    for (const lat of [0.25, 0.55]) {
      const p = at(t, i, side * lat * t.W);
      crates.push({ i, x: p.x, y: p.y, h: p.h, rot: (i * 0.37) % 1 });
    }
  });
  const critters = [];
  CRITTER_AT.forEach((f, k) => {
    const i = spot(t, f, taken);
    if (i < 0) return;
    const [tx, ty] = t.tangents[i];
    critters.push({ i, cx: t.pts[i][0], cy: t.pts[i][1], nx: -ty, ny: tx, amp: t.W * 0.72, period: 5.5 + k * 0.9, phase: k * 2.1 });
  });
  return { crates, critters };
}

// Position d'un Bougon au temps de course t (secondes) : il va et vient en travers de la route.
export function critterAt(track, c, time) {
  const w = (2 * Math.PI) / c.period;
  const s = Math.sin(w * time + c.phase);
  const lat = c.amp * s;
  const dir = Math.cos(w * time + c.phase) >= 0 ? 1 : -1; // sens de marche
  return {
    x: c.cx + c.nx * lat,
    y: c.cy + c.ny * lat,
    h: heightAt(track, c.i, 0, lat),
    a: Math.atan2(c.ny * dir, c.nx * dir), // il regarde là où il va
  };
}

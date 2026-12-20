// Turbo : les trois carapaces (objets qu'on lance). Leur trajectoire ne dépend que du circuit, du point
// de départ et du temps : le serveur et chaque navigateur calculent la même position sans rien échanger
// d'autre que le lancement.
//  - carapace (commune) : part tout droit là où l'on regarde (derrière en tenant S/↓) et rebondit sur les murs ;
//  - chercheuse (moins rare) : suit la route jusqu'au kart juste devant le lanceur ;
//  - royale (rare) : suit la route jusqu'au premier de la course.
// Les deux dernières touchent leur cible quand elles la rattrapent sur la route (le serveur décide).
import { heightAt, nearest, nearestLayer } from './tracks.js';

export const ROCKET = {
  speed: 650, // carapace : unités par seconde en ligne droite (un kart en turbo va à ~540)
  life: 2.4, // secondes
  homeSpeed: 950, // chercheuse et royale, le long de la route
  homeLife: 14,
  r: 22, // rayon de collision
  safe: 0.6, // le lanceur ne peut pas se toucher avant 0,6 s
};
export const SHELLS = ['carapace', 'chercheuse', 'royale'];
export const homing = (r) => r.k === 'chercheuse' || r.k === 'royale';

// r = carapace : { k, x, y, z, a } ; chercheuse / royale : { k, i (indice de départ), lat }. t en secondes.
// Renvoie { x, y, h (altitude, m), a (cap), alive }.
export function rocketAt(track, r, t) {
  if (!homing(r)) {
    const alive = t >= 0 && t <= ROCKET.life;
    const q = bounces(track, r);
    if (!q) {
      const d = (r.sp || ROCKET.speed) * Math.max(0, t);
      return { x: r.x + Math.cos(r.a) * d, y: r.y + Math.sin(r.a) * d, h: (r.z || 0) + 0.55, a: r.a, alive };
    }
    const f = Math.min(q.x.length - 1, Math.max(0, t) / BOUNCE_DT), k = Math.min(q.x.length - 2, Math.floor(f)), w = f - k;
    const L = (arr) => arr[k] + (arr[k + 1] - arr[k]) * w;
    return { x: L(q.x), y: L(q.y), h: L(q.h), a: q.a[k + 1], alive };
  }
  const N = track.N;
  const s = r.i + (ROCKET.homeSpeed * Math.max(0, t)) / (track.length / N);
  const f = ((s % N) + N) % N;
  const i = Math.floor(f), fr = f - i, j = (i + 1) % N;
  const [ax, ay] = track.pts[i], [bx, by] = track.pts[j];
  const px = ax + (bx - ax) * fr, py = ay + (by - ay) * fr;
  const [tx, ty] = track.tangents[i];
  const lat = (r.lat || 0) * Math.exp(-2 * t);
  return { x: px - ty * lat, y: py + tx * lat, h: heightAt(track, i, fr, lat) + 0.55, a: Math.atan2(ty, tx), alive: t >= 0 && t <= ROCKET.homeLife };
}

// Trajet d'une carapace droite qui rebondit sur les bords de la route (murs visibles ou invisibles ; au-dessus
// d'un vide, elle file tout droit). Calculé une fois par carapace, au 1/60 s, identique partout.
const BOUNCE_DT = 1 / 60;
const paths = new WeakMap();
function bounces(track, r) {
  if (paths.has(r)) return paths.get(r);
  let idx = Number.isInteger(r.ix) ? r.ix : nearestLayer(track, r.x, r.y, r.z || 0).i;
  let nr = nearest(track, r.x, r.y, idx);
  const lim = track.W + track.band - ROCKET.r;
  let q = null;
  if (nr.dist <= lim + 5) { // lancée hors de la piste (raccourci…) : pas de rebond
    const n = Math.ceil(ROCKET.life / BOUNCE_DT) + 1, sp = r.sp || ROCKET.speed;
    q = { x: new Float32Array(n), y: new Float32Array(n), h: new Float32Array(n), a: new Float32Array(n) };
    let x = r.x, y = r.y, vx = Math.cos(r.a) * sp, vy = Math.sin(r.a) * sp, h = (r.z || 0) + 0.55;
    for (let s = 0; s < n; s++) {
      if (s) {
        x += vx * BOUNCE_DT; y += vy * BOUNCE_DT;
        nr = nearest(track, x, y, nr.i);
        const side = nr.lat >= 0 ? 1 : -1, j = nr.t < 0.5 ? nr.j : (nr.j + 1) % track.N;
        if (Math.abs(nr.lat) > lim && track.edge[side][j] !== 'd') {
          const [tx, ty] = track.tangents[nr.j], nx = -ty * side, ny = tx * side; // normale vers le mur
          const vn = vx * nx + vy * ny;
          if (vn > 0) { vx -= 2 * vn * nx; vy -= 2 * vn * ny; }
          const back = Math.abs(nr.lat) - lim;
          x -= nx * back; y -= ny * back;
        }
        if (!track.void[nr.j] && Math.abs(nr.lat) <= lim + 5) h = heightAt(track, nr.j, nr.t, nr.lat) + 0.55;
      }
      q.x[s] = x; q.y[s] = y; q.h[s] = h; q.a[s] = Math.atan2(vy, vx);
    }
  }
  paths.set(r, q);
  return q;
}

// Distance parcourue le long de la route (en points du circuit) : la chercheuse et la royale touchent
// leur cible quand r.i + homeAlong(t) dépasse sa progression (tours compris).
export const homeAlong = (track, t) => (ROCKET.homeSpeed * Math.max(0, t)) / (track.length / track.N);

// La carapace touche-t-elle un kart en (x, y, z) ?
export function rocketHits(pos, x, y, z, carR = 17) {
  return pos.alive && Math.abs(pos.h - 0.55 - z) < 3 && Math.hypot(pos.x - x, pos.y - y) < ROCKET.r + carR;
}

// Turbo : les trois carapaces (objets qu'on lance). Leur trajectoire ne dépend que du circuit, du point
// de départ et du temps : le serveur et chaque navigateur calculent la même position sans rien échanger
// d'autre que le lancement.
//  - carapace (commune) : part tout droit là où l'on regarde (derrière en tenant S/↓) ;
//  - chercheuse (moins rare) : suit la route jusqu'au kart juste devant le lanceur ;
//  - royale (rare) : suit la route jusqu'au premier de la course.
// Les deux dernières touchent leur cible quand elles la rattrapent sur la route (le serveur décide).
import { heightAt } from './tracks.js';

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
    const d = ROCKET.speed * Math.max(0, t);
    return { x: r.x + Math.cos(r.a) * d, y: r.y + Math.sin(r.a) * d, h: (r.z || 0) + 0.55, a: r.a, alive: t >= 0 && t <= ROCKET.life };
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

// Distance parcourue le long de la route (en points du circuit) : la chercheuse et la royale touchent
// leur cible quand r.i + homeAlong(t) dépasse sa progression (tours compris).
export const homeAlong = (track, t) => (ROCKET.homeSpeed * Math.max(0, t)) / (track.length / track.N);

// La carapace touche-t-elle un kart en (x, y, z) ?
export function rocketHits(pos, x, y, z, carR = 17) {
  return pos.alive && Math.abs(pos.h - 0.55 - z) < 3 && Math.hypot(pos.x - x, pos.y - y) < ROCKET.r + carR;
}

// Turbo : « Fusée à confettis », objet qu'on lance devant soi (ou derrière en tenant S/↓).
// Sa trajectoire ne dépend que du circuit, du point de départ et du temps : le serveur et chaque
// navigateur calculent la même position sans rien échanger d'autre que le lancement.
// Elle suit la route à vitesse constante en revenant peu à peu au milieu, et vole au-dessus des trous.
import { heightAt } from './tracks.js';

export const ROCKET = {
  speed: 720, // unités par seconde vers l'avant (un kart en turbo va à ~540)
  backSpeed: 520, // vers l'arrière
  life: 3.4, // secondes (vers l'avant)
  backLife: 1.8,
  r: 22, // rayon de collision
  safe: 0.6, // le lanceur ne peut pas se toucher avant 0,6 s
};

// r = { i (indice de départ, peut être fractionnaire), lat (décalage latéral), dir (1 ou -1) } ; t en secondes.
// Renvoie { x, y, h (altitude, m), a (cap), alive }.
export function rocketAt(track, r, t) {
  const N = track.N;
  const seg = track.length / N; // longueur moyenne entre deux points
  const life = r.dir > 0 ? ROCKET.life : ROCKET.backLife;
  const v = r.dir > 0 ? ROCKET.speed : ROCKET.backSpeed;
  const s = r.i + (r.dir * v * Math.max(0, t)) / seg;
  const f = ((s % N) + N) % N;
  const i = Math.floor(f), fr = f - i, j = (i + 1) % N;
  const [ax, ay] = track.pts[i], [bx, by] = track.pts[j];
  const px = ax + (bx - ax) * fr, py = ay + (by - ay) * fr;
  const [tx, ty] = track.tangents[i];
  const lat = (r.lat || 0) * Math.exp(-2 * t);
  return {
    x: px - ty * lat,
    y: py + tx * lat,
    h: heightAt(track, i, fr, lat) + 0.55,
    a: Math.atan2(ty, tx) + (r.dir > 0 ? 0 : Math.PI),
    alive: t >= 0 && t <= life,
  };
}

// La fusée touche-t-elle un kart en (x, y, z) ?
export function rocketHits(pos, x, y, z, carR = 17) {
  return pos.alive && Math.abs(pos.h - 0.55 - z) < 3 && Math.hypot(pos.x - x, pos.y - y) < ROCKET.r + carR;
}

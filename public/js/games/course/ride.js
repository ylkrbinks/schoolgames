// Turbo : contact entre la voiture et la piste (pur, sans DOM : utilisé par le jeu et par les tests).
// Altitude et sauts, pente, murs (piste + raccourci), chutes dans le vide, points de contrôle, progression.
// Unités : x, y, vx, vy en « unités » (15 = 1 m) ; z, vz en mètres.
import { S, locate, scProgress, heightAt, KERB } from './tracks.js';
import { createCar } from './drift.js';

const G = 9.81;
export const CAR_R = 17; // rayon de collision d'un kart (unités)

// Champs ajoutés à l'état de la voiture (« me » dans le jeu)
export function initRide(me) {
  Object.assign(me, { z: 0, vz: 0, air: false, airT: 0, sc: false, scIdx: 0, cp: 0, gPrev: 0, pitch: 0, roll: 0, bank: 0, surf: 0, onRoad: true, landT: 0 });
  return me;
}

// Pose la voiture sur la piste au point i, décalée de lat unités (à gauche si positif), dans le sens de la course.
export function placeAt(me, track, i, lat = 0) {
  const [x, y] = track.pts[i], [tx, ty] = track.tangents[i];
  me.x = x - ty * lat;
  me.y = y + tx * lat;
  me.a = Math.atan2(ty, tx);
  me.vx = me.vy = 0;
  me.z = heightAt(track, i, 0, lat);
  me.vz = 0; me.air = false; me.airT = 0; me.sc = false; me.scIdx = 0; me.gPrev = me.z;
  me.idx = i;
  me.phys = createCar(me.a);
}

const WALL_FADE = 0.25; // s : l'alignement sur le mur s'estompe sur cette durée
const WALL_TURN = 2; // rad/s : vitesse maxi de cet alignement
export const WALL_HIT_LOSS = 0.1; // perte au choc franc
const WALL_HIT_FROM = (25 * Math.PI) / 180, WALL_HIT_TO = (35 * Math.PI) / 180;

// Où est la voiture avant le pas (sol, type de sol, sur la route ?) : sert aux réglages du modèle de pneus.
export function probe(me, track) {
  const loc = locate(track, me.x, me.y, me.z, { idx: me.idx, sc: me.sc, scIdx: me.scIdx }, CAR_R);
  const p = loc.path, nr = loc.nr;
  me.onRoad = nr.dist <= p.W + KERB;
  me.surf = p.surf[nr.i] || 0;
  // pente transversale sous la voiture, vue du kart (positive : son côté droit, x > 0 en 3D, est plus haut).
  // Le côté « lat > 0 » de la piste est à droite du pilote dans la scène 3D (y du plan -> z de la scène).
  const [tx, ty] = p.tangents[nr.j];
  const along = Math.cos(me.a) * tx + Math.sin(me.a) * ty; // 1 : dans le sens de la piste, -1 : à l'envers
  // dévers interpolé le long du segment (pas de marche d'un point de la piste au suivant)
  const k = p.closed ? (nr.j + 1) % p.N : Math.min(p.N - 1, nr.j + 1);
  const t = nr.t || 0;
  me.bank = ((p.bank[nr.j] || 0) * (1 - t) + (p.bank[k] || 0) * t) * along;
  return loc;
}

// Avance la voiture de dt et règle le contact avec la piste. Renvoie la liste des événements
// ('land' (force), 'fall', 'cp', 'wall' (force)).
export function rideStep(me, track, dt) {
  const ev = [];
  const x0 = me.x, y0 = me.y;
  me.x += me.vx * dt;
  me.y += me.vy * dt;
  let loc = locate(track, me.x, me.y, me.z, { idx: me.idx, sc: me.sc, scIdx: me.scIdx }, CAR_R);

  // Murs : hors de tout couloir autorisé, on glisse le long du bord (sauf bord « vide » : on tombe)
  if (!loc.inside && !loc.insideAny) {
    const p = loc.path, nr = loc.nr;
    const side = nr.lat >= 0 ? 1 : -1;
    const kind = p.edge[side][nr.j];
    if (kind !== 'd' && nr.dist > 0) {
      const nx = (me.x - nr.px) / nr.dist, ny = (me.y - nr.py) / nr.dist;
      me.x = nr.px + nx * loc.limit;
      me.y = nr.py + ny * loc.limit;
      const out = me.vx * nx + me.vy * ny;
      // choc franc (audit #16) : au premier contact, ≈ 10 % de vitesse en moins au-delà de 25° d'incidence
      // (rampe 25° → 35°) ; frotter en biais reste peu coûteux
      if (out > 0 && !(me.wallT > 0)) {
        const sp = Math.hypot(me.vx, me.vy), inc = sp > 1 ? Math.asin(Math.min(1, out / sp)) : 0;
        const u = Math.max(0, Math.min(1, (inc - WALL_HIT_FROM) / (WALL_HIT_TO - WALL_HIT_FROM)));
        const k = 1 - WALL_HIT_LOSS * u * u * (3 - 2 * u);
        me.vx *= k; me.vy *= k;
      }
      const outN = me.vx * nx + me.vy * ny;
      if (outN > 0) { me.vx -= outN * nx * 1.15; me.vy -= outN * ny * 1.15; } // rebond amorti
      const rub = Math.exp(-1.2 * dt);
      me.vx *= rub; me.vy *= rub;
      ev.push(['wall', Math.max(0, out)]);
      // le kart se remet dans l'axe de la route : en douceur, et cela continue un instant après le contact
      // (pas de claquement quand le contact s'allume et s'éteint d'un pas à l'autre)
      const [tx, ty] = p.tangents[nr.j];
      const fwd = Math.cos(me.a) * tx + Math.sin(me.a) * ty >= 0 ? 1 : -1;
      me.wallTan = [tx * fwd, ty * fwd];
      me.wallT = WALL_FADE;
      loc = locate(track, me.x, me.y, me.z, { idx: me.idx, sc: me.sc, scIdx: me.scIdx }, CAR_R);
    }
  }
  if (me.wallT > 0 && me.wallTan) {
    const w = me.wallT / WALL_FADE;
    const da = Math.atan2(Math.sin(Math.atan2(me.wallTan[1], me.wallTan[0]) - me.a), Math.cos(Math.atan2(me.wallTan[1], me.wallTan[0]) - me.a));
    me.a += Math.max(-WALL_TURN, Math.min(WALL_TURN, da * 4 * w)) * dt;
    me.wallT = Math.max(0, me.wallT - dt);
  }

  // Altitude : on suit le sol, on décolle s'il se dérobe plus vite que la chute, on retombe sous la gravité
  const g = loc.ground;
  if (!me.air) {
    const ball = me.z + me.vz * dt - 0.5 * G * dt * dt;
    if (g === null || ball > g + 0.03) {
      me.air = true; me.airT = 0;
      me.z = ball; me.vz -= G * dt;
    } else {
      const moved = Math.hypot(me.x - x0, me.y - y0) * S;
      // vitesse verticale = pente × vitesse ; une marche (passage d'une surface à l'autre) ne fait pas décoller
      const dz = g - me.z;
      if (Math.abs(dz) <= moved * 0.6 + 0.02) me.vz = dz / dt;
      else me.vz = Math.max(-moved / dt, Math.min(moved / dt, me.vz)) * 0.5;
      // la pente freine en montée et pousse en descente (le long du déplacement)
      if (moved > 1e-3) {
        const grade = Math.max(-0.35, Math.min(0.35, (g - me.z) / moved));
        const sp = Math.hypot(me.vx, me.vy);
        if (sp > 1) {
          const ns = Math.max(0, sp - (G * grade * dt) / S);
          me.vx *= ns / sp; me.vy *= ns / sp;
        }
      }
      me.z = g;
    }
  } else {
    me.airT += dt;
    me.vz -= G * dt;
    me.z += me.vz * dt;
    if (g !== null && me.z <= g) {
      ev.push(['land', -me.vz]);
      me.z = g; me.vz = 0; me.air = false; me.landT = 0.25;
    }
  }
  me.landT = Math.max(0, (me.landT || 0) - dt);
  // Chute : sous le niveau de la piste au-dessus du vide (ou trop longtemps en l'air)
  if (me.air && ((g === null && me.z < loc.hRef - 1.2) || me.airT > 5)) {
    ev.push(['fall']);
    respawn(me, track);
    return ev;
  }

  // Progression : indice sur la piste (sur le raccourci : indice équivalent)
  const prev = me.idx, N = track.N;
  if (loc.sc) { me.sc = true; me.scIdx = loc.nr.i; me.idx = scProgress(track, loc.nr.i); } else { me.sc = false; me.idx = loc.nr.i; }
  // Points de contrôle (pas pendant le raccourci : une chute ramène avant son entrée)
  if (!me.sc) {
    const d = (me.idx - prev + N) % N;
    if (d > 0 && d < N / 4) {
      for (let k = 0; k < track.cps.length; k++) {
        const c = track.cps[k];
        if (((c - prev + N) % N) > 0 && ((c - prev + N) % N) <= d && k !== me.cp) { me.cp = k; ev.push(['cp', k]); }
      }
    }
  }
  return ev;
}

// Retour au dernier point de contrôle (au centre de la piste, à l'arrêt)
export function respawn(me, track) {
  const i = track.cps[me.cp] ?? 0;
  placeAt(me, track, i, 0);
}

// La voiture est-elle sur une plaque d'accélération (piste ou raccourci, au sol) ?
export function onPad(me, track) {
  if (me.air) return false;
  const path = me.sc ? track.sc : track;
  const i = me.sc ? me.scIdx : me.idx;
  for (const pad of path.pads || []) {
    const k = path.closed ? (i - pad.i + path.N) % path.N : i - pad.i;
    if (k < 0 || k > pad.len) continue;
    const [px, py] = path.pts[i], [tx, ty] = path.tangents[i];
    const lat = (me.x - px) * -ty + (me.y - py) * tx;
    if (Math.abs(lat - pad.off) < pad.hw) return true;
  }
  return false;
}

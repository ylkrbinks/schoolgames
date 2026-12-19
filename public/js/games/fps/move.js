// Arène : déplacement du joueur (mètres, secondes), le même code dans le navigateur (prédiction) et sur le serveur (autorité).
// Pas fixe de 1/60 s. step(st, inp, dt) fait avancer l'état st d'un pas avec l'entrée inp :
//   inp = { f, b, l, r, jump, crouch : touches tenues ; canMove, alive, over ; yaw ; wspeed : vitesse de l'arme ;
//           adsMove : facteur de vitesse en visée ; adsK : 0..1 ; ads : en visée }
// Les champs eyeOffset, landKick, jumpKick, slideKick de st sont des effets de caméra (sans effet sur le déplacement).
// snapY : hauteur d'une marche franchie d'un coup pendant ce pas (l'affichage ne doit pas l'interpoler, la caméra la lisse).
import { PLAYER, rampTop } from './shared.js';

export const MOVE = {
  speed: 7.5, // vitesse de course (multipliée par l'arme en main)
  accel: 110, // accélération au sol (m/s²) : pleine vitesse en ~70 ms, très nerveux
  friction: 16, // freinage au sol quand on lâche ZQSD : arrêt en ~100 ms
  stopSpeed: 4,
  crouchSpeed: 3.4,
  adsMul: 0.65, // en visant
  gravity: 32, // gravité lourde : saut court et sec
  jump: 10.7, // ~1,8 m : on monte sur les caisses de 1,5 m
  jumpBuffer: 0.12, // appuyer sur Espace 120 ms avant de toucher le sol suffit
  hopWindow: 0.06, // fenêtre de saut : sauter dans les 60 ms après l'atterrissage ne freine pas (bunny hop)
  fastFall: 46, // accroupi en l'air : gravité ×2,4, on retombe très vite
  slideMin: 4, // vitesse mini pour glisser
  slideTime: 0.6,
  slideFriction: 0.8,
  slideBoost: 0.16, // +16 % à chaque glissade…
  slideFloor: 1.45, // …et au moins 1,45 × la vitesse de course
  softCap: 24, // le gain fond en approchant 24 m/s
  moonJump: 1.15, // lâcher l'accroupi juste avant de sauter en glissade : saut plus haut
  airControl: 3, // en l'air : petite correction de trajectoire (jusqu'à la vitesse de course, jamais au-delà)
  // Air strafe façon Source (AirAccelerate), réglable :
  airAccel: 4, // accélération en l'air, en × vitesse de course par seconde (freinage en l'air avec S : ~0,25 s)
  airWish: 0.06, // vitesse visée en l'air, en × vitesse de course : petite, on ne gagne qu'en tournant (Source : 0,12)
  airMax: 1.4, // plafond de l'air strafe : 1,4 × la vitesse de course de l'arme en main
  step: 0.55, // hauteur de marche franchie automatiquement
  maxHoriz: 26,
};
export const FIXED_DT = 1 / 60;

// Calculs identiques au bit près dans tous les moteurs JS (navigateur ET serveur Node) : la norme ECMAScript laisse
// Math.sin/cos/hypot « approximés par l'implémentation » (Node 22 et Chromium 158 diffèrent sur ~3,5 % des sinus),
// alors que + - * / et Math.sqrt sont exacts. Sinon le serveur et la prédiction divergent au dernier bit.
const HALF_PI = Math.PI / 2;
function sinPoly(x) { const x2 = x * x; return x * (1 - x2 / 6 * (1 - x2 / 20 * (1 - x2 / 42 * (1 - x2 / 72 * (1 - x2 / 110 * (1 - x2 / 156 * (1 - x2 / 210))))))); }
function cosPoly(x) { const x2 = x * x; return 1 - x2 / 2 * (1 - x2 / 12 * (1 - x2 / 30 * (1 - x2 / 56 * (1 - x2 / 90 * (1 - x2 / 132 * (1 - x2 / 182 * (1 - x2 / 240))))))); }
// renvoie [sin, cos] ; réduction à [-π/4, π/4] puis série de Taylor (erreur < 1e-15 sur cet intervalle)
export function sinCos(a) {
  const q = Math.round(a / HALF_PI), r = a - q * HALF_PI, s = sinPoly(r), c = cosPoly(r);
  switch (((q % 4) + 4) % 4) { case 0: return [s, c]; case 1: return [c, -s]; case 2: return [-s, -c]; default: return [-c, s]; }
}
export const len2 = (a, b) => Math.sqrt(a * a + b * b);
export const EPS = 1e-4;
const BOUND_AXES = [[0, 0, 2], [2, 1, 3]]; // [axe de position, borne min, borne max] dans map.bounds

export function createMover(map) {
  let st = null, inp = null;
  const bodyHeight = () => (st.crouch ? PLAYER.crouchHeight : PLAYER.height);
  function overlaps(x, y, z, b, height = bodyHeight()) {
    const h = PLAYER.half;
    if (!(x - h < b[3] - EPS && x + h > b[0] + EPS && y + height > b[1] + EPS && z - h < b[5] - EPS && z + h > b[2] + EPS)) return false;
    return y < (b[7] ? rampTop(b, x, z) : b[4]) - EPS; // pente : on compare au dessus de la pente sous le joueur
  }
  function blockedAt(x, y, z, height) {
    for (const b of map.boxes) if (overlaps(x, y, z, b, height)) return b;
    return null;
  }
  function moveAxis(axis, amount, canStep) {
    if (!amount) return;
    const p = st.pos, from = p[axis], fromY = p[1];
    p[axis] += amount;
    for (const b of map.boxes) {
      if (!overlaps(p[0], p[1], p[2], b)) continue;
      // Bloc déjà touché avant ce mouvement vertical : ce n'est ni un sol ni un plafond (sinon un saut
      // contre un bloc frôlé de côté renverrait le joueur sous le sol).
      if (axis === 1 && overlaps(p[0], fromY, p[2], b)) continue;
      let top = b[7] ? rampTop(b, p[0], p[2]) : b[4];
      if (axis !== 1) {
        // Marche (ou pente : on la monte même en l'air si on la frôle)
        const maxRise = canStep ? MOVE.step : b[7] ? 0.35 : 0;
        // Haut de pente qui bute sur un plateau : on vise le plus haut des sols touchés à portée (sinon le plateau bloque la montée).
        for (const o of map.boxes) {
          const t = o[7] ? rampTop(o, p[0], p[2]) : o[4];
          if (t > top && t - p[1] <= maxRise && overlaps(p[0], p[1], p[2], o)) top = t;
        }
        const rise = top - p[1];
        if (rise > 0 && rise <= maxRise && !blockedAt(p[0], top + 0.001, p[2])) {
          p[1] = top + 0.001;
          if (!b[7] || rise > 0.3) { st.eyeOffset -= rise; st.snapY = (st.snapY || 0) + rise; }
          continue;
        }
        const face = amount > 0 ? b[axis] - PLAYER.half - EPS : b[axis + 3] + PLAYER.half + EPS;
        // Pente : on était déjà au-dessus, on bute sur place au lieu d'être renvoyé au pied de la pente.
        p[axis] = !b[7] ? face : amount > 0 ? Math.max(from, face) : Math.min(from, face);
        st.vel[axis] = 0;
      } else {
        if (amount < 0) { p[1] = top; st.grounded = true; } else { p[1] = b[1] - bodyHeight() - EPS; }
        st.vel[1] = 0;
      }
    }
    // Passage juste de la largeur du joueur : la correction l'a poussé dans un autre bloc. On annule ce pas.
    if (blockedAt(p[0], p[1], p[2]) && !blockedAt(axis === 0 ? from : p[0], fromY, axis === 2 ? from : p[2])) {
      p[axis] = from;
      p[1] = fromY;
      if (axis !== 1) st.vel[axis] = 0;
    }
  }
  function groundBelow(maxDrop) {
    const p = st.pos, h = PLAYER.half;
    let best = -Infinity;
    for (const b of map.boxes) {
      if (!(p[0] - h < b[3] && p[0] + h > b[0] && p[2] - h < b[5] && p[2] + h > b[2])) continue;
      const top = b[7] ? rampTop(b, p[0], p[2]) : b[4];
      if (top <= p[1] + 0.01 && top >= p[1] - maxDrop) best = Math.max(best, top);
    }
    return best;
  }
  // Pente sous les pieds (le centre du joueur est au-dessus de la partie inclinée).
  function rampUnder() {
    const p = st.pos, h = PLAYER.half;
    for (const b of map.boxes) {
      if (!b[7] || !(p[0] - h < b[3] && p[0] + h > b[0] && p[2] - h < b[5] && p[2] + h > b[2])) continue;
      const ax = b[7][1] === 'x' ? 0 : 2;
      if (p[ax] < b[ax] || p[ax] > b[ax + 3]) continue;
      if (Math.abs(rampTop(b, p[0], p[2]) - p[1]) < 0.06) return b;
    }
    return null;
  }

  // Accélération « à la Quake » : on ne gagne de la vitesse que dans la direction voulue, jusqu'à wishSpeed.
  function accelerate(dx, dz, wishSpeed, accel, dt) {
    const cur = st.vel[0] * dx + st.vel[2] * dz;
    const add = wishSpeed - cur;
    if (add <= 0) return;
    const a = Math.min(accel * dt, add);
    st.vel[0] += a * dx;
    st.vel[2] += a * dz;
  }
  const hspeed = () => len2(st.vel[0], st.vel[2]);
  function scaleH(k) { st.vel[0] *= k; st.vel[2] *= k; }

  // Glissade : +12 % de vitesse (de moins en moins près de 28 m/s), dirigée en partie vers le regard.
  function startSlide(fromAir = false) {
    const sp = hspeed();
    st.slideReady = false;
    st.slideT = MOVE.slideTime;
    st.slideKick = 1;
    const [syw, cyw] = sinCos(inp.yaw), fx = -syw, fz = -cyw;
    let dx = st.vel[0] / sp, dz = st.vel[2] / sp;
    const dot = dx * fx + dz * fz;
    if (dot > 0) { dx += fx * dot; dz += fz * dot; const l = len2(dx, dz); dx /= l; dz /= l; }
    const run = MOVE.speed * inp.wspeed;
    // En retombant d'un saut : toujours le boost (c'est le slide-hop). Depuis le sol, il ne revient
    // qu'au bout de 0,8 s : spammer l'accroupi sur place ne fait pas gagner de vitesse.
    const boost = fromAir || (st.slideCd || 0) <= 0;
    st.slideCd = 0.8;
    const ns = boost ? Math.max(sp * (1 + MOVE.slideBoost * Math.max(0, 1 - sp / MOVE.softCap)), Math.min(run * MOVE.slideFloor, MOVE.softCap)) : sp;
    st.vel[0] = dx * ns; st.vel[2] = dz * ns;
  }
  function doJump(run) {
    st.vel[1] = MOVE.jump;
    st.grounded = false;
    st.jumpKick = 1;
    st.jumpBuf = 0;
    st.slideReady = true; // on pourra glisser en retombant
    // « Saut lunaire » : accroupi lâché juste avant de sauter pendant une glissade.
    const moon = st.moonT > 0;
    if (moon) st.vel[1] = MOVE.jump * MOVE.moonJump;
    st.moonT = 0;
    // Saut pendant une glissade, ou juste en touchant le sol (bon timing) : on garde tout l'élan.
    // Sinon on repart à la vitesse de course.
    const perfect = (st.groundT || 0) <= MOVE.hopWindow;
    if (st.slideT <= 0 && !moon && !perfect) { const sp = hspeed(); if (sp > run) scaleH(run / sp); }
    st.slideT = 0;
  }

  function physics(dt) {
    const canMove = inp.canMove;
    const f = canMove ? (inp.f ? 1 : 0) - (inp.b ? 1 : 0) : 0;
    const s = canMove ? (inp.r ? 1 : 0) - (inp.l ? 1 : 0) : 0;
    const [sy, cy] = sinCos(inp.yaw);
    let wx = -sy * f + cy * s, wz = -cy * f - sy * s;
    const wl = len2(wx, wz);
    if (wl > 0) { wx /= wl; wz /= wl; }

    // Accroupi : on ne se relève que s'il y a la place au-dessus.
    const wantCrouch = inp.alive && !inp.over && !!inp.crouch;
    if (!inp.crouch) st.slideReady = true;
    if (wantCrouch) st.crouch = true;
    else if (st.crouch && !blockedAt(st.pos[0], st.pos[1], st.pos[2], PLAYER.height)) st.crouch = false;
    st.moonT = Math.max(0, (st.moonT || 0) - dt);
    if (!st.crouch) { if (st.slideT > 0) st.moonT = 0.15; st.slideT = 0; }

    const run = MOVE.speed * inp.wspeed * (1 - (1 - inp.adsMove) * inp.adsK);
    st.jumpBuf = Math.max(0, st.jumpBuf - dt);
    const wantJump = canMove && (inp.jump || st.jumpBuf > 0); // Espace maintenu = saut automatique
    const wasGrounded = st.grounded;

    if (st.grounded) {
      if (st.crouch && st.slideReady && hspeed() > MOVE.slideMin) startSlide();
      if (wantJump) doJump(run);
    }
    if (st.grounded) {
      const sp = hspeed();
      if (st.slideT > 0) {
        // Glissade : presque pas de frottement, on peut juste infléchir un peu.
        if (sp > 0) scaleH(Math.max(0, sp - sp * MOVE.slideFriction * dt) / sp);
        if (wl > 0) accelerate(wx, wz, run, MOVE.airControl * 3, dt);
      } else if ((st.groundT || 0) < MOVE.hopWindow && sp > run) {
        // Juste après l'atterrissage avec de l'élan : on laisse le temps de ressauter sans freiner.
      } else if (wl > 0) {
        const max = (st.crouch ? MOVE.crouchSpeed : run) * (inp.ads ? MOVE.adsMul : 1);
        if (sp > max) scaleH(Math.max(max, sp - Math.max(sp, MOVE.stopSpeed) * MOVE.friction * dt) / sp);
        // On va vers la vitesse voulue (demi-tour net, sans glisser).
        let dx = wx * max - st.vel[0], dz = wz * max - st.vel[2];
        const dl = len2(dx, dz), a = MOVE.accel * dt;
        if (dl > a) { dx *= a / dl; dz *= a / dl; }
        st.vel[0] += dx; st.vel[2] += dz;
      } else if (sp > 0) {
        scaleH(Math.max(0, sp - Math.max(sp, MOVE.stopSpeed) * MOVE.friction * dt) / sp);
      }
    } else if (wl > 0) {
      // En l'air : trajectoire directe. On peut corriger un peu (ou prendre de la vitesse après un saut
      // sur place, jusqu'à la vitesse de course), mais jamais accélérer ni virer en tournant la caméra.
      const before = hspeed();
      accelerate(wx, wz, run, MOVE.airControl, dt);
      const after = hspeed();
      const cap = Math.max(before, Math.min(run, after));
      if (after > cap) scaleH(cap / after);
      // Air strafe (AirAccelerate de Source) : on n'ajoute de vitesse que tant que sa projection sur la direction
      // voulue reste sous airWish. A ou D seul : cette projection grimpe vite et le gain s'arrête ; en tournant la
      // souris du même côté, la direction voulue reste presque perpendiculaire à la vitesse et on accélère en virant.
      accelerate(wx, wz, MOVE.airWish * run, MOVE.airAccel * run, dt);
      const sp = hspeed(), top = Math.max(before, MOVE.airMax * run);
      if (sp > top) scaleH(top / sp);
    }
    // Pentes : en glissade, on accélère en descendant (g·sin θ) et on ralentit en montant ;
    // accroupi dans une descente, on part en glissade. En haut d'une pente qui finit dans le vide, on décolle.
    const rb = st.grounded ? rampUnder() : null;
    let rampVy = 0;
    if (rb) {
      const ax = rb[7][1] === 'x' ? 0 : 2, sg = rb[7][0] === '-' ? -1 : 1;
      const k = (rb[4] - rb[1]) / (rb[ax + 3] - rb[ax]);
      const up = st.vel[ax] * sg;
      if (st.crouch && up < -1) st.slideT = Math.max(st.slideT, 0.15);
      if (st.slideT > 0) st.vel[ax] -= sg * MOVE.gravity * (k / len2(1, k)) * 0.85 * dt;
      rampVy = Math.max(0, up) * k;
    }
    st.slideT = Math.max(0, st.slideT - dt);
    st.slideCd = Math.max(0, (st.slideCd || 0) - dt);
    const hs = hspeed();
    if (hs > MOVE.maxHoriz) scaleH(MOVE.maxHoriz / hs);
    const gy = MOVE.gravity + (!st.grounded && st.crouch ? MOVE.fastFall : 0);
    st.vel[1] = Math.max(-55, st.vel[1] - gy * dt); // vitesse de chute plafonnée (pas de traversée des dalles fines)

    moveAxis(0, st.vel[0] * dt, wasGrounded);
    moveAxis(2, st.vel[2] * dt, wasGrounded);
    const jumping = st.vel[1] > 0;
    const vyBefore = st.vel[1];
    st.grounded = false;
    moveAxis(1, (st.vel[1] + (gy * dt) / 2) * dt, false); // vitesse moyenne du pas : la courbe du saut est exacte
    // Descente des marches sans « sauter »
    if (!st.grounded && wasGrounded && !jumping) {
      const g = groundBelow(MOVE.step);
      if (rampVy > 1.2) {
        st.vel[1] = rampVy; // tremplin
      } else if (g > -Infinity) {
        if (st.pos[1] - g > 0.3) { st.eyeOffset += st.pos[1] - g; st.snapY = (st.snapY || 0) - (st.pos[1] - g); }
        st.pos[1] = g;
        st.vel[1] = 0;
        st.grounded = true;
      }
    }
    if (st.grounded && !wasGrounded) {
      // Atterrissage : petit tassement de la caméra et de l'arme, proportionnel à la chute.
      const fall = Math.max(0, -vyBefore);
      if (fall > 2) { st.eyeOffset -= Math.min(0.06, fall * 0.004); st.landKick = Math.max(st.landKick || 0, Math.min(1, fall / 14)); }
      // Accroupi en touchant le sol assez vite : glissade. Saut prévu : il part à cette image mêst.
      if (st.crouch && hspeed() > MOVE.slideMin) startSlide(true);
      if (canMove && (inp.jump || st.jumpBuf > 0)) doJump(run);
    }
    st.groundT = st.grounded ? (wasGrounded ? (st.groundT || 0) + dt : 0) : 0;
    // On reste dans l'enceinte, quelle que soit la hauteur du saut.
    const ph = PLAYER.half;
    for (const [ax, lo, hi] of BOUND_AXES) {
      const min = map.bounds[lo] + ph, max = map.bounds[hi] - ph;
      if (st.pos[ax] < min) { st.pos[ax] = min; st.vel[ax] = Math.max(0, st.vel[ax]); }
      else if (st.pos[ax] > max) { st.pos[ax] = max; st.vel[ax] = Math.min(0, st.vel[ax]); }
    }
    if (st.pos[1] < -20) { // sécurité : retour au point d'apparition le plus proche
      let best = null, bd = Infinity;
      for (const sp of map.spawns.ffa) { const d = len2(sp[0] - st.pos[0], sp[2] - st.pos[2]); if (d < bd) { bd = d; best = sp; } }
      st.pos = best ? [best[0], best[1] + 0.01, best[2]] : [0, 3, 0];
      st.vel = [0, 0, 0];
      st.teleported = true;
    }
  }


  return {
    // un pas de physique ; inp.jumpPress : Espace vient d'être enfoncé (saut mémorisé 120 ms)
    step(s, i, dt = FIXED_DT) { st = s; inp = i; if (i.jumpPress) s.jumpBuf = MOVE.jumpBuffer; physics(dt); },
    bind(s) { st = s; }, // pour les tests de collision
    overlaps: (...a) => overlaps(...a), blockedAt: (...a) => blockedAt(...a), moveAxis: (...a) => moveAxis(...a),
    groundBelow: (...a) => groundBelow(...a), rampUnder: () => rampUnder(),
  };
}

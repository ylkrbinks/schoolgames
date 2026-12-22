// Arène : ce qu'on entend des autres (direction et bruits de pas). Calculs purs, testés dans tests/arene-son.test.mjs.
export const STEP_RANGE = 18; // m : au-delà, un pas ne s'entend plus
const STRIDE = 2.3; // m entre deux pas
const SLIDE_SPEED = 5; // m/s : accroupi et plus vite que ça = glissade

// Gauche (-1) / droite (+1) d'un son. right : vecteur « droite » de la caméra ; d : son - caméra.
// Jamais tout d'un côté (0,85), et centré quand la source est sur nous.
export const stereoPan = (right, d) =>
  (0.85 * (right.x * d.x + right.y * d.y + right.z * d.z)) / Math.max(1, Math.hypot(d.x, d.y, d.z));

export const stepVolume = (dist) => Math.max(0, 1 - dist / STEP_RANGE);

// À appeler à chaque image avec la distance parcourue. s : { walked } gardé par joueur.
// Renvoie 'step', 'slide' ou null. En l'air, le pas attend : il s'entend à l'atterrissage.
export function footstep(s, moved, speed, crouch, grounded) {
  if (moved > 2) { s.walked = 0; return null; } // réapparition ou recalage, pas une foulée
  const slide = crouch && speed > SLIDE_SPEED;
  if (crouch && !slide) { s.walked = 0; return null; } // accroupi : silencieux
  s.walked = Math.min(STRIDE, (s.walked || 0) + moved);
  if (s.walked < STRIDE || !grounded()) return null;
  s.walked = 0;
  return slide ? 'slide' : 'step';
}

// Pièces du personnage communes à l'Arène (fps/avatar.js) et au pilote des karts (course/build.js) :
// tête, cheveux, coiffes, torse et motifs de veste. Formes simples et rondes ; le joueur reconnaît son
// personnage d'un jeu à l'autre.
// Tête : boule de 0,52 m posée en y = 0, visage vers -z. Torse : 0,7 m de haut, posé en y = 0.
// put(parent, géométrie, matériau, x, y, z) crée la pièce (fourni par chaque jeu).
// mats : { team, teamDark, white, dark, olive, tan, gold, glass, hair }.
import * as THREE from '../../../vendor/three.min.js';

const R = 0.26, FRONT = Math.PI * 1.5;
const ball = (r, w = 24, h = 16) => new THREE.SphereGeometry(r, w, h);
const cap = (r, t) => new THREE.SphereGeometry(r, 28, 12, 0, Math.PI * 2, 0, t); // calotte
const band = (r, t0, t1) => new THREE.SphereGeometry(r, 28, 4, 0, Math.PI * 2, t0, t1 - t0); // bandeau autour de la tête
const disc = (r0, r1, h) => new THREE.CylinderGeometry(r0, r1, h, 28);
const squash = (g, x, y, z) => g.scale(x, y, z);

export function buildHead(group, skin, eyes, put) {
  put(group, ball(R, 28, 20), skin, 0, R + 0.01, 0);
  // deux yeux ovales posés sur la boule
  for (const s of [-1, 1]) put(group, squash(ball(1, 14, 10), 0.03, 0.052, 0.018), eyes, s * 0.088, R + 0.03, -0.238).rotation.y = s * 0.35;
}

// Cheveux : une calotte penchée vers l'arrière (elle dépasse un peu sous les chapeaux).
export function buildHair(group, hat, mats, put) {
  const under = hat !== 'none' && hat !== 'bandana' && hat !== 'mask' && hat !== 'goggles';
  put(group, cap(under ? 0.27 : 0.283, 1.62), mats.hair, 0, R + 0.01, under ? 0.008 : 0).rotation.x = under ? 0.75 : 0.5;
}

// Couvre-chef. hat : none, cap, beanie, mask, pilot, crown, bush, bandana, helmet ; goggles (kart : lunettes sur le front).
export function buildHat(acc, hat, mats, put) {
  const { team, teamDark, white, dark, olive, tan, gold, glass } = mats, Y = R + 0.01;
  if (hat === 'none') return;
  if (hat === 'goggles') {
    put(acc, band(0.29, 0.85, 1.05), dark, 0, Y, 0);
    for (const s of [-1, 1]) put(acc, squash(ball(0.08), 1, 0.8, 0.5), glass, s * 0.09, Y + 0.17, -0.235).rotation.x = 0.6;
  } else if (hat === 'cap') {
    put(acc, cap(0.292, 1.32), team, 0, Y, 0);
    put(acc, squash(disc(0.17, 0.17, 0.025), 1, 1, 1.1), teamDark, 0, Y + 0.085, -0.3).rotation.x = -0.12;
    put(acc, ball(0.022, 10, 8), white, 0, Y + 0.292, 0);
  } else if (hat === 'beanie') {
    put(acc, cap(0.294, 1.3), team, 0, Y, 0);
    put(acc, new THREE.TorusGeometry(0.27, 0.036, 10, 28).rotateX(Math.PI / 2), teamDark, 0, Y + 0.09, 0);
    put(acc, ball(0.07, 14, 10), white, 0, Y + 0.33, 0);
  } else if (hat === 'mask') {
    put(acc, band(0.288, 0.75, 1.12), dark, 0, Y, 0);
    put(acc, band(0.272, 1.75, 2.75), dark, 0, Y, 0);
    for (const s of [-1, 1]) put(acc, squash(ball(1, 10, 8), 0.03, 0.09, 0.016), dark, s * 0.045, Y + 0.08, 0.3).rotation.z = s * 0.4;
  } else if (hat === 'pilot') {
    put(acc, cap(0.306, 1.75), white, 0, Y, 0).rotation.x = 0.45;
    put(acc, new THREE.SphereGeometry(0.312, 20, 6, FRONT - 0.95, 1.9, 1.0, 0.36), glass, 0, Y, 0);
    put(acc, new THREE.TorusGeometry(0.306, 0.016, 8, 24, Math.PI).rotateY(Math.PI / 2), team, 0, Y, 0);
  } else if (hat === 'crown') {
    put(acc, new THREE.CylinderGeometry(0.225, 0.215, 0.1, 28, 1), gold, 0, Y + 0.21, 0);
    for (let i = 0; i < 8; i++) put(acc, new THREE.ConeGeometry(0.05, 0.12, 10), gold, Math.sin(i * 0.785) * 0.18, Y + 0.31, Math.cos(i * 0.785) * 0.18);
    put(acc, squash(ball(0.035, 12, 8), 1, 1, 0.5), glass, 0, Y + 0.21, -0.222);
  } else if (hat === 'bush') {
    put(acc, disc(0.4, 0.41, 0.025), tan, 0, Y + 0.12, 0);
    put(acc, squash(cap(0.275, 1.57), 1, 0.8, 1), tan, 0, Y + 0.12, 0);
    put(acc, disc(0.276, 0.28, 0.045), olive, 0, Y + 0.145, 0);
  } else if (hat === 'bandana') {
    put(acc, band(0.29, 0.92, 1.22), team, 0, Y, 0);
    for (const s of [-1, 1]) put(acc, squash(ball(1, 10, 8), 0.034, 0.1, 0.018), team, s * 0.05, Y + 0.05, 0.3).rotation.z = s * 0.4;
  } else {
    // casque
    put(acc, cap(0.3, 1.42), olive, 0, Y, 0).rotation.x = 0.12;
    put(acc, new THREE.TorusGeometry(0.297, 0.014, 8, 30).rotateX(Math.PI / 2), dark, 0, Y + 0.045, 0.005).rotation.x = 0.12;
    put(acc, squash(ball(0.05, 12, 8), 1, 0.7, 0.5), dark, 0, Y + 0.16, -0.255).rotation.x = 0.5;
  }
}

// Torse : profil tourné, aplati d'avant en arrière. [rayon, hauteur]
const PROFILE = new THREE.SplineCurve([[0.17, 0], [0.205, 0.04], [0.2, 0.16], [0.225, 0.34], [0.258, 0.5], [0.235, 0.6], [0.14, 0.665], [0.09, 0.7]].map(([x, y]) => new THREE.Vector2(x, y))).getPoints(22);
const FLAT = 0.68;
export function torsoGeometry(from = 0, to = 1, grow = 0) { // tranche du torse (col, ceinture), un peu gonflée
  const pts = PROFILE.filter((p) => p.y >= from * 0.7 - 1e-4 && p.y <= to * 0.7 + 1e-4).map((p) => new THREE.Vector2(p.x + grow, p.y));
  return new THREE.LatheGeometry(pts, 28).scale(1, 1, FLAT);
}
// Profondeur du devant de la veste au point (x, y)
function front(x, y) {
  let i = 1;
  while (i < PROFILE.length - 1 && PROFILE[i].y < y) i++;
  const a = PROFILE[i - 1], b = PROFILE[i], r = a.x + (b.x - a.x) * Math.max(0, Math.min(1, (y - a.y) / (b.y - a.y || 1)));
  return -FLAT * Math.sqrt(Math.max(0, r * r - x * x));
}

// Motif plaqué sur le devant de la veste (il en suit la courbe).
export function buildMotif(group, kind, mats, put) {
  const { white, teamDark, dark, gold, olive } = mats;
  const flat = (w, h, mat, x, y, rot = 0, lift = 0.006) => {
    const g = new THREE.PlaneGeometry(w, h, 8, 8).rotateY(Math.PI).rotateZ(rot).translate(x, y, 0), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, front(p.getX(i), p.getY(i)) - lift);
    g.computeVertexNormals();
    put(group, g, mat, 0, 0, 0);
  };
  if (kind === 'badge') { flat(0.1, 0.1, white, 0.1, 0.46); flat(0.06, 0.06, teamDark, 0.1, 0.46, 0, 0.01); }
  else if (kind === 'stripes') for (const x of [-0.08, 0.08]) flat(0.045, 0.5, white, x, 0.33);
  else if (kind === 'sash') {
    flat(0.075, 0.62, dark, 0, 0.35, 0.6);
    for (let i = -2; i <= 2; i++) flat(0.05, 0.035, gold, -i * 0.056, 0.35 + i * 0.082, 0.6, 0.012);
  } else if (kind === 'chevron') for (let i = 0; i < 3; i++) for (const s of [-1, 1]) flat(0.16, 0.036, white, s * 0.066, 0.5 - i * 0.09, s * 0.5);
  else if (kind === 'camo') [[-0.12, 0.5, 0.12, 0.08], [0.1, 0.54, 0.13, 0.06], [0.02, 0.32, 0.12, 0.1], [-0.1, 0.18, 0.12, 0.07], [0.13, 0.24, 0.09, 0.1], [-0.02, 0.43, 0.09, 0.05]].forEach(([x, y, w, h], i) => flat(w, h, i % 2 ? olive : dark, x, y));
  else if (kind === 'bolt') { flat(0.055, 0.2, gold, 0.035, 0.47, -0.4); flat(0.13, 0.042, gold, 0, 0.375); flat(0.055, 0.2, gold, -0.035, 0.28, -0.4); }
}

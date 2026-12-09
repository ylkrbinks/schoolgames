// Arène : le personnage des adversaires.
// Style « opérateur » stylisé : casque rond à grande visière, armure aux couleurs de l'équipe,
// protections blanches, silhouette trapue (lisible de loin, proche de la taille de la hitbox).
// Les pieds sont en y = 0, le personnage regarde vers -z (comme la caméra).
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry } from '../../../vendor/three-addons.js';
import { HITBOX } from './shared.js';
import { BUILDERS } from './guns.js';

export const TEAM_COLORS = [0xff4d5e, 0x4c8bff];
// Chacun pour soi : une couleur par joueur.
export const FFA_COLORS = [0xff4d5e, 0x4c8bff, 0x3ccf6e, 0xffc23d, 0xb46bff, 0xff8a3d, 0x3de0e0, 0xff6bc8];
export const playerColor = (team, color) => (team >= 0 ? TEAM_COLORS[team] : FFA_COLORS[color % FFA_COLORS.length]);

const HIP = 0.92, THIGH = 0.45, SHIN = 0.45;
const CROUCH_ANGLE = Math.acos((HIP - HITBOX.crouchDrop - 0.02) / (THIGH + SHIN));

function nameSprite(name, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '700 32px Rajdhani, Fredoka, system-ui, sans-serif';
  const label = name.toUpperCase();
  const w = Math.min(240, g.measureText(label).width + 34);
  g.fillStyle = 'rgba(8,10,18,0.72)';
  g.beginPath(); g.roundRect(128 - w / 2, 10, w, 44, 6); g.fill();
  g.fillStyle = '#' + color.toString(16).padStart(6, '0');
  g.fillRect(128 - w / 2, 50, w, 4);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(label, 128, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, depthWrite: false, transparent: true }));
  s.scale.set(1.2, 0.3, 1);
  s.renderOrder = 10;
  return s;
}

const UP = new THREE.Vector3(0, 1, 0);
function capsule(mat, r, a, b) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, a.distanceTo(b)), 6, 14), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export function createAvatar(color, name) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tout le corps (tombe quand le joueur meurt)
  root.add(body);

  const teamCol = new THREE.Color(color);
  const team = new THREE.MeshStandardMaterial({ color: teamCol, roughness: 0.42, metalness: 0.08 });
  const teamDark = new THREE.MeshStandardMaterial({ color: teamCol.clone().multiplyScalar(0.55), roughness: 0.55, metalness: 0.1 });
  const white = new THREE.MeshStandardMaterial({ color: 0xe9ecf2, roughness: 0.48, metalness: 0.02 });
  const suit = new THREE.MeshStandardMaterial({ color: 0x2a2f3b, roughness: 0.85 });
  const gear = new THREE.MeshStandardMaterial({ color: 0x1a1c22, roughness: 0.7, metalness: 0.15 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x07080c, roughness: 0.08, metalness: 0.75, envMapIntensity: 1.6 });
  const glow = new THREE.MeshBasicMaterial({ color: teamCol.clone().lerp(new THREE.Color(0xffffff), 0.35) });
  const mats = [team, teamDark, white, suit, gear, visor, glow];

  const add = (parent, geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const rb = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 3, r);

  // ---------- jambes (hanche -> genou -> pied) ----------
  const legs = [-0.13, 0.13].map((x) => {
    const hip = new THREE.Group();
    hip.position.set(x, HIP, 0);
    body.add(hip);
    hip.add(capsule(suit, 0.1, V(0, -0.02, 0), V(0, -THIGH + 0.06, 0)));
    add(hip, rb(0.23, 0.3, 0.23, 0.07), team, 0, -0.18, -0.01); // cuissard
    const knee = new THREE.Group();
    knee.position.set(0, -THIGH, 0);
    hip.add(knee);
    add(knee, rb(0.15, 0.14, 0.1, 0.04), white, 0, 0.01, -0.08); // genouillère
    knee.add(capsule(white, 0.088, V(0, -0.02, 0), V(0, -SHIN + 0.14, 0))); // jambière
    add(knee, rb(0.17, 0.13, 0.3, 0.05), gear, 0, -SHIN + 0.065, -0.04); // botte
    add(knee, rb(0.175, 0.035, 0.31, 0.012), white, 0, -SHIN + 0.015, -0.04); // semelle
    return { hip, knee };
  });

  // ---------- torse ----------
  add(body, rb(0.48, 0.22, 0.3, 0.08), suit, 0, HIP + 0.04, 0); // bassin
  add(body, rb(0.52, 0.07, 0.33, 0.03), gear, 0, HIP + 0.12, 0); // ceinture
  add(body, rb(0.12, 0.05, 0.02, 0.01), glow, 0, HIP + 0.12, -0.167); // boucle lumineuse
  add(body, rb(0.5, 0.5, 0.3, 0.12), suit, 0, 1.2, 0); // buste
  add(body, rb(0.58, 0.38, 0.37, 0.1), team, 0, 1.25, 0); // plastron
  add(body, rb(0.59, 0.05, 0.38, 0.02), white, 0, 1.11, 0); // bande blanche
  add(body, rb(0.3, 0.14, 0.04, 0.03), teamDark, 0, 1.28, -0.18); // plaque avant
  for (const x of [-0.17, 0.17]) add(body, rb(0.13, 0.13, 0.07, 0.03), gear, x, 1.0, -0.16); // poches
  add(body, rb(0.4, 0.42, 0.16, 0.06), white, 0, 1.2, 0.24); // sac à dos
  add(body, rb(0.3, 0.05, 0.17, 0.02), team, 0, 1.3, 0.25);
  add(body, new THREE.CylinderGeometry(0.09, 0.1, 0.12, 18), suit, 0, 1.47, 0); // cou

  // ---------- haut du corps qui suit la visée (tête, épaules, bras, arme) ----------
  const upper = new THREE.Group();
  upper.position.set(0, 1.42, 0);
  body.add(upper);
  const hy = HITBOX.headY - 1.42;
  const helmet = add(upper, new THREE.SphereGeometry(0.2, 32, 22), team, 0, hy, 0.01);
  helmet.scale.set(1, 0.97, 1.06);
  // visière : grande calotte noire brillante sur l'avant du casque
  const vis = add(upper, new THREE.SphereGeometry(0.205, 32, 16, Math.PI * 1.5 - 1.05, 2.1, Math.PI / 2 - 0.5, 0.82), visor, 0, hy, 0.01);
  vis.scale.set(1, 0.97, 1.06);
  const strip = add(upper, new THREE.SphereGeometry(0.207, 32, 4, Math.PI * 1.5 - 0.85, 1.7, Math.PI / 2 - 0.02, 0.03), glow, 0, hy, 0.01);
  strip.scale.set(1, 0.97, 1.06);
  for (const x of [-0.2, 0.2]) { // protections d'oreilles
    const ear = add(upper, new THREE.CylinderGeometry(0.075, 0.075, 0.05, 20), white, x, hy - 0.02, 0.02);
    ear.rotation.z = Math.PI / 2;
  }
  add(upper, rb(0.05, 0.06, 0.3, 0.02), white, 0, hy + 0.185, 0.03); // crête
  add(upper, rb(0.2, 0.07, 0.12, 0.03), gear, 0, hy - 0.16, -0.08); // mentonnière
  // épaulières
  for (const x of [-0.33, 0.33]) {
    const p = add(upper, rb(0.2, 0.12, 0.24, 0.05), team, x, -0.02, 0);
    p.rotation.z = x > 0 ? -0.25 : 0.25;
  }

  // Arme + bras (reconstruits quand l'arme change)
  const armsGroup = new THREE.Group();
  upper.add(armsGroup);
  const guns = new Map();
  let gun = null, weapon = -1;
  const shoulderR = V(0.31, -0.07, 0), shoulderL = V(-0.31, -0.07, 0);
  const handR = V(0.12, -0.2, -0.32);

  function arm(shoulder, hand, out) {
    // coude placé vers l'extérieur et vers le bas
    const mid = shoulder.clone().lerp(hand, 0.5).add(V(out * 0.1, -0.11, 0.06));
    armsGroup.add(capsule(suit, 0.072, shoulder, mid));
    armsGroup.add(capsule(white, 0.066, mid, hand.clone().lerp(mid, 0.18)));
    const glove = new THREE.Mesh(rb(0.1, 0.1, 0.12, 0.04), gear);
    glove.position.copy(hand);
    glove.castShadow = true;
    armsGroup.add(glove);
  }

  function setWeapon(wi) {
    if (wi === weapon || !BUILDERS[wi]) return;
    weapon = wi;
    for (const c of [...armsGroup.children]) { armsGroup.remove(c); if (!c.userData.gun) c.geometry?.dispose(); }
    if (!guns.has(wi)) {
      const m = BUILDERS[wi](false);
      m.group.userData.gun = true;
      guns.set(wi, m);
    }
    gun = guns.get(wi);
    gun.group.position.copy(handR).sub(gun.grip);
    armsGroup.add(gun.group);
    arm(shoulderR, handR, 1);
    const left = gun.fore ? gun.fore.clone().add(gun.group.position) : shoulderL.clone().add(V(0.03, -0.4, -0.1));
    arm(shoulderL, left, -1);
  }
  setWeapon(0);

  const tag = nameSprite(name, color);
  tag.position.set(0, 2.2, 0);
  root.add(tag);

  let phase = 0;
  let deadT = -1;
  let crouchTarget = 0, crouchK = 0;
  let kick = 0, swing = 0;

  return {
    root,
    setWeapon,
    setAim(pitch) { upper.rotation.x = Math.max(-1.2, Math.min(1.2, pitch)); },
    fire(melee) { if (melee) swing = 1; else kick = 1; },
    muzzleWorld() {
      if (!gun) return root.position.clone().add(V(0, 1.4, 0));
      root.updateMatrixWorld(true);
      return gun.group.localToWorld(gun.muzzle.clone());
    },
    animate(speed, dt) {
      if (deadT >= 0) {
        deadT += dt;
        body.rotation.x = Math.min(Math.PI / 2, deadT * 6);
        body.position.y = Math.max(-0.1, 0.25 - deadT);
        tag.visible = false;
        return;
      }
      crouchK += (crouchTarget - crouchK) * Math.min(1, dt * 14);
      kick = Math.max(0, kick - dt * 10);
      swing = Math.max(0, swing - dt * 3.5);
      const moving = Math.min(1, speed / 6) * (1 - crouchK * 0.6);
      phase += dt * (4 + speed * 1.3);
      const sw = Math.sin(phase) * 0.6 * moving;
      // Accroupi : les cuisses avancent, les genoux se plient, le corps descend.
      const c = CROUCH_ANGLE * crouchK;
      legs[0].hip.rotation.x = sw + c;
      legs[1].hip.rotation.x = -sw + c;
      legs[0].knee.rotation.x = -2 * c - Math.max(0, -Math.sin(phase)) * 0.9 * moving;
      legs[1].knee.rotation.x = -2 * c - Math.max(0, Math.sin(phase)) * 0.9 * moving;
      const drop = (THIGH + SHIN) * (1 - Math.cos(c));
      body.position.y = Math.abs(Math.cos(phase)) * 0.035 * moving - drop;
      body.rotation.x = 0;
      body.rotation.y = Math.sin(phase) * 0.06 * moving; // léger balancement des épaules
      armsGroup.position.z = kick * 0.05;
      armsGroup.rotation.set(-kick * 0.06 - Math.sin(swing * Math.PI) * 0.5, Math.sin(swing * Math.PI) * 0.6, 0);
      tag.position.y = 2.2 - drop;
    },
    setCrouch(on) { crouchTarget = on ? 1 : 0; },
    setDead(dead) {
      if (dead && deadT < 0) deadT = 0;
      if (!dead) { crouchTarget = crouchK = 0; deadT = -1; body.rotation.set(0, 0, 0); body.position.y = 0; tag.visible = true; }
    },
    setProtected(on) {
      for (const m of mats) { m.transparent = on; m.opacity = on ? 0.45 : 1; }
    },
    dispose() {
      root.traverse((o) => { o.geometry?.dispose(); });
      mats.forEach((m) => m.dispose());
      tag.material.map.dispose();
      tag.material.dispose();
    },
  };
}

// Arène : le personnage des adversaires (soldat stylisé : casque, gilet, membres articulés, vraie arme).
// Les pieds sont en y = 0, le personnage regarde vers -z (comme la caméra).
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry } from '../../../vendor/three-addons.js';
import { HITBOX } from './shared.js';
import { BUILDERS } from './guns.js';

export const TEAM_COLORS = [0xff4d5e, 0x4c8bff];

const HIP = 0.9, THIGH = 0.44, SHIN = 0.44;
const CROUCH_ANGLE = Math.acos((HIP - HITBOX.crouchDrop - 0.02) / (THIGH + SHIN));

function nameSprite(name, color) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '600 34px Fredoka, system-ui, sans-serif';
  const w = Math.min(240, g.measureText(name).width + 34);
  g.fillStyle = 'rgba(10,11,24,0.7)';
  g.beginPath(); g.roundRect(128 - w / 2, 8, w, 48, 16); g.fill();
  g.fillStyle = '#' + color.toString(16).padStart(6, '0');
  g.beginPath(); g.arc(128 - w / 2 + 18, 32, 6, 0, 7); g.fill();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(name, 128 + 6, 33);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
  s.scale.set(1.2, 0.3, 1);
  s.renderOrder = 10;
  return s;
}

const UP = new THREE.Vector3(0, 1, 0);
function capsule(mat, r, a, b) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, Math.max(0.001, a.distanceTo(b)), 5, 12), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}

export function createAvatar(color, name) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tout le corps (tombe quand le joueur meurt)
  root.add(body);

  const team = new THREE.MeshStandardMaterial({ color, roughness: 0.62, metalness: 0.05 });
  const teamDark = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.45), roughness: 0.7 });
  const cloth = new THREE.MeshStandardMaterial({ color: 0x3d4250, roughness: 0.92 });
  const pants = new THREE.MeshStandardMaterial({ color: 0x2e333d, roughness: 0.92 });
  const boots = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.8 });
  const gear = new THREE.MeshStandardMaterial({ color: 0x23252c, roughness: 0.75 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xc99a78, roughness: 0.8 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x0e1420, roughness: 0.15, metalness: 0.3, emissive: color, emissiveIntensity: 0.25 });
  const mats = [team, teamDark, cloth, pants, boots, gear, skin, visor];

  const add = (parent, geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const rb = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, r);

  // ---------- jambes (hanche -> genou -> pied) ----------
  const legs = [-0.11, 0.11].map((x) => {
    const hip = new THREE.Group();
    hip.position.set(x, HIP, 0);
    body.add(hip);
    hip.add(capsule(pants, 0.085, new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(0, -THIGH + 0.06, 0)));
    const knee = new THREE.Group();
    knee.position.set(0, -THIGH, 0);
    hip.add(knee);
    add(knee, rb(0.13, 0.12, 0.08, 0.03), gear, 0, 0.0, -0.06); // genouillère
    knee.add(capsule(pants, 0.07, new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -SHIN + 0.1, 0)));
    add(knee, rb(0.13, 0.12, 0.27, 0.04), boots, 0, -SHIN + 0.06, -0.04);
    return { hip, knee };
  });

  // ---------- torse ----------
  add(body, rb(0.4, 0.2, 0.24, 0.07), pants, 0, HIP + 0.05, 0); // bassin
  add(body, rb(0.44, 0.07, 0.27, 0.03), gear, 0, HIP + 0.1, 0); // ceinture
  add(body, rb(0.42, 0.5, 0.24, 0.1), cloth, 0, 1.2, 0); // buste
  add(body, rb(0.46, 0.42, 0.3, 0.07), team, 0, 1.2, 0); // gilet
  for (const x of [-0.13, 0, 0.13]) add(body, rb(0.11, 0.12, 0.06, 0.02), teamDark, x, 1.08, -0.17); // poches
  add(body, rb(0.18, 0.06, 0.03, 0.01), gear, 0, 1.32, -0.16);
  add(body, rb(0.3, 0.34, 0.12, 0.04), gear, 0, 1.18, 0.19); // sac
  add(body, new THREE.CylinderGeometry(0.075, 0.085, 0.1, 14), skin, 0, 1.47, 0); // cou

  // ---------- haut du corps qui suit la visée (tête, bras, arme) ----------
  const upper = new THREE.Group();
  upper.position.set(0, 1.42, 0);
  body.add(upper);
  const hy = HITBOX.headY - 1.42;
  add(upper, new THREE.SphereGeometry(0.13, 24, 18), skin, 0, hy - 0.01, 0); // tête
  const helmet = add(upper, new THREE.SphereGeometry(0.155, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.55), teamDark, 0, hy, 0.005);
  helmet.scale.set(1, 1, 1.08);
  add(upper, rb(0.34, 0.03, 0.34, 0.012), teamDark, 0, hy - 0.005, 0.0).scale.set(0.95, 1, 0.98); // bord du casque
  add(upper, rb(0.22, 0.07, 0.06, 0.025), visor, 0, hy + 0.015, -0.12); // lunettes
  add(upper, rb(0.16, 0.06, 0.05, 0.02), gear, 0, hy - 0.08, -0.1); // masque bas
  // épaules
  for (const x of [-0.24, 0.24]) add(upper, new THREE.SphereGeometry(0.085, 14, 10), team, x, -0.04, 0);

  // Arme + bras (reconstruits quand l'arme change)
  const armsGroup = new THREE.Group();
  upper.add(armsGroup);
  const guns = new Map();
  let gun = null, weapon = -1;
  const shoulderR = new THREE.Vector3(0.24, -0.05, 0), shoulderL = new THREE.Vector3(-0.24, -0.05, 0);
  const handR = new THREE.Vector3(0.1, -0.2, -0.28);

  function arm(shoulder, hand, out) {
    // coude placé vers l'extérieur et vers le bas
    const mid = shoulder.clone().lerp(hand, 0.5).add(new THREE.Vector3(out * 0.09, -0.1, 0.05));
    armsGroup.add(capsule(cloth, 0.058, shoulder, mid));
    armsGroup.add(capsule(cloth, 0.05, mid, hand));
    const glove = new THREE.Mesh(rb(0.08, 0.09, 0.1, 0.035), boots);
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
    const left = gun.fore ? gun.fore.clone().add(gun.group.position) : shoulderL.clone().add(new THREE.Vector3(0.02, -0.38, -0.08));
    arm(shoulderL, left, -1);
  }
  setWeapon(0);

  const tag = nameSprite(name, color);
  tag.position.set(0, 2.15, 0);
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
      if (!gun) return root.position.clone().add(new THREE.Vector3(0, 1.4, 0));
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
      armsGroup.position.z = kick * 0.05;
      armsGroup.rotation.set(-kick * 0.06 - Math.sin(swing * Math.PI) * 0.5, Math.sin(swing * Math.PI) * 0.6, 0);
      tag.position.y = 2.15 - drop;
    },
    setCrouch(on) { crouchTarget = on ? 1 : 0; },
    setDead(dead) {
      if (dead && deadT < 0) deadT = 0;
      if (!dead) { crouchTarget = crouchK = 0; deadT = -1; body.rotation.x = 0; body.position.y = 0; tag.visible = true; }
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

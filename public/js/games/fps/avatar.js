// Arène : le personnage des adversaires.
// Style cubique tout simple : tête cube, corps et membres en pavés, maillot aux couleurs de l'équipe
// (lisible de loin, proche de la taille de la hitbox). Le teint varie selon le pseudo.
// Les pieds sont en y = 0, le personnage regarde vers -z (comme la caméra).
import * as THREE from '../../../vendor/three.min.js';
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
// Pavé de a vers b (section w x d) : les membres sont des blocs.
function beam(mat, w, a, b, d = w) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(0.001, a.distanceTo(b)), d), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const SKINS = [0xf2c9a4, 0xe2a77c, 0xc68a5c, 0x8f5b3a, 0x6b4128];
const hash = (str) => { let h = 7; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };

export function createAvatar(color, name) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tout le corps (tombe quand le joueur meurt)
  root.add(body);

  const h = hash(name);
  const teamCol = new THREE.Color(color);
  const std = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const team = std(teamCol, 0.7);
  const skin = std(SKINS[h % SKINS.length], 0.8);
  const pants = std(0x2b303c, 0.9);
  const gear = std(0x17191e, 0.75);
  const eye = new THREE.MeshBasicMaterial({ color: 0x111318 });
  const mats = [team, skin, pants, gear, eye];

  const box = (parent, w, hh, d, mat, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // ---------- jambes (hanche -> genou -> pied) ----------
  const legs = [-0.12, 0.12].map((x) => {
    const hip = new THREE.Group();
    hip.position.set(x, HIP, 0);
    body.add(hip);
    box(hip, 0.21, THIGH + 0.04, 0.23, pants, 0, -THIGH / 2 + 0.02, 0);
    const knee = new THREE.Group();
    knee.position.set(0, -THIGH, 0);
    hip.add(knee);
    box(knee, 0.2, SHIN - 0.06, 0.22, pants, 0, -(SHIN - 0.06) / 2 + 0.01, 0);
    box(knee, 0.22, 0.1, 0.32, gear, 0, -SHIN + 0.05, -0.04); // chaussure
    return { hip, knee };
  });

  // ---------- torse ----------
  box(body, 0.5, 0.18, 0.28, pants, 0, HIP + 0.05, 0); // bassin
  box(body, 0.56, 0.48, 0.3, team, 0, 1.18, 0); // maillot

  // ---------- haut du corps qui suit la visée (tête, épaules, bras, arme) ----------
  const upper = new THREE.Group();
  upper.position.set(0, 1.42, 0);
  body.add(upper);
  const hy = HITBOX.headY - 1.42;
  box(upper, 0.16, 0.08, 0.16, skin, 0, 0.02, 0); // cou
  box(upper, 0.38, 0.38, 0.38, skin, 0, hy, 0); // tête
  for (const x of [-0.08, 0.08]) box(upper, 0.05, 0.05, 0.01, eye, x, hy + 0.01, -0.192); // yeux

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
    armsGroup.add(beam(team, 0.13, shoulder, mid));
    armsGroup.add(beam(team, 0.12, mid, hand));
    const fist = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), skin);
    fist.position.copy(hand);
    fist.castShadow = true;
    armsGroup.add(fist);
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

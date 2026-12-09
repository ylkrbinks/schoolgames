// Arène : le personnage des adversaires (fait de formes simples).
// Les pieds sont en y = 0, le personnage regarde vers -z (comme la caméra).
import * as THREE from '../../../vendor/three.min.js';
import { HITBOX } from './shared.js';

export const TEAM_COLORS = [0xff4d5e, 0x4c8bff];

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

export function createAvatar(color, name) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tout le corps (tombe quand le joueur meurt)
  root.add(body);

  const team = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.1 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x23252f, roughness: 0.7 });
  const suit = new THREE.MeshStandardMaterial({ color: 0x3a3e4c, roughness: 0.8 });
  const visor = new THREE.MeshStandardMaterial({ color: 0x141826, roughness: 0.2, metalness: 0.1, emissive: color, emissiveIntensity: 0.45 });
  const mats = [team, dark, suit, visor];

  const add = (parent, geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // Jambes (pivot à la hanche)
  const legs = [-0.13, 0.13].map((x) => {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.82, 0);
    body.add(pivot);
    add(pivot, new THREE.BoxGeometry(0.2, 0.62, 0.24), suit, 0, -0.34, 0);
    add(pivot, new THREE.BoxGeometry(0.22, 0.16, 0.32), dark, 0, -0.74, -0.04);
    return pivot;
  });

  // Torse
  add(body, new THREE.BoxGeometry(0.56, 0.62, 0.34), team, 0, 1.12, 0);
  add(body, new THREE.BoxGeometry(0.5, 0.2, 0.36), dark, 0, 0.88, 0);
  add(body, new THREE.BoxGeometry(0.3, 0.26, 0.06), dark, 0, 1.2, -0.19);

  // Haut du corps qui suit la visée (tête + bras + arme)
  const upper = new THREE.Group();
  upper.position.set(0, 1.4, 0);
  body.add(upper);
  add(upper, new THREE.SphereGeometry(HITBOX.headR - 0.02, 20, 14), team, 0, HITBOX.headY - 1.4, 0);
  add(upper, new THREE.BoxGeometry(0.34, 0.12, 0.12), visor, 0, HITBOX.headY - 1.4 + 0.02, -0.2);
  add(upper, new THREE.BoxGeometry(0.14, 0.14, 0.5), suit, -0.22, -0.12, -0.2);
  add(upper, new THREE.BoxGeometry(0.14, 0.14, 0.5), suit, 0.22, -0.12, -0.2);
  const gun = new THREE.Group();
  gun.position.set(0.08, -0.08, -0.5);
  upper.add(gun);
  add(gun, new THREE.BoxGeometry(0.1, 0.14, 0.62), dark, 0, 0, 0);
  add(gun, new THREE.BoxGeometry(0.05, 0.05, 0.3), dark, 0, 0.02, -0.42);
  add(gun, new THREE.BoxGeometry(0.06, 0.18, 0.1), team, 0, -0.14, 0.05);

  const tag = nameSprite(name, color);
  tag.position.set(0, 2.2, 0);
  root.add(tag);

  let phase = 0;
  let deadT = -1;
  let crouchTarget = 0, crouchK = 0;

  return {
    root,
    setAim(pitch) { upper.rotation.x = Math.max(-1.2, Math.min(1.2, pitch)); },
    animate(speed, dt) {
      if (deadT >= 0) {
        deadT += dt;
        body.rotation.x = Math.min(Math.PI / 2, deadT * 6);
        body.position.y = Math.max(-0.1, 0.25 - deadT);
        tag.visible = false;
        return;
      }
      crouchK += (crouchTarget - crouchK) * Math.min(1, dt * 14);
      const moving = Math.min(1, speed / 6) * (1 - crouchK * 0.6);
      phase += dt * (4 + speed * 1.4);
      const swing = Math.sin(phase) * 0.7 * moving;
      // Accroupi : le corps descend, les jambes se plient vers l'avant
      const fold = Math.acos((0.82 - HITBOX.crouchDrop) / 0.82) * crouchK;
      legs[0].rotation.x = swing + fold;
      legs[1].rotation.x = -swing + fold;
      body.position.y = Math.abs(Math.cos(phase)) * 0.05 * moving - HITBOX.crouchDrop * crouchK;
      tag.position.y = 2.2 - HITBOX.crouchDrop * crouchK;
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

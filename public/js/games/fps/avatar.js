// Arène : le personnage des adversaires.
// Style cubique soigné : tête carrée avec visage, coiffure (cheveux, casquette ou bonnet), veste aux couleurs
// de l'équipe, baskets ; arêtes adoucies. Lisible de loin, proche de la taille de la hitbox.
// Apparence choisie dans l'écran Personnage (skins.js) : peau, coiffe, tenue, gants, motif.
// Sans choix : teint et pantalon selon le pseudo, coiffe selon la classe.
// Les pieds sont en y = 0, le personnage regarde vers -z (comme la caméra).
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry } from '../../../vendor/three-addons.js';
import { CLASSES } from './shared.js';
import { BUILDERS } from './guns.js';
import { PART, sanitizeLook } from './skins.js';

export const TEAM_COLORS = [0xff4d5e, 0x4c8bff];
// Chacun pour soi : une couleur par joueur.
export const FFA_COLORS = [0xff4d5e, 0x4c8bff, 0x3ccf6e, 0xffc23d, 0xb46bff, 0xff8a3d, 0x3de0e0, 0xff6bc8];
export const playerColor = (team, color) => (team >= 0 ? TEAM_COLORS[team] : FFA_COLORS[color % FFA_COLORS.length]);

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
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Bloc aux arêtes à peine adoucies : style cubique, mais propre.
const rbox = (w, h, d, r = 0.02) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
// Pavé de a vers b (section w x d).
function beam(mat, w, a, b, d = w) {
  const m = new THREE.Mesh(rbox(w, Math.max(0.03, a.distanceTo(b)), d, 0.025), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}
const SKINS = [0xf6d0b0, 0xebb58e, 0xd49a6c, 0xa86f48, 0x7a4a2c];
const PANTS = [0x2c3444, 0x3e4b5e, 0x4a4036, 0x24272e];
const hash = (str) => { let h = 2166136261; for (const c of String(str)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };

// Dimensions (m) : jambes 0,25 x 0,65 x 0,25 · torse 0,60 x 0,70 x 0,35 · tête 0,50 · bras 0,18 x 0,60 x 0,18.
const LEG = 0.65, TORSO = 0.7, HEAD = 0.5;
const GUN_SCALE = 1.9;
const CROUCH_HIP = 0.3, CROUCH_TORSO = 0.7; // accroupi : hanches à 30 cm, torse tassé (même place que les zones de tir)

export function createAvatar(color, name, lookIn) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tout le corps (caché quand il vole en morceaux)
  root.add(body);

  const h = hash(name);
  const pick = (arr, k) => arr[(h >>> k) % arr.length];
  const teamCol = new THREE.Color(color);
  const std = (c, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const team = std(teamCol, 0.65);
  const teamDark = std(teamCol.clone().multiplyScalar(0.55), 0.75);
  const skin = std(pick(SKINS, 0), 0.75);
  const pants = std(pick(PANTS, 8), 0.9);
  const shoes = std(0x17191e, 0.7);
  const stripe = std(0xf2f3f6, 0.6);
  const glove = std(0x1d2027, 0.7);
  const white = std(0xf2f3f6, 0.6);
  const dark = std(0x17191e, 0.7);
  const olive = std(0x4f5a3a, 0.8);
  const tan = std(0xb39468, 0.85);
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc23d, roughness: 0.3, metalness: 0.35, emissive: 0x6a4300, emissiveIntensity: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x19cfff, roughness: 0.15, metalness: 0.3, emissive: 0x0a4a66, emissiveIntensity: 0.5 });
  const face = new THREE.MeshBasicMaterial({ color: 0x15171c });
  const mats = [team, teamDark, skin, pants, shoes, stripe, glove, white, dark, olive, tan, gold, glass, face];
  let look = sanitizeLook(lookIn);

  const box = (parent, w, hh, d, mat, x, y, z, r = 0.02) => {
    const m = new THREE.Mesh(r ? rbox(w, hh, d, r) : new THREE.BoxGeometry(w, hh, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // ---------- jambes : deux blocs qui pendulent depuis la hanche ----------
  const legs = [-0.15, 0.15].map((x) => {
    const hip = new THREE.Group();
    hip.position.set(x, LEG, 0);
    body.add(hip);
    box(hip, 0.25, LEG - 0.1, 0.25, pants, 0, -(LEG - 0.1) / 2, 0, 0.025);
    box(hip, 0.02, LEG - 0.16, 0.05, stripe, Math.sign(x) * 0.126, -(LEG - 0.1) / 2, 0, 0.008).userData.stripe = true; // bande de survêt
    box(hip, 0.26, 0.1, 0.32, shoes, 0, -LEG + 0.05, -0.035, 0.025); // chaussure
    box(hip, 0.265, 0.025, 0.325, white, 0, -LEG + 0.0125, -0.035, 0.01); // semelle
    return hip;
  });

  // ---------- torse : veste aux couleurs de l'équipe ----------
  const torso = new THREE.Group();
  torso.position.y = LEG;
  body.add(torso);
  box(torso, 0.6, TORSO, 0.35, team, 0, TORSO / 2, 0, 0.04);
  box(torso, 0.61, 0.08, 0.36, dark, 0, 0.06, 0, 0.015); // ceinture
  box(torso, 0.08, 0.06, 0.02, white, 0, 0.06, -0.181, 0.008); // boucle
  box(torso, 0.62, 0.1, 0.36, teamDark, 0, TORSO - 0.05, 0, 0.02); // col
  // motif sur le devant de la veste (reconstruit par setLook)
  const motif = new THREE.Group();
  torso.add(motif);
  box(torso, 0.4, 0.42, 0.12, teamDark, 0, TORSO / 2 + 0.04, 0.23, 0.04); // sac à dos

  // ---------- haut : tête + bras + arme, qui suivent la visée ----------
  const upper = new THREE.Group();
  upper.position.y = LEG + TORSO;
  body.add(upper);
  const head = new THREE.Group();
  upper.add(head);
  box(head, HEAD, HEAD, HEAD, skin, 0, HEAD / 2 + 0.01, 0, 0.04);
  // Visage plat et minimaliste (vers -z) : deux yeux, une bouche.
  const fz = -HEAD / 2 - 0.002;
  for (const x of [-0.1, 0.1]) box(head, 0.07, 0.1, 0.01, face, x, 0.29, fz, 0);
  box(head, 0.14, 0.03, 0.01, face, 0, 0.15, fz, 0);
  // Accessoire selon la classe (posé sur la tête)
  const acc = new THREE.Group();
  head.add(acc);
  let cls = 0, hatShown = '';
  function setClass(c) {
    cls = c;
    buildHat();
  }
  function buildHat() {
    const chosen = PART.coiffe.items[look.coiffe]?.hat ?? 'auto';
    const hat = chosen !== 'auto' ? chosen : cls === 2 ? 'bush' : cls === 1 ? 'bandana' : 'helmet';
    if (hat === hatShown) return;
    hatShown = hat;
    for (const m of [...acc.children]) { acc.remove(m); m.geometry.dispose(); }
    const top = HEAD + 0.01;
    if (hat === 'none') return;
    if (hat === 'cap') {
      // Casquette aux couleurs de la veste, visière vers l'avant
      box(acc, 0.54, 0.14, 0.54, team, 0, top + 0.02, 0, 0.05);
      box(acc, 0.5, 0.03, 0.26, teamDark, 0, top - 0.04, -0.36, 0.012);
      box(acc, 0.06, 0.03, 0.06, white, 0, top + 0.1, 0, 0.01);
    } else if (hat === 'beanie') {
      // Bonnet à revers + pompon
      box(acc, 0.54, 0.2, 0.54, team, 0, top + 0.03, 0, 0.06);
      box(acc, 0.56, 0.08, 0.56, teamDark, 0, top - 0.08, 0, 0.02);
      box(acc, 0.14, 0.12, 0.14, white, 0, top + 0.18, 0, 0.05);
    } else if (hat === 'mask') {
      // Masque de ninja : bandeau sur le front + bas du visage couvert, les yeux restent visibles
      box(acc, 0.53, 0.1, 0.53, dark, 0, top - 0.09, 0, 0.012);
      box(acc, 0.53, 0.2, 0.53, dark, 0, top - 0.4, 0, 0.012);
      box(acc, 0.08, 0.2, 0.04, dark, 0.05, top - 0.17, 0.28, 0.01).rotation.z = 0.35;
    } else if (hat === 'pilot') {
      // Casque de pilote : coque blanche, visière bleue
      box(acc, 0.58, 0.2, 0.58, white, 0, top + 0.02, 0, 0.07);
      box(acc, 0.6, 0.1, 0.6, white, 0, top - 0.12, 0.02, 0.03);
      box(acc, 0.48, 0.13, 0.03, glass, 0, top - 0.17, -0.3, 0.012);
      box(acc, 0.06, 0.06, 0.5, team, 0, top + 0.13, 0, 0.012);
    } else if (hat === 'crown') {
      // Couronne dorée
      box(acc, 0.53, 0.1, 0.53, gold, 0, top + 0.03, 0, 0.012);
      for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2], [0, -0.2], [0, 0.2], [-0.2, 0], [0.2, 0]]) box(acc, 0.08, 0.12, 0.08, gold, x, top + 0.13, z, 0.01);
      box(acc, 0.07, 0.07, 0.02, glass, 0, top + 0.03, -0.272, 0.008);
    } else if (hat === 'bush') {
      // Sniper : chapeau de brousse à large bord
      box(acc, 0.76, 0.04, 0.76, tan, 0, top - 0.02, 0, 0.015);
      box(acc, 0.5, 0.16, 0.5, tan, 0, top + 0.06, 0, 0.03);
      box(acc, 0.52, 0.05, 0.52, olive, 0, top + 0.01, 0, 0.012);
    } else if (hat === 'bandana') {
      // Bandana : bandeau aux couleurs de l'équipe, nœud derrière
      box(acc, 0.52, 0.08, 0.52, team, 0, top - 0.11, 0, 0.012);
      box(acc, 0.1, 0.18, 0.04, team, 0.06, top - 0.2, 0.28, 0.01).rotation.z = 0.3;
      box(acc, 0.1, 0.16, 0.04, team, -0.06, top - 0.21, 0.28, 0.01).rotation.z = -0.4;
    } else {
      // Fusil d'assaut : casque
      box(acc, 0.56, 0.16, 0.56, olive, 0, top + 0.04, 0, 0.05);
      box(acc, 0.6, 0.05, 0.6, olive, 0, top - 0.03, 0.01, 0.015);
      box(acc, 0.16, 0.08, 0.03, dark, 0, top + 0.02, -0.29, 0.01); // support de lunettes
    }
  }
  buildHat();

  // Arme + bras (reconstruits quand l'arme change)
  const armsGroup = new THREE.Group();
  upper.add(armsGroup);
  const guns = new Map();
  let gun = null, weapon = -1;
  const shoulderR = V(0.39, -0.1, 0), shoulderL = V(-0.39, -0.1, 0);
  const handR = V(0.1, -0.28, -0.38);

  function arm(shoulder, hand, left = false) {
    const parts = [
      beam(team, 0.18, shoulder, hand.clone().lerp(shoulder, 0.32)),
      beam(teamDark, 0.185, hand.clone().lerp(shoulder, 0.32), hand.clone().lerp(shoulder, 0.18)),
      beam(glove, 0.15, hand.clone().lerp(shoulder, 0.18), hand.clone().lerp(shoulder, -0.08)),
    ];
    for (const m of parts) { m.userData.left = left; m.visible = !(left && waving); armsGroup.add(m); }
  }
  // Salut (écran Personnage) : le bras gauche lâche l'arme et fait coucou.
  let waving = false;
  const waveArm = new THREE.Group();
  waveArm.position.copy(shoulderL);
  waveArm.visible = false;
  upper.add(waveArm);
  {
    const elbow = V(-0.12, 0.3, -0.02), hand = V(-0.06, 0.6, -0.06);
    waveArm.add(beam(team, 0.18, V(0, 0, 0), elbow));
    waveArm.add(beam(teamDark, 0.185, elbow, elbow.clone().lerp(hand, 0.35)));
    waveArm.add(beam(glove, 0.15, elbow.clone().lerp(hand, 0.35), hand));
  }

  function setWeapon(wi) {
    if (wi === weapon || !BUILDERS[wi]) return;
    weapon = wi;
    const ci = CLASSES.findIndex((c) => c.primary === wi);
    if (ci >= 0) setClass(ci);
    for (const c of [...armsGroup.children]) { armsGroup.remove(c); if (!c.userData.gun) c.geometry?.dispose(); }
    if (!guns.has(wi)) {
      const m = BUILDERS[wi](false);
      m.group.userData.gun = true;
      guns.set(wi, m);
    }
    gun = guns.get(wi);
    // Arme grossie en vue extérieure (lisible de loin), poignée dans la main droite.
    gun.group.scale.setScalar(GUN_SCALE);
    gun.group.position.copy(handR).addScaledVector(gun.grip, -GUN_SCALE);
    armsGroup.add(gun.group);
    arm(shoulderR, handR);
    // Main gauche : sous le garde-main, sur la crosse du pistolet, ou le long du corps (couteau).
    const left = gun.fore ? gun.fore.clone().multiplyScalar(GUN_SCALE).add(gun.group.position) : wi === 3 ? handR.clone().add(V(-0.08, -0.03, 0.03)) : V(-0.42, -0.62, -0.05);
    arm(shoulderL, left, true);
  }
  setWeapon(0);

  // ---------- apparence ----------
  function buildMotif() {
    for (const m of [...motif.children]) { motif.remove(m); m.geometry.dispose(); }
    const kind = PART.motif.items[look.motif]?.motif ?? 'badge';
    const z = -0.177; // devant de la veste
    if (kind === 'badge') {
      box(motif, 0.14, 0.14, 0.02, white, -0.15, TORSO - 0.22, z, 0.01);
      box(motif, 0.08, 0.08, 0.022, teamDark, -0.15, TORSO - 0.22, z - 0.001, 0.008);
    } else if (kind === 'stripes') {
      for (const x of [-0.09, 0.09]) box(motif, 0.06, TORSO - 0.2, 0.02, white, x, TORSO / 2 + 0.02, z, 0.008);
    } else if (kind === 'sash') {
      // Cartouchière en diagonale, avec des cartouches dorées
      const s = box(motif, 0.1, 0.86, 0.03, dark, 0, TORSO / 2 + 0.03, z, 0.01);
      s.rotation.z = 0.72;
      for (let i = -2; i <= 2; i++) {
        const b = box(motif, 0.075, 0.045, 0.03, gold, -i * 0.11 * Math.sin(0.72), TORSO / 2 + 0.03 + i * 0.11 * Math.cos(0.72), z - 0.012, 0.008);
        b.rotation.z = 0.72;
      }
    } else if (kind === 'chevron') {
      for (let i = 0; i < 3; i++) {
        const y = TORSO - 0.2 - i * 0.1;
        box(motif, 0.2, 0.045, 0.02, white, -0.075, y, z, 0.008).rotation.z = -0.5;
        box(motif, 0.2, 0.045, 0.02, white, 0.075, y, z, 0.008).rotation.z = 0.5;
      }
    } else if (kind === 'camo') {
      // Taches sombres et claires, devant et sur les côtés
      const spots = [[-0.18, 0.5, 0.16, 0.1], [0.12, 0.58, 0.2, 0.08], [0.02, 0.32, 0.14, 0.12], [-0.12, 0.18, 0.18, 0.08], [0.2, 0.22, 0.12, 0.12], [-0.02, 0.44, 0.1, 0.06]];
      spots.forEach(([x, y, w, hh], i) => box(motif, w, hh, 0.02, i % 2 ? olive : dark, x, y, z, 0.008));
      for (const sx of [-1, 1]) {
        box(motif, 0.02, 0.12, 0.14, dark, sx * 0.302, 0.45, -0.05, 0.008);
        box(motif, 0.02, 0.1, 0.12, olive, sx * 0.302, 0.22, 0.07, 0.008);
      }
    } else if (kind === 'bolt') {
      // Éclair doré en trois traits
      box(motif, 0.08, 0.24, 0.02, gold, 0.05, 0.52, z, 0.008).rotation.z = -0.45;
      box(motif, 0.16, 0.05, 0.02, gold, 0.0, 0.4, z, 0.008);
      box(motif, 0.08, 0.24, 0.02, gold, -0.05, 0.28, z, 0.008).rotation.z = -0.45;
    }
  }
  function applyLook() {
    const peau = PART.peau.items[look.peau];
    skin.color.setHex(peau ? peau.color : pick(SKINS, 0));
    // Pas de reflets d'environnement : on garde un métal léger (sinon il paraît sombre et verdâtre)
    skin.metalness = (peau?.metal ?? 0) * 0.4;
    skin.roughness = peau?.metal ? 0.3 : 0.75;
    const t = PART.tenue.items[look.tenue];
    pants.color.setHex(t ? t.pants : pick(PANTS, 8));
    shoes.color.setHex(t ? t.shoes : 0x17191e);
    stripe.color.setHex(t?.stripe ?? 0xf2f3f6);
    stripe.emissive.setHex(t?.glow ? t.stripe : 0x000000);
    stripe.emissiveIntensity = t?.glow ? 0.8 : 0;
    legs.forEach((hip) => hip.traverse((o) => { if (o.userData.stripe) o.visible = !!t?.stripe; }));
    const g = PART.gants.items[look.gants];
    const gc = g?.glove;
    glove.color.copy(gc === 'team' ? teamDark.color : gc == null ? skin.color : new THREE.Color(gc));
    glove.metalness = gc == null ? skin.metalness : (g.metal ?? 0) * 0.4;
    glove.roughness = gc == null ? skin.roughness : g.metal ? 0.3 : 0.7;
    buildHat();
    buildMotif();
  }
  applyLook();

  const tag = nameSprite(name, color);
  tag.position.set(0, 2.15, 0);
  root.add(tag);

  // ---------- élimination : le personnage éclate en cubes ----------
  const bits = [];
  const bitGeo = new THREE.BoxGeometry(1, 1, 1);
  function burst() {
    body.updateMatrixWorld(true);
    const parts = [];
    body.traverse((o) => { if (o.isMesh && !o.parent.userData.gun && !o.userData.gun && o.material !== face) parts.push(o); });
    const p = new THREE.Vector3();
    for (let i = 0; i < 26; i++) {
      const src = parts[(i * 7) % parts.length];
      src.getWorldPosition(p);
      root.worldToLocal(p);
      const m = new THREE.Mesh(bitGeo, src.material);
      const s = 0.08 + Math.random() * 0.1;
      m.scale.setScalar(s);
      m.position.copy(p).add(V((Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.2));
      m.castShadow = true;
      root.add(m);
      bits.push({ m, s, v: V((Math.random() - 0.5) * 5, 2 + Math.random() * 4, (Math.random() - 0.5) * 5), r: V(Math.random() * 9, Math.random() * 9, Math.random() * 9) });
    }
  }
  function clearBits() { for (const b of bits) root.remove(b.m); bits.length = 0; }

  let phase = 0, deadT = -1;
  let crouchTarget = 0, crouchK = 0, air = 0, lastY = null;
  let kick = 0, swing = 0;

  return {
    root,
    setWeapon,
    setClass,
    setAim(pitch) {
      const p = Math.max(-1.2, Math.min(1.2, pitch));
      armsGroup.rotation.x = p;
      head.rotation.x = p * 0.6;
    },
    fire(melee) { if (melee) swing = 1; else kick = 1; },
    muzzleWorld() {
      if (!gun) return root.position.clone().add(V(0, 1.4, 0));
      root.updateMatrixWorld(true);
      return gun.group.localToWorld(gun.muzzle.clone());
    },
    animate(speed, dt) {
      if (deadT >= 0) {
        deadT += dt;
        // Les cubes volent, rebondissent au sol, puis rétrécissent.
        for (const b of bits) {
          b.v.y -= 18 * dt;
          b.m.position.addScaledVector(b.v, dt);
          if (b.m.position.y < b.s / 2) { b.m.position.y = b.s / 2; b.v.y *= -0.3; b.v.x *= 0.7; b.v.z *= 0.7; b.r.multiplyScalar(0.7); }
          b.m.rotation.x += b.r.x * dt; b.m.rotation.y += b.r.y * dt; b.m.rotation.z += b.r.z * dt;
          b.m.scale.setScalar(b.s * Math.max(0.001, Math.min(1, (1.6 - deadT) / 0.6)));
        }
        if (deadT > 1.6 && bits.length) clearBits();
        return;
      }
      const y = root.position.y;
      const vy = lastY == null || dt <= 0 ? 0 : (y - lastY) / dt;
      lastY = y;
      air += ((Math.abs(vy) > 1.2 ? 1 : 0) - air) * Math.min(1, dt * 10);
      crouchK += (crouchTarget - crouchK) * Math.min(1, dt * 14);
      kick = Math.max(0, kick - dt * 10);
      swing = Math.max(0, swing - dt * 3.5);
      const slide = crouchTarget && speed > 6 ? 1 : 0;
      const moving = Math.min(1, speed / 6) * (1 - crouchK * 0.6) * (1 - air);
      phase += dt * (4 + Math.min(speed, 10) * 1.2);
      const sw = Math.sin(phase) * 0.65 * moving;
      // Accroupi : les jambes partent vers l'avant, hanches à 30 cm, torse tassé.
      const hipY = LEG + (CROUCH_HIP - LEG) * crouchK;
      const fold = Math.acos(Math.min(1, hipY / LEG));
      legs[0].position.y = legs[1].position.y = hipY;
      legs[0].rotation.x = sw + fold + air * 0.5 + slide * 0.5;
      legs[1].rotation.x = -sw + fold - air * 0.35 + slide * 0.3;
      const ts = 1 + (CROUCH_TORSO - 1) * crouchK;
      torso.position.y = hipY;
      torso.scale.y = ts;
      torso.rotation.x = -slide * 0.25;
      upper.position.y = hipY + TORSO * ts;
      const bob = Math.abs(Math.cos(phase)) * 0.03 * moving;
      body.position.y = bob;
      body.rotation.y = Math.sin(phase) * 0.05 * moving;
      armsGroup.position.z = kick * 0.05;
      armsGroup.rotation.y = Math.sin(swing * Math.PI) * 0.6;
      armsGroup.rotation.z = -Math.sin(swing * Math.PI) * 0.3;
      tag.position.y = 2.15 - (LEG - hipY) - TORSO * (1 - ts);
    },
    setCrouch(on) { crouchTarget = on ? 1 : 0; },
    setLook(l) { look = sanitizeLook(l); applyLook(); },
    // Couleur de la veste (aperçu de l'écran Personnage).
    setColor(c) { team.color.setHex(c); teamDark.color.setHex(c).multiplyScalar(0.55); applyLook(); },
    // Salut de la main gauche (écran Personnage) : angle du poignet en radians.
    setWave(on, a = 0) {
      waving = on;
      waveArm.visible = on;
      waveArm.rotation.z = a;
      for (const m of armsGroup.children) if (m.userData.left) m.visible = !on;
    },
    setDead(dead) {
      if (dead && deadT < 0) { deadT = 0; burst(); body.visible = false; tag.visible = false; }
      if (!dead && deadT >= 0) { clearBits(); crouchTarget = crouchK = 0; deadT = -1; lastY = null; body.visible = true; tag.visible = true; }
    },
    setProtected(on) {
      for (const m of mats) { m.transparent = on; m.opacity = on ? 0.45 : 1; }
    },
    dispose() {
      clearBits();
      bitGeo.dispose();
      root.traverse((o) => { o.geometry?.dispose(); });
      mats.forEach((m) => m.dispose());
      tag.material.map.dispose();
      tag.material.dispose();
    },
  };
}

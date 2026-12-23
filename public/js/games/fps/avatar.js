// Arène : le personnage des adversaires.
// Silhouette simple et ronde : tête en boule, torse évasé, bras et jambes en capsules avec coudes et genoux,
// mains en moufle. Lisible de loin, de la taille des zones de tir du serveur (HITBOX, shared.js).
// Apparence choisie dans l'écran Personnage (skins.js) : peau, cheveux, yeux, coiffe, tenue, gants, motif.
// Sans choix : teint, cheveux et pantalon selon le pseudo, coiffe selon la classe.
// Le même personnage conduit les karts de Turbo (cheveux, coiffes, motifs : attire.js).
// Les pieds sont en y = 0, le personnage regarde vers -z (comme la caméra).
import * as THREE from '../../../vendor/three.min.js';
import { mergeGeometries } from '../../../vendor/three-addons.js';
import { CLASSES } from './shared.js';
import { BUILDERS } from './guns.js';
import { sanitizeLook, lookStyle } from './skins.js';
import { buildHead, buildHair, buildHat as buildHatParts, buildMotif as buildMotifParts, torsoGeometry } from './attire.js';

export const TEAM_COLORS = [0xff4d5e, 0x4c8bff];
// Chacun pour soi : une couleur par joueur.
export const FFA_COLORS = [0xff4d5e, 0x4c8bff, 0x3ccf6e, 0xffc23d, 0xb46bff, 0xff8a3d, 0x3de0e0, 0xff6bc8];
export const playerColor = (team, color) => (team >= 0 ? TEAM_COLORS[team] : FFA_COLORS[color % FFA_COLORS.length]);

const ALLY_BLUE = '#7fd4ff';
// Adversaire : étiquette sombre. Allié (ally) : pseudo bleu clair et flèche, visibles à travers les murs.
function nameSprite(name, color, ally = false) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.font = '700 32px Archivo, system-ui, sans-serif';
  const label = name.toUpperCase();
  const w = Math.min(240, g.measureText(label).width + 34);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if (ally) {
    g.font = '700 26px Archivo, system-ui, sans-serif';
    g.lineWidth = 6; g.lineJoin = 'round'; g.strokeStyle = 'rgba(8,10,18,0.85)';
    g.fillStyle = ALLY_BLUE;
    g.strokeText(label, 128, 18, 240); g.fillText(label, 128, 18, 240);
    g.beginPath(); g.moveTo(114, 40); g.lineTo(142, 40); g.lineTo(128, 58); g.closePath(); g.stroke(); g.fill();
  } else {
    g.fillStyle = 'rgba(8,10,18,0.72)';
    g.beginPath(); g.roundRect(128 - w / 2, 10, w, 44, 6); g.fill();
    g.fillStyle = '#' + color.toString(16).padStart(6, '0');
    g.fillRect(128 - w / 2, 50, w, 4);
    g.fillStyle = '#fff';
    g.fillText(label, 128, 32);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: !ally, sizeAttenuation: !ally, depthWrite: false, transparent: true }));
  if (ally) { s.scale.set(0.18, 0.045, 1); s.center.set(0.5, 0.2); } // même taille à l'écran, de près comme de loin
  else s.scale.set(1.2, 0.3, 1);
  s.renderOrder = 10;
  return s;
}

// Contour des adversaires : une coque retournée, gonflée d'une épaisseur constante à l'écran (px, pour une image de
// 720 lignes). Une ligne sombre puis une claire : l'une des deux tranche toujours sur le décor.
const hullMat = (color, px, behind) => {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, fog: false });
  m.onBeforeCompile = (s) => {
    s.uniforms.hull = { value: new THREE.Vector2((2 * px) / 720, behind) };
    s.vertexShader = 'uniform vec2 hull;\n' + s.vertexShader
      .replace('#include <begin_vertex>', 'float hd = max(3.0, -(modelViewMatrix * vec4(position, 1.0)).z);\nvec3 transformed = position + normal * hull.x * hd / projectionMatrix[1][1];')
      // la ligne claire passe derrière le corps : elle n'entoure que la silhouette, pas chaque membre
      .replace('#include <project_vertex>', '#include <project_vertex>\nvec4 hb = projectionMatrix * (mvPosition - vec4(0.0, 0.0, hull.y, 0.0));\ngl_Position.z = hb.z / hb.w * gl_Position.w;');
  };
  return m;
};
// Coque d'un membre : ses pièces (normales lisses) réunies en un seul dessin.
function hullGeometry(bone, meshes) {
  bone.updateWorldMatrix(true, true);
  const inv = bone.matrixWorld.clone().invert();
  return mergeGeometries(meshes.map((m) => {
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.deleteAttribute('uv');
    return g.applyMatrix4(inv.clone().multiply(m.matrixWorld));
  }));
}

const UP = new THREE.Vector3(0, 1, 0);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// Capsule de a vers b, de rayon r.
function limb(mat, r, a, b) {
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, a.distanceTo(b), 5, 14), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  m.castShadow = true;
  return m;
}
// Coude d'un bras plié : a (épaule) et b (main) sont à moins de 2 x L, le coude part vers le bas et l'extérieur.
function elbowOf(a, b, L, side) {
  const d = b.clone().sub(a), len = Math.min(d.length(), L * 1.98), n = d.normalize();
  const out = V(side * 0.6, -1, 0.15);
  out.addScaledVector(n, -out.dot(n)).normalize();
  return a.clone().addScaledVector(n, len / 2).addScaledVector(out, Math.sqrt(L * L - (len * len) / 4));
}

// Hauteurs (m) : jambes 0,65 (genou au milieu) · torse 0,70 · tête 0,52.
const LEG = 0.65, KNEE = LEG / 2, TORSO = 0.7, ARM = 0.3;
const GUN_SCALE = 1.9;
const CROUCH_HIP = 0.3, CROUCH_TORSO = 0.7; // accroupi : hanches à 30 cm, torse tassé (même place que les zones de tir)

export function createAvatar(color, name, lookIn) {
  const root = new THREE.Group();
  const body = new THREE.Group(); // tout le corps (caché quand il vole en morceaux)
  root.add(body);

  const teamCol = new THREE.Color(color);
  const std = (c, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const team = std(teamCol, 0.65);
  const teamDark = std(teamCol.clone().multiplyScalar(0.55), 0.75);
  const skin = std(0xf6d0b0, 0.75);
  const pants = std(0x3e4b5e, 0.9);
  const hairMat = std(0x4a2f1f, 0.85);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x15171c });
  const shoes = std(0x17191e, 0.7);
  const stripe = std(0xf2f3f6, 0.6);
  const glove = std(0x1d2027, 0.7);
  const white = std(0xf2f3f6, 0.6);
  const dark = std(0x17191e, 0.7);
  const olive = std(0x4f5a3a, 0.8);
  const tan = std(0xb39468, 0.85);
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc23d, roughness: 0.3, metalness: 0.35, emissive: 0x6a4300, emissiveIntensity: 0.35 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x19cfff, roughness: 0.15, metalness: 0.3, emissive: 0x0a4a66, emissiveIntensity: 0.5 });
  const mats = [team, teamDark, skin, pants, shoes, stripe, glove, white, dark, olive, tan, gold, glass, hairMat, eyeMat];
  const attireMats = { team, teamDark, white, dark, olive, tan, gold, glass, hair: hairMat };
  let look = sanitizeLook(lookIn);
  let foe = false; // adversaire de l'Arène : contour (voir setFoe)
  const hulls = new Map(); // membre -> [coque sombre, coque claire]
  let hullMats = null;

  const put = (parent, geo, mat, x, y, z) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };

  // ---------- jambes : cuisse depuis la hanche, tibia et chaussure depuis le genou ----------
  const legs = [-0.12, 0.12].map((x) => {
    const hip = new THREE.Group();
    hip.position.set(x, LEG, 0);
    body.add(hip);
    hip.add(limb(pants, 0.105, V(0, -0.02, 0), V(0, -KNEE, 0)));
    const knee = new THREE.Group();
    knee.position.y = -KNEE;
    hip.add(knee);
    knee.add(limb(pants, 0.09, V(0, 0, 0), V(0, -KNEE + 0.12, 0)));
    put(knee, new THREE.CapsuleGeometry(0.012, 0.16, 3, 8), stripe, Math.sign(x) * 0.088, -0.09, 0).userData.stripe = true; // bande de survêt
    const foot = new THREE.Group(); // la semelle reste à plat quand il s'accroupit
    foot.position.y = -KNEE + 0.07;
    knee.add(foot);
    put(foot, new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.1, 0.13, 0.17), shoes, 0, -0.045, -0.045); // chaussure
    put(foot, new THREE.CylinderGeometry(0.104, 0.1, 0.03, 18).scale(1, 1, 1.68), white, 0, -0.055, -0.045); // semelle
    knee.userData.bone = foot.userData.bone = true; // contour à part : ces pièces plient
    Object.assign(hip.userData, { knee, foot });
    return hip;
  });

  // ---------- torse : veste aux couleurs de l'équipe ----------
  const torso = new THREE.Group();
  torso.position.y = LEG;
  body.add(torso);
  put(torso, torsoGeometry(), team, 0, 0, 0);
  put(torso, torsoGeometry(0, 0.17, 0.008), dark, 0, 0, 0); // ceinture
  put(torso, torsoGeometry(0.88, 1, 0.012), teamDark, 0, 0, 0); // col
  // motif sur le devant de la veste (reconstruit par setLook)
  const motif = new THREE.Group();
  torso.add(motif);

  // ---------- haut : tête + bras + arme, qui suivent la visée ----------
  const upper = new THREE.Group();
  upper.position.y = LEG + TORSO;
  body.add(upper);
  const head = new THREE.Group();
  upper.add(head);
  buildHead(head, skin, eyeMat, put);
  // Accessoire selon la classe (posé sur la tête)
  const acc = new THREE.Group();
  head.add(acc);
  let cls = 0, hatShown = '';
  function setClass(c) {
    cls = c;
    buildHat();
  }
  // Cheveux (selon la coiffe : sous un chapeau, seuls la nuque et les tempes dépassent)
  const hairG = new THREE.Group();
  head.add(hairG);
  function buildHat() {
    const chosen = lookStyle(look, name).hat;
    const hat = chosen !== 'auto' ? chosen : cls === 2 ? 'bush' : cls === 1 ? 'bandana' : 'helmet';
    if (hat === hatShown) return;
    hatShown = hat;
    for (const g of [acc, hairG]) for (const m of [...g.children]) { g.remove(m); m.geometry.dispose(); }
    buildHair(hairG, hat, attireMats, put);
    buildHatParts(acc, hat, attireMats, put);
    outline(head);
  }
  buildHat();

  // ---------- contour (adversaires de l'Arène seulement, voir setFoe) ----------
  function outline(bone) {
    if (!foe) return;
    hullMats ??= [hullMat(0x0b0d14, 1.5, 0), hullMat(0xffffff, 2.6, 0.4)];
    for (const h of hulls.get(bone) ?? []) { bone.remove(h); h.geometry.dispose(); }
    const parts = [];
    const walk = (o) => { if (o.userData.gun || o.userData.hull || o.userData.bone || !o.visible) return; if (o.isMesh && o.material !== eyeMat && o.parent !== motif) parts.push(o); o.children.forEach(walk); };
    bone.children.forEach(walk);
    const geo = hullGeometry(bone, parts);
    hulls.set(bone, hullMats.map((m) => {
      const h = new THREE.Mesh(geo, m);
      h.userData.hull = true;
      bone.add(h);
      return h;
    }));
  }

  // Arme + bras (reconstruits quand l'arme change)
  const armsGroup = new THREE.Group();
  upper.add(armsGroup);
  const guns = new Map();
  let gun = null, weapon = -1;
  const shoulderR = V(0.27, -0.13, 0), shoulderL = V(-0.27, -0.13, 0);
  const handR = V(0.1, -0.28, -0.38);

  function arm(shoulder, hand, left = false) {
    const elbow = elbowOf(shoulder, hand, ARM, left ? -1 : 1), wrist = elbow.clone().lerp(hand, 0.72);
    const parts = [limb(team, 0.082, shoulder, elbow), limb(team, 0.072, elbow, wrist), limb(teamDark, 0.077, wrist, elbow.clone().lerp(hand, 0.78)), limb(glove, 0.078, elbow.clone().lerp(hand, 0.97), hand)];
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
    waveArm.add(limb(team, 0.082, V(0, 0, 0), elbow), limb(team, 0.072, elbow, elbow.clone().lerp(hand, 0.7)), limb(glove, 0.08, elbow.clone().lerp(hand, 0.97), hand));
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
    const left = gun.fore ? gun.fore.clone().multiplyScalar(GUN_SCALE).add(gun.group.position) : wi === 3 ? handR.clone().add(V(-0.08, -0.03, 0.03)) : V(-0.36, -0.66, -0.06);
    arm(shoulderL, left, true);
    outline(armsGroup);
  }
  setWeapon(0);

  // ---------- apparence ----------
  function buildMotif() {
    for (const m of [...motif.children]) { motif.remove(m); m.geometry.dispose(); }
    buildMotifParts(motif, lookStyle(look, name).motif, attireMats, put);
  }
  function applyLook() {
    const st = lookStyle(look, name);
    skin.color.setHex(st.skin);
    // Pas de reflets d'environnement : on garde un métal léger (sinon il paraît sombre et verdâtre)
    skin.metalness = st.skinMetal * 0.4;
    skin.roughness = st.skinMetal ? 0.3 : 0.75;
    hairMat.color.setHex(st.hair);
    eyeMat.color.setHex(st.eyes);
    pants.color.setHex(st.pants);
    shoes.color.setHex(st.shoes);
    stripe.color.setHex(st.stripe ?? 0xf2f3f6);
    stripe.emissive.setHex(st.stripeGlow ? st.stripe : 0x000000);
    stripe.emissiveIntensity = st.stripeGlow ? 0.8 : 0;
    legs.forEach((hip) => hip.traverse((o) => { if (o.userData.stripe) o.visible = st.stripe != null; }));
    const gc = st.glove;
    glove.color.copy(gc === 'team' ? teamDark.color : gc === 'skin' ? skin.color : new THREE.Color(gc));
    glove.metalness = gc === 'skin' ? skin.metalness : st.gloveMetal * 0.4;
    glove.roughness = gc === 'skin' ? skin.roughness : st.gloveMetal ? 0.3 : 0.7;
    hatShown = ''; // la coiffe peut changer : on la reconstruit
    buildHat();
    buildMotif();
  }
  applyLook();

  let tag;
  function setTag(ally) {
    const old = tag;
    tag = nameSprite(name, color, ally);
    tag.position.set(0, 2.15, 0);
    if (old) { tag.position.copy(old.position); tag.visible = old.visible; root.remove(old); old.material.map.dispose(); old.material.dispose(); }
    root.add(tag);
  }
  setTag(false);

  // ---------- élimination : le personnage éclate en billes ----------
  const bits = [];
  const bitGeo = new THREE.SphereGeometry(0.5, 10, 8);
  function burst() {
    body.updateMatrixWorld(true);
    const parts = [];
    body.traverse((o) => { if (o.isMesh && !o.parent.userData.gun && !o.userData.gun && !o.userData.hull && o.material !== eyeMat) parts.push(o); });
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
        // Les billes volent, rebondissent au sol, puis rétrécissent.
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
      // Accroupi : cuisses vers l'avant, tibias repliés dessous (hanches à 30 cm), torse tassé.
      const hipY = LEG + (CROUCH_HIP - LEG) * crouchK;
      const thigh = 1.3 * crouchK, shin = Math.acos(Math.min(1, Math.max(0, (hipY - KNEE * Math.cos(thigh)) / KNEE)));
      const step = (hip, a, lift) => {
        hip.position.y = hipY;
        hip.rotation.x = a + thigh;
        hip.userData.knee.rotation.x = -thigh - shin - Math.max(0, lift) * moving * 1.1 - air * 0.7;
        hip.userData.foot.rotation.x = -(hip.rotation.x + hip.userData.knee.rotation.x) * crouchK;
      };
      step(legs[0], sw + air * 0.5 + slide * 0.5, -Math.cos(phase));
      step(legs[1], -sw - air * 0.1 + slide * 0.3, Math.cos(phase));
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
    // Adversaire : contour. Allié : repère bleu clair au-dessus de la tête, pas de contour.
    setFoe(on) {
      if (foe !== on) {
        foe = on;
        for (const [bone, hs] of hulls) for (const h of hs) { bone.remove(h); h.geometry.dispose(); }
        hulls.clear();
        for (const bone of [head, torso, armsGroup, ...legs.flatMap((l) => [l, l.userData.knee, l.userData.foot])]) outline(bone);
      }
      setTag(!on);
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
      for (const hs of hulls.values()) for (const h of hs) h.visible = !on; // sinon la coque se voit à travers le corps
    },
    dispose() {
      clearBits();
      bitGeo.dispose();
      root.traverse((o) => { o.geometry?.dispose(); });
      mats.forEach((m) => m.dispose());
      hullMats?.forEach((m) => m.dispose());
      tag.material.map.dispose();
      tag.material.dispose();
    },
  };
}

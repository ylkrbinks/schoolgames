// Arène : modèles 3D des armes (fusil d'assaut, sniper, mitraillette, pistolet, couteau, fusil à pompe) et des bras, construits à partir de profils.
// Repère de l'arme : le canon pointe vers -z, y vers le haut, x vers la droite. Unités : mètres (taille réelle).
// Les profils sont dessinés en (u, v) : u = vers l'avant (bouche du canon), v = vers le haut, axe du canon en v = 0.
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry } from '../../../vendor/three-addons.js';
import { createHand, HAND_POSES, SKIN_TONES } from './rig/hand.js';

let MATS = null;
function mats() {
  if (MATS) return MATS;
  const std = (color, metalness, roughness, extra = {}) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...extra });
  MATS = {
    metal: std(0x2c2e33, 0.8, 0.42), // acier bronzé
    metalLight: std(0x50535b, 0.85, 0.32),
    metalIn: std(0x2c2e33, 0.8, 0.42, { side: THREE.DoubleSide }),
    polymer: std(0x2a2b2f, 0.05, 0.6),
    tan: std(0x8d7656, 0.05, 0.7), // « coyote »
    olive: std(0x4d5435, 0.05, 0.72),
    rubber: std(0x121214, 0, 0.9),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffd9a0, metalness: 0, roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 0.4 }),
    lensDark: new THREE.MeshPhysicalMaterial({ color: 0x0c1a2a, metalness: 0.2, roughness: 0.05, clearcoat: 1, envMapIntensity: 2 }),
    glove: std(0x2b2b2d, 0, 0.88),
    sleeve: std(0x353b48, 0, 0.95),
    skin: std(0xc89b7b, 0, 0.75),
    // couteaux
    edge: std(0xd5dae2, 0.85, 0.2), // acier poli (fil de la lame)
    satin: std(0x9a9fa8, 0.85, 0.36), // acier satiné (dos de la lame)
    pin: std(0xe8d7a8, 1, 0.25), // vis laiton
    g10: std(0x3b4430, 0.05, 0.62), // manche en composite vert
    black: std(0x17181b, 0.05, 0.5), // manche noir
    ridge: std(0x5d626b, 1, 0.3), // arête du biseau
    blueAl: std(0x2a64b8, 0.85, 0.3), // alu anodisé bleu
    wood: std(0x5b301a, 0.02, 0.5), // bois
  };
  return MATS;
}

// Forme extrudée (épaisseur sur x) à partir d'une liste de points [u, v] ou de commandes ['q', cu, cv, u, v].
function profile(pts, width, mat, bevel = 0.0025, holes = []) {
  const toShape = (list, s) => {
    s.moveTo(list[0][0], list[0][1]);
    for (let i = 1; i < list.length; i++) {
      const p = list[i];
      if (p[0] === 'q') s.quadraticCurveTo(p[1], p[2], p[3], p[4]);
      else s.lineTo(p[0], p[1]);
    }
    return s;
  };
  const shape = toShape(pts, new THREE.Shape());
  for (const h of holes) shape.holes.push(toShape(h, new THREE.Path()));
  const depth = Math.max(0.001, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2); // u -> -z, épaisseur -> x
  return new THREE.Mesh(geo, mat);
}

// Cylindre le long de l'axe du canon, de u0 à u1, à la hauteur v.
function tube(u0, u1, r0, mat, v = 0, x = 0, r1 = r0, seg = 18, open = false) {
  const geo = new THREE.CylinderGeometry(r1, r0, Math.abs(u1 - u0), seg, 1, open);
  geo.rotateX(-Math.PI / 2); // axe y -> -z (haut du cylindre vers l'avant)
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, v, -(u0 + u1) / 2);
  return m;
}

function rbox(w, h, d, mat, x, y, z, r = 0.004) {
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), mat);
  m.position.set(x, y, z);
  return m;
}

// Rail picatinny : une base + des crans.
function rail(group, u0, u1, v, mat, detail) {
  group.add(rbox(0.021, 0.008, u1 - u0, mat, 0, v + 0.004, -(u0 + u1) / 2, 0.002));
  if (!detail) return;
  for (let u = u0 + 0.006; u < u1 - 0.004; u += 0.01) group.add(rbox(0.023, 0.006, 0.005, mat, 0, v + 0.011, -u, 0.0015));
}

function redDotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.12, 'rgba(255,60,60,1)');
  grd.addColorStop(0.35, 'rgba(255,0,0,0.35)');
  grd.addColorStop(1, 'rgba(255,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- fusil d'assaut ----------
export function buildRifle(detail = true) {
  const M = mats();
  const g = new THREE.Group();

  // Crosse réglable + tube
  g.add(tube(-0.27, 0.0, 0.015, M.metal, -0.005));
  g.add(profile([[-0.32, -0.085], [-0.32, 0.03], [-0.29, 0.035], [-0.16, 0.022], [-0.12, 0.012], [-0.12, -0.02], [-0.16, -0.03], [-0.29, -0.075]], 0.042, M.tan, 0.004));
  g.add(profile([[-0.335, -0.088], [-0.335, 0.033], [-0.318, 0.033], [-0.318, -0.088]], 0.046, M.rubber, 0.003));

  // Boîte de culasse inférieure (avec puits de chargeur et pontet)
  g.add(profile([[0.0, -0.05], [0.0, -0.002], [0.23, -0.002], [0.23, -0.035], [0.2, -0.04], [0.195, -0.075], [0.125, -0.075], [0.12, -0.05]], 0.046, M.metal));
  g.add(profile([[0.06, -0.05], [0.06, -0.088], [0.13, -0.086], [0.135, -0.05], [0.125, -0.05], [0.122, -0.078], [0.07, -0.08], [0.07, -0.05]], 0.012, M.metal, 0.002));
  const trigger = profile([[0.098, -0.05], [0.1, -0.07], [0.094, -0.078], [0.092, -0.07], [0.092, -0.05]], 0.006, M.metalLight, 0.001);
  g.add(trigger);

  // Poignée pistolet inclinée
  g.add(profile([[0.03, -0.048], [0.078, -0.048], [0.06, -0.152], [0.052, -0.162], [0.02, -0.16], [0.012, -0.148], [0.022, -0.1]], 0.034, M.tan, 0.005));

  // Boîte de culasse supérieure + fenêtre d'éjection + levier d'armement
  g.add(profile([[0.0, -0.004], [0.0, 0.03], [0.24, 0.03], [0.24, -0.004]], 0.044, M.metal));
  g.add(rbox(0.004, 0.016, 0.06, M.metalLight, 0.0235, 0.012, -0.13, 0.002));
  g.add(rbox(0.008, 0.012, 0.03, M.metal, -0.024, 0.014, -0.17, 0.002)); // arrêtoir
  g.add(rbox(0.03, 0.01, 0.02, M.metal, 0, 0.034, 0.004, 0.003)); // levier
  // Rail supérieur
  rail(g, 0.005, 0.235, 0.03, M.metal, detail);

  // Garde-main (octogonal) avec fentes
  const hg = tube(0.24, 0.52, 0.03, M.tan, 0.004, 0, 0.03, 8);
  hg.rotation.z = Math.PI / 8;
  g.add(hg);
  rail(g, 0.245, 0.515, 0.031, M.metal, detail);
  if (detail) {
    for (let u = 0.27; u < 0.5; u += 0.045) {
      for (const side of [-1, 1]) g.add(rbox(0.003, 0.009, 0.03, M.polymer, side * 0.0285, 0.0, -u, 0.0015));
    }
  }
  // Canon, bloc d'emprunt, frein de bouche
  g.add(tube(0.5, 0.74, 0.0095, M.metal));
  g.add(tube(0.53, 0.55, 0.014, M.metal));
  const brake = tube(0.73, 0.79, 0.015, M.metal, 0, 0, 0.015, 6);
  g.add(brake);
  if (detail) for (const u of [0.745, 0.76, 0.775]) g.add(rbox(0.032, 0.004, 0.005, M.rubber, 0, 0.0, -u, 0.001));

  // Chargeur courbé
  g.add(profile([[0.127, -0.07], [0.192, -0.07], ['q', 0.205, -0.16, 0.235, -0.245], [0.17, -0.258], ['q', 0.145, -0.16, 0.127, -0.07]], 0.03, M.polymer, 0.003));
  g.add(profile([[0.168, -0.252], [0.238, -0.24], [0.24, -0.255], [0.166, -0.268]], 0.034, M.polymer, 0.002));

  // Viseur point rouge (monture, tube, verre, point)
  const sightU = 0.11, sightV = 0.078;
  g.add(rbox(0.022, 0.018, 0.04, M.metal, 0, 0.044, -sightU, 0.003));
  g.add(tube(sightU - 0.03, sightU + 0.03, 0.021, M.metalIn, sightV, 0, 0.021, 24, true));
  const ringGeo = new THREE.RingGeometry(0.0195, 0.025, 28);
  for (const u of [sightU - 0.03, sightU + 0.03]) { const r = new THREE.Mesh(ringGeo, M.metalIn); r.position.set(0, sightV, -u); g.add(r); }
  g.add(rbox(0.012, 0.012, 0.016, M.metal, 0.022, sightV, -sightU, 0.003)); // molette
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.02, 24), M.glass);
  lens.position.set(0, sightV, -(sightU + 0.02));
  g.add(lens);
  const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: redDotTexture(), depthTest: false, transparent: true, blending: THREE.AdditiveBlending }));
  dot.scale.set(0.006, 0.006, 1);
  dot.position.set(0, sightV, -(sightU + 0.02));
  dot.renderOrder = 5;
  g.add(dot);

  // Mire arrière repliée (petit détail)
  if (detail) g.add(rbox(0.016, 0.01, 0.012, M.metal, 0, 0.04, -0.215, 0.002));

  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  return {
    group: g,
    sight: new THREE.Vector3(0, sightV, -sightU), // centre de visée
    muzzle: new THREE.Vector3(0, 0, -0.8),
    eject: new THREE.Vector3(0.026, 0.012, -0.13), // fenêtre d'éjection
    grip: new THREE.Vector3(0, -0.1, -0.05), // main droite
    fore: new THREE.Vector3(-0.005, -0.02, -0.38), // main gauche
    hand: { c: [0, -0.088, -0.047], axis: [0, 0.107, -0.018], back: [1, 0, 0], hx: 0.017, hz: 0.023, trigger: [0, -0.066, -0.095] },
    hand2: { c: [0, 0.004, -0.38], axis: [0, 0, -1], forearm: [-0.5, -0.4, 0.76], hx: 0.03, hz: 0.03, wrap: 1.55, thumb: 'along' },
    dot,
  };
}

// ---------- fusil de précision ----------
export function buildSniper(detail = true) {
  const M = mats();
  const g = new THREE.Group();

  // Crosse à trou de pouce, couleur olive
  g.add(profile([
    [-0.36, -0.1], [-0.36, 0.03], [-0.3, 0.032], [-0.16, 0.012], [-0.05, 0.0], [0.02, 0.0], [0.22, -0.01], [0.48, -0.012], [0.5, -0.03],
    [0.22, -0.042], [0.08, -0.045], [0.07, -0.06], ['q', 0.05, -0.14, 0.02, -0.15], [-0.01, -0.14], ['q', 0.0, -0.09, -0.02, -0.07], [-0.14, -0.06], [-0.3, -0.1],
  ], 0.05, M.olive, 0.006, [[[-0.04, -0.04], [0.0, -0.035], ['q', 0.02, -0.08, 0.005, -0.11], ['q', -0.025, -0.08, -0.04, -0.04]]]));
  g.add(profile([[-0.375, -0.102], [-0.375, 0.033], [-0.358, 0.033], [-0.358, -0.102]], 0.052, M.rubber, 0.003));
  // Busc (appui-joue)
  g.add(profile([[-0.27, 0.03], [-0.27, 0.05], [-0.12, 0.045], [-0.1, 0.02]], 0.03, M.olive, 0.004));

  // Boîte de culasse cylindrique + culasse + levier
  g.add(tube(0.0, 0.24, 0.021, M.metal, 0.012));
  g.add(tube(-0.06, 0.0, 0.016, M.metalLight, 0.012));
  const bolt = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.06, 10), M.metalLight);
  arm.rotation.z = Math.PI / 2 - 0.5;
  arm.position.set(0.028, 0.0, 0);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.011, 14, 10), M.metal);
  knob.position.set(0.054, -0.014, 0);
  bolt.add(arm, knob);
  bolt.position.set(0, 0.012, -0.02);
  g.add(bolt);
  // Chargeur et pontet
  g.add(rbox(0.032, 0.05, 0.09, M.metal, 0, -0.06, -0.17, 0.004));
  g.add(profile([[0.05, -0.045], [0.05, -0.075], [0.12, -0.075], [0.125, -0.045], [0.115, -0.045], [0.112, -0.066], [0.06, -0.066], [0.06, -0.045]], 0.012, M.metal, 0.002));
  g.add(profile([[0.088, -0.045], [0.09, -0.062], [0.084, -0.068], [0.082, -0.06], [0.082, -0.045]], 0.006, M.metalLight, 0.001));

  // Canon lourd effilé + frein de bouche
  g.add(tube(0.24, 0.86, 0.0135, M.metal, 0.012, 0, 0.0105));
  g.add(tube(0.86, 0.93, 0.017, M.metal, 0.012, 0, 0.017, 10));
  if (detail) for (const u of [0.875, 0.895, 0.915]) g.add(rbox(0.038, 0.005, 0.007, M.rubber, 0, 0.012, -u, 0.001));
  // Bipied replié
  g.add(rbox(0.03, 0.012, 0.03, M.metal, 0, -0.035, -0.45, 0.003));
  for (const s of [-1, 1]) g.add(tube(0.25, 0.44, 0.0045, M.metal, -0.04, s * 0.01));

  // Lunette : colliers, tube, cloches, tourelles, verres
  const sv = 0.075, su0 = -0.02, su1 = 0.3;
  for (const u of [0.04, 0.2]) {
    g.add(rbox(0.026, 0.04, 0.022, M.metal, 0, 0.044, -u, 0.003));
    g.add(tube(u - 0.012, u + 0.012, 0.022, M.metal, sv));
  }
  g.add(tube(su0 + 0.06, su1 - 0.07, 0.0165, M.metal, sv));
  g.add(tube(su0, su0 + 0.04, 0.022, M.metal, sv)); // oculaire
  g.add(tube(su0 + 0.04, su0 + 0.07, 0.022, M.metal, sv, 0, 0.0165));
  g.add(tube(su1 - 0.07, su1 - 0.03, 0.0165, M.metal, sv, 0, 0.028)); // cloche
  g.add(tube(su1 - 0.03, su1, 0.028, M.metal, sv));
  g.add(tube(0.11, 0.135, 0.013, M.metalLight, sv + 0.024, 0, 0.013, 16)).rotation.x = 0;
  const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.02, 16), M.metal);
  tTop.position.set(0, sv + 0.024, -0.122);
  const tSide = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.018, 16), M.metal);
  tSide.rotation.z = Math.PI / 2;
  tSide.position.set(0.024, sv, -0.122);
  g.add(tTop, tSide);
  const front = new THREE.Mesh(new THREE.CircleGeometry(0.025, 28), M.lensDark);
  front.position.set(0, sv, -su1 - 0.001);
  front.rotation.y = Math.PI;
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.02, 28), M.lensDark);
  back.position.set(0, sv, -su0 + 0.001);
  g.add(front, back);

  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return {
    group: g,
    sight: new THREE.Vector3(0, sv, 0.04),
    muzzle: new THREE.Vector3(0, 0.012, -0.94),
    eject: new THREE.Vector3(0.025, 0.02, -0.06),
    grip: new THREE.Vector3(0, -0.1, -0.03),
    fore: new THREE.Vector3(-0.005, -0.04, -0.36),
    hand: { c: [0, -0.09, -0.035], axis: [0, 0.08, -0.04], back: [1, 0, 0], hx: 0.025, hz: 0.02, trigger: [0, -0.058, -0.086] },
    hand2: { c: [0, -0.026, -0.36], axis: [0, 0, -1], forearm: [-0.5, -0.4, 0.76], hx: 0.025, hz: 0.022, wrap: 1.6, thumb: 'along' },
    bolt,
  };
}

// ---------- mitraillette compacte ----------
export function buildSmg(detail = true) {
  const M = mats();
  const g = new THREE.Group();
  // Carcasse
  g.add(profile([[-0.03, -0.03], [-0.03, 0.03], [-0.01, 0.038], [0.25, 0.038], [0.26, 0.03], [0.26, -0.03]], 0.05, M.metal, 0.004));
  g.add(rbox(0.003, 0.012, 0.11, M.polymer, 0.0255, 0.012, -0.1, 0.002)); // rainure
  g.add(rbox(0.016, 0.016, 0.02, M.metalLight, -0.026, 0.02, -0.05, 0.004)); // levier d'armement
  // Canon court avec manchon
  g.add(tube(0.25, 0.33, 0.016, M.metal, 0.003, 0, 0.016, 16));
  if (detail) for (let u = 0.265; u < 0.32; u += 0.018) g.add(tube(u, u + 0.007, 0.0172, M.polymer, 0.003, 0, 0.0172, 16));
  g.add(tube(0.33, 0.35, 0.009, M.metal, 0.003));
  // Poignée avec chargeur dedans, poignée avant
  g.add(profile([[0.06, -0.03], [0.13, -0.03], [0.125, -0.15], [0.115, -0.158], [0.072, -0.158], [0.062, -0.15]], 0.036, M.polymer, 0.005));
  g.add(profile([[0.075, -0.158], [0.112, -0.158], [0.108, -0.27], [0.08, -0.27]], 0.026, M.metal, 0.002));
  g.add(profile([[0.074, -0.27], [0.114, -0.27], [0.114, -0.28], [0.074, -0.28]], 0.03, M.polymer, 0.002));
  g.add(profile([[0.01, -0.03], [0.01, -0.06], [0.06, -0.062], [0.065, -0.03], [0.058, -0.03], [0.055, -0.054], [0.018, -0.053], [0.018, -0.03]], 0.012, M.metal, 0.002));
  g.add(profile([[0.035, -0.03], [0.037, -0.048], [0.031, -0.054], [0.029, -0.046], [0.029, -0.03]], 0.006, M.metalLight, 0.001));
  g.add(profile([[0.19, -0.03], [0.225, -0.03], [0.218, -0.1], [0.2, -0.104], [0.192, -0.096]], 0.03, M.polymer, 0.005));
  // Crosse repliée (fil d'acier)
  for (const s of [-1, 1]) g.add(tube(-0.03, 0.14, 0.004, M.metal, -0.022, s * 0.027));
  g.add(rbox(0.06, 0.05, 0.012, M.metal, 0, -0.012, 0.035, 0.004));
  // Organes de visée
  g.add(rbox(0.026, 0.016, 0.012, M.metal, 0, 0.044, 0.015, 0.002));
  g.add(rbox(0.006, 0.01, 0.006, M.metal, -0.008, 0.055, 0.015, 0.001));
  g.add(rbox(0.006, 0.01, 0.006, M.metal, 0.008, 0.055, 0.015, 0.001));
  g.add(rbox(0.004, 0.016, 0.006, M.metal, 0, 0.047, -0.245, 0.001));
  g.add(rbox(0.018, 0.012, 0.01, M.metal, 0, 0.042, -0.245, 0.002));
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return {
    group: g,
    sight: new THREE.Vector3(0, 0.054, 0.015),
    muzzle: new THREE.Vector3(0, 0.003, -0.36),
    eject: new THREE.Vector3(0.028, 0.012, -0.1),
    grip: new THREE.Vector3(0, -0.09, -0.095),
    fore: new THREE.Vector3(0, -0.07, -0.207),
    hand: { c: [0, -0.08, -0.095], axis: [0, 1, 0], back: [1, 0, 0], hx: 0.018, hz: 0.033 },
    hand2: { c: [0, -0.066, -0.207], axis: [0, 0.07, -0.008], back: [-1, 0, 0], hx: 0.015, hz: 0.017, elbow: [-0.17, -0.2, 0.3] },
  };
}

// ---------- pistolet lourd ----------
export function buildPistol(detail = true) {
  const M = mats();
  const g = new THREE.Group();
  // Culasse (glissière) avec stries
  const slide = profile([[-0.025, 0.0], [-0.025, 0.033], [-0.015, 0.042], [0.2, 0.042], [0.205, 0.034], [0.205, 0.0]], 0.034, M.metalLight, 0.003);
  g.add(slide);
  if (detail) for (let u = -0.015; u < 0.03; u += 0.008) for (const s of [-1, 1]) g.add(rbox(0.002, 0.03, 0.003, M.metal, s * 0.0175, 0.02, -u, 0.0008));
  g.add(rbox(0.005, 0.014, 0.04, M.metal, 0.0172, 0.028, -0.07, 0.002)); // fenêtre d'éjection
  g.add(tube(0.2, 0.212, 0.009, M.metal, 0.02)); // bouche
  // Carcasse + pontet
  g.add(profile([[-0.01, -0.028], [-0.01, 0.002], [0.195, 0.002], [0.195, -0.02], [0.12, -0.025], [0.1, -0.03]], 0.03, M.metal, 0.003));
  g.add(profile([[0.03, -0.028], [0.03, -0.06], [0.1, -0.062], [0.115, -0.025], [0.105, -0.025], [0.093, -0.052], [0.038, -0.052], [0.038, -0.028]], 0.012, M.metal, 0.002));
  g.add(profile([[0.064, -0.028], [0.066, -0.046], [0.06, -0.052], [0.058, -0.044], [0.058, -0.028]], 0.006, M.metalLight, 0.001));
  // Poignée inclinée + plaquettes
  g.add(profile([[-0.012, -0.026], [0.04, -0.026], [0.02, -0.135], [-0.035, -0.14], [-0.04, -0.13], [-0.02, -0.06]], 0.032, M.metal, 0.004));
  g.add(profile([[-0.004, -0.032], [0.032, -0.032], [0.016, -0.124], [-0.028, -0.128]], 0.037, M.rubber, 0.003));
  // Chien et organes de visée
  g.add(rbox(0.01, 0.018, 0.012, M.metal, 0, 0.038, 0.03, 0.003));
  g.add(rbox(0.024, 0.01, 0.01, M.metal, 0, 0.047, 0.0, 0.002));
  g.add(rbox(0.006, 0.012, 0.012, M.metal, -0.008, 0.052, 0.0, 0.001));
  g.add(rbox(0.006, 0.012, 0.012, M.metal, 0.008, 0.052, 0.0, 0.001));
  g.add(rbox(0.005, 0.012, 0.012, M.metal, 0, 0.049, -0.19, 0.001));
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return {
    group: g,
    sight: new THREE.Vector3(0, 0.054, 0.0),
    muzzle: new THREE.Vector3(0, 0.02, -0.22),
    eject: new THREE.Vector3(0.02, 0.03, -0.07),
    grip: new THREE.Vector3(0, -0.08, 0.0),
    fore: new THREE.Vector3(-0.03, -0.09, 0.005), // main gauche contre la droite
    hand: { c: [0, -0.07, -0.004], axis: [0, 0.109, -0.024], back: [1, 0, 0], hx: 0.0185, hz: 0.024, trigger: [0, -0.04, -0.062], thumb: [-0.4, -0.6, 1, 0] }, // pouce qui passe derrière la poignée et se pose à plat sur le flanc gauche
    // tenu à une main : une seule main bien lisible (la main gauche en coupe faisait un amas de doigts vu de dessus)
    slide,
  };
}

// ---------- fusil à pompe ----------
// Crosse en bois, tube magasin sous le canon, pompe en bois (elle recule et emporte la main gauche).
export function buildShotgun(detail = true) {
  const M = mats();
  const g = new THREE.Group();
  // Crosse + plaque de couche
  g.add(profile([[-0.33, -0.092], [-0.33, 0.024], [-0.3, 0.029], [0.0, 0.02], [0.0, -0.042], [-0.05, -0.048], [-0.3, -0.084]], 0.042, M.wood, 0.005));
  g.add(profile([[-0.345, -0.095], [-0.345, 0.027], [-0.33, 0.027], [-0.33, -0.095]], 0.046, M.rubber, 0.003));
  // Boîte de culasse, fenêtre d'éjection, pontet et détente
  g.add(profile([[0.0, -0.05], [0.0, 0.03], [0.22, 0.03], [0.23, 0.02], [0.23, -0.05]], 0.046, M.metal));
  g.add(rbox(0.004, 0.02, 0.07, M.metalIn, 0.0235, 0.01, -0.1, 0.002));
  g.add(profile([[0.06, -0.05], [0.06, -0.088], [0.13, -0.086], [0.135, -0.05], [0.125, -0.05], [0.122, -0.078], [0.07, -0.08], [0.07, -0.05]], 0.012, M.metal, 0.002));
  g.add(profile([[0.098, -0.05], [0.1, -0.07], [0.094, -0.078], [0.092, -0.07], [0.092, -0.05]], 0.006, M.metalLight, 0.001));
  // Poignée pistolet (même prise que le fusil d'assaut)
  g.add(profile([[0.03, -0.048], [0.078, -0.048], [0.06, -0.152], [0.052, -0.162], [0.02, -0.16], [0.012, -0.148], [0.022, -0.1]], 0.034, M.polymer, 0.005));
  // Canon, tube magasin, collier, bouchon
  g.add(tube(0.22, 0.72, 0.0115, M.metal, 0.016));
  g.add(tube(0.7, 0.72, 0.0135, M.metal, 0.016));
  g.add(tube(0.22, 0.64, 0.0105, M.metal, -0.012));
  g.add(tube(0.64, 0.665, 0.012, M.metalLight, -0.012));
  g.add(rbox(0.026, 0.05, 0.016, M.metal, 0, 0.002, -0.6, 0.003));
  // Organes de visée : cran arrière sur la culasse, guidon (bille) au bout du canon
  g.add(rbox(0.02, 0.008, 0.012, M.metal, 0, 0.036, -0.02, 0.002));
  g.add(rbox(0.006, 0.006, 0.012, M.metal, -0.007, 0.042, -0.02, 0.001));
  g.add(rbox(0.006, 0.006, 0.012, M.metal, 0.007, 0.042, -0.02, 0.001));
  g.add(rbox(0.005, 0.014, 0.006, M.metal, 0, 0.033, -0.705, 0.001));
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 10, 8), M.pin);
  bead.position.set(0, 0.041, -0.705);
  g.add(bead);
  // Pompe (groupe à part : on la fait coulisser)
  const pump = new THREE.Group();
  pump.add(profile([[0.3, -0.04], [0.3, 0.004], [0.47, 0.004], [0.47, -0.04]], 0.054, M.wood, 0.006));
  if (detail) for (let u = 0.32; u < 0.46; u += 0.022) for (const sd of [-1, 1]) pump.add(rbox(0.003, 0.03, 0.006, M.black, sd * 0.0272, -0.018, -u, 0.001));
  pump.add(rbox(0.008, 0.008, 0.16, M.metal, -0.02, 0.0, -0.3, 0.002)); // barre de liaison
  g.add(pump);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return {
    group: g,
    sight: new THREE.Vector3(0, 0.044, -0.02),
    muzzle: new THREE.Vector3(0, 0.016, -0.74),
    eject: new THREE.Vector3(0.026, 0.01, -0.1),
    grip: new THREE.Vector3(0, -0.1, -0.05),
    fore: new THREE.Vector3(0, -0.02, -0.39),
    hand: { c: [0, -0.088, -0.047], axis: [0, 0.107, -0.018], back: [1, 0, 0], hx: 0.017, hz: 0.023, trigger: [0, -0.066, -0.095] },
    hand2: { c: [0, -0.02, -0.39], axis: [0, 0, -1], forearm: [-0.5, -0.4, 0.76], hx: 0.028, hz: 0.024, elbow: [-0.2, -0.16, 0.3] },
    pump,
  };
}

// ---------- couteau de combat ----------
// Manche le long de -z vers l'arrière, lame vers l'avant : dos droit, tranchant qui remonte vers la pointe.
export function buildKnife() {
  const M = mats();
  const g = new THREE.Group();
  // Lame (u vers l'avant, v vers le haut) : longueur 0,18 m
  g.add(profile([[0.0, -0.015], [0.0, 0.012], [0.145, 0.012], [0.182, 0.003], [0.13, -0.011], [0.02, -0.015]], 0.004, M.edge, 0.0008));
  g.add(profile([[0.0, 0.006], [0.0, 0.012], [0.145, 0.012], [0.16, 0.009], [0.02, 0.006]], 0.0052, M.satin, 0.0006)); // dos
  // Garde, manche avec 3 bagues, pommeau
  g.add(rbox(0.014, 0.05, 0.009, M.metal, 0, -0.002, 0.004, 0.003));
  g.add(rbox(0.021, 0.026, 0.104, M.black, 0, -0.002, 0.06, 0.006));
  for (const z of [0.03, 0.06, 0.09]) g.add(rbox(0.0235, 0.0285, 0.007, M.g10, 0, -0.002, z, 0.003));
  g.add(rbox(0.025, 0.03, 0.016, M.metal, 0, -0.002, 0.118, 0.005));
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return {
    group: g,
    sight: new THREE.Vector3(0, 0, 0),
    muzzle: new THREE.Vector3(0, 0, -0.18),
    grip: new THREE.Vector3(0, -0.002, 0.06),
    fore: null,
    hand: { c: [0, -0.004, 0.06], axis: [0, 0, -1], back: [-0.3, 1, 0], hx: 0.0115, hz: 0.0135, elbow: [-0.28, -0.12, 0.12] },
  };
}

// Même ordre que WEAPONS (weapons.js : WEAPON_ORDER) : fusil, sniper, mitraillette, pistolet, couteau, pompe.
export const BUILDERS = [buildRifle, buildSniper, buildSmg, buildPistol, buildKnife, buildShotgun];

// Position de chaque arme dans la vue (repère de la caméra) : hanche, distance de visée, échelle, orientation.
export const VIEWMODEL = {
  // hip : position de l'arme à la hanche (repère caméra) ; les mains doivent rester visibles en bas à droite
  ar: { hip: [0.1, -0.105, -0.25], adsDist: 0.24, scale: 0.95, rotY: 0.06, rotZ: 0.03 },
  sniper: { hip: [0.1, -0.11, -0.27], adsDist: 0.12, scale: 0.85, rotY: 0.05, rotZ: 0.03 },
  smg: { hip: [0.1, -0.1, -0.29], adsDist: 0.2, scale: 1, rotY: 0.07, rotZ: 0.03 },
  pistol: { hip: [0.1, -0.08, -0.42], adsDist: 0.3, scale: 0.92, rotY: 0.3, rotZ: 0.05 },
  knife: { hip: [0.15, -0.075, -0.42], adsDist: 0.3, scale: 1, rotY: 1.35, rotX: 0, rotZ: -0.06 }, // couteau classique : lame vers la gauche, poing fermé, avant-bras vers le bas
  shotgun: { hip: [0.1, -0.105, -0.25], adsDist: 0.26, scale: 0.95, rotY: 0.06, rotZ: 0.03 },
};

// ---------- bras (vue à la première personne) ----------
// Segment arrondi (capsule) d'un point a à un point b.
function limb(mat, r, a, b) {
  const len = a.distanceTo(b);
  const geo = new THREE.CapsuleGeometry(r, len, 6, 14);
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}

// Pavé orienté de a vers b (section carrée w) : avant-bras.
function beam(mat, w, a, b, d = w) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, len, d, 2, Math.min(0.01, len / 2.2)), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}
// ---------- mains (rig : paume + doigts articulés, voir rig/hand.js) ----------
// La main est posée sur l'arme puis ses doigts s'enroulent tout seuls autour de la poignée (wrapAround).
// spec : c (centre de la prise), axis (direction de l'index le long de la poignée), back (dos de la main)
// ou forearm (direction du coude), hx/hz (demi-épaisseurs de la poignée), trigger (détente : l'index s'y pose).
export const HAND_LOOK = { skin: SKIN_TONES[2], glove: 'aucun' }; // mains nues : bien lisibles sur des armes sombres
const GRIP_Z = -0.074; // où tombe la poignée sous la main (repère de la main : doigts vers -z, dos vers +y)
const PALM_GAP = 0.028; // distance paume -> surface de la poignée
function placeHand(spec, left, accent) {
  const v = (a) => new THREE.Vector3(...a);
  const Y = v(spec.axis).normalize();
  let B; // dos de la main
  if (spec.back) {
    B = v(spec.back);
  } else {
    const F = v(spec.forearm);
    F.addScaledVector(Y, -F.dot(Y)).normalize();
    B = Y.clone().cross(F);
    if (left) B.negate();
  }
  B.addScaledVector(Y, -B.dot(Y)).normalize();
  // Repère de la main dans celui de l'arme : x = vers le petit doigt (droite) / l'index (gauche), y = dos, z = vers le poignet.
  const hx = left ? Y.clone() : Y.clone().negate();
  const hz = hx.clone().cross(B);
  const basis = new THREE.Matrix4().makeBasis(hx, B, hz);
  const r = (spec.hx + spec.hz) / 2;
  const hand = createHand({ side: left ? 'left' : 'right', ...HAND_LOOK, accent });
  const grip = { center: [0, -(PALM_GAP + spec.hx), GRIP_Z], axis: [1, 0, 0], radius: r };
  // Doigts : prise en poing (couteau), main en C sous le garde-main, ou poignée avec l'index sur la détente.
  const knife = spec.axis[2] < -0.5 && !spec.forearm && !left && Math.abs(spec.axis[1]) < 0.3;
  const start = knife ? HAND_POSES.couteau : spec.forearm || spec.wrap ? HAND_POSES.gardemain : HAND_POSES.poignee;
  const digits = spec.trigger ? ['middle', 'ring', 'pinky', 'thumb'] : ['index', 'middle', 'ring', 'pinky', 'thumb'];
  hand.wrapAround(grip, digits, start);
  if (spec.thumb) hand.setPose({ ...hand.pose, thumb: spec.thumb }); // pouce posé à la main (ex. pistolet : à plat sur le flanc)
  const g = hand.root;
  g.quaternion.setFromRotationMatrix(basis);
  // le centre de la poignée (repère de la main) doit tomber sur spec.c
  const off = v(grip.center).applyMatrix4(basis);
  g.position.copy(v(spec.c).sub(off));
  if (spec.c2) g.position.add(v(spec.c2));
  // poignet : un peu derrière l'origine de la main
  const wrist = new THREE.Vector3(0, 0.002, 0.012).applyMatrix4(basis).add(g.position);
  return { group: g, wrist, hand };
}

export function buildArms(gun, teamColor) {
  const M = mats();
  const g = new THREE.Group();
  const band = new THREE.MeshStandardMaterial({ color: teamColor ?? 0x3060c0, roughness: 0.8 });
  const cuff = new THREE.MeshStandardMaterial({ color: new THREE.Color(teamColor ?? 0x3060c0).multiplyScalar(0.55), roughness: 0.8 });
  const hands = [];
  const arm = (spec, mirror, elbowOff) => {
    const h = placeHand(spec, mirror, teamColor ?? 0x3060c0);
    hands.push(h.hand);
    g.add(h.group);
    const elbow = new THREE.Vector3(...spec.c).add(new THREE.Vector3(...elbowOff));
    const dir = elbow.clone().sub(h.wrist).normalize();
    // Avant-bras : manche de veste aux couleurs de l'équipe, poignet plus foncé
    const far = elbow.clone().addScaledVector(dir, 0.05);
    g.add(beam(cuff, 0.064, h.wrist, h.wrist.clone().addScaledVector(dir, 0.028)));
    g.add(beam(band, 0.07, h.wrist.clone().addScaledVector(dir, 0.028), far));
  };
  if (gun.hand) arm(gun.hand, false, gun.hand.elbow ?? [0.11, -0.2, 0.3]);
  if (gun.hand2) arm(gun.hand2, true, gun.hand2.elbow ?? [-0.2, -0.16, 0.3]);
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { group: g, hands, dispose() { band.dispose(); cuff.dispose(); } };
}

// Aperçus des armes (images vues de côté) pour le menu des classes.
// Rendu une seule fois dans un petit moteur à part, puis gardé en mémoire.
let PREVIEWS = null;
export function weaponPreviews(RoomEnvironment, w = 360, h = 150) {
  if (PREVIEWS) return PREVIEWS;
  PREVIEWS = [];
  let r = null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1);
    r.setSize(w, h, false);
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.outputColorSpace = THREE.SRGBColorSpace;
    const scene = new THREE.Scene();
    const pm = new THREE.PMREMGenerator(r);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = env;
    scene.environmentIntensity = 0.8;
    scene.add(new THREE.HemisphereLight(0xeef3ff, 0x40382c, 1.4));
    const key = new THREE.DirectionalLight(0xfff3e0, 2.6);
    key.position.set(2, 3, 1);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbcd0ff, 1.2);
    rim.position.set(-2, 1, -2);
    scene.add(rim);
    const cam = new THREE.PerspectiveCamera(22, w / h, 0.01, 50);
    const box = new THREE.Box3(), size = new THREE.Vector3(), center = new THREE.Vector3();
    BUILDERS.forEach((build, i) => {
      const m = build(true);
      const g = new THREE.Group();
      g.add(m.group);
      scene.add(g);
      g.updateMatrixWorld(true);
      box.setFromObject(g).getSize(size);
      box.getCenter(center);
      g.position.sub(center);
      // Vue de 3/4 depuis la droite : le canon pointe vers la droite de l'image.
      const span = Math.max(size.z, size.y * (w / h)) * 1.12;
      const dist = span / 2 / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) / (w / h);
      cam.position.set(dist * 0.97, dist * 0.12, -dist * 0.2);
      cam.lookAt(0, 0, 0);
      r.render(scene, cam);
      PREVIEWS[i] = canvas.toDataURL('image/png');
      scene.remove(g);
      g.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    });
    pm.dispose();
    env.dispose();
  } catch (e) {
    console.warn('aperçu des armes impossible', e);
  } finally {
    if (r) { r.dispose(); r.forceContextLoss(); }
  }
  return PREVIEWS;
}

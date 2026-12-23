// Arène : modèles 3D des armes (fusil d'assaut, sniper, mitraillette, pistolet, couteau, fusil à pompe) et des bras, construits à partir de profils.
// Style : gros volumes simples et brillants, une couleur par arme, contour encré (comme les karts et les personnages).
// Repère de l'arme : le canon pointe vers -z, y vers le haut, x vers la droite. Unités : mètres (taille réelle).
// Les profils sont dessinés en (u, v) : u = vers l'avant (bouche du canon), v = vers le haut, axe du canon en v = 0.
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry, mergeGeometries, mergeVertices } from '../../../vendor/three-addons.js';

let MATS = null;
function mats() {
  if (MATS) return MATS;
  const std = (color, roughness = 0.42, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  MATS = {
    dark: std(0x2a2e3c),
    mid: std(0x4a5064),
    cream: std(0xd3c7ae, 0.5),
    steel: std(0xc3cad8, 0.28, 0.6),
    rubber: std(0x191b23, 0.8),
    wood: std(0xb4602a, 0.4),
    brass: std(0xeab54a, 0.28, 0.6),
    // une couleur par arme : on la reconnaît du coin de l'œil
    orange: std(0xf0672b),
    teal: std(0x14ad9b),
    blue: std(0x3b66ee),
    red: std(0xd2332f),
    yellow: std(0xf7b52c),
    green: std(0x3fae54),
    glass: new THREE.MeshPhysicalMaterial({ color: 0xbfe6ff, roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false, envMapIntensity: 0.4 }),
    lens: std(0x16305e, 0.08, 0.2, { emissive: 0x061a3e }),
    ink: inkMaterial(0x12131a),
  };
  return MATS;
}

// Contour encré : coque retournée, gonflée d'une épaisseur constante à l'écran.
function inkMaterial(color) {
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', `
      vec4 mvPosition = modelViewMatrix * vec4( transformed, 1.0 );
      mvPosition.xyz += normalize( normalMatrix * normal ) * 0.0042 * max( 0.05, -mvPosition.z ) / projectionMatrix[1][1];
      gl_Position = projectionMatrix * mvPosition;`);
  };
  m.customProgramCacheKey = () => 'arme-encre-1';
  return m;
}

// Réunit les pièces d'un groupe : un seul dessin par matière, plus le contour (ink). Les groupes mobiles (moving) sont réunis à part.
function bake(group, ink, moving = []) {
  const M = mats(), byMat = new Map(), hull = [];
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const walk = (o) => {
    if (moving.includes(o) || o.isSprite) return;
    if (o.isMesh) {
      const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      g.deleteAttribute('uv');
      g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
      if (!byMat.has(o.material)) byMat.set(o.material, []);
      byMat.get(o.material).push(g);
      if (ink && o.material !== M.glass) {
        const h = g.clone();
        h.deleteAttribute('normal'); // normales lissées : le contour reste fermé aux arêtes vives
        const w = mergeVertices(h, 2e-5);
        w.computeVertexNormals();
        hull.push(w);
      }
    }
    o.children.forEach(walk);
  };
  group.children.forEach(walk);
  for (const o of [...group.children]) if (!moving.includes(o) && !o.isSprite) group.remove(o);
  for (const [mat, geos] of byMat) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.castShadow = true;
    group.add(m);
  }
  if (hull.length) group.add(new THREE.Mesh(mergeGeometries(hull), M.ink));
  for (const m of moving) bake(m, ink);
}

// Forme extrudée (épaisseur sur x) à partir d'une liste de points [u, v] ou de commandes ['q', cu, cv, u, v].
function profile(pts, width, mat, bevel = 0.006, holes = []) {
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
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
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

// Pontet et détente, communs aux armes : u = arrière du pontet, v = dessous de la carcasse, w = longueur.
function guard(g, M, u, v, w) {
  g.add(profile([[u, v + 0.004], [u, v - 0.026], [u + 0.012, v - 0.038], [u + w - 0.014, v - 0.036], [u + w, v - 0.022], [u + w, v + 0.004], [u + w - 0.009, v + 0.004], [u + w - 0.009, v - 0.018], [u + w - 0.018, v - 0.027], [u + 0.016, v - 0.028], [u + 0.009, v - 0.022], [u + 0.009, v + 0.004]], 0.014, M.dark, 0.002));
  g.add(profile([[u + w * 0.55, v], [u + w * 0.58, v - 0.014], [u + w * 0.5, v - 0.024], [u + w * 0.44, v - 0.014], [u + w * 0.44, v]], 0.008, M.steel, 0.0015));
}

// ---------- fusil d'assaut (orange) ----------
export function buildRifle(detail = true) {
  const M = mats();
  const g = new THREE.Group();
  // Crosse tombante (elle libère l'écran, à la hanche comme en visée) et plaque de couche
  g.add(profile([[-0.22, -0.145], [-0.215, -0.052], [-0.19, -0.046], [-0.04, 0.002], [0.01, 0.008], [0.01, -0.036], [-0.05, -0.044], [-0.19, -0.142]], 0.038, M.cream, 0.008));
  g.add(profile([[-0.245, -0.152], [-0.238, -0.05], [-0.214, -0.05], [-0.22, -0.15]], 0.046, M.rubber, 0.006));
  // Carcasse, puits de chargeur, plaque de couleur sur les deux flancs
  g.add(profile([[0.0, -0.046], [0.0, 0.024], [0.014, 0.034], [0.235, 0.034], [0.25, 0.024], [0.25, -0.036], [0.212, -0.044], [0.2, -0.082], [0.12, -0.082], [0.112, -0.046]], 0.05, M.dark, 0.007));
  g.add(profile([[0.02, -0.022], [0.034, 0.02], [0.228, 0.02], [0.214, -0.022]], 0.056, M.orange, 0.004));
  g.add(rbox(0.006, 0.018, 0.06, M.rubber, 0.0275, 0.006, -0.13, 0.002)); // fenêtre d'éjection
  g.add(rbox(0.018, 0.013, 0.024, M.steel, -0.032, 0.012, -0.19, 0.005)); // levier d'armement
  guard(g, M, 0.055, -0.048, 0.07);
  // Poignée
  g.add(profile([[0.022, -0.04], [0.074, -0.04], [0.058, -0.15], [0.046, -0.16], [0.012, -0.156], [0.006, -0.144], [0.018, -0.09]], 0.036, M.rubber, 0.007));
  // Garde-main : gros carénage, trois ouïes de couleur
  g.add(profile([[0.25, -0.032], [0.25, 0.028], [0.49, 0.028], [0.51, 0.012], [0.5, -0.02], [0.47, -0.034]], 0.054, M.cream, 0.01));
  for (const u of [0.31, 0.355, 0.4]) g.add(profile([[u, -0.012], [u + 0.012, 0.014], [u + 0.032, 0.014], [u + 0.02, -0.012]], 0.057, M.orange, 0.002));
  // Dessus plat
  g.add(rbox(0.024, 0.014, 0.44, M.dark, 0, 0.038, -0.235, 0.005));
  if (detail) for (let u = 0.2; u < 0.44; u += 0.034) g.add(rbox(0.027, 0.007, 0.018, M.mid, 0, 0.045, -u, 0.003));
  // Canon et frein de bouche
  g.add(tube(0.5, 0.72, 0.012, M.steel));
  g.add(tube(0.52, 0.56, 0.018, M.dark));
  g.add(tube(0.7, 0.79, 0.02, M.dark, 0, 0, 0.017));
  g.add(tube(0.722, 0.736, 0.0215, M.orange));
  // Chargeur courbe
  g.add(profile([[0.126, -0.07], [0.194, -0.07], ['q', 0.206, -0.15, 0.232, -0.222], [0.168, -0.236], ['q', 0.142, -0.15, 0.126, -0.07]], 0.032, M.mid, 0.005));
  g.add(profile([[0.16, -0.226], [0.234, -0.21], [0.24, -0.234], [0.166, -0.25]], 0.038, M.orange, 0.004));
  // Viseur : une fenêtre ouverte, arrondie, avec un point rouge
  const sightU = 0.11, sightV = 0.078;
  g.add(rbox(0.03, 0.018, 0.06, M.dark, 0, 0.048, -sightU, 0.005));
  const frame = new THREE.Shape(), hole = new THREE.Path();
  const rr = (s, w, h, r) => { s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h); s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h); };
  rr(frame, 0.031, 0.026, 0.01); rr(hole, 0.027, 0.022, 0.007); frame.holes.push(hole);
  const window_ = new THREE.Mesh(new THREE.ExtrudeGeometry(frame, { depth: 0.03, bevelEnabled: true, bevelThickness: 0.0015, bevelSize: 0.0015, bevelSegments: 2, curveSegments: 6 }), M.dark);
  window_.position.set(0, sightV, -sightU - 0.015);
  g.add(window_);
  const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.054, 0.044), M.glass);
  lens.position.set(0, sightV, -sightU);
  g.add(lens);
  const dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: redDotTexture(), depthTest: false, transparent: true, blending: THREE.AdditiveBlending }));
  dot.scale.set(0.006, 0.006, 1);
  dot.position.set(0, sightV, -(sightU + 0.02));
  dot.renderOrder = 5;
  g.add(dot);

  bake(g, detail);
  return {
    group: g,
    sight: new THREE.Vector3(0, sightV, -sightU), // centre de visée
    muzzle: new THREE.Vector3(0, 0, -0.8),
    eject: new THREE.Vector3(0.026, 0.012, -0.13), // fenêtre d'éjection
    grip: new THREE.Vector3(0, -0.1, -0.05), // main droite
    fore: new THREE.Vector3(-0.005, -0.02, -0.38), // main gauche
    hand: { c: [0, -0.092, -0.044], axis: [0, 0.107, -0.018], back: [1, 0, 0], hx: 0.018, hz: 0.025 },
    hand2: { c: [-0.004, -0.024, -0.37], axis: [0, 0, -1], forearm: [-0.5, -0.4, 0.76], hx: 0.026, hz: 0.026, elbow: [-0.1, -0.24, 0.17] },
    dot,
  };
}

// ---------- fusil de précision (bleu) ----------
export function buildSniper(detail = true) {
  const M = mats();
  const g = new THREE.Group();
  // Crosse tombante, d'une seule pièce jusque sous le canon
  g.add(profile([
    [-0.27, -0.16], [-0.262, -0.062], [-0.23, -0.054], [-0.07, -0.014], [-0.03, 0.0], [0.22, 0.0], [0.46, -0.002], [0.49, -0.016], [0.47, -0.036],
    [0.24, -0.05], [0.07, -0.052], ['q', 0.055, -0.135, 0.022, -0.152], [-0.014, -0.146], ['q', -0.006, -0.1, -0.05, -0.078], [-0.12, -0.092], [-0.22, -0.158],
  ], 0.046, M.blue, 0.01));
  g.add(profile([[-0.296, -0.168], [-0.286, -0.06], [-0.261, -0.06], [-0.27, -0.166]], 0.052, M.rubber, 0.005));
  g.add(profile([[-0.215, -0.13], [-0.21, -0.078], [-0.11, -0.052], [-0.125, -0.076]], 0.052, M.cream, 0.004)); // plaque claire
  g.add(profile([[0.27, -0.034], [0.276, -0.014], [0.452, -0.014], [0.442, -0.028]], 0.056, M.cream, 0.004)); // bande claire du fût
  // Boîte de culasse, culasse et levier à boule
  g.add(tube(-0.01, 0.25, 0.025, M.dark, 0.012));
  g.add(tube(-0.06, 0.0, 0.017, M.steel, 0.012));
  const bolt = new THREE.Group();
  const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 12), M.steel);
  arm.rotation.z = Math.PI / 2 - 0.5;
  arm.position.set(0.03, 0.0, 0);
  const knob = new THREE.Mesh(new THREE.SphereGeometry(0.015, 18, 12), M.cream);
  knob.position.set(0.058, -0.016, 0);
  bolt.add(arm, knob);
  bolt.position.set(0, 0.012, -0.02);
  g.add(bolt);
  g.add(rbox(0.036, 0.05, 0.085, M.dark, 0, -0.07, -0.18, 0.008)); // chargeur
  guard(g, M, 0.055, -0.05, 0.07);
  // Canon lourd, gros frein de bouche
  g.add(tube(0.24, 0.84, 0.0155, M.dark, 0.012, 0, 0.0125));
  g.add(tube(0.5, 0.53, 0.0195, M.blue, 0.012));
  g.add(rbox(0.046, 0.034, 0.1, M.dark, 0, 0.012, -0.88, 0.008));
  for (const u of [0.862, 0.895]) g.add(rbox(0.05, 0.016, 0.014, M.cream, 0, 0.012, -u, 0.003));
  // Lunette : tube, deux cloches, bagues de couleur, tourelles
  const sv = 0.08, su0 = -0.02, su1 = 0.3;
  for (const u of [0.055, 0.19]) g.add(rbox(0.028, 0.04, 0.024, M.dark, 0, 0.05, -u, 0.004));
  g.add(tube(su0 + 0.04, su1 - 0.06, 0.02, M.dark, sv, 0, 0.02, 24));
  g.add(tube(su0, su0 + 0.06, 0.028, M.dark, sv, 0, 0.026, 28));
  g.add(tube(su1 - 0.1, su1 - 0.055, 0.02, M.dark, sv, 0, 0.034, 28));
  g.add(tube(su1 - 0.055, su1, 0.034, M.dark, sv, 0, 0.034, 28));
  g.add(tube(su1 - 0.02, su1 - 0.008, 0.0355, M.blue, sv, 0, 0.0355, 28));
  g.add(tube(su0 + 0.008, su0 + 0.018, 0.0295, M.blue, sv, 0, 0.0295, 28));
  const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.026, 18), M.mid);
  tTop.position.set(0, sv + 0.028, -0.122);
  const tSide = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.024, 18), M.mid);
  tSide.rotation.z = Math.PI / 2;
  tSide.position.set(0.028, sv, -0.122);
  g.add(tTop, tSide);
  const front = new THREE.Mesh(new THREE.CircleGeometry(0.029, 28), M.lens);
  front.position.set(0, sv, -su1 - 0.001);
  front.rotation.y = Math.PI;
  const back = new THREE.Mesh(new THREE.CircleGeometry(0.0225, 28), M.lens);
  back.position.set(0, sv, -su0 + 0.001);
  const glint = new THREE.Mesh(new THREE.CircleGeometry(0.0045, 16), M.cream); // reflet
  glint.position.set(-0.009, sv + 0.01, -su0 + 0.002);
  g.add(front, back, glint);

  bake(g, detail, [bolt]);
  return {
    group: g,
    sight: new THREE.Vector3(0, sv, 0.04),
    muzzle: new THREE.Vector3(0, 0.012, -0.94),
    eject: new THREE.Vector3(0.025, 0.02, -0.06),
    grip: new THREE.Vector3(0, -0.1, -0.03),
    fore: new THREE.Vector3(-0.005, -0.04, -0.36),
    hand: { c: [0, -0.096, -0.036], axis: [0, 0.08, -0.04], back: [1, 0, 0], hx: 0.022, hz: 0.022 },
    hand2: { c: [-0.004, -0.032, -0.36], axis: [0, 0, -1], forearm: [-0.5, -0.4, 0.76], hx: 0.025, hz: 0.024, elbow: [-0.1, -0.24, 0.17] },
    bolt,
  };
}

// ---------- mitraillette (turquoise) ----------
export function buildSmg(detail = true) {
  const M = mats();
  const g = new THREE.Group();
  // Capot de couleur, carcasse sombre dessous
  g.add(profile([[-0.03, -0.008], [-0.03, 0.022], [-0.008, 0.038], [0.225, 0.038], [0.262, 0.018], [0.262, -0.008]], 0.056, M.teal, 0.01));
  g.add(profile([[-0.03, -0.036], [-0.03, 0.0], [0.262, 0.0], [0.262, -0.02], [0.24, -0.036]], 0.05, M.dark, 0.006));
  g.add(profile([[0.02, 0.006], [0.028, 0.02], [0.2, 0.02], [0.214, 0.006]], 0.06, M.cream, 0.002)); // filet clair
  g.add(rbox(0.006, 0.016, 0.05, M.rubber, 0.0285, 0.013, -0.1, 0.002));
  g.add(rbox(0.018, 0.014, 0.022, M.steel, -0.034, 0.013, -0.06, 0.005)); // levier d'armement
  // Gros manchon court
  g.add(tube(0.255, 0.33, 0.022, M.dark, 0.006, 0, 0.022, 22));
  for (const u of [0.275, 0.3]) g.add(tube(u, u + 0.009, 0.0235, M.teal, 0.006, 0, 0.0235, 22));
  g.add(tube(0.32, 0.352, 0.012, M.steel, 0.006));
  // Poignée avec le chargeur dedans, poignée avant
  g.add(profile([[0.056, -0.03], [0.134, -0.03], [0.128, -0.142], [0.116, -0.152], [0.07, -0.152], [0.06, -0.142]], 0.038, M.rubber, 0.007));
  g.add(profile([[0.075, -0.15], [0.113, -0.15], [0.109, -0.236], [0.079, -0.236]], 0.028, M.mid, 0.004));
  g.add(profile([[0.072, -0.23], [0.116, -0.23], [0.115, -0.25], [0.073, -0.25]], 0.034, M.teal, 0.004));
  guard(g, M, 0.0, -0.034, 0.066);
  g.add(profile([[0.184, -0.03], [0.23, -0.03], [0.222, -0.096], [0.212, -0.104], [0.198, -0.104], [0.189, -0.094]], 0.032, M.rubber, 0.007));
  // Bouchon arrière
  g.add(rbox(0.026, 0.02, 0.01, M.dark, 0, 0.01, 0.042, 0.005));
  // Organes de visée
  g.add(rbox(0.03, 0.012, 0.018, M.dark, 0, 0.045, 0.006, 0.004));
  for (const s of [-1, 1]) g.add(rbox(0.007, 0.014, 0.014, M.dark, s * 0.0105, 0.055, 0.006, 0.002));
  g.add(rbox(0.014, 0.012, 0.02, M.dark, 0, 0.042, -0.215, 0.003));
  g.add(rbox(0.005, 0.013, 0.01, M.cream, 0, 0.0485, -0.215, 0.001));

  bake(g, detail);
  return {
    group: g,
    sight: new THREE.Vector3(0, 0.054, 0.015),
    muzzle: new THREE.Vector3(0, 0.003, -0.36),
    eject: new THREE.Vector3(0.028, 0.012, -0.1),
    grip: new THREE.Vector3(0, -0.09, -0.095),
    fore: new THREE.Vector3(0, -0.07, -0.207),
    hand: { c: [0, -0.088, -0.095], axis: [0, 1, 0], back: [1, 0, 0], hx: 0.019, hz: 0.036 },
    hand2: { c: [0, -0.07, -0.207], axis: [0, 0.07, -0.008], back: [-1, 0, 0], hx: 0.018, hz: 0.022, elbow: [-0.1, -0.22, 0.2] },
  };
}

// ---------- pistolet (jaune) ----------
export function buildPistol(detail = true) {
  const M = mats();
  const g = new THREE.Group();
  // Culasse (groupe à part : elle recule au tir)
  const slide = new THREE.Group();
  slide.add(profile([[-0.03, 0.002], [-0.03, 0.03], [-0.016, 0.043], [0.19, 0.043], [0.208, 0.03], [0.208, 0.002]], 0.04, M.cream, 0.007));
  for (const u of [-0.016, -0.002, 0.012]) slide.add(profile([[u, 0.008], [u + 0.006, 0.034], [u + 0.013, 0.034], [u + 0.007, 0.008]], 0.043, M.dark, 0.0015));
  slide.add(rbox(0.006, 0.017, 0.044, M.dark, 0.0185, 0.028, -0.075, 0.003)); // fenêtre d'éjection
  slide.add(tube(0.2, 0.217, 0.013, M.dark, 0.022, 0, 0.012));
  // Organes de visée
  slide.add(rbox(0.026, 0.008, 0.012, M.dark, 0, 0.046, 0.0, 0.002));
  for (const s of [-1, 1]) slide.add(rbox(0.007, 0.011, 0.012, M.dark, s * 0.009, 0.0525, 0.0, 0.002));
  slide.add(rbox(0.005, 0.013, 0.012, M.yellow, 0, 0.049, -0.188, 0.001));
  g.add(slide);
  // Carcasse, pontet, poignée et ses plaquettes de couleur
  g.add(profile([[-0.026, -0.024], [-0.026, 0.002], [0.198, 0.002], [0.198, -0.016], [0.184, -0.026], [0.09, -0.03]], 0.036, M.dark, 0.005));
  guard(g, M, 0.032, -0.026, 0.076);
  g.add(profile([[-0.022, -0.02], [0.044, -0.02], [0.024, -0.13], [0.012, -0.142], [-0.034, -0.142], [-0.044, -0.13], [-0.024, -0.06]], 0.036, M.dark, 0.007));
  g.add(profile([[-0.008, -0.034], [0.03, -0.034], [0.012, -0.122], [-0.028, -0.122]], 0.042, M.yellow, 0.004));
  g.add(rbox(0.012, 0.02, 0.014, M.steel, 0, 0.026, 0.034, 0.004)); // chien

  bake(g, detail, [slide]);
  return {
    group: g,
    sight: new THREE.Vector3(0, 0.054, 0.0),
    muzzle: new THREE.Vector3(0, 0.02, -0.22),
    eject: new THREE.Vector3(0.02, 0.03, -0.07),
    grip: new THREE.Vector3(0, -0.08, 0.0),
    fore: new THREE.Vector3(-0.03, -0.09, 0.005), // main gauche contre la droite
    hand: { c: [0, -0.078, -0.002], axis: [0, 0.109, -0.024], back: [1, 0, 0], hx: 0.021, hz: 0.028 },
    // tenu à une main : une seule main bien lisible (la main gauche en coupe faisait un amas de doigts vu de dessus)
    slide,
  };
}

// ---------- fusil à pompe (rouge et bois) ----------
// Crosse en bois, tube magasin sous le canon, pompe en bois (elle recule et emporte la main gauche).
export function buildShotgun(detail = true) {
  const M = mats();
  const g = new THREE.Group();
  g.add(profile([[-0.23, -0.16], [-0.224, -0.062], [-0.2, -0.054], [-0.04, 0.0], [0.01, 0.01], [0.01, -0.044], [-0.05, -0.05], [-0.2, -0.158]], 0.042, M.wood, 0.011));
  g.add(profile([[-0.255, -0.168], [-0.248, -0.06], [-0.223, -0.06], [-0.23, -0.166]], 0.05, M.rubber, 0.006));
  // Carcasse et plaque rouge
  g.add(profile([[0.0, -0.05], [0.0, 0.022], [0.016, 0.034], [0.2, 0.034], [0.232, 0.022], [0.232, -0.05]], 0.052, M.dark, 0.008));
  g.add(profile([[0.016, -0.034], [0.016, 0.018], [0.206, 0.018], [0.218, 0.006], [0.218, -0.034]], 0.058, M.red, 0.005));
  g.add(rbox(0.006, 0.022, 0.07, M.rubber, 0.029, 0.0, -0.11, 0.003));
  guard(g, M, 0.055, -0.052, 0.07);
  g.add(profile([[0.022, -0.044], [0.074, -0.044], [0.058, -0.15], [0.046, -0.16], [0.012, -0.156], [0.006, -0.144], [0.018, -0.09]], 0.036, M.wood, 0.008));
  // Gros canon, tube magasin, bagues
  g.add(tube(0.22, 0.72, 0.0165, M.dark, 0.016, 0, 0.0165, 24));
  g.add(tube(0.68, 0.725, 0.0205, M.red, 0.016, 0, 0.0205, 24));
  g.add(new THREE.Mesh(new THREE.CircleGeometry(0.012, 20), M.rubber)).children.at(-1).position.set(0, 0.016, -0.7255);
  g.add(tube(0.22, 0.63, 0.0135, M.steel, -0.018, 0, 0.0135, 20));
  g.add(tube(0.615, 0.645, 0.0165, M.brass, -0.018, 0, 0.0165, 20));
  g.add(rbox(0.036, 0.05, 0.018, M.dark, 0, 0.0, -0.575, 0.005));
  // Organes de visée : cran arrière, bille au bout du canon
  g.add(rbox(0.026, 0.008, 0.014, M.dark, 0, 0.037, -0.02, 0.002));
  for (const s of [-1, 1]) g.add(rbox(0.007, 0.01, 0.014, M.dark, s * 0.0095, 0.0425, -0.02, 0.002));
  const bead = new THREE.Mesh(new THREE.SphereGeometry(0.005, 14, 10), M.brass);
  bead.position.set(0, 0.041, -0.7);
  g.add(bead);
  // Pompe (groupe à part : on la fait coulisser)
  const pump = new THREE.Group();
  pump.add(profile([[0.3, -0.046], [0.296, -0.004], [0.31, 0.004], [0.46, 0.004], [0.474, -0.004], [0.47, -0.046]], 0.058, M.wood, 0.011));
  for (const u of [0.325, 0.355, 0.385, 0.415, 0.445]) pump.add(rbox(0.062, 0.026, 0.009, M.dark, 0, -0.021, -u, 0.003));
  g.add(pump);

  bake(g, detail, [pump]);
  return {
    group: g,
    sight: new THREE.Vector3(0, 0.044, -0.02),
    muzzle: new THREE.Vector3(0, 0.016, -0.74),
    eject: new THREE.Vector3(0.026, 0.01, -0.1),
    grip: new THREE.Vector3(0, -0.1, -0.05),
    fore: new THREE.Vector3(0, -0.02, -0.39),
    hand: { c: [0, -0.092, -0.044], axis: [0, 0.107, -0.018], back: [1, 0, 0], hx: 0.018, hz: 0.025 },
    hand2: { c: [-0.004, -0.028, -0.385], axis: [0, 0, -1], forearm: [-0.5, -0.4, 0.76], hx: 0.029, hz: 0.026, elbow: [-0.1, -0.24, 0.17] },
    pump,
  };
}

// ---------- couteau de combat (vert) ----------
// Manche le long de -z vers l'arrière, lame vers l'avant : dos droit, tranchant qui remonte vers la pointe.
export function buildKnife(detail = true) {
  const M = mats();
  const g = new THREE.Group();
  g.add(profile([[0.0, -0.02], [0.0, 0.016], [0.13, 0.017], ['q', 0.17, 0.014, 0.19, 0.0], ['q', 0.15, -0.02, 0.1, -0.021]], 0.007, M.steel, 0.0025));
  g.add(profile([[0.012, 0.004], [0.012, 0.0125], [0.128, 0.013], [0.14, 0.006]], 0.0095, M.dark, 0.001)); // gouttière
  g.add(rbox(0.02, 0.062, 0.014, M.dark, 0, -0.002, 0.004, 0.006)); // garde
  g.add(rbox(0.026, 0.032, 0.108, M.green, 0, -0.002, 0.062, 0.011));
  for (const z of [0.028, 0.096]) g.add(rbox(0.029, 0.035, 0.01, M.dark, 0, -0.002, z, 0.005));
  g.add(rbox(0.03, 0.038, 0.02, M.brass, 0, -0.002, 0.122, 0.008)); // pommeau

  bake(g, detail);
  return {
    group: g,
    sight: new THREE.Vector3(0, 0, 0),
    muzzle: new THREE.Vector3(0, 0, -0.18),
    grip: new THREE.Vector3(0, -0.002, 0.06),
    fore: null,
    hand: { c: [0, -0.004, 0.06], axis: [0, 0, -1], back: [-0.3, 1, 0], hx: 0.0145, hz: 0.0165, elbow: [-0.28, -0.12, 0.12] },
  };
}

// Même ordre que WEAPONS (weapons.js : WEAPON_ORDER) : fusil, sniper, mitraillette, pistolet, couteau, pompe.
export const BUILDERS = [buildRifle, buildSniper, buildSmg, buildPistol, buildKnife, buildShotgun];

// Position de chaque arme dans la vue (repère de la caméra) : hanche, distance de visée, échelle, orientation.
export const VIEWMODEL = {
  // hip : position de l'arme à la hanche (repère caméra) ; les mains doivent rester visibles en bas à droite
  // hipScale : taille à la hanche (l'arme cache moins l'écran), elle reprend sa taille en visant
  ar: { hip: [0.113, -0.103, -0.25], hipScale: 0.76, adsDist: 0.24, scale: 0.95, rotY: 0.06, rotZ: 0.03 },
  sniper: { hip: [0.116, -0.11, -0.27], hipScale: 0.74, adsDist: 0.12, scale: 0.85, rotY: 0.05, rotZ: 0.03 },
  smg: { hip: [0.1, -0.1, -0.29], hipScale: 0.88, adsDist: 0.2, scale: 1, rotY: 0.07, rotZ: 0.03 },
  pistol: { hip: [0.105, -0.085, -0.42], hipScale: 0.88, adsDist: 0.3, scale: 0.92, rotY: 0.3, rotZ: 0.05 },
  knife: { hip: [0.15, -0.075, -0.42], adsDist: 0.3, scale: 1, rotY: 1.35, rotX: 0, rotZ: -0.06 }, // couteau classique : lame vers la gauche, poing fermé, avant-bras vers le bas
  shotgun: { hip: [0.113, -0.103, -0.25], hipScale: 0.76, adsDist: 0.26, scale: 0.95, rotY: 0.06, rotZ: 0.03 },
};

// ---------- bras (vue à la première personne) ----------
// Tronçon de manche de a vers b, plus large du côté du coude.
function beam(mat, r0, r1, a, b) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, a.distanceTo(b), 24), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  return m;
}
// ---------- mains : une simple boule qui enserre la poignée (pas de doigts) ----------
// spec : c (centre de la prise), axis (direction de la poignée), back (dos de la main) ou forearm
// (direction du coude), hx/hz (demi-épaisseurs de la poignée, côté dos / côté poignet).
const FIST = 0.017; // épaisseur du poing autour de la poignée
let FIST_MAT = null;
function placeHand(spec, left) {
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
  const ry = spec.hx + FIST, rz = spec.hz + FIST;
  FIST_MAT ??= new THREE.MeshStandardMaterial({ color: 0xcdc5b4, roughness: 0.7 }); // gants blancs, comme le pilote de Turbo
  const g = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), FIST_MAT);
  g.scale.set(0.036, ry, rz); // x : largeur de la main le long de la poignée
  g.quaternion.setFromRotationMatrix(basis);
  g.position.set(...spec.c);
  // poignet : à l'arrière de la boule, côté coude
  const wrist = new THREE.Vector3(0, 0, rz * 0.7).applyMatrix4(basis).add(g.position);
  return { group: g, wrist };
}

export function buildArms(gun, teamColor) {
  const g = new THREE.Group();
  // Manche assombrie : la couleur vive attirait l'œil avant l'adversaire.
  const sleeve = new THREE.MeshStandardMaterial({ color: new THREE.Color(teamColor ?? 0x3060c0).multiplyScalar(0.18), roughness: 0.7 });
  const arm = (spec, mirror, elbowOff) => {
    const h = placeHand(spec, mirror);
    g.add(h.group);
    const elbow = new THREE.Vector3(...spec.c).add(new THREE.Vector3(...elbowOff));
    const dir = elbow.clone().sub(h.wrist).normalize(), at = (d) => h.wrist.clone().addScaledVector(dir, d);
    // Revers du gant (bourrelet blanc), puis manche de veste aux couleurs de l'équipe
    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.027, 0.0105, 14, 28), FIST_MAT);
    cuff.position.copy(at(0.014));
    cuff.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    g.add(cuff, beam(sleeve, 0.03, 0.043, at(0.014), elbow.clone().addScaledVector(dir, 0.05)));
  };
  if (gun.hand) arm(gun.hand, false, gun.hand.elbow ?? [0.11, -0.2, 0.3]);
  if (gun.hand2) arm(gun.hand2, true, gun.hand2.elbow ?? [-0.2, -0.16, 0.3]);
  bake(g, true);
  return { group: g, dispose() { sleeve.dispose(); } };
}

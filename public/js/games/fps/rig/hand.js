// Rig : main stylisée low-poly (paume, 4 doigts à 2 phalanges, pouce à 2 phalanges), poses et gants.
//
// Repère de la main (main droite ; la gauche est son miroir exact en x) :
//   origine = articulation du poignet, doigts vers -z, dos de la main vers +y (paume vers -y),
//   pouce du côté -x pour la main droite (+x pour la gauche). Unités : mètres, taille réelle (~9 cm de large).
// Fléchir un doigt (valeur positive) le replie vers la paume.
import * as THREE from '../../../../vendor/three.min.js';
import { rigMaterial, part, shade } from './materials.js';

// 8 teintes de peau (de très claire à très foncée).
export const SKIN_TONES = [0xf3d2bd, 0xe8b996, 0xd9a074, 0xc2875e, 0xa86f48, 0x8a5636, 0x6b4029, 0x4a2c1c];

// 6 types de gants.
//   cover : parties couvertes ('palm' paume+dos, 'prox' 1re phalange, 'dist' 2e phalange)
//   plates : plaques sur les jointures, back : plaque sur le dos, cuff : revers au poignet, wrap : bandes
export const GLOVE_TYPES = {
  aucun: { name: 'Mains nues', cover: [] },
  mitaines: { name: 'Mitaines', cover: ['palm', 'prox'], cuff: true },
  complet: { name: 'Gants complets', cover: ['palm', 'prox', 'dist'], cuff: true },
  tactique: { name: 'Gants tactiques', cover: ['palm', 'prox', 'dist'], cuff: true, plates: true, back: true, tips: true },
  coque: { name: 'Gants à coque', cover: ['palm', 'prox', 'dist'], cuff: true, plates: true, back: true, shell: true },
  bandages: { name: 'Bandages', cover: [], wrap: true },
};

// Doigts : position de l'articulation (x pour la main droite), longueurs [1re, 2e phalange], largeur, épaisseur.
const FINGERS = {
  index: { x: -0.0285, z: -0.090, len: [0.042, 0.036], w: 0.0180, h: 0.0185, spread: 0.13 },
  middle: { x: -0.0095, z: -0.093, len: [0.047, 0.038], w: 0.0185, h: 0.0190, spread: 0.03 },
  ring: { x: 0.0095, z: -0.091, len: [0.044, 0.035], w: 0.0175, h: 0.0180, spread: -0.06 },
  pinky: { x: 0.0285, z: -0.085, len: [0.034, 0.028], w: 0.0155, h: 0.0160, spread: -0.16 },
};
export const FINGER_NAMES = ['index', 'middle', 'ring', 'pinky'];
const THUMB = { root: [-0.034, -0.009, -0.024], len: [0.040, 0.032], w: 0.0215, h: 0.0205 };
const PALM = { w: 0.082, h: 0.029, d: 0.088, z: -0.050 };

// ---------- poses ----------
// Une pose : flexion [base, bout] de chaque doigt (radians), écart des doigts (0 à 1),
// pouce [écart, rotation vers la paume, flexion base, flexion bout].
const P = (index, middle, ring, pinky, thumb, spread = 0.2) => ({ index, middle, ring, pinky, thumb, spread });
export const HAND_POSES = {
  repos: P([0.25, 0.30], [0.30, 0.35], [0.36, 0.42], [0.42, 0.48], [0.15, 0.25, 0.15, 0.20], 0.25),
  ouverte: P([0, 0], [0, 0], [0, 0], [0, 0], [0.55, 0, 0, 0], 0.8),
  poing: P([1.55, 1.75], [1.6, 1.75], [1.6, 1.75], [1.55, 1.7], [-0.15, 1.0, 0.55, 0.75], 0),
  // poignée pistolet : index sur la détente, 3 doigts enroulés, pouce de l'autre côté
  // (angles des 3 doigts calculés par wrapAround sur une poignée de 32 mm)
  poignee: P([0.62, 1.05], [1.32, 1.2], [1.28, 1.04], [1.16, 0.52], [-0.25, -0.2, 0.2, 0], 0),
  // index tendu le long de la carcasse (doigt hors détente)
  securite: P([0.08, 0.05], [1.32, 1.2], [1.28, 1.04], [1.16, 0.52], [-0.25, -0.2, 0.2, 0], 0),
  // garde-main : main en C qui soutient le canon par dessous
  gardemain: P([0.95, 0.75], [1.05, 0.8], [1.12, 0.85], [1.2, 0.9], [0.35, 0.55, 0.25, 0.15], 0.15),
  // pompe : main fermée autour de la pompe
  pompe: P([1.26, 1.0], [1.32, 1.2], [1.28, 1.04], [1.16, 0.52], [-0.25, -0.2, 0.2, 0], 0),
  // couteau : prise en poing, pouce replié sur le dessus
  couteau: P([1.45, 1.6], [1.5, 1.65], [1.55, 1.7], [1.55, 1.7], [-0.1, 0.75, 0.4, 0.5], 0),
  // chargeur tenu entre le pouce et les doigts
  chargeur: P([0.85, 0.9], [0.9, 0.95], [0.95, 1.0], [1.0, 1.05], [0.45, 0.75, 0.3, 0.25], 0.1),
  pointe: P([0.05, 0.05], [1.55, 1.75], [1.6, 1.75], [1.55, 1.7], [-0.1, 0.95, 0.5, 0.6], 0),
};

const lerp = (a, b, t) => a + (b - a) * t;
// Mélange de deux poses (t de 0 à 1) : sert aux transitions et aux animations.
export function blendPose(a, b, t) {
  const out = { spread: lerp(a.spread ?? 0, b.spread ?? 0, t), thumb: a.thumb.map((v, i) => lerp(v, b.thumb[i], t)) };
  for (const f of FINGER_NAMES) out[f] = [lerp(a[f][0], b[f][0], t), lerp(a[f][1], b[f][1], t)];
  return out;
}
export const copyPose = (p) => blendPose(p, p, 0);

// ---------- construction ----------
// opts : side 'right' | 'left', skin (couleur), glove (clé de GLOVE_TYPES), gloveColor, accent (plaques, revers)
export function createHand(opts = {}) {
  const side = opts.side === 'left' ? -1 : 1; // miroir en x pour la main gauche
  const root = new THREE.Group();
  root.name = side > 0 ? 'mainDroite' : 'mainGauche';
  const parts = []; // { mesh, role } : role = 'palm' | 'prox' | 'dist' | 'nail' | détails de gant
  const add = (parent, mesh, role) => { parent.add(mesh); parts.push({ mesh, role }); mesh.castShadow = true; return mesh; };
  const M0 = rigMaterial(0xffffff); // provisoire : setSkin / setGlove posent les vrais matériaux

  // Paume : bloc principal + coussinet du pouce (éminence) côté paume + arête des jointures sur le dos.
  const palm = new THREE.Group();
  root.add(palm);
  add(palm, part(PALM.w, PALM.h, PALM.d, M0, 0, 0, PALM.z, 0.006), 'palm');
  add(palm, part(0.034, 0.014, 0.052, M0, side * -0.021, -0.017, -0.034, 0.005), 'palm');
  add(palm, part(0.04, 0.012, 0.036, M0, side * 0.019, -0.015, -0.068, 0.004), 'palm'); // coussinet sous les doigts
  add(palm, part(0.078, 0.008, 0.014, M0, 0, 0.016, -0.086, 0.003), 'palm'); // jointures (dos)
  // Talon de la main / poignet (petit bloc qui fait la jonction avec l'avant-bras)
  add(palm, part(0.062, 0.026, 0.02, M0, 0, -0.001, 0.0, 0.006), 'palm');

  // Détails de gant (cachés selon le type)
  const plates = [];
  const backPlate = add(palm, part(0.052, 0.006, 0.04, M0, side * 0.002, 0.0175, -0.046, 0.003), 'back');
  const cuff = add(palm, part(0.074, 0.036, 0.026, M0, 0, 0, 0.012, 0.006), 'cuff');
  const strap = add(palm, part(0.076, 0.03, 0.009, M0, 0, 0.0005, -0.012, 0.003), 'cuff'); // sangle velcro
  const wraps = [
    add(palm, part(0.085, 0.031, 0.012, M0, 0, 0, -0.03, 0.004), 'wrap'),
    add(palm, part(0.084, 0.031, 0.011, M0, 0, 0, -0.058, 0.004), 'wrap'),
    add(palm, part(0.066, 0.028, 0.013, M0, 0, 0, 0.004, 0.004), 'wrap'),
  ];

  // Doigts : base (articulation de la paume) -> segment 1 -> mid (articulation) -> segment 2 + ongle
  const fingers = {};
  for (const name of FINGER_NAMES) {
    const F = FINGERS[name];
    const base = new THREE.Group();
    base.position.set(side * F.x, -0.002, F.z);
    palm.add(base);
    const [l1, l2] = F.len;
    // Le segment déborde un peu en arrière de son articulation : pas de trou quand le doigt se plie.
    add(base, part(F.w, F.h, l1 + 0.006, M0, 0, 0, -l1 / 2 + 0.003, 0.0035), 'prox');
    const mid = new THREE.Group();
    mid.position.set(0, 0, -l1);
    base.add(mid);
    add(mid, part(F.w * 0.96, F.h * 0.94, l2 + 0.004, M0, 0, 0, -l2 / 2 + 0.002, 0.0035, 0.82), 'dist');
    add(mid, part(F.w * 0.56, 0.003, 0.012, M0, 0, F.h * 0.38, -l2 + 0.009, 0.001, 0.9), 'nail');
    // Plaque de jointure (gants tactiques / à coque) et coque sur la 1re phalange
    plates.push(add(base, part(F.w * 0.86, 0.006, 0.014, M0, 0, F.h / 2 + 0.002, -0.006, 0.002), 'plate'));
    plates.push(add(base, part(F.w * 0.9, 0.005, l1 * 0.55, M0, 0, F.h / 2 + 0.0015, -l1 * 0.55, 0.002), 'shell'));
    // Bout de doigt renforcé (gants tactiques)
    add(mid, part(F.w * 0.98, F.h * 0.6, 0.011, M0, 0, -F.h * 0.22, -l2 + 0.006, 0.003, 0.9), 'tip');
    fingers[name] = { base, mid, spread: F.spread };
  }

  // Pouce : racine orientée (vers l'avant, l'extérieur et la paume) -> base -> mid
  const thumbRoot = new THREE.Group();
  thumbRoot.position.set(side * THUMB.root[0], THUMB.root[1], THUMB.root[2]);
  thumbRoot.rotation.order = 'YZX';
  palm.add(thumbRoot);
  const thumbBase = new THREE.Group();
  thumbRoot.add(thumbBase);
  const [t1, t2] = THUMB.len;
  add(thumbBase, part(THUMB.w, THUMB.h, t1 + 0.008, M0, 0, 0, -t1 / 2 + 0.004, 0.0045), 'prox');
  const thumbMid = new THREE.Group();
  thumbMid.position.set(0, 0, -t1);
  thumbBase.add(thumbMid);
  add(thumbMid, part(THUMB.w * 0.95, THUMB.h * 0.92, t2 + 0.004, M0, 0, 0, -t2 / 2 + 0.002, 0.004, 0.84), 'dist');
  add(thumbMid, part(THUMB.w * 0.56, 0.003, 0.012, M0, 0, THUMB.h * 0.38, -t2 + 0.009, 0.001, 0.9), 'nail');
  add(thumbMid, part(THUMB.w * 0.98, THUMB.h * 0.6, 0.011, M0, 0, -THUMB.h * 0.22, -t2 + 0.006, 0.003, 0.9), 'tip');
  plates.push(add(thumbBase, part(THUMB.w * 0.86, 0.006, 0.016, M0, 0, THUMB.h / 2 + 0.002, -t1 * 0.45, 0.002), 'plate'));

  // ---------- apparence ----------
  let skin = opts.skin ?? SKIN_TONES[2];
  let gloveKey = GLOVE_TYPES[opts.glove] ? opts.glove : 'aucun';
  let gloveColor = opts.gloveColor ?? 0x2b2e33;
  let accent = opts.accent ?? 0x5a6170;

  function apply() {
    const G = GLOVE_TYPES[gloveKey];
    const cover = new Set(G.cover);
    const mSkin = rigMaterial(skin, 'skin');
    const mNail = rigMaterial(shade(skin, 0.35), 'nail');
    const mGlove = rigMaterial(gloveColor, G.shell ? 'leather' : 'cloth');
    const mPalm = rigMaterial(shade(gloveColor, -0.25), 'leather');
    const mAccent = rigMaterial(accent, 'plate');
    const mWrap = rigMaterial(0xe9e2d2, 'cloth');
    for (const { mesh, role } of parts) {
      let mat = mSkin, show = true;
      if (role === 'palm' || role === 'prox' || role === 'dist') mat = cover.has(role) ? mGlove : mSkin;
      else if (role === 'nail') { mat = mNail; show = !cover.has('dist'); }
      else if (role === 'plate') { mat = mAccent; show = !!G.plates; }
      else if (role === 'shell') { mat = mAccent; show = !!G.shell; }
      else if (role === 'back') { mat = mAccent; show = !!G.back; }
      else if (role === 'tip') { mat = mPalm; show = !!G.tips; }
      else if (role === 'cuff') { mat = mesh === strap ? mAccent : mPalm; show = !!G.cuff; }
      else if (role === 'wrap') { mat = mWrap; show = !!G.wrap; }
      mesh.material = mat;
      mesh.visible = show;
    }
    // La paume des gants (côté intérieur) est en cuir plus foncé : le coussinet et le bloc sous les doigts.
    if (cover.has('palm')) { parts[1].mesh.material = mPalm; parts[2].mesh.material = mPalm; }
  }

  // ---------- pose ----------
  const pose = copyPose(HAND_POSES.repos);
  function setPose(p) {
    for (const name of FINGER_NAMES) {
      const f = fingers[name], [a, b] = p[name];
      f.base.rotation.set(-a, side * f.spread * (0.4 + (p.spread ?? 0)), 0);
      f.mid.rotation.set(-b, 0, 0);
      pose[name][0] = a; pose[name][1] = b;
    }
    const [ab, roll, c1, c2] = p.thumb;
    // Repos du pouce : pointé vers l'avant-extérieur, un peu sous la paume, tourné vers les doigts.
    thumbRoot.rotation.set(-0.3 - roll * 0.2, side * (0.42 + ab), side * (0.5 + roll));
    thumbBase.rotation.set(-c1, 0, 0);
    thumbMid.rotation.set(-c2, 0, 0);
    pose.thumb = [...p.thumb];
    pose.spread = p.spread ?? 0;
  }

  // ---------- enroulement automatique autour d'une poignée ----------
  // cyl : { center: [x, y, z], axis: [x, y, z], radius } dans le repère de la main.
  // Chaque phalange se plie jusqu'à toucher la surface (premier contact), le bout ensuite.
  // digits : doigts à enrouler ('thumb' compris) ; les autres gardent la pose de départ.
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _p = new THREE.Vector3(), _inv = new THREE.Matrix4();
  function segDist(group, len, C, A, tipOnly) {
    // Distance minimale entre l'axe de la poignée et l'axe de la phalange (échantillonné), ou de son bout seul.
    group.updateMatrixWorld(true);
    let best = Infinity;
    for (let i = tipOnly ? 8 : 1; i <= 8; i++) {
      _p.set(0, 0, (-len * i) / 8).applyMatrix4(group.matrixWorld).applyMatrix4(_inv);
      _a.subVectors(_p, C);
      const d = _b.copy(_a).addScaledVector(A, -_a.dot(A)).length();
      if (d < best) best = d;
    }
    return best;
  }
  function solveJoint(group, len, setAngle, C, A, R, lo, hi, tipOnly = false) {
    let bestA = lo, bestE = Infinity;
    for (let a = lo; a <= hi + 1e-9; a += 0.02) {
      setAngle(a);
      const d = segDist(group, len, C, A, tipOnly);
      if (d <= R) return a; // premier contact
      if (d - R < bestE) { bestE = d - R; bestA = a; }
    }
    setAngle(bestA);
    group.updateMatrixWorld(true);
    return bestA;
  }
  function wrapAround(cyl, digits = ['index', 'middle', 'ring', 'pinky', 'thumb'], start = pose) {
    setPose(start);
    root.updateMatrixWorld(true);
    _inv.copy(root.matrixWorld).invert();
    const C = new THREE.Vector3(...cyl.center), A = new THREE.Vector3(...cyl.axis).normalize();
    const out = copyPose(start);
    for (const name of digits) {
      const isT = name === 'thumb';
      const base = isT ? thumbBase : fingers[name].base, mid = isT ? thumbMid : fingers[name].mid;
      const [l1, l2] = isT ? THUMB.len : FINGERS[name].len;
      const R = cyl.radius + (isT ? THUMB.h : FINGERS[name].h) / 2;
      const keepY = base.rotation.y;
      const a = solveJoint(base, l1, (v) => base.rotation.set(-v, keepY, 0), C, A, R, -0.2, 1.9);
      mid.rotation.set(0, 0, 0);
      // La 2e phalange s'enroule jusqu'à ce que le bout du doigt touche la surface.
      const b = solveJoint(mid, l2, (v) => mid.rotation.set(-v, 0, 0), C, A, R, 0, 1.9, true);
      if (isT) { out.thumb[2] = +a.toFixed(3); out.thumb[3] = +b.toFixed(3); } else out[name] = [+a.toFixed(3), +b.toFixed(3)];
    }
    setPose(out);
    return out;
  }

  // Position (repère de la main) du bout d'un doigt : utile pour vérifier qu'une pose touche bien l'arme.
  const tipPoint = (name) => {
    const g = name === 'thumb' ? thumbMid : fingers[name].mid;
    const len = name === 'thumb' ? t2 : FINGERS[name].len[1];
    root.updateMatrixWorld(true);
    return g.localToWorld(new THREE.Vector3(0, 0, -len));
  };

  apply();
  setPose(HAND_POSES.repos);

  return {
    root,
    side,
    joints: { palm, fingers, thumb: { root: thumbRoot, base: thumbBase, mid: thumbMid } },
    get pose() { return copyPose(pose); },
    setPose,
    wrapAround,
    tipPoint,
    setSkin(c) { skin = c; apply(); },
    setGlove(type, color = gloveColor, acc = accent) { gloveKey = GLOVE_TYPES[type] ? type : 'aucun'; gloveColor = color; accent = acc; apply(); },
    get glove() { return gloveKey; },
    // Nombre de triangles affichés (budget).
    triangles() { return parts.reduce((n, { mesh }) => n + (mesh.visible ? mesh.geometry.attributes.position.count / 3 : 0), 0); },
    // Géométries et matériaux sont partagés (caches) : rien à libérer ici.
    dispose() { root.removeFromParent(); },
  };
}

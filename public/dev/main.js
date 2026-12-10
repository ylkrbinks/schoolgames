// Démo de l'étape 1 : la main seule, ses poses, ses teintes et ses gants.
import * as THREE from '../vendor/three.min.js';
import { createHand, HAND_POSES, SKIN_TONES, GLOVE_TYPES, FINGER_NAMES, blendPose, copyPose } from '../js/games/fps/rig/hand.js';
import { RIM } from '../js/games/fps/rig/materials.js';

const $ = (id) => document.getElementById(id);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };

// ---------- scène ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2030);
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.01, 10);
scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3226, 1.3));
const sun = new THREE.DirectionalLight(0xfff1dc, 2.2);
sun.position.set(0.4, 0.9, 0.5);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -0.25, right: 0.25, top: 0.25, bottom: -0.25, near: 0.1, far: 3 });
scene.add(sun);
const back = new THREE.DirectionalLight(0x9fc4ff, 1.1);
back.position.set(-0.6, 0.3, -0.8);
scene.add(back);
const floor = new THREE.Mesh(new THREE.CircleGeometry(0.4, 40), new THREE.MeshStandardMaterial({ color: 0x262c3b, roughness: 1 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.11;
floor.receiveShadow = true;
scene.add(floor);

// ---------- mains ----------
const hands = {
  right: createHand({ side: 'right' }),
  left: createHand({ side: 'left' }),
};
hands.right.root.position.set(0.075, 0, 0.04);
hands.left.root.position.set(-0.075, 0, 0.04);
const GRIP = { center: [0, -0.045, -0.078], axis: [1, 0, 0], radius: 0.016 };
// Poignée d'essai (cylindre en travers de la paume) pour juger si la main « tient » quelque chose.
const gripMat = new THREE.MeshStandardMaterial({ color: 0x30343c, roughness: 0.6, flatShading: true });
for (const h of Object.values(hands)) {
  const g = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.13, 10), gripMat);
  g.rotation.z = Math.PI / 2;
  g.position.set(...GRIP.center);
  g.castShadow = true;
  h.root.add(g);
  h.grip = g;
  scene.add(h.root);
}
let shown = 'both';
let state = { skin: SKIN_TONES[2], glove: 'aucun', gloveColor: 0x2b2e33 };

// ---------- interface ----------
const sides = [['right', 'Droite'], ['left', 'Gauche'], ['both', 'Les deux']];
for (const [k, t] of sides) {
  const b = el('button', k === shown ? 'on' : '', t);
  b.onclick = () => { shown = k; [...$('sides').children].forEach((x) => x.classList.toggle('on', x === b)); layout(); };
  $('sides').append(b);
}
function layout() {
  hands.right.root.visible = shown !== 'left';
  hands.left.root.visible = shown !== 'right';
  hands.right.root.position.x = shown === 'both' ? 0.075 : 0;
  hands.left.root.position.x = shown === 'both' ? -0.075 : 0;
}

let target = copyPose(HAND_POSES.repos), from = copyPose(target), cur = copyPose(target), t = 1, poseName = 'repos';
function goPose(name) {
  poseName = name;
  from = copyPose(cur);
  target = copyPose(HAND_POSES[name]);
  t = 0;
  [...$('poses').children].forEach((x) => x.classList.toggle('on', x.dataset.k === name));
}
for (const name of Object.keys(HAND_POSES)) {
  const b = el('button', name === poseName ? 'on' : '', name);
  b.dataset.k = name;
  b.onclick = () => { cycling = false; $('cycle').classList.remove('on'); goPose(name); };
  $('poses').append(b);
}
let cycling = false, cycleT = 0;
$('cycle').onclick = () => { cycling = !cycling; $('cycle').classList.toggle('on', cycling); cycleT = 0; };
// Enroulement automatique : chaque phalange se plie jusqu'au contact avec la poignée.
function squeeze(withIndex) {
  cycling = false; $('cycle').classList.remove('on');
  const start = copyPose(HAND_POSES.poing);
  start.index = withIndex ? [0, 0] : [0.62, 1.05];
  start.thumb = [-0.25, -0.2, 0, 0];
  const digits = withIndex ? ['index', 'middle', 'ring', 'pinky', 'thumb'] : ['middle', 'ring', 'pinky', 'thumb'];
  for (const f of ['middle', 'ring', 'pinky']) start[f] = [0, 0];
  const p = hands.right.wrapAround(GRIP, digits, start);
  from = copyPose(cur); target = p; t = 0; poseName = withIndex ? 'serrée (calculée)' : 'détente (calculée)';
  [...$('poses').children].forEach((x) => x.classList.remove('on'));
  console.log('pose calculée', JSON.stringify(p));
  return p;
}
const row2 = $('cycle').parentElement;
const bs = el('button', null, 'Serrer (auto)'); bs.onclick = () => squeeze(true);
const bt = el('button', null, 'Index sur détente (auto)'); bt.onclick = () => squeeze(false);
row2.append(bs, bt);
let gripOn = true;
$('grip').onclick = () => { gripOn = !gripOn; $('grip').textContent = `Poignée : ${gripOn ? 'oui' : 'non'}`; };

SKIN_TONES.forEach((c, i) => {
  const b = el('button', 'sw' + (i === 2 ? ' on' : ''));
  b.style.background = '#' + c.toString(16).padStart(6, '0');
  b.onclick = () => { state.skin = c; [...$('skins').children].forEach((x) => x.classList.toggle('on', x === b)); for (const h of Object.values(hands)) h.setSkin(c); };
  $('skins').append(b);
});
for (const [k, g] of Object.entries(GLOVE_TYPES)) { const o = el('option', null, g.name); o.value = k; $('glove').append(o); }
$('glove').onchange = () => { state.glove = $('glove').value; applyGlove(); };
const GCOL = [0x2b2e33, 0x4a4f3a, 0x6e5a42, 0x7a2f35, 0x2c3e66, 0xd8d4c8];
GCOL.forEach((c, i) => {
  const b = el('button', 'sw' + (i === 0 ? ' on' : ''));
  b.style.background = '#' + c.toString(16).padStart(6, '0');
  b.onclick = () => { state.gloveColor = c; [...$('gcolors').children].forEach((x) => x.classList.toggle('on', x === b)); applyGlove(); };
  $('gcolors').append(b);
});
function applyGlove() { for (const h of Object.values(hands)) h.setGlove(state.glove, state.gloveColor, 0x5c6473); }

// Curseurs : ils modifient la pose « libre » (on part de la pose affichée).
const sliders = [];
const slider = (label, get, set, min, max) => {
  const row = el('label', 's');
  const inp = el('input'); inp.type = 'range'; inp.min = min; inp.max = max; inp.step = 0.01;
  const out = el('span');
  inp.oninput = () => { cycling = false; t = 1; set(cur, +inp.value); target = copyPose(cur); out.textContent = (+inp.value).toFixed(2); };
  row.append(el('span', null, label), inp, out);
  $('sliders').append(row);
  sliders.push(() => { inp.value = get(cur); out.textContent = get(cur).toFixed(2); });
};
const FR = { index: 'Index', middle: 'Majeur', ring: 'Annulaire', pinky: 'Auriculaire' };
for (const f of FINGER_NAMES) {
  slider(`${FR[f]} base`, (p) => p[f][0], (p, v) => { p[f][0] = v; }, -0.3, 1.8);
  slider(`${FR[f]} bout`, (p) => p[f][1], (p, v) => { p[f][1] = v; }, 0, 1.9);
}
slider('Écart', (p) => p.spread, (p, v) => { p.spread = v; }, 0, 1);
['écart', 'rotation', 'base', 'bout'].forEach((n, i) => slider(`Pouce ${n}`, (p) => p.thumb[i], (p, v) => { p.thumb[i] = v; }, -0.6, 1.6));

let wire = false;
$('wire').onclick = () => {
  wire = !wire;
  $('wire').classList.toggle('on', wire);
  const mats = new Set();
  scene.traverse((o) => { if (o.isMesh && o.material !== floor.material) mats.add(o.material); });
  mats.forEach((m) => { m.wireframe = wire; });
};
$('rim').onclick = () => { RIM.strength.value = RIM.strength.value ? 0 : 0.22; $('rim').textContent = `Liseré : ${RIM.strength.value ? 'oui' : 'non'}`; };

// ---------- caméra orbitale minimale ----------
let yaw = 0.7, pitch = 0.5, dist = 0.55, drag = null;
renderer.domElement.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; });
addEventListener('pointerup', () => { drag = null; });
addEventListener('pointermove', (e) => {
  if (!drag) return;
  yaw -= (e.clientX - drag[0]) * 0.008;
  pitch = Math.max(-1.3, Math.min(1.4, pitch + (e.clientY - drag[1]) * 0.008));
  drag = [e.clientX, e.clientY];
});
renderer.domElement.addEventListener('wheel', (e) => { dist = Math.max(0.2, Math.min(1.5, dist * (1 + Math.sign(e.deltaY) * 0.1))); e.preventDefault(); }, { passive: false });
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight); });

// ---------- boucle ----------
const names = Object.keys(HAND_POSES);
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (cycling) {
    cycleT += dt;
    if (cycleT > 1.4) { cycleT = 0; goPose(names[(names.indexOf(poseName) + 1) % names.length]); }
  }
  if (t < 1) {
    t = Math.min(1, t + dt / 0.28);
    const k = t * t * (3 - 2 * t);
    cur = blendPose(from, target, k);
    sliders.forEach((s) => s());
  }
  for (const h of Object.values(hands)) { h.setPose(cur); h.grip.visible = gripOn; }
  camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
  camera.lookAt(0, -0.015, -0.03);
  renderer.render(scene, camera);
  const tri = hands.right.triangles();
  $('stats').textContent = `pose : ${poseName}\ntriangles / main : ${tri}\ndraw calls : ${renderer.info.render.calls}`;
  window.__demo = { squeeze, hands, scene, renderer, camera, goPose, setView: (y, p, d) => { yaw = y; pitch = p; dist = d; }, applyGlove, state, setCycle: (v) => { cycling = v; } };
  requestAnimationFrame(frame);
}
layout();
applyGlove();
sliders.forEach((s) => s());
requestAnimationFrame(frame);

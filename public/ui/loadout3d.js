// Arène — aperçu 3D de l'écran Équipement : l’arme (modèles du jeu, guns.js) sur un plateau
// qui tourne doucement ; on la fait tourner à la souris, bouton « Inspecter » = un tour complet avec rebond.
// Mode économie / animations réduites : une image fixe, redessinée seulement quand on change d'arme ou qu'on la tourne.
import * as THREE from '../vendor/three.min.js';
import { RoomEnvironment } from '../vendor/three-addons.js';
import { BUILDERS } from '../js/games/fps/guns.js';

export function mountPreview(canvas, { still = false, lowPower = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.5;
  scene.add(new THREE.HemisphereLight(0xdcd0ff, 0x2a1060, 1.0));
  const key = new THREE.DirectionalLight(0xfff1dc, 1.8);
  key.position.set(1, 2, 2);
  scene.add(key);
  const rimPink = new THREE.DirectionalLight(0xff3d9a, 2.2);
  rimPink.position.set(2, 0.5, -2);
  scene.add(rimPink);
  const rimCyan = new THREE.DirectionalLight(0x19cfff, 2.2);
  rimCyan.position.set(-2, 0.6, -1.5);
  scene.add(rimCyan);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.01, 20);
  camera.position.set(0, 0.12, 1.25);
  camera.lookAt(0, 0, 0);

  const turn = new THREE.Group(); // tourne (souris, inspection)
  scene.add(turn);
  let model = null;

  function setWeapon(wi) {
    if (model) turn.remove(model.group); // géométries partagées (caches des modèles) : on ne les libère pas
    model = BUILDERS[wi](true);
    const g = model.group;
    g.rotation.set(0, Math.PI / 2, 0); // canon vers la droite de l'écran
    g.updateMatrixWorld(true);
    // centrer et mettre à la même taille apparente, quelle que soit l'arme (mesurée sans les mains)
    const box = new THREE.Box3().setFromObject(g);
    const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
    const k = 0.62 / Math.max(size.x, size.y * 1.8, 0.2);
    g.scale.setScalar(k);
    g.position.copy(mid).multiplyScalar(-k);
    turn.add(g);
    pop = 1;
    draw();
  }

  // ---------- rotation à la souris ----------
  let yaw = -0.35, pitch = 0.08, vy = 0, drag = null, idle = 0, spin = 0, pop = 0;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; canvas.setPointerCapture(e.pointerId); idle = 0; });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag = { x: e.clientX, y: e.clientY };
    yaw += dx * 0.01; pitch = Math.max(-0.6, Math.min(0.6, pitch + dy * 0.006));
    vy = dx * 0.01;
    draw();
  });
  const up = () => { drag = null; idle = 0; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);

  // ---------- taille ----------
  function resize() {
    // taille de mise en page (clientWidth), pas getBoundingClientRect : celle-ci est réduite pendant
    // l'animation d'apparition (scale), ce qui donnait une image trop petite, étirée, donc floue
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // reculer la caméra si le cadre est étroit : l'arme (0,62 de long, en biais) doit toujours tenir dedans
    const dist = Math.max(1.25, 0.82 / (2 * Math.tan((camera.fov * Math.PI) / 360) * camera.aspect));
    camera.position.set(0, 0.12 * dist / 1.25, dist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    draw();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  // ---------- boucle ----------
  let raf = 0, last = performance.now();
  function draw() {
    const s = spin > 0 ? easeOutBack(1 - spin) * Math.PI * 2 : 0;
    turn.rotation.set(pitch, yaw + s, 0);
    const p = pop > 0 ? 1 + Math.sin(pop * Math.PI) * 0.06 : 1;
    turn.scale.setScalar(p);
    renderer.render(scene, camera);
  }
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!drag) {
      idle += dt;
      vy *= 0.9;
      yaw += vy + (idle > 1.5 ? dt * 0.35 : 0); // reprend sa rotation lente après 1,5 s sans toucher
    }
    if (spin > 0) spin = Math.max(0, spin - dt / 1.1);
    if (pop > 0) pop = Math.max(0, pop - dt * 3);
    draw();
    raf = requestAnimationFrame(frame);
  }
  if (!still) raf = requestAnimationFrame(frame);

  return {
    setWeapon,
    inspect() {
      if (still) { yaw += Math.PI / 2; draw(); return; } // image fixe : quart de tour
      spin = 1; idle = 0;
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      scene.environment?.dispose();
      pmrem.dispose();
      renderer.dispose();
    },
  };
}

const easeOutBack = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);

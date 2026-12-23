// Accueil : l'objet 3D du jeu choisi, posé sur le socle (kart du Turbo, arme de l'Arène, cartes Chromo, bombe).
// Les modèles viennent des jeux eux-mêmes. Rendu à la demande (pas de boucle permanente) : une courte entrée
// quand on change de jeu, puis l'objet suit un peu la souris. Animations réduites : une seule image fixe.
import * as THREE from '../vendor/three.min.js';
import { RoomEnvironment } from '../vendor/three-addons.js';
import { buildCar } from './games/course/build.js';
import { buildRifle } from './games/fps/guns.js';

const GAME_HEX = { cartes: 0x2fae78, bombe: 0x8a5cf0, course: 0xe8552f, fps: 0x22b5c9 };
const BASE_YAW = { course: -0.65 + Math.PI, fps: 1.2, cartes: -0.35, bombe: 0.3 };
const SIZE = { course: 2.15, fps: 2.7, cartes: 1.9, bombe: 1.75 };

export function mountObjects(canvas, { still = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // reflets de studio
  pmrem.dispose();
  scene.add(new THREE.HemisphereLight(0xe4e6ee, 0x1a1a1f, 0.6));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(-2, 4, 4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 3.2); // contre-jour à la couleur du jeu
  rim.position.set(3, 2, -3);
  scene.add(rim);

  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 50);
  camera.position.set(0, 1.55, 6.2);
  camera.lookAt(0, 0.62, 0);

  const holder = new THREE.Group();
  scene.add(holder);
  const cache = {};
  let cur = null, id = null, t0 = 0, mouse = 0, yaw = 0, raf = 0;

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    kick();
  }
  function frame(now) {
    raf = 0;
    const k = still ? 1 : Math.min(1, (now - t0) / 650);
    const e = 1 - Math.pow(1 - k, 4); // même courbe douce que le reste du site
    yaw += (mouse - yaw) * (still ? 1 : 0.12);
    if (cur) {
      cur.rotation.y = BASE_YAW[id] + yaw - (1 - e) * 1.3;
      cur.scale.setScalar(cur.userData.s * (0.86 + 0.14 * e));
    }
    renderer.render(scene, camera);
    if (k < 1 || Math.abs(mouse - yaw) > 0.002) kick();
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  function show(next) {
    if (next === id) return;
    id = next;
    if (cur) holder.remove(cur);
    cur = cache[id] ||= fit(build(id), SIZE[id]);
    holder.add(cur);
    rim.color.setHex(GAME_HEX[id] || 0xffffff);
    scene.environmentIntensity = id === 'course' ? 0.3 : 1; // les reflets de studio délavent les couleurs du kart
    key.intensity = id === 'course' ? 1.5 : 2.2;
    t0 = performance.now();
    kick();
  }
  const onMove = (e) => { if (!still && canvas.clientWidth) { mouse = (e.clientX / innerWidth - 0.5) * 0.7; kick(); } };
  addEventListener('pointermove', onMove);
  addEventListener('resize', resize);
  resize();

  return {
    show,
    dispose() {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', onMove);
      removeEventListener('resize', resize);
      renderer.dispose();
    },
  };
}

// Pose l'objet au centre du socle et le met à la même taille, quel que soit son modèle d'origine.
function fit(obj, size = 1.9) {
  const g = new THREE.Group();
  g.add(obj);
  const box = new THREE.Box3().setFromObject(obj);
  const dim = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  obj.position.set(-c.x, -box.min.y, -c.z);
  g.userData.s = size / Math.max(dim.x, dim.y, dim.z);
  g.scale.setScalar(g.userData.s);
  return g;
}

function build(id) {
  if (id === 'course') {
    const k = buildCar(0xd9421a, '7', { name: 'Turbo' }).root;
    k.remove(...k.children.filter((c) => !c.visible)); // bulle du bouclier et étincelles cachées : hors de la mesure
    return k;
  }
  if (id === 'fps') { const r = buildRifle(true).group; r.rotation.z = 0.12; return r; }
  if (id === 'cartes') return buildCards();
  return buildBomb();
}

// ---------- Chromo : deux cartes épaisses en éventail (une face, un dos) ----------
function cardTexture(draw) {
  const c = document.createElement('canvas');
  c.width = 320; c.height = 480;
  const g = c.getContext('2d');
  g.beginPath(); g.roundRect(0, 0, 320, 480, 34); g.clip();
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function gem(g, fill, s = 1) {
  g.save(); g.translate(160, 230); g.rotate(Math.PI / 4); g.scale(s, s);
  g.beginPath(); g.roundRect(-70, -70, 140, 140, 26); g.fillStyle = fill; g.fill();
  g.restore();
}
function buildCards() {
  const front = cardTexture((g) => {
    const bg = g.createLinearGradient(0, 0, 0, 480); bg.addColorStop(0, '#ff6170'); bg.addColorStop(1, '#d01f3c');
    g.fillStyle = bg; g.fillRect(0, 0, 320, 480);
    gem(g, 'rgba(255,255,255,0.92)');
    g.fillStyle = '#d01f3c'; g.font = '900 italic 120px Archivo, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('7', 160, 238);
    g.fillStyle = '#fff'; g.font = '900 italic 54px Archivo, sans-serif'; g.fillText('7', 44, 50);
  });
  const back = cardTexture((g) => {
    const bg = g.createRadialGradient(160, 200, 10, 160, 200, 300); bg.addColorStop(0, '#2b2b33'); bg.addColorStop(1, '#0d0d10');
    g.fillStyle = bg; g.fillRect(0, 0, 320, 480);
    g.save(); g.translate(160, 230); g.rotate(Math.PI / 4);
    [['#ff6170', -1, -1], ['#4c9bff', 1, -1], ['#3ee08a', 1, 1], ['#ffd84a', -1, 1]].forEach(([col, sx, sy]) => {
      g.fillStyle = col; g.beginPath(); g.roundRect(sx < 0 ? -66 : 2, sy < 0 ? -66 : 2, 64, 64, 14); g.fill();
    });
    g.restore();
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.font = '900 italic 40px Archivo, sans-serif'; g.textAlign = 'center';
    g.fillText('CHROMO', 160, 430);
  });
  const edge = new THREE.MeshStandardMaterial({ color: 0xf2f2f4, roughness: 0.35, metalness: 0.1 });
  // RoundedBoxGeometry limite l'arrondi à la moitié de l'épaisseur : les coins blancs dépassaient. On extrude donc la forme de la face.
  const shape = new THREE.Shape(), W = 0.5, H = 0.75, R = 0.11;
  shape.absarc(W - R, H - R, R, 0, Math.PI / 2).absarc(R - W, H - R, R, Math.PI / 2, Math.PI)
    .absarc(R - W, R - H, R, Math.PI, Math.PI * 1.5).absarc(W - R, R - H, R, Math.PI * 1.5, Math.PI * 2);
  const slab = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -0.025);
  const make = (tex, backTex) => {
    const card = new THREE.Group();
    card.add(new THREE.Mesh(slab, edge));
    for (const [t, z, ry] of [[tex, 0.026, 0], [backTex, -0.026, Math.PI]]) {
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.47),
        new THREE.MeshPhysicalMaterial({ map: t, transparent: true, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 }));
      face.position.z = z; face.rotation.y = ry;
      card.add(face);
    }
    return card;
  };
  const g = new THREE.Group();
  const a = make(back, back), b = make(front, back);
  a.position.set(-0.28, 0.75, -0.12); a.rotation.z = 0.2;
  b.position.set(0.22, 0.75, 0.08); b.rotation.z = -0.14;
  g.add(a, b);
  return g;
}

// ---------- Bombe à mots : boule de métal sombre, mèche et étincelle ----------
function buildBomb() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x1d1d24, roughness: 0.28, metalness: 0.75 });
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.7, 48, 32), shell);
  ball.position.y = 0.7;
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.23, 0.2, 32), new THREE.MeshStandardMaterial({ color: 0x8a5cf0, roughness: 0.35, metalness: 0.5 }));
  cap.position.y = 1.43;
  const path = new THREE.CatmullRomCurve3([[0, 1.5, 0], [0.05, 1.72, 0], [0.22, 1.86, 0.02], [0.42, 1.84, 0.05]].map((p) => new THREE.Vector3(...p)));
  const fuse = new THREE.Mesh(new THREE.TubeGeometry(path, 24, 0.035, 8), new THREE.MeshStandardMaterial({ color: 0xc8b48a, roughness: 0.9 }));
  const spark = new THREE.Mesh(new THREE.SphereGeometry(0.07, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffd27a }));
  spark.position.set(0.44, 1.84, 0.05);
  const glow = new THREE.PointLight(0xffb347, 2.5, 2);
  glow.position.copy(spark.position);
  g.add(ball, cap, fuse, spark, glow);
  return g;
}

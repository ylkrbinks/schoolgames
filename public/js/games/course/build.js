// Turbo : construction 3D du circuit et des voitures.
// Le circuit est défini en 2D (x, y) en « unités » ; en 3D, X = x * S et Z = y * S (mètres).
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry, RoomEnvironment } from '../../../vendor/three-addons.js';
import { nearest as nearestFn } from './tracks.js';

export const S = 1 / 15; // 15 unités = 1 mètre

// Ambiance de chaque circuit : couleurs du sol, des murs, du ciel, et type de décor.
const THEMES = [
  { // Prairie des Tilleuls
    grass: ['#5fb043', '#6abc4c'], shoulder: 0xd9c79a, wall: ['#2f7cf6', '#f4f6fb'], kerb: ['#ff5a36', '#ffffff'],
    sky: [0x3f8cf0, 0xd6ecff], fog: 0xd6ecff, hemiGround: 0x5d7a3a, trees: 'round', hills: [0x4e9a3c, 0x6fb54e], hillsSnow: false,
  },
  { // Canyon Cuivré
    grass: ['#d7a46a', '#ddae76'], shoulder: 0xc58a55, wall: ['#ff8a1f', '#fff3e0'], kerb: ['#1e6bff', '#ffffff'],
    sky: [0x4a9be6, 0xffe2c0], fog: 0xf6d9b8, hemiGround: 0xa36a3a, trees: 'cactus', hills: [0xc4643a, 0xd9814a], hillsSnow: false,
  },
  { // Col du Givre
    grass: ['#eef4fa', '#e2ebf4'], shoulder: 0xb7c5d4, wall: ['#e23b3b', '#ffffff'], kerb: ['#e23b3b', '#ffffff'],
    sky: [0x5b8fd6, 0xe9f2fb], fog: 0xe9f2fb, hemiGround: 0x9fb2c8, trees: 'pine', hills: [0x8f9db0, 0xa7b4c4], hillsSnow: true,
  },
];

// Facettes nettes sans flatShading (les normales de faces sont calculées sur la géométrie).
function facets(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.computeVertexNormals();
  return g;
}

// Petit générateur aléatoire reproductible (même décor pour tout le monde).
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, rx = 1, ry = 1, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function speckle(g, w, h, n, rnd, alpha, light) {
  for (let i = 0; i < n; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${rnd() * alpha})`;
    const r = 1 + rnd() * 2;
    g.fillRect(rnd() * w, rnd() * h, r, r);
  }
}

function makeTextures(th) {
  const rnd = rng(7);
  const T = {};
  // Asphalte : bords blancs + ligne centrale en pointillés (v = le long de la route, 1 motif = 12 m)
  {
    const [c, g] = canvas(256, 512);
    g.fillStyle = '#464955';
    g.fillRect(0, 0, 256, 512);
    speckle(g, 256, 512, 9000, rnd, 0.12, true);
    speckle(g, 256, 512, 9000, rnd, 0.16, false);
    g.fillStyle = 'rgba(0,0,0,0.12)';
    g.fillRect(70, 0, 30, 512); g.fillRect(156, 0, 30, 512); // traces de pneus
    g.fillStyle = '#f2f2f2';
    g.fillRect(6, 0, 7, 512); g.fillRect(243, 0, 7, 512);
    g.fillRect(125, 0, 6, 256);
    T.road = tex(c);
  }
  // Vibreur rouge et blanc
  {
    const [c, g] = canvas(64, 128);
    g.fillStyle = th.kerb[0]; g.fillRect(0, 0, 64, 64);
    g.fillStyle = th.kerb[1]; g.fillRect(0, 64, 64, 64);
    T.kerb = tex(c);
  }
  // Herbe tondue (bandes)
  {
    const [c, g] = canvas(512);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = th.grass[i % 2];
      g.fillRect(0, i * 64, 512, 64);
    }
    speckle(g, 512, 512, 14000, rnd, 0.1, false);
    speckle(g, 512, 512, 6000, rnd, 0.08, true);
    T.grass = tex(c);
  }
  // Mur de protection : béton avec bandes rouges et blanches
  {
    const [c, g] = canvas(256, 64);
    // barrière en mousse : gros boudins de deux couleurs
    g.fillStyle = th.wall[1]; g.fillRect(0, 0, 256, 64);
    for (let x = 0; x < 256; x += 64) { g.fillStyle = th.wall[0]; g.fillRect(x, 0, 32, 64); }
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, 8, 256, 6);
    g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(0, 50, 256, 14);
    T.wall = tex(c);
  }
  // Damier de la ligne d'arrivée
  {
    const [c, g] = canvas(64, 256);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 16; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fafafa'; g.fillRect(x * 16, y * 16, 16, 16); }
    T.checker = tex(c, 1, 1);
  }
  // Plaque d'accélération : chevrons lumineux
  {
    const [c, g] = canvas(128, 256);
    g.fillStyle = '#2a1a05'; g.fillRect(0, 0, 128, 256);
    for (let k = 0; k < 2; k++) {
      const y = 40 + k * 128;
      g.fillStyle = '#ffb21f';
      g.beginPath(); g.moveTo(14, y + 54); g.lineTo(64, y); g.lineTo(114, y + 54); g.lineTo(114, y + 84); g.lineTo(64, y + 30); g.lineTo(14, y + 84); g.closePath(); g.fill();
    }
    g.strokeStyle = '#ffe27a'; g.lineWidth = 8; g.strokeRect(4, -10, 120, 280);
    T.pad = tex(c);
  }
  // Cube surprise : dégradé arc-en-ciel et étoile blanche
  {
    const [c, g] = canvas(128);
    const grd = g.createLinearGradient(0, 0, 128, 128);
    ['#ff5a8a', '#ffb21f', '#c8ff3d', '#3fd4ff', '#9b7bff'].forEach((col, i) => grd.addColorStop(i / 4, col));
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 8; g.strokeRect(4, 4, 120, 120);
    g.fillStyle = '#fff';
    g.beginPath();
    for (let k = 0; k < 10; k++) { const r = k % 2 ? 16 : 40, a = -Math.PI / 2 + k * Math.PI / 5; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.closePath(); g.fill();
    T.cube = tex(c);
  }
  // Panneau de virage : chevrons blancs sur fond de couleur
  {
    const [c, g] = canvas(256, 64);
    g.fillStyle = th.wall[0]; g.fillRect(0, 0, 256, 64);
    g.fillStyle = '#fff';
    for (let x = 10; x < 256; x += 60) { g.beginPath(); g.moveTo(x, 8); g.lineTo(x + 26, 32); g.lineTo(x, 56); g.lineTo(x + 16, 56); g.lineTo(x + 42, 32); g.lineTo(x + 16, 8); g.closePath(); g.fill(); }
    T.chevron = tex(c);
  }
  // Arche : bandes des couleurs du circuit
  {
    const [c, g] = canvas(256, 32);
    for (let x = 0; x < 256; x += 32) { g.fillStyle = (x / 32) % 2 ? th.wall[0] : th.kerb[0]; g.fillRect(x, 0, 32, 32); }
    T.arch = tex(c);
  }
  // Flaque d'huile
  {
    const [c, g] = canvas(128);
    g.fillStyle = 'rgba(20,10,40,0.92)';
    g.beginPath();
    for (let k = 0; k <= 16; k++) { const a = k / 16 * Math.PI * 2, r = 44 + Math.sin(k * 2.7) * 10; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.fill();
    const sh = g.createLinearGradient(30, 30, 100, 100);
    sh.addColorStop(0, 'rgba(160,90,255,0.6)'); sh.addColorStop(0.5, 'rgba(60,220,255,0.35)'); sh.addColorStop(1, 'rgba(255,120,200,0.5)');
    g.fillStyle = sh; g.beginPath(); g.ellipse(58, 56, 26, 14, -0.5, 0, 7); g.fill();
    T.oil = tex(c);
  }
  // Banderole du portique
  {
    const [c, g] = canvas(1024, 128);
    g.fillStyle = '#1d2a6b'; g.fillRect(0, 0, 1024, 128);
    for (let x = 0; x < 64; x++) for (let y = 0; y < 2; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fff'; g.fillRect(x * 16, y * 16, 16, 16); g.fillRect(x * 16, 96 + y * 16, 16, 16); }
    g.fillStyle = '#ffd23f';
    g.font = '700 64px Fredoka, system-ui, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('DÉPART · ARRIVÉE', 512, 66);
    T.banner = tex(c);
  }
  return T;
}

// Ruban (route, vibreur) le long d'une suite de points 2D, entre les décalages o0 et o1 (en unités).
function ribbon(pts, normals, dist, o0, o1, y, vScale) {
  const n = pts.length;
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const k = i % n;
    const [x, z] = pts[k], [nx, nz] = normals[k];
    const v = (i === n ? dist[n] : dist[k]) * S / vScale;
    pos.push((x + nx * o0) * S, y, (z + nz * o0) * S, (x + nx * o1) * S, y, (z + nz * o1) * S);
    uv.push(0, v, 1, v);
    if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // les normales doivent pointer vers le haut quel que soit le sens
  const nrm = geo.attributes.normal;
  for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, 0, 1, 0);
  return geo;
}

// Fusionne des géométries simples (position + normale) en une seule.
function mergeGeos(list) {
  const pos = [], nrm = [];
  for (let g of list) {
    if (g.index) g = g.toNonIndexed();
    pos.push(...g.attributes.position.array);
    nrm.push(...g.attributes.normal.array);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return out;
}

// Mur vertical le long d'une ligne fermée (points déjà en mètres).
function wallGeo(line, h, thick, rep) {
  const pos = [], uv = [], idx = [];
  const n = line.length;
  let d = 0;
  const quad = (a, b, c, e) => idx.push(a, b, c, b, e, c);
  for (let i = 0; i <= n; i++) {
    const [x, z] = line[i % n];
    if (i > 0) { const [px, pz] = line[i - 1]; d += Math.hypot(x - px, z - pz); }
    const v = d / rep;
    pos.push(x, 0, z, x, h, z);
    uv.push(v, 0, v, 1);
    if (i < n) { const a = i * 2; quad(a, a + 2, a + 1, a + 3); }
  }
  // dessus du mur (fine bande)
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Ligne décalée « propre » : on retire les points qui tombent trop près d'une autre partie du circuit
// (intérieur des virages serrés), pour éviter que le mur ne fasse des boucles.
function cleanOffset(track, off, nearestFn) {
  const out = [];
  for (let i = 0; i < track.N; i++) {
    const [x, y] = track.pts[i], [tx, ty] = track.tangents[i];
    const px = x - ty * off, py = y + tx * off;
    if (nearestFn(track, px, py).dist >= Math.abs(off) * 0.97) out.push([px * S, py * S]);
  }
  return out;
}

export function buildCircuit(track, renderer, seed = 1, themeIndex = 0) {
  const W = track.W, BAND = track.band;
  const th = THEMES[themeIndex] || THEMES[0];
  const T = makeTextures(th);
  const scene = new THREE.Scene();
  const rnd = rng(seed * 977 + 3);
  const disposables = [];
  let scrollTex = null, balloons = null, time = 0;
  const keep = (o) => { disposables.push(o); return o; };
  for (const t of Object.values(T)) keep(t);

  const N = track.N;
  const normals = track.tangents.map(([tx, ty]) => [-ty, tx]);
  const dist = [0];
  for (let i = 1; i <= N; i++) {
    const a = track.pts[i - 1], b = track.pts[i % N];
    dist.push(dist[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }

  // ----- ciel et lumière -----
  const skyGeo = keep(new THREE.SphereGeometry(2000, 32, 16));
  const skyMat = keep(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(th.sky[0]) }, bottom: { value: new THREE.Color(th.sky[1]) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y * 1.6, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.7)), 1.0); }',
  }));
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
  scene.fog = new THREE.Fog(th.fog, 350, 1300);
  // nuages
  {
    const [c, g] = canvas(128);
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const ct = keep(new THREE.CanvasTexture(c));
    const cm = keep(new THREE.SpriteMaterial({ map: ct, fog: false, depthWrite: false, transparent: true, opacity: 0.85 }));
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2, r = 900 + rnd() * 500;
      for (let k = 0; k < 4; k++) {
        const s = new THREE.Sprite(cm);
        s.position.set(Math.cos(a) * r + (rnd() - 0.5) * 100, 260 + rnd() * 160 + k * 6, Math.sin(a) * r + (rnd() - 0.5) * 100);
        s.scale.set(160 + rnd() * 140, 60 + rnd() * 40, 1);
        sky.add(s);
      }
    }
  }
  if (renderer) {
    const pm = new THREE.PMREMGenerator(renderer);
    const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = keep(env);
    scene.environmentIntensity = 0.5;
    pm.dispose();
  }
  scene.add(new THREE.HemisphereLight(0xdcebff, th.hemiGround, 1.15));
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -45; sc.right = sc.top = 45; sc.near = 1; sc.far = 200;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  const SUN_DIR = new THREE.Vector3(40, 70, 25).normalize();

  // ----- sol -----
  const b = track.box;
  const cx = (b.minX + b.maxX) / 2 * S, cz = (b.minY + b.maxY) / 2 * S;
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY) * S + 1600;
  T.grass.repeat.set(size / 30, size / 30);
  const ground = new THREE.Mesh(keep(new THREE.PlaneGeometry(size, size)), keep(new THREE.MeshStandardMaterial({ map: T.grass, roughness: 0.95 })));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(cx, 0, cz);
  ground.receiveShadow = true;
  scene.add(ground);

  // ----- route, vibreurs, bas-côtés -----
  const roadMat = keep(new THREE.MeshStandardMaterial({ map: T.road, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
  const road = new THREE.Mesh(keep(ribbon(track.pts, normals, dist, W, -W, 0.02, 12)), roadMat);
  road.receiveShadow = true;
  scene.add(road);
  const kerbMat = keep(new THREE.MeshStandardMaterial({ map: T.kerb, roughness: 0.6, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 }));
  for (const [o0, o1] of [[W, W + 14], [-W - 14, -W]]) {
    const k = new THREE.Mesh(keep(ribbon(track.pts, normals, dist, o0, o1, 0.035, 3)), kerbMat);
    k.receiveShadow = true;
    scene.add(k);
  }
  const shoulderMat = keep(new THREE.MeshStandardMaterial({ color: th.shoulder, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
  for (const [o0, o1] of [[W + 14, W + 40], [-W - 40, -W - 14]]) {
    const s = new THREE.Mesh(keep(ribbon(track.pts, normals, dist, o0, o1, 0.015, 10)), shoulderMat);
    s.receiveShadow = true;
    scene.add(s);
  }

  // ----- murs de protection -----
  const wallMat = keep(new THREE.MeshStandardMaterial({ map: T.wall, roughness: 0.7, side: THREE.DoubleSide }));
  const capMat = keep(new THREE.MeshStandardMaterial({ color: 0x8b8f99, roughness: 0.6 }));
  for (const side of [1, -1]) {
    const line = cleanOffset(track, side * (W + BAND), nearestFn);
    if (line.length < 8) continue;
    const w = new THREE.Mesh(keep(wallGeo(line, 0.95, 0.3, 3)), wallMat);
    w.castShadow = true; w.receiveShadow = true;
    scene.add(w);
    const cap = new THREE.Mesh(keep(wallGeo(line.map(([x, z]) => [x, z]), 0.08, 0, 4)), capMat);
    cap.position.y = 0.95;
    scene.add(cap);
  }

  // ----- ligne d'arrivée + portique -----
  {
    const [x0, y0] = track.pts[0], [tx, ty] = track.tangents[0];
    const ang = Math.atan2(ty, tx);
    const g = new THREE.Group();
    g.position.set(x0 * S, 0, y0 * S);
    g.rotation.y = -ang;
    scene.add(g);
    const line = new THREE.Mesh(keep(new THREE.PlaneGeometry(2.2, (W * 2) * S)), keep(new THREE.MeshStandardMaterial({ map: T.checker, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4 })));
    T.checker.repeat.set(1, 1);
    line.rotation.x = -Math.PI / 2;
    line.position.y = 0.04;
    line.receiveShadow = true;
    g.add(line);
    const half = (W + 22) * S;
    const pillarMat = keep(new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.5, metalness: 0.4 }));
    for (const s of [1, -1]) {
      const p = new THREE.Mesh(keep(new RoundedBoxGeometry(0.7, 7, 0.7, 2, 0.12)), pillarMat);
      p.position.set(0, 3.5, s * half);
      p.castShadow = true;
      g.add(p);
    }
    const ban = new THREE.Mesh(keep(new RoundedBoxGeometry(0.5, 1.6, half * 2 + 0.7, 2, 0.1)),
      [keep(new THREE.MeshStandardMaterial({ map: T.banner, roughness: 0.6 })), keep(new THREE.MeshStandardMaterial({ map: T.banner, roughness: 0.6 })),
        pillarMat, pillarMat, pillarMat, pillarMat]);
    ban.position.set(0, 7.2, 0);
    ban.castShadow = true;
    g.add(ban);
  }

  // ----- tribune le long de la ligne droite de départ -----
  {
    const i0 = 4;
    const [x0, y0] = track.pts[i0], [tx, ty] = track.tangents[i0];
    const g = new THREE.Group();
    const off = W + BAND + 70;
    g.position.set((x0 - ty * off) * S, 0, (y0 + tx * off) * S);
    g.rotation.y = -Math.atan2(ty, tx);
    scene.add(g);
    const seatMat = keep(new THREE.MeshStandardMaterial({ color: 0xd8dbe2, roughness: 0.8 }));
    const roofMat = keep(new THREE.MeshStandardMaterial({ color: 0x2f6fd8, roughness: 0.5, metalness: 0.2 }));
    const len = 36;
    for (let r = 0; r < 6; r++) {
      const step = new THREE.Mesh(keep(new THREE.BoxGeometry(len, 0.5 + r * 0.6, 1.1)), seatMat);
      step.position.set(len / 2 - 4, (0.5 + r * 0.6) / 2, 1.2 + r * 1.1);
      step.castShadow = step.receiveShadow = true;
      g.add(step);
    }
    // public (petits blocs de couleur)
    const fan = keep(new THREE.BoxGeometry(0.45, 0.7, 0.4));
    const fanMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.8 }));
    const count = 160;
    const fans = new THREE.InstancedMesh(fan, fanMat, count);
    const m = new THREE.Matrix4(), col = new THREE.Color();
    const palette = [0xe5484d, 0x3b82f6, 0xf2b705, 0x22c55e, 0xffffff, 0xa855f7, 0xf97316];
    for (let i = 0; i < count; i++) {
      const r = Math.floor(rnd() * 6);
      m.makeTranslation(-3.5 + rnd() * (len - 1), 0.5 + r * 0.6 + 0.35, 1.2 + r * 1.1);
      fans.setMatrixAt(i, m);
      fans.setColorAt(i, col.setHex(palette[Math.floor(rnd() * palette.length)]));
    }
    g.add(fans);
    const roof = new THREE.Mesh(keep(new THREE.BoxGeometry(len + 1, 0.25, 8)), roofMat);
    roof.position.set(len / 2 - 4, 6.4, 3.6);
    roof.rotation.x = -0.08;
    roof.castShadow = true;
    g.add(roof);
    for (const x of [-4, len / 2 - 4, len - 4.5]) {
      const post = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.12, 0.12, 6.4, 8)), roofMat);
      post.position.set(x, 3.2, 7.4);
      g.add(post);
    }
  }

  // ----- plaques d'accélération -----
  {
    const padMat = keep(new THREE.MeshStandardMaterial({ map: T.pad, emissive: 0xff9a10, emissiveMap: T.pad, emissiveIntensity: 0.9, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4 }));
    T.pad.repeat.set(1, 2);
    for (const pad of track.pads || []) {
      const [x, y] = track.pts[pad.i], [tx, ty] = track.tangents[pad.i];
      const len = pad.len * 25 * S, wid = pad.hw * 2 * S;
      const m = new THREE.Mesh(keep(new THREE.PlaneGeometry(wid, len)), padMat);
      m.rotation.order = 'YXZ';
      m.rotation.set(-Math.PI / 2, -Math.atan2(ty, tx) - Math.PI / 2, 0);
      const c = len / 2 / S;
      m.position.set((x + tx * c - ty * pad.off) * S, 0.05, (y + ty * c + tx * pad.off) * S);
      scene.add(m);
    }
    scrollTex = T.pad;
  }

  // ----- cubes surprise -----
  const cubeMeshes = [];
  {
    const geo = keep(new RoundedBoxGeometry(2.1, 2.1, 2.1, 3, 0.25));
    const mat = keep(new THREE.MeshStandardMaterial({ map: T.cube, emissive: 0xffffff, emissiveMap: T.cube, emissiveIntensity: 0.45, roughness: 0.25, transparent: true, opacity: 0.9 }));
    for (const q of track.cubes || []) {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(q.x * S, 1.5, q.y * S);
      m.castShadow = true;
      scene.add(m);
      cubeMeshes.push(m);
    }
  }
  const oilGeo = keep(new THREE.PlaneGeometry(3.6, 3.6));
  oilGeo.rotateX(-Math.PI / 2);
  const oilMat = keep(new THREE.MeshStandardMaterial({ map: T.oil, transparent: true, roughness: 0.1, metalness: 0.3, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6 }));

  // ----- arches au-dessus de la piste et panneaux dans les virages -----
  {
    const pillarMat = keep(new THREE.MeshStandardMaterial({ color: 0xf4f6fb, roughness: 0.5 }));
    const archMat = keep(new THREE.MeshStandardMaterial({ map: T.arch, roughness: 0.5 }));
    T.arch.repeat.set(4, 1);
    const half = (W + BAND - 6) * S;
    for (const f of [0.22, 0.5, 0.74]) {
      const i = Math.floor(N * f);
      const [x, y] = track.pts[i], [tx, ty] = track.tangents[i];
      const g = new THREE.Group();
      g.position.set(x * S, 0, y * S);
      g.rotation.y = -Math.atan2(ty, tx);
      for (const sd of [1, -1]) {
        const p = new THREE.Mesh(keep(new RoundedBoxGeometry(0.8, 6.5, 0.8, 2, 0.15)), pillarMat);
        p.position.set(0, 3.25, sd * half);
        p.castShadow = true;
        g.add(p);
      }
      const beam = new THREE.Mesh(keep(new RoundedBoxGeometry(0.9, 1.1, half * 2 + 0.8, 2, 0.2)), archMat);
      beam.position.set(0, 6.6, 0);
      beam.castShadow = true;
      g.add(beam);
      scene.add(g);
    }
    const signGeo = keep(new THREE.PlaneGeometry(6, 1.5));
    const signMat = keep(new THREE.MeshStandardMaterial({ map: T.chevron, roughness: 0.6, side: THREE.DoubleSide }));
    const postGeo = keep(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 6));
    const postMat = keep(new THREE.MeshStandardMaterial({ color: 0x777b85, roughness: 0.5, metalness: 0.5 }));
    let lastSign = -99;
    for (let i = 0; i < N; i += 3) {
      const [t0x, t0y] = track.tangents[i], [t1x, t1y] = track.tangents[(i + 8) % N];
      const turn = t0x * t1y - t0y * t1x;
      if (Math.abs(turn) < 0.35 || i - lastSign < 14) continue;
      lastSign = i;
      const k = (i + 4) % N;
      const [x, y] = track.pts[k], [tx, ty] = track.tangents[k];
      const side = turn > 0 ? -1 : 1; // extérieur du virage
      const off = side * (W + BAND + 4);
      const px = x - ty * off, py = y + tx * off;
      if (nearestFn(track, px, py).dist < W + BAND) continue;
      const g = new THREE.Group();
      g.position.set(px * S, 0, py * S);
      g.rotation.y = -Math.atan2(ty, tx);
      const sgn = new THREE.Mesh(signGeo, signMat);
      sgn.position.y = 2.0;
      if (turn < 0) sgn.scale.x = -1; // chevrons dans le sens du virage
      g.add(sgn);
      for (const dx of [-2.4, 2.4]) { const pst = new THREE.Mesh(postGeo, postMat); pst.position.set(dx, 0.7, 0); g.add(pst); }
      scene.add(g);
    }
  }

  // ----- décor à thème près de la piste -----
  {
    const props = [];
    let tries = 0;
    while (props.length < 70 && tries < 5000) {
      tries++;
      const i = Math.floor(rnd() * N), [x, y] = track.pts[i], [tx, ty] = track.tangents[i];
      const off = (rnd() < 0.5 ? -1 : 1) * (W + BAND + 140 + rnd() * 450);
      const px = x - ty * off, py = y + tx * off;
      if (nearestFn(track, px, py).dist < W + BAND + 120) continue;
      if (props.some(([qx, qy]) => Math.hypot(qx - px, qy - py) < 120)) continue;
      props.push([px, py, rnd() * 6.28, 0.8 + rnd() * 0.6]);
    }
    const add = (geo, mat, x, y, z, rot, sc) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y * sc, z); m.rotation.y = rot; m.scale.setScalar(sc); m.castShadow = true; scene.add(m); return m; };
    if (th.trees === 'round') {
      // maisons de campagne et bottes de foin
      const wallG = keep(new THREE.BoxGeometry(5, 3.2, 4)), roofG = keep(facets(new THREE.ConeGeometry(4.1, 2.4, 4)));
      roofG.rotateY(Math.PI / 4); roofG.scale(1.15, 1, 0.95);
      const hayG = keep(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 16)); hayG.rotateZ(Math.PI / 2);
      const walls = [0xfff4e0, 0xf7d9c4, 0xe7f0ff].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.8 })));
      const roofs = [0xd2553f, 0x3f6fd2, 0x6b4a2f].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 })));
      const hayM = keep(new THREE.MeshStandardMaterial({ color: 0xe8c45a, roughness: 0.9 }));
      props.forEach(([x, y, r, sc], i) => {
        if (i % 3 === 2) { for (let k = 0; k < 3; k++) add(hayG, hayM, x * S + k * 2.1, 0.9, y * S + (k % 2) * 1.2, r, 1); return; }
        add(wallG, walls[i % 3], x * S, 1.6, y * S, r, sc * 1.3);
        add(roofG, roofs[i % 3], x * S, 4.4, y * S, r, sc * 1.3);
      });
    } else if (th.trees === 'cactus') {
      const rockG = keep(facets(new THREE.DodecahedronGeometry(2.2, 0)));
      const rockM = [0xc4643a, 0xb5582f, 0xd98a52].map((c) => keep(new THREE.MeshStandardMaterial({ color: c, roughness: 1 })));
      const mesaG = keep(facets(new THREE.CylinderGeometry(5, 6.5, 9, 7)));
      props.forEach(([x, y, r, sc], i) => {
        if (i % 4 === 0) add(mesaG, rockM[i % 3], x * S, 4.5, y * S, r, sc * 1.4);
        else { const m = add(rockG, rockM[i % 3], x * S, 1.2, y * S, r, sc); m.scale.y *= 0.7; }
      });
    } else {
      const ball = [1.1, 0.8, 0.55].map((rr) => keep(new THREE.SphereGeometry(rr, 16, 12)));
      const snowM = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
      const noseG = keep(new THREE.ConeGeometry(0.12, 0.5, 8)); noseG.rotateX(Math.PI / 2);
      const noseM = keep(new THREE.MeshStandardMaterial({ color: 0xff7a1a }));
      const hatG = keep(new THREE.CylinderGeometry(0.35, 0.4, 0.5, 12));
      const hatM = keep(new THREE.MeshStandardMaterial({ color: 0x2b2f3a }));
      const rockG = keep(facets(new THREE.DodecahedronGeometry(2, 0)));
      const rockM = keep(new THREE.MeshStandardMaterial({ color: 0x8f9db0, roughness: 1 }));
      props.forEach(([x, y, r, sc], i) => {
        if (i % 2) { const m = add(rockG, rockM, x * S, 1, y * S, r, sc); m.scale.y *= 0.6; return; }
        const g = new THREE.Group();
        g.position.set(x * S, 0, y * S); g.rotation.y = r; g.scale.setScalar(sc * 1.3);
        [[0, 1.0], [1, 2.6], [2, 3.7]].forEach(([k, yy]) => { const m = new THREE.Mesh(ball[k], snowM); m.position.y = yy; m.castShadow = true; g.add(m); });
        const nose = new THREE.Mesh(noseG, noseM); nose.position.set(0, 3.7, -0.6); g.add(nose);
        const hat = new THREE.Mesh(hatG, hatM); hat.position.y = 4.35; g.add(hat);
        scene.add(g);
      });
    }
  }

  // ----- collines / montagnes au loin -----
  {
    const cx0 = (b.minX + b.maxX) / 2 * S, cz0 = (b.minY + b.maxY) / 2 * S;
    const R = Math.max(b.maxX - b.minX, b.maxY - b.minY) * S / 2 + 260;
    const hillGeo = keep(facets(th.trees === 'cactus' ? new THREE.CylinderGeometry(0.75, 1, 1, 7, 1) : new THREE.ConeGeometry(1, 1, 7, 2)));
    const capGeo = keep(facets(new THREE.ConeGeometry(0.42, 0.42, 7, 1)));
    capGeo.translate(0, 0.29, 0);
    const hillMat = keep(new THREE.MeshStandardMaterial({ roughness: 1 }));
    const snowMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 }));
    const n = 34;
    const hills = new THREE.InstancedMesh(hillGeo, hillMat, n);
    const caps = new THREE.InstancedMesh(capGeo, snowMat, n);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rnd() * 0.15, r = R + rnd() * 220;
      const h = th.trees === 'cactus' ? 40 + rnd() * 70 : 70 + rnd() * 120, w = th.trees === 'cactus' ? 60 + rnd() * 90 : 90 + rnd() * 90;
      q.setFromAxisAngle(v.set(0, 1, 0), rnd() * 6.28);
      m.compose(v.set(cx0 + Math.cos(a) * r, h / 2 - 2, cz0 + Math.sin(a) * r), q, sc.set(w, h, w));
      hills.setMatrixAt(i, m);
      hills.setColorAt(i, col.setHex(th.hills[i % 2]));
      caps.setMatrixAt(i, m);
    }
    scene.add(hills);
    if (th.hillsSnow) scene.add(caps); else caps.dispose();
  }

  // ----- arbres (ou cactus / sapins) et piles de pneus autour du circuit -----
  {
    const trunk = keep(new THREE.CylinderGeometry(0.18, 0.26, 1.6, 7));
    trunk.translate(0, 0.8, 0);
    let leaves, leafColor;
    if (th.trees === 'cactus') {
      // cactus : tronc + deux bras
      const parts = [new THREE.CylinderGeometry(0.34, 0.38, 3.2, 8).translate(0, 1.6, 0),
        new THREE.CylinderGeometry(0.22, 0.22, 1.2, 8).translate(0.62, 2.0, 0), new THREE.CylinderGeometry(0.22, 0.22, 0.5, 8).rotateZ(Math.PI / 2).translate(0.38, 1.45, 0),
        new THREE.CylinderGeometry(0.2, 0.2, 0.9, 8).translate(-0.58, 2.3, 0), new THREE.CylinderGeometry(0.2, 0.2, 0.45, 8).rotateZ(Math.PI / 2).translate(-0.36, 1.9, 0)];
      leaves = mergeGeos(parts);
      leafColor = [0.3, 0.45, 0.32];
    } else if (th.trees === 'pine') {
      leaves = mergeGeos([new THREE.ConeGeometry(1.6, 2.4, 8).translate(0, 2.4, 0), new THREE.ConeGeometry(1.2, 2.0, 8).translate(0, 3.6, 0), new THREE.ConeGeometry(0.8, 1.6, 8).translate(0, 4.6, 0)]);
      leafColor = [0.36, 0.42, 0.24];
    } else {
      leaves = mergeGeos([new THREE.IcosahedronGeometry(1.6, 1).translate(0, 2.9, 0), new THREE.IcosahedronGeometry(1.1, 1).translate(0.7, 3.8, 0.3)]);
      leafColor = [0.27, 0.5, 0.38];
    }
    leaves = keep(facets(leaves));
    const trunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 }));
    const leafMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.8 }));
    const want = 650;
    const spots = [];
    let tries = 0;
    while (spots.length < want && tries < want * 30) {
      tries++;
      const x = b.minX - 1200 + rnd() * (b.maxX - b.minX + 2400);
      const y = b.minY - 1200 + rnd() * (b.maxY - b.minY + 2400);
      const d = nearestFn(track, x, y).dist;
      if (d < W + BAND + 60 || d > W + BAND + 2200) continue;
      spots.push([x * S, y * S, 0.8 + rnd() * 0.8]);
    }
    const tr = new THREE.InstancedMesh(trunk, trunkMat, th.trees === 'cactus' ? 0 : spots.length);
    const lf = new THREE.InstancedMesh(leaves, leafMat, spots.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    spots.forEach(([x, z, s], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      m.compose(v.set(x, 0, z), q, sc.set(s, s * (0.9 + rnd() * 0.3), s));
      if (th.trees !== 'cactus') tr.setMatrixAt(i, m);
      lf.setMatrixAt(i, m);
      lf.setColorAt(i, col.setHSL(leafColor[0] + rnd() * 0.05, leafColor[1], leafColor[2] + rnd() * 0.08));
    });
    for (const im of [tr, lf]) { im.castShadow = true; scene.add(im); }
    if (th.trees === 'pine') {
      // neige sur les sapins
      const snow = keep(facets(mergeGeos([new THREE.ConeGeometry(0.9, 0.8, 8).translate(0, 3.0, 0), new THREE.ConeGeometry(0.62, 0.7, 8).translate(0, 4.1, 0), new THREE.ConeGeometry(0.4, 0.6, 8).translate(0, 5.1, 0)])));
      const sn = new THREE.InstancedMesh(snow, keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 })), spots.length);
      for (let i = 0; i < spots.length; i++) { lf.getMatrixAt(i, m); sn.setMatrixAt(i, m); }
      scene.add(sn);
    }
    // ballons colorés au-dessus de la ligne droite de départ
    {
      const bal = keep(new THREE.SphereGeometry(1.1, 16, 12));
      bal.scale(1, 1.2, 1);
      const balMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.35 }));
      const pal = [0xff5a36, 0x2f7cf6, 0xffc21f, 0x22c55e, 0xa855f7, 0xffffff];
      const list = [];
      for (let i = 0; i < 26; i++) {
        const k = (track.N - 30 + i * 3) % track.N;
        const [x, y] = track.pts[k], [tx, ty] = track.tangents[k];
        for (const sd of [1, -1]) {
          const off = sd * (W + BAND + 25 + rnd() * 30);
          list.push([(x - ty * off) * S, 6 + rnd() * 6, (y + tx * off) * S]);
        }
      }
      const bi = new THREE.InstancedMesh(bal, balMat, list.length);
      list.forEach(([x, y, z], i) => { bi.setMatrixAt(i, m.makeTranslation(x, y, z)); bi.setColorAt(i, col.setHex(pal[i % pal.length])); });
      scene.add(bi);
      balloons = { mesh: bi, list };
    }
    // piles de pneus juste derrière le mur, dans les virages
    const tire = keep(new THREE.TorusGeometry(0.36, 0.16, 8, 16));
    tire.rotateX(Math.PI / 2);
    const tireMat = keep(new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.9 }));
    const piles = [];
    for (let i = 0; i < N; i += 6) {
      const [t0x, t0y] = track.tangents[i], [t1x, t1y] = track.tangents[(i + 4) % N];
      const turn = t0x * t1y - t0y * t1x;
      if (Math.abs(turn) < 0.12) continue;
      const side = turn > 0 ? -1 : 1; // extérieur du virage
      const off = side * (W + BAND + 14);
      const [x, y] = track.pts[i];
      const px = x - t0y * off, py = y + t0x * off;
      if (nearestFn(track, px, py).dist < W + BAND + 8) continue;
      for (let h = 0; h < 3; h++) piles.push([px * S, 0.16 + h * 0.3, py * S]);
    }
    if (piles.length) {
      const ti = new THREE.InstancedMesh(tire, tireMat, piles.length);
      piles.forEach(([x, y, z], i) => ti.setMatrixAt(i, m.makeTranslation(x, y, z)));
      ti.castShadow = true;
      scene.add(ti);
    }
  }

  return {
    scene,
    // l'ombre du soleil suit la voiture
    showCube(i, v) { if (cubeMeshes[i]) cubeMeshes[i].visible = v; },
    addOil(x, z, y = 0) { const m = new THREE.Mesh(oilGeo, oilMat); m.position.set(x, y + 0.06, z); m.rotation.y = Math.random() * 6; scene.add(m); return m; },
    removeOil(m) { scene.remove(m); },
    followSun(x, z, dt = 0) {
      sun.position.set(x + SUN_DIR.x * 80, SUN_DIR.y * 80, z + SUN_DIR.z * 80);
      sun.target.position.set(x, 0, z);
      sky.position.set(x, 0, z);
      time += dt;
      if (scrollTex) scrollTex.offset.y = -time * 1.5;
      cubeMeshes.forEach((m, i) => { m.rotation.set(time * 0.7 + i, time * 1.1 + i, 0); m.position.y = 1.5 + Math.sin(time * 2 + i) * 0.25; });
      if (balloons) {
        const m = new THREE.Matrix4();
        balloons.list.forEach(([bx, by, bz], i) => balloons.mesh.setMatrixAt(i, m.makeTranslation(bx, by + Math.sin(time * 1.3 + i) * 0.4, bz)));
        balloons.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
      for (const d of disposables) d.dispose?.();
    },
  };
}

// ---------------------------------------------------------------------------
// Kart stylisé (environ 2,4 m × 1,6 m) avec son pilote. L'avant pointe vers -z.
// ---------------------------------------------------------------------------
function side(pts, width, mat, bevel = 0.04) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    if (p[0] === 'q') s.quadraticCurveTo(p[1], p[2], p[3], p[4]);
    else s.lineTo(p[0], p[1]);
  }
  const depth = Math.max(0.01, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 12 });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(Math.PI / 2); // u (avant) -> -z, épaisseur -> x
  return new THREE.Mesh(geo, mat);
}

const CAR_MATS = {};
function carMats() {
  if (CAR_MATS.dark) return CAR_MATS;
  Object.assign(CAR_MATS, {
    dark: new THREE.MeshStandardMaterial({ color: 0x1c1d22, roughness: 0.6, metalness: 0.3 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x9aa0aa, roughness: 0.3, metalness: 0.85 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x10202e, roughness: 0.05, metalness: 0.3, clearcoat: 1 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x17171a, roughness: 0.9 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xe8eaee, roughness: 0.3, metalness: 0.6 }),
    suit: new THREE.MeshStandardMaterial({ color: 0xf2f3f5, roughness: 0.7 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x26272c, roughness: 0.8 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.4 }),
    flame: new THREE.MeshBasicMaterial({ color: 0x6fd4ff, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }),
    flame2: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }),
  });
  return CAR_MATS;
}
const SPARK_COLORS = [0, 0xfff1b0, 0x47b6ff, 0xff8a1f, 0xb26bff]; // dérapage, puis paliers bleu, orange, violet

export function buildCar(color, number = '') {
  const M = carMats();
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 });
  const owned = [paint];
  const root = new THREE.Group(); // position au sol
  const body = new THREE.Group(); // caisse (roulis / tangage)
  root.add(body);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.9), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.6 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.04;
  root.add(shadow);
  const add = (geo, mat, x, y, z, parent = body) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };

  // châssis tubulaire bas
  add(new RoundedBoxGeometry(1.0, 0.08, 2.0, 2, 0.03), M.dark, 0, 0.16, 0.05);
  // carénage avant (nez) : profil de côté, u = vers l'avant
  body.add(side([[-0.35, 0.18], [-0.35, 0.42], ['q', 0.1, 0.5, 0.55, 0.42], [1.05, 0.34], ['q', 1.22, 0.3, 1.2, 0.2], [1.12, 0.16], [-0.35, 0.16]], 0.95, paint, 0.06));
  // pontons latéraux
  for (const sx of [-1, 1]) {
    const pod = add(new RoundedBoxGeometry(0.26, 0.24, 1.05, 3, 0.1), paint, sx * 0.62, 0.3, 0.1);
    pod.rotation.y = sx * 0.06;
    add(new RoundedBoxGeometry(0.28, 0.05, 1.0, 2, 0.02), M.white, sx * 0.62, 0.43, 0.1);
  }
  // pare-chocs avant et arrière
  add(new RoundedBoxGeometry(1.25, 0.12, 0.16, 2, 0.05), M.dark, 0, 0.22, -1.2);
  add(new RoundedBoxGeometry(1.55, 0.14, 0.16, 2, 0.05), M.dark, 0, 0.26, 1.2);
  // moteur + pots
  add(new RoundedBoxGeometry(0.46, 0.34, 0.42, 2, 0.06), M.metal, 0.12, 0.42, 0.88);
  add(new RoundedBoxGeometry(0.4, 0.12, 0.38, 2, 0.04), M.dark, 0.12, 0.64, 0.88);
  const pipeGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.4, 12);
  pipeGeo.rotateX(Math.PI / 2);
  const exhausts = [];
  for (const sx of [-0.22, -0.08]) { add(pipeGeo, M.metal, sx, 0.4, 1.15); exhausts.push([sx, 0.4, 1.36]); }
  // flammes du boost
  const flameGeo = new THREE.ConeGeometry(0.11, 0.7, 10);
  flameGeo.rotateX(Math.PI / 2);
  flameGeo.translate(0, 0, 0.35);
  const flames = exhausts.map(([x, y, z]) => {
    const f = add(flameGeo, M.flame, x, y, z);
    const inner = new THREE.Mesh(flameGeo, M.flame2);
    inner.scale.set(0.5, 0.5, 0.6);
    f.add(inner);
    f.visible = false;
    return f;
  });
  // aileron arrière
  add(new RoundedBoxGeometry(1.2, 0.05, 0.3, 2, 0.02), paint, 0, 0.82, 1.12);
  for (const sx of [-0.45, 0.45]) add(new THREE.BoxGeometry(0.04, 0.3, 0.12), M.dark, sx, 0.67, 1.12);
  // siège
  const seat = add(new RoundedBoxGeometry(0.52, 0.6, 0.14, 3, 0.06), M.dark, 0, 0.56, 0.4);
  seat.rotation.x = -0.3;
  // volant
  const wheelR = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.025, 8, 20), M.dark);
  const col = new THREE.Group();
  col.position.set(0, 0.62, -0.32);
  col.rotation.x = -1.0;
  col.add(wheelR);
  body.add(col);
  // pilote : combinaison blanche, casque à la couleur du joueur
  const driver = new THREE.Group();
  driver.position.set(0, 0.5, 0.18);
  body.add(driver);
  add(new RoundedBoxGeometry(0.46, 0.5, 0.32, 3, 0.12), M.suit, 0, 0.28, 0.02, driver).rotation.x = -0.18;
  add(new RoundedBoxGeometry(0.48, 0.08, 0.34, 2, 0.03), paint, 0, 0.36, 0.02, driver).rotation.x = -0.18;
  for (const sx of [-1, 1]) {
    const arm = add(new THREE.CylinderGeometry(0.06, 0.07, 0.5, 8), M.suit, sx * 0.2, 0.34, -0.2, driver);
    arm.rotation.x = 1.25; arm.rotation.z = -sx * 0.25;
    add(new THREE.SphereGeometry(0.065, 10, 8), M.glove, sx * 0.14, 0.18, -0.46, driver);
    // jambes vers l'avant
    const leg = add(new THREE.CylinderGeometry(0.07, 0.08, 0.62, 8), M.suit, sx * 0.13, -0.16, -0.42, driver);
    leg.rotation.x = Math.PI / 2 - 0.12;
  }
  const head = new THREE.Group();
  head.position.set(0, 0.7, 0.0);
  driver.add(head);
  add(new THREE.SphereGeometry(0.2, 20, 16), paint, 0, 0, 0, head).scale.set(1, 1.05, 1.1);
  const visor = add(new THREE.SphereGeometry(0.205, 20, 10, Math.PI * 1.15, Math.PI * 0.7, Math.PI * 0.32, Math.PI * 0.3), M.glass, 0, 0.0, -0.005, head);
  visor.scale.set(1, 1.05, 1.1);
  add(new RoundedBoxGeometry(0.06, 0.06, 0.4, 2, 0.02), M.white, 0, 0.19, 0.02, head);
  // numéro sur le nez
  if (number !== '') {
    const [c, g] = canvas(128);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
    g.fillStyle = '#111'; g.font = '700 80px Rajdhani, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(number), 64, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const nm = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.5 });
    owned.push(t, nm);
    const d = add(new THREE.PlaneGeometry(0.34, 0.34), nm, 0, 0.47, -0.62);
    d.rotation.x = -Math.PI / 2 + 0.16;
  }
  // roues : petites devant, larges derrière
  const wheels = [];
  for (const [x, z, front] of [[-0.66, -0.78, true], [0.66, -0.78, true], [-0.7, 0.76, false], [0.7, 0.76, false]]) {
    const r = front ? 0.24 : 0.28, w = front ? 0.22 : 0.32;
    const tireGeo = new THREE.CylinderGeometry(r, r, w, 22);
    tireGeo.rotateZ(Math.PI / 2);
    const rimGeo = new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.01, 10);
    rimGeo.rotateZ(Math.PI / 2);
    const steer = new THREE.Group();
    steer.position.set(x, r, z);
    const spin = new THREE.Group();
    steer.add(spin);
    spin.add(new THREE.Mesh(tireGeo, M.tire), new THREE.Mesh(rimGeo, M.rim));
    spin.add(new THREE.Mesh(new THREE.BoxGeometry(w + 0.015, 0.05, r * 1.1), M.dark));
    root.add(steer);
    wheels.push({ steer, spin, front, r });
  }
  // étincelles de dérapage sous les roues arrière
  const sparkMat = new THREE.SpriteMaterial({ map: sparkTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  owned.push(sparkMat);
  const sparks = [];
  for (const sx of [-0.72, 0.72]) for (let k = 0; k < 3; k++) {
    const sp = new THREE.Sprite(sparkMat);
    sp.position.set(sx, 0.12, 1.0 + k * 0.12);
    sp.visible = false;
    root.add(sp);
    sparks.push(sp);
  }
  root.traverse((o) => { if (o.isMesh && o !== shadow && !flames.includes(o) && o.material !== M.flame2) o.castShadow = true; });
  // bulle du bouclier
  const shieldMat = new THREE.MeshStandardMaterial({ color: 0x4ade80, emissive: 0x2bd46a, emissiveIntensity: 0.6, transparent: true, opacity: 0.28, depthWrite: false });
  owned.push(shieldMat);
  const shield = new THREE.Mesh(new THREE.SphereGeometry(1.7, 24, 16), shieldMat);
  shield.position.y = 0.7;
  shield.visible = false;
  root.add(shield);

  let roll = 0, pitch = 0, t = 0;
  return {
    root,
    // vitesse (m/s), braquage (-1..1), glisse latérale, accélération, effets { drift: 0..4 (palier + 1), boost }
    animate(speed, steer, slip, accel, dt, fx = null) {
      t += dt;
      for (const w of wheels) {
        w.spin.rotation.x -= (speed / w.r) * dt;
        if (w.front) w.steer.rotation.y += (-steer * 0.5 - w.steer.rotation.y) * Math.min(1, dt * 10);
      }
      col.rotation.z = steer * 0.9;
      head.rotation.y = -steer * 0.25;
      roll += (-slip * 0.012 - roll) * Math.min(1, dt * 6);
      pitch += (accel * 0.004 - pitch) * Math.min(1, dt * 5);
      body.rotation.z = Math.max(-0.07, Math.min(0.07, roll));
      body.rotation.x = Math.max(-0.05, Math.min(0.05, pitch));
      body.position.y = Math.abs(speed) > 3 ? Math.sin(t * 38) * 0.008 : 0; // vibration du moteur
      shield.visible = !!fx?.shield;
      if (shield.visible) shield.scale.setScalar(1 + Math.sin(t * 6) * 0.04);
      const boost = !!fx?.boost;
      for (const f of flames) {
        f.visible = boost;
        if (boost) f.scale.set(1, 1, 0.8 + Math.random() * 0.6);
      }
      const lvl = fx?.drift || 0;
      sparks.forEach((sp, i) => {
        sp.visible = lvl > 0 && Math.random() < 0.8;
        if (!sp.visible) return;
        const s = 0.12 + Math.random() * (0.12 + 0.08 * lvl);
        sp.scale.set(s, s, 1);
        sp.position.y = 0.08 + Math.random() * 0.15;
        sp.position.z = 0.95 + (i % 3) * 0.12 + Math.random() * 0.1;
      });
      if (lvl) sparkMat.color.setHex(SPARK_COLORS[lvl]);
    },
    dispose() {
      root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o === shadow) o.material.dispose(); } });
      for (const d of owned) d.dispose();
    },
  };
}

let SPARK = null;
function sparkTexture() {
  if (SPARK) return SPARK;
  const [c, g] = canvas(64);
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.8)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  SPARK = new THREE.CanvasTexture(c);
  return SPARK;
}

let BLOB = null;
function blobTexture() {
  if (BLOB) return BLOB;
  const [c, g] = canvas(64, 128);
  // ellipse douce qui s'efface complètement avant les bords
  g.setTransform(1, 0, 0, 2, 0, 0);
  const grd = g.createRadialGradient(32, 32, 3, 32, 32, 30);
  grd.addColorStop(0, 'rgba(0,0,0,0.7)'); grd.addColorStop(0.6, 'rgba(0,0,0,0.35)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  BLOB = new THREE.CanvasTexture(c);
  return BLOB;
}

// Étiquette avec le pseudo au-dessus des autres voitures.
export function nameTag(name, color) {
  const [c, g] = canvas(256, 64);
  g.font = '600 30px Fredoka, system-ui, sans-serif';
  const w = Math.min(244, g.measureText(name).width + 36);
  g.fillStyle = 'rgba(10,11,24,0.72)';
  g.beginPath(); g.roundRect(128 - w / 2, 10, w, 44, 22); g.fill();
  g.fillStyle = color;
  g.beginPath(); g.arc(128 - w / 2 + 20, 32, 7, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(name, 128 + 8, 33);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  s.scale.set(3.2, 0.8, 1);
  return s;
}

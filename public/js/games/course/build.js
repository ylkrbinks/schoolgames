// Turbo : construction 3D du circuit et des voitures.
// Le circuit est défini en 2D (x, y) en « unités » ; en 3D, X = x * S et Z = y * S (mètres).
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry, RoomEnvironment } from '../../../vendor/three-addons.js';

export const S = 1 / 15; // 15 unités = 1 mètre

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

function makeTextures() {
  const rnd = rng(7);
  const T = {};
  // Asphalte : bords blancs + ligne centrale en pointillés (v = le long de la route, 1 motif = 12 m)
  {
    const [c, g] = canvas(256, 512);
    g.fillStyle = '#4a4d55';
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
    g.fillStyle = '#e8333a'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#f5f5f5'; g.fillRect(0, 64, 64, 64);
    T.kerb = tex(c);
  }
  // Herbe tondue (bandes)
  {
    const [c, g] = canvas(512);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = i % 2 ? '#5aa43e' : '#64b046';
      g.fillRect(0, i * 64, 512, 64);
    }
    speckle(g, 512, 512, 14000, rnd, 0.1, false);
    speckle(g, 512, 512, 6000, rnd, 0.08, true);
    T.grass = tex(c);
  }
  // Mur de protection : béton avec bandes rouges et blanches
  {
    const [c, g] = canvas(256, 64);
    g.fillStyle = '#e9e9ec'; g.fillRect(0, 0, 256, 64);
    for (let x = 0; x < 256; x += 64) { g.fillStyle = '#e23b3b'; g.fillRect(x, 0, 32, 64); }
    g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(0, 56, 256, 8);
    T.wall = tex(c);
  }
  // Damier de la ligne d'arrivée
  {
    const [c, g] = canvas(64, 256);
    for (let x = 0; x < 4; x++) for (let y = 0; y < 16; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#fafafa'; g.fillRect(x * 16, y * 16, 16, 16); }
    T.checker = tex(c, 1, 1);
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

export function buildCircuit(track, W, BAND, nearestFn, renderer, seed = 1) {
  const T = makeTextures();
  const scene = new THREE.Scene();
  const rnd = rng(seed * 977 + 3);
  const disposables = [];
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
  const skyGeo = keep(new THREE.SphereGeometry(900, 32, 16));
  const skyMat = keep(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(0x3d82e0) }, bottom: { value: new THREE.Color(0xcfe3f7) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 bottom; varying vec3 vP; void main(){ float h = clamp(vP.y * 1.6, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, pow(h, 0.7)), 1.0); }',
  }));
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);
  scene.fog = new THREE.Fog(0xcfe3f7, 250, 750);
  // nuages
  {
    const [c, g] = canvas(128);
    const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grd.addColorStop(0, 'rgba(255,255,255,0.95)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
    const ct = keep(new THREE.CanvasTexture(c));
    const cm = keep(new THREE.SpriteMaterial({ map: ct, fog: false, depthWrite: false, transparent: true, opacity: 0.85 }));
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2, r = 500 + rnd() * 250;
      for (let k = 0; k < 4; k++) {
        const s = new THREE.Sprite(cm);
        s.position.set(Math.cos(a) * r + (rnd() - 0.5) * 60, 160 + rnd() * 90 + k * 4, Math.sin(a) * r + (rnd() - 0.5) * 60);
        s.scale.set(90 + rnd() * 80, 35 + rnd() * 25, 1);
        scene.add(s);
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
  scene.add(new THREE.HemisphereLight(0xdcebff, 0x5d7a3a, 1.1));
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
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY) * S + 900;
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
  const shoulderMat = keep(new THREE.MeshStandardMaterial({ color: 0xc9b88f, roughness: 1, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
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
    const w = new THREE.Mesh(keep(wallGeo(line, 0.95, 0.3, 4)), wallMat);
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

  // ----- arbres et piles de pneus autour du circuit -----
  {
    const trunk = keep(new THREE.CylinderGeometry(0.18, 0.26, 1.6, 7));
    trunk.translate(0, 0.8, 0);
    const leaves = keep(new THREE.IcosahedronGeometry(1.6, 1));
    leaves.translate(0, 2.9, 0);
    const leaves2 = keep(new THREE.ConeGeometry(1.5, 3.8, 9));
    leaves2.translate(0, 3.2, 0);
    const trunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 }));
    const leafMat = keep(new THREE.MeshStandardMaterial({ color: 0x3f8f3a, roughness: 0.85, flatShading: true }));
    const pineMat = keep(new THREE.MeshStandardMaterial({ color: 0x2f6f3a, roughness: 0.85, flatShading: true }));
    const want = 320;
    const spots = [];
    let tries = 0;
    while (spots.length < want && tries < want * 30) {
      tries++;
      const x = b.minX - 900 + rnd() * (b.maxX - b.minX + 1800);
      const y = b.minY - 900 + rnd() * (b.maxY - b.minY + 1800);
      const d = nearestFn(track, x, y).dist;
      if (d < W + BAND + 60 || d > W + BAND + 1400) continue;
      spots.push([x * S, y * S, 0.7 + rnd() * 0.7, rnd() < 0.45]);
    }
    const nPine = spots.filter((s) => s[3]).length;
    const tr = new THREE.InstancedMesh(trunk, trunkMat, spots.length);
    const lf = new THREE.InstancedMesh(leaves, leafMat, spots.length - nPine);
    const pn = new THREE.InstancedMesh(leaves2, pineMat, nPine);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), col = new THREE.Color();
    let a = 0, p = 0;
    spots.forEach(([x, z, s, pine], i) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), rnd() * 6.28);
      m.compose(v.set(x, 0, z), q, sc.set(s, s * (0.9 + rnd() * 0.3), s));
      tr.setMatrixAt(i, m);
      if (pine) { pn.setMatrixAt(p, m); pn.setColorAt(p++, col.setHSL(0.33 + rnd() * 0.04, 0.45, 0.28 + rnd() * 0.06)); }
      else { lf.setMatrixAt(a, m); lf.setColorAt(a++, col.setHSL(0.26 + rnd() * 0.06, 0.5, 0.36 + rnd() * 0.08)); }
    });
    for (const im of [tr, lf, pn]) { im.castShadow = true; scene.add(im); }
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
    followSun(x, z) {
      sun.position.set(x + SUN_DIR.x * 80, SUN_DIR.y * 80, z + SUN_DIR.z * 80);
      sun.target.position.set(x, 0, z);
    },
    dispose() {
      scene.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
      for (const d of disposables) d.dispose?.();
    },
  };
}

// ---------------------------------------------------------------------------
// Voiture de course stylisée (environ 4,2 m × 1,9 m). L'avant pointe vers -z.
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
    dark: new THREE.MeshStandardMaterial({ color: 0x15161a, roughness: 0.6, metalness: 0.3 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0d1522, roughness: 0.05, metalness: 0.4, clearcoat: 1, envMapIntensity: 1.5 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.92 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xc8ccd4, roughness: 0.25, metalness: 0.9 }),
    head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4d0, emissiveIntensity: 1.2 }),
    tail: new THREE.MeshStandardMaterial({ color: 0xff2030, emissive: 0xff1020, emissiveIntensity: 0.9 }),
    white: new THREE.MeshStandardMaterial({ color: 0xf4f4f6, roughness: 0.4 }),
  });
  return CAR_MATS;
}

export function buildCar(color, number = '') {
  const M = carMats();
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 });
  const root = new THREE.Group(); // position au sol
  const body = new THREE.Group(); // caisse (roulis / tangage)
  root.add(body);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 4.6), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.6 }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.05;
  root.add(shadow);

  // caisse (profil de côté, u = vers l'avant)
  const hull = side([
    [-2.1, 0.28], [-2.12, 0.72], ['q', -2.1, 0.86, -1.9, 0.88], [-1.25, 0.9], [1.0, 0.82],
    ['q', 1.85, 0.74, 2.05, 0.56], [2.12, 0.42], ['q', 2.1, 0.28, 1.9, 0.26], [-1.9, 0.26],
  ], 1.86, paint, 0.07);
  body.add(hull);
  // bas de caisse et diffuseur
  const skirt = new THREE.Mesh(new RoundedBoxGeometry(1.9, 0.14, 3.9, 2, 0.05), M.dark);
  skirt.position.set(0, 0.25, 0);
  body.add(skirt);
  // habitacle
  const cabin = side([[-1.2, 0.86], [-0.72, 1.3], [0.3, 1.32], ['q', 0.6, 1.28, 1.05, 0.84]], 1.5, M.glass, 0.06);
  body.add(cabin);
  const roof = side([[-0.78, 1.28], [-0.7, 1.35], [0.28, 1.37], [0.36, 1.3]], 1.36, paint, 0.03);
  body.add(roof);
  // bande et numéro
  // bande blanche sur le capot et le coffre
  const st1 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.015, 2.2), M.white); st1.position.set(0, 0.88, -0.05 - 0.1); st1.rotation.x = 0.035;
  const st2 = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.015, 0.9), M.white); st2.position.set(0, 0.905, 1.6);
  body.add(st1, st2);
  if (number !== '') {
    const [c, g] = canvas(128);
    g.fillStyle = '#fff'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
    g.fillStyle = '#111'; g.font = '700 80px Fredoka, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(number), 64, 70);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const nm = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.5 });
    for (const sx of [1, -1]) {
      const d = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), nm);
      d.position.set(sx * 0.945, 0.58, 0.1);
      d.rotation.y = sx * Math.PI / 2;
      body.add(d);
    }
  }
  // phares / feux / calandre
  for (const sx of [-0.62, 0.62]) {
    const h = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.1, 0.1, 2, 0.03), M.head);
    h.position.set(sx, 0.62, -2.02);
    h.rotation.x = 0.5;
    body.add(h);
    const t = new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.1, 0.06, 2, 0.02), M.tail);
    t.position.set(sx, 0.68, 2.13);
    body.add(t);
  }
  const diffuser = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.2, 0.12, 2, 0.04), M.dark);
  diffuser.position.set(0, 0.36, 2.1);
  body.add(diffuser);
  for (const sx of [-0.35, 0.35]) {
    const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.14, 12), M.rim);
    ex.rotation.x = Math.PI / 2;
    ex.position.set(sx, 0.32, 2.16);
    body.add(ex);
  }
  const grille = new THREE.Mesh(new RoundedBoxGeometry(0.9, 0.12, 0.08, 2, 0.03), M.dark);
  grille.position.set(0, 0.4, -2.1);
  body.add(grille);
  // aileron
  const wing = new THREE.Mesh(new RoundedBoxGeometry(1.8, 0.05, 0.38, 2, 0.02), paint);
  wing.position.set(0, 1.18, 1.92);
  body.add(wing);
  for (const sx of [-0.6, 0.6]) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.3, 0.16), M.dark);
    s.position.set(sx, 1.02, 1.92);
    body.add(s);
  }
  for (const sx of [-0.9, 0.9]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.18, 0.42), M.dark);
    end.position.set(sx, 1.18, 1.92);
    body.add(end);
  }
  // rétroviseurs
  for (const sx of [-0.85, 0.85]) {
    const m = new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.1, 0.12, 2, 0.03), paint);
    m.position.set(sx, 1.0, -0.62);
    body.add(m);
  }
  // roues
  const tireGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 22);
  tireGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.31, 10);
  rimGeo.rotateZ(Math.PI / 2);
  const wheels = [];
  for (const [x, z, front] of [[-0.86, -1.32, true], [0.86, -1.32, true], [-0.86, 1.3, false], [0.86, 1.3, false]]) {
    const steer = new THREE.Group();
    steer.position.set(x, 0.36, z);
    const spin = new THREE.Group();
    steer.add(spin);
    spin.add(new THREE.Mesh(tireGeo, M.tire), new THREE.Mesh(rimGeo, M.rim));
    const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.315, 0.05, 0.34), M.dark);
    spin.add(spoke);
    root.add(steer);
    wheels.push({ steer, spin, front });
  }
  root.traverse((o) => { if (o.isMesh && o !== shadow) { o.castShadow = true; } });

  let roll = 0, pitch = 0;
  return {
    root,
    // vitesse (m/s), braquage (-1..1), glisse latérale, accélération
    animate(speed, steer, slip, accel, dt) {
      for (const w of wheels) {
        w.spin.rotation.x -= (speed / 0.36) * dt;
        if (w.front) w.steer.rotation.y += (-steer * 0.45 - w.steer.rotation.y) * Math.min(1, dt * 10);
      }
      roll += (-slip * 0.012 - roll) * Math.min(1, dt * 6);
      pitch += (accel * 0.004 - pitch) * Math.min(1, dt * 5);
      body.rotation.z = Math.max(-0.08, Math.min(0.08, roll));
      body.rotation.x = Math.max(-0.05, Math.min(0.05, pitch));
    },
    dispose() {
      root.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); if (o.material === paint || o === shadow) o.material.dispose?.(); } });
      paint.dispose();
    },
  };
}

let BLOB = null;
function blobTexture() {
  if (BLOB) return BLOB;
  const [c, g] = canvas(64, 128);
  const grd = g.createRadialGradient(32, 64, 6, 32, 64, 60);
  grd.addColorStop(0, 'rgba(0,0,0,0.75)'); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.setTransform(1, 0, 0, 2, 0, -64);
  g.fillStyle = grd; g.fillRect(0, 0, 64, 128);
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

// Arène : construction du décor 3D (textures dessinées par le code, lumières, ciel, carte).
import * as THREE from '../../../vendor/three.min.js';

// ---------- textures procédurales ----------
function canvasTex(size, draw, repeatMeters) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  draw(g, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData.meters = repeatMeters; // taille réelle couverte par la texture
  return t;
}

function noise(g, size, count, alpha, light = true) {
  for (let i = 0; i < count; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${Math.random() * alpha})`;
    const r = Math.random() * 2.2 + 0.4;
    g.fillRect(Math.random() * size, Math.random() * size, r, r);
  }
}

function blotches(g, size, count, color) {
  for (let i = 0; i < count; i++) {
    const x = Math.random() * size, y = Math.random() * size, r = 10 + Math.random() * 40;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}

function makeTextures() {
  const floor = canvasTex(512, (g, s) => {
    g.fillStyle = '#4a505e';
    g.fillRect(0, 0, s, s);
    blotches(g, s, 40, 'rgba(0,0,0,0.08)');
    noise(g, s, 5000, 0.08);
    noise(g, s, 3000, 0.12, false);
    const cell = s / 4; // 1 m
    g.strokeStyle = 'rgba(255,255,255,0.07)';
    g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) {
      g.beginPath(); g.moveTo(i * cell, 0); g.lineTo(i * cell, s); g.stroke();
      g.beginPath(); g.moveTo(0, i * cell); g.lineTo(s, i * cell); g.stroke();
    }
    g.strokeStyle = 'rgba(255,200,60,0.22)';
    g.lineWidth = 5;
    g.strokeRect(2, 2, s - 4, s - 4);
  }, 4);

  const concrete = canvasTex(256, (g, s) => {
    g.fillStyle = '#9a9ea8';
    g.fillRect(0, 0, s, s);
    blotches(g, s, 30, 'rgba(60,60,70,0.10)');
    noise(g, s, 3000, 0.10);
    noise(g, s, 2000, 0.12, false);
    g.fillStyle = 'rgba(0,0,0,0.18)';
    g.fillRect(0, s / 2 - 1, s, 2);
    g.fillRect(s / 2 - 1, 0, 2, s / 2);
    g.fillRect(s / 4 - 1, s / 2, 2, s / 2);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    for (const [x, y] of [[20, 20], [s - 20, 20], [20, s / 2 + 20], [s - 20, s / 2 + 20]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
  }, 2);

  const wall = canvasTex(256, (g, s) => {
    g.fillStyle = '#5d6475';
    g.fillRect(0, 0, s, s);
    noise(g, s, 2500, 0.08);
    for (let i = 0; i < 8; i++) {
      const x = (i * s) / 8;
      g.fillStyle = 'rgba(255,255,255,0.06)';
      g.fillRect(x + 2, 0, 6, s);
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.fillRect(x, 0, 2, s);
    }
  }, 4);

  const metal = canvasTex(256, (g, s) => {
    g.fillStyle = '#3f8797';
    g.fillRect(0, 0, s, s);
    noise(g, s, 2000, 0.07);
    // tôle à losanges
    for (let y = 0; y < s; y += 16) {
      for (let x = (y / 16) % 2 ? 8 : 0; x < s; x += 16) {
        g.fillStyle = 'rgba(255,255,255,0.12)';
        g.save(); g.translate(x + 4, y + 8); g.rotate(-0.6); g.fillRect(-4, -1, 8, 2.5); g.restore();
      }
    }
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    g.lineWidth = 3;
    g.strokeRect(1, 1, s - 2, s - 2);
  }, 2);

  const crate = canvasTex(256, (g, s) => {
    g.fillStyle = '#c47a35';
    g.fillRect(0, 0, s, s);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? 'rgba(0,0,0,0.07)' : 'rgba(255,255,255,0.05)';
      g.fillRect(0, (i * s) / 6, s, s / 6);
      g.fillStyle = 'rgba(60,30,10,0.35)';
      g.fillRect(0, (i * s) / 6, s, 2);
    }
    noise(g, s, 1500, 0.08, false);
    const b = 22;
    g.fillStyle = '#8a4f1f';
    g.fillRect(0, 0, s, b); g.fillRect(0, s - b, s, b); g.fillRect(0, 0, b, s); g.fillRect(s - b, 0, b, s);
    g.save(); g.translate(s / 2, s / 2); g.rotate(Math.PI / 4); g.fillRect(-s * 0.68, -b / 2, s * 1.36, b); g.restore();
    g.fillStyle = 'rgba(255,255,255,0.12)';
    g.fillRect(0, 0, s, 3);
  }, 0);

  const step = canvasTex(256, (g, s) => {
    g.fillStyle = '#9a9ea8';
    g.fillRect(0, 0, s, s);
    noise(g, s, 2500, 0.1);
    // bandes jaunes et noires
    for (let x = -s; x < s * 2; x += 40) {
      g.fillStyle = '#f2b705';
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 20, 0); g.lineTo(x + 20 - 48, 48); g.lineTo(x - 48, 48); g.fill();
    }
    g.fillStyle = 'rgba(0,0,0,0.55)';
    for (let x = -s; x < s * 2; x += 40) { g.beginPath(); g.moveTo(x + 20, 0); g.lineTo(x + 40, 0); g.lineTo(x + 40 - 48, 48); g.lineTo(x + 20 - 48, 48); g.fill(); }
  }, 1);

  const team = (base, light) => canvasTex(256, (g, s) => {
    g.fillStyle = base;
    g.fillRect(0, 0, s, s);
    noise(g, s, 1500, 0.08);
    g.fillStyle = light;
    for (let y = 20; y < s; y += 64) g.fillRect(0, y, s, 10);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(0, 0, s, 4); g.fillRect(0, s - 4, s, 4);
  }, 2);

  return {
    floor, concrete, wall, metal, crate, step,
    teamA: team('#c8333f', 'rgba(255,255,255,0.18)'),
    teamB: team('#2c62d8', 'rgba(255,255,255,0.18)'),
  };
}

// Boîte avec des coordonnées de texture « au mètre » (pas d'étirement).
function boxGeometry(b, meters) {
  const [x0, y0, z0, x1, y1, z1] = b;
  const w = x1 - x0, h = y1 - y0, d = z1 - z0;
  const geo = new THREE.BoxGeometry(w, h, d);
  if (!meters) return geo; // texture entière sur chaque face (caisses)
  const uv = geo.attributes.uv;
  // ordre des faces : +x, -x, +y, -y, +z, -z (4 sommets chacune)
  const faces = [[d, h, z0, y0], [d, h, z0, y0], [w, d, x0, z0], [w, d, x0, z0], [w, h, x0, y0], [w, h, x0, y0]];
  for (let f = 0; f < 6; f++) {
    const [du, dv, ou, ov] = faces[f];
    for (let k = 0; k < 4; k++) {
      const i = f * 4 + k;
      uv.setXY(i, (uv.getX(i) * du + ou) / meters, (uv.getY(i) * dv + ov) / meters);
    }
  }
  uv.needsUpdate = true;
  return geo;
}

export function buildWorld(map, quality) {
  const scene = new THREE.Scene();
  const tex = makeTextures();

  const mats = {
    floor: new THREE.MeshStandardMaterial({ map: tex.floor, roughness: 0.92, metalness: 0.02 }),
    concrete: new THREE.MeshStandardMaterial({ map: tex.concrete, roughness: 0.9 }),
    wall: new THREE.MeshStandardMaterial({ map: tex.wall, roughness: 0.85 }),
    metal: new THREE.MeshStandardMaterial({ map: tex.metal, roughness: 0.6, metalness: 0.05 }),
    crate: new THREE.MeshStandardMaterial({ map: tex.crate, roughness: 0.8 }),
    step: new THREE.MeshStandardMaterial({ map: tex.step, roughness: 0.85 }),
    teamA: new THREE.MeshStandardMaterial({ map: tex.teamA, roughness: 0.7 }),
    teamB: new THREE.MeshStandardMaterial({ map: tex.teamB, roughness: 0.7 }),
  };

  // ---------- carte ----------
  const solid = new THREE.Group();
  for (const b of map.boxes) {
    const m = b[6];
    const t = tex[m] || tex.concrete;
    const mesh = new THREE.Mesh(boxGeometry(b, t.userData.meters), mats[m] || mats.concrete);
    mesh.position.set((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2);
    mesh.castShadow = m !== 'floor';
    mesh.receiveShadow = true;
    solid.add(mesh);
  }
  scene.add(solid);

  // ---------- décor (sans collision) ----------
  const beamMat = new THREE.MeshStandardMaterial({ color: 0x59607a, roughness: 0.7, metalness: 0.05 });
  for (let x = -20; x <= 20; x += 8) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 38), beamMat);
    beam.position.set(x, 7.6, 0);
    beam.castShadow = true;
    scene.add(beam);
  }
  for (const z of [-12, 0, 12]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(50, 0.4, 0.35), beamMat);
    beam.position.set(0, 7.2, z);
    beam.castShadow = true;
    scene.add(beam);
  }
  // Bandes lumineuses sur les murs
  const stripW = new THREE.MeshBasicMaterial({ color: 0xdff6ff });
  const stripA = new THREE.MeshBasicMaterial({ color: 0xff5a66 });
  const stripB = new THREE.MeshBasicMaterial({ color: 0x5aa0ff });
  for (const z of [-17.95, 17.95]) {
    for (let x = -20; x <= 20; x += 10) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(6, 0.18, 0.08), stripW);
      s.position.set(x, 5.6, z);
      scene.add(s);
    }
  }
  for (const [x, mat] of [[-23.95, stripA], [23.95, stripB]]) {
    for (const z of [-12, 0, 12]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.25, 6), mat);
      s.position.set(x, 5.6, z);
      scene.add(s);
      const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.08, 3.2, 0.3), mat);
      s2.position.set(x, 3, z);
      scene.add(s2);
    }
  }
  // Lumières colorées près des zones d'apparition
  const la = new THREE.PointLight(0xff4d5e, 18, 16, 1.6);
  la.position.set(-21, 4, 0);
  const lb = new THREE.PointLight(0x4c8bff, 18, 16, 1.6);
  lb.position.set(21, 4, 0);
  scene.add(la, lb);

  // ---------- ciel ----------
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(400, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {},
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `varying vec3 vP;
        void main(){
          float h = vP.y;
          vec3 top = vec3(0.16,0.32,0.78);
          vec3 mid = vec3(0.55,0.72,0.98);
          vec3 hor = vec3(1.0,0.82,0.62);
          vec3 c = h > 0.15 ? mix(mid, top, smoothstep(0.15, 0.8, h)) : mix(hor, mid, smoothstep(-0.05, 0.15, h));
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  scene.add(sky);
  scene.fog = new THREE.Fog(0xc6d3ec, 70, 190);

  // ---------- lumières ----------
  scene.add(new THREE.HemisphereLight(0xd6e4ff, 0x4d4436, 1.25));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
  sun.position.set(18, 34, 10);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'basse' ? 1024 : 2048, quality === 'basse' ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -32; sc.right = 32; sc.top = 28; sc.bottom = -28; sc.near = 5; sc.far = 90;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  return { scene, mats };
}

// Petite texture ronde floue (flash du tir, étincelles).
export function glowTexture(inner = 'rgba(255,240,180,1)', outer = 'rgba(255,140,0,0)') {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, inner);
  grd.addColorStop(0.35, 'rgba(255,200,80,0.8)');
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

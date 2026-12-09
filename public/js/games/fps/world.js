// Arène : construction du décor 3D (textures dessinées par le code avec relief, éclairage, ciel, carte).
// Les blocs de collision de la carte restent des boîtes ; on les habille ici (bords arrondis,
// conteneurs, fûts, marches, ombres de contact) pour un rendu plus réaliste.
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry } from '../../../vendor/three-addons.js';

// ---------- textures procédurales ----------
const rnd = (() => { let s = 12345; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

function canvas(size) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}
function toTex(c, meters, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  t.userData.meters = meters; // taille réelle couverte par la texture
  return t;
}
// Carte de relief (gris) -> carte de normales.
function normalFrom(hc, strength, meters) {
  const s = hc.width;
  const src = hc.getContext('2d').getImageData(0, 0, s, s).data;
  const [c, g] = canvas(s);
  const out = g.createImageData(s, s);
  const h = (x, y) => src[(((y + s) % s) * s + ((x + s) % s)) * 4] / 255;
  for (let y = 0; y < s; y++) {
    for (let x = 0; x < s; x++) {
      const dx = (h(x + 1, y) - h(x - 1, y)) * strength;
      const dy = (h(x, y + 1) - h(x, y - 1)) * strength;
      const l = Math.hypot(dx, dy, 1);
      const i = (y * s + x) * 4;
      out.data[i] = ((-dx / l) * 0.5 + 0.5) * 255;
      out.data[i + 1] = ((dy / l) * 0.5 + 0.5) * 255;
      out.data[i + 2] = ((1 / l) * 0.5 + 0.5) * 255;
      out.data[i + 3] = 255;
    }
  }
  g.putImageData(out, 0, 0);
  return toTex(c, meters, false);
}
function noise(g, size, count, alpha, light = true, maxR = 2.2) {
  for (let i = 0; i < count; i++) {
    const v = light ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${rnd() * alpha})`;
    const r = rnd() * maxR + 0.4;
    g.fillRect(rnd() * size, rnd() * size, r, r);
  }
}
function blotches(g, size, count, color, rMin = 10, rMax = 50) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * size, y = rnd() * size, r = rMin + rnd() * (rMax - rMin);
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function streaks(g, size, count, color) {
  for (let i = 0; i < count; i++) {
    const x = rnd() * size, w = 2 + rnd() * 10, h = size * (0.2 + rnd() * 0.6);
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, color);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x, 0, w, h);
  }
}

function makeTextures() {
  const T = {};

  // Sol en béton lissé, dalles de 4 m avec joints
  {
    const S = 1024;
    const [c, g] = canvas(S);
    g.fillStyle = '#8e8c87';
    g.fillRect(0, 0, S, S);
    blotches(g, S, 50, 'rgba(30,30,36,0.06)', 30, 140);
    blotches(g, S, 40, 'rgba(255,255,255,0.05)', 30, 120);
    blotches(g, S, 3, 'rgba(10,10,14,0.12)', 20, 60); // taches d'huile
    noise(g, S, 14000, 0.06);
    noise(g, S, 9000, 0.08, false);
    const [hc, hg] = canvas(S);
    hg.fillStyle = '#808080';
    hg.fillRect(0, 0, S, S);
    g.fillStyle = 'rgba(15,15,20,0.55)';
    hg.fillStyle = '#202020';
    for (const p of [0, S / 2]) {
      g.fillRect(p, 0, 3, S); g.fillRect(0, p, S, 3);
      hg.fillRect(p, 0, 3, S); hg.fillRect(0, p, S, 3);
    }
    T.floor = toTex(c, 4);
    T.floorN = normalFrom(hc, 2.5, 4);
  }

  // Béton banché (murs bas, parapets) : panneaux, trous de banche, coulures
  {
    const S = 512;
    const [c, g] = canvas(S);
    g.fillStyle = '#d2c9b6';
    g.fillRect(0, 0, S, S);
    blotches(g, S, 30, 'rgba(90,80,65,0.07)', 10, 60);
    noise(g, S, 6000, 0.09);
    noise(g, S, 5000, 0.1, false);
    streaks(g, S, 8, 'rgba(90,80,65,0.07)');
    const [hc, hg] = canvas(S);
    hg.fillStyle = '#909090';
    hg.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) { hg.fillStyle = `rgba(0,0,0,${rnd() * 0.25})`; hg.fillRect(rnd() * S, rnd() * S, 2, 2); }
    g.fillStyle = 'rgba(40,40,40,0.35)';
    hg.fillStyle = '#303030';
    for (const y of [S / 2]) { g.fillRect(0, y - 1, S, 3); hg.fillRect(0, y - 1, S, 3); }
    for (const x of [0, S / 2]) { g.fillRect(x - 1, 0, 3, S); hg.fillRect(x - 1, 0, 3, S); }
    for (const [x, y] of [[S / 8, S / 4], [S * 3 / 8, S / 4], [S * 5 / 8, S / 4], [S * 7 / 8, S / 4], [S / 8, S * 3 / 4], [S * 3 / 8, S * 3 / 4], [S * 5 / 8, S * 3 / 4], [S * 7 / 8, S * 3 / 4]]) {
      g.fillStyle = 'rgba(30,30,30,0.5)'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill();
      hg.fillStyle = '#000'; hg.beginPath(); hg.arc(x, y, 5, 0, 7); hg.fill();
    }
    T.concrete = toTex(c, 2.4);
    T.concreteN = normalFrom(hc, 3, 2.4);
  }

  // Bardage en tôle ondulée (murs extérieurs)
  const corrugated = (base, meters, ribs, dirt = 0.12) => {
    const S = 512;
    const [c, g] = canvas(S);
    g.fillStyle = base;
    g.fillRect(0, 0, S, S);
    const step = S / ribs;
    for (let x = 0; x < S; x += step) {
      const grd = g.createLinearGradient(x, 0, x + step, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0.18)');
      grd.addColorStop(0.5, 'rgba(255,255,255,0.10)');
      grd.addColorStop(1, 'rgba(0,0,0,0.18)');
      g.fillStyle = grd;
      g.fillRect(x, 0, step, S);
    }
    streaks(g, S, 18, `rgba(40,30,25,${dirt})`);
    blotches(g, S, 20, 'rgba(0,0,0,0.08)', 20, 80);
    noise(g, S, 4000, 0.06);
    const [hc, hg] = canvas(S);
    for (let x = 0; x < S; x++) {
      const v = 128 + Math.sin((x / step) * Math.PI * 2) * 110;
      hg.fillStyle = `rgb(${v},${v},${v})`;
      hg.fillRect(x, 0, 1, S);
    }
    return [toTex(c, meters), normalFrom(hc, 1.6, meters)];
  };
  [T.wall, T.wallN] = corrugated('#d9d5cc', 3, 16, 0.05);
  [T.teamA, T.teamAN] = corrugated('#d8484f', 2.5, 12, 0.08);
  [T.teamB, T.teamBN] = corrugated('#3a78db', 2.5, 12, 0.08);

  // Briques (1 m : 4 briques de large, 16 rangées)
  {
    const S = 512;
    const [c, g] = canvas(S);
    const [hc, hg] = canvas(S);
    g.fillStyle = '#b9b2a6'; g.fillRect(0, 0, S, S); // joints
    hg.fillStyle = '#303030'; hg.fillRect(0, 0, S, S);
    const bw = S / 4, bh = S / 16;
    for (let r = 0; r < 16; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let k = -1; k < 5; k++) {
        const x = k * bw + off, y = r * bh;
        const t = rnd();
        g.fillStyle = `rgb(${150 + t * 40 | 0},${62 + t * 22 | 0},${44 + t * 14 | 0})`;
        g.fillRect(x + 3, y + 3, bw - 6, bh - 6);
        hg.fillStyle = '#a0a0a0'; hg.fillRect(x + 3, y + 3, bw - 6, bh - 6);
      }
    }
    noise(g, S, 7000, 0.1, false);
    noise(g, S, 3000, 0.06);
    blotches(g, S, 12, 'rgba(30,20,15,0.08)', 20, 70);
    T.brick = toTex(c, 1);
    T.brickN = normalFrom(hc, 2.5, 1);
  }

  // Façade d'immeuble : enduit + une fenêtre par travée de 3 m
  {
    const S = 512;
    const [c, g] = canvas(S);
    const [hc, hg] = canvas(S);
    g.fillStyle = '#d9c9a6'; g.fillRect(0, 0, S, S);
    hg.fillStyle = '#909090'; hg.fillRect(0, 0, S, S);
    blotches(g, S, 25, 'rgba(90,70,40,0.06)', 20, 80);
    noise(g, S, 6000, 0.07);
    streaks(g, S, 10, 'rgba(70,60,45,0.08)');
    const x0 = S * 0.27, x1 = S * 0.73, y0 = S * 0.22, y1 = S * 0.68;
    g.fillStyle = '#efe6d2'; g.fillRect(x0 - 10, y0 - 10, x1 - x0 + 20, y1 - y0 + 26); // encadrement
    const grd = g.createLinearGradient(0, y0, 0, y1);
    grd.addColorStop(0, '#5f7c99'); grd.addColorStop(0.55, '#2c3b4c'); grd.addColorStop(1, '#1d2631');
    g.fillStyle = grd; g.fillRect(x0, y0, x1 - x0, y1 - y0);
    g.fillStyle = '#e8e2d6'; g.fillRect((x0 + x1) / 2 - 4, y0, 8, y1 - y0); g.fillRect(x0, y0 + (y1 - y0) * 0.38, x1 - x0, 7);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + 70, y0); g.lineTo(x0, y0 + 90); g.fill();
    hg.fillStyle = '#404040'; hg.fillRect(x0, y0, x1 - x0, y1 - y0);
    hg.fillStyle = '#c0c0c0'; hg.fillRect(x0 - 10, y1 + 2, x1 - x0 + 20, 14);
    T.facade = toTex(c, 3);
    T.facadeN = normalFrom(hc, 2, 3);
  }

  // Asphalte (rues)
  {
    const S = 512;
    const [c, g] = canvas(S);
    g.fillStyle = '#56585d'; g.fillRect(0, 0, S, S);
    noise(g, S, 16000, 0.12);
    noise(g, S, 16000, 0.14, false);
    blotches(g, S, 14, 'rgba(20,20,25,0.12)', 20, 90);
    blotches(g, S, 8, 'rgba(255,255,255,0.04)', 30, 100);
    const [hc, hg] = canvas(S);
    hg.fillStyle = '#808080'; hg.fillRect(0, 0, S, S);
    for (let i = 0; i < 9000; i++) { hg.fillStyle = `rgba(0,0,0,${rnd() * 0.3})`; hg.fillRect(rnd() * S, rnd() * S, 2, 2); }
    T.road = toTex(c, 4);
    T.roadN = normalFrom(hc, 2, 4);
  }

  // Tôle à larmes (dessus des plateformes et des marches)
  {
    const S = 512;
    const [c, g] = canvas(S);
    g.fillStyle = '#6a7079';
    g.fillRect(0, 0, S, S);
    noise(g, S, 5000, 0.07);
    blotches(g, S, 25, 'rgba(0,0,0,0.12)', 10, 50);
    const [hc, hg] = canvas(S);
    hg.fillStyle = '#707070';
    hg.fillRect(0, 0, S, S);
    const st = 32;
    for (let y = 0; y < S; y += st) {
      for (let x = ((y / st) % 2) * (st / 2); x < S + st; x += st) {
        for (const [gg, col] of [[g, 'rgba(255,255,255,0.16)'], [hg, '#e0e0e0']]) {
          gg.save(); gg.translate(x, y + st / 2); gg.rotate(((y / st) % 2 ? 1 : -1) * 0.75);
          gg.fillStyle = col; gg.beginPath(); gg.ellipse(0, 0, 9, 2.6, 0, 0, 7); gg.fill(); gg.restore();
        }
      }
    }
    T.deck = toTex(c, 1.2);
    T.deckN = normalFrom(hc, 2, 1.2);
  }

  // Acier peint (côtés des plateformes) : panneaux et rivets
  {
    const S = 512;
    const [c, g] = canvas(S);
    g.fillStyle = '#3c9aa8';
    g.fillRect(0, 0, S, S);
    blotches(g, S, 18, 'rgba(0,0,0,0.06)', 15, 70);
    streaks(g, S, 5, 'rgba(30,20,10,0.07)');
    noise(g, S, 4000, 0.06);
    const [hc, hg] = canvas(S);
    hg.fillStyle = '#808080';
    hg.fillRect(0, 0, S, S);
    for (const gg of [g, hg]) {
      gg.fillStyle = gg === g ? 'rgba(0,0,0,0.35)' : '#202020';
      gg.fillRect(0, 0, S, 4); gg.fillRect(0, 0, 4, S); gg.fillRect(S / 2, 0, 3, S);
      gg.fillStyle = gg === g ? 'rgba(255,255,255,0.25)' : '#ffffff';
      for (let x = 14; x < S; x += S / 8) for (const y of [14, S - 14]) { gg.beginPath(); gg.arc(x, y, 4, 0, 7); gg.fill(); }
    }
    T.steel = toTex(c, 2);
    T.steelN = normalFrom(hc, 2, 2);
  }

  // Caisse en bois : planches + cadre + croix (texture entière sur chaque face)
  {
    const S = 512;
    const [c, g] = canvas(S);
    const [hc, hg] = canvas(S);
    g.fillStyle = '#a8703a';
    g.fillRect(0, 0, S, S);
    hg.fillStyle = '#808080';
    hg.fillRect(0, 0, S, S);
    const n = 6;
    for (let i = 0; i < n; i++) {
      const y = (i * S) / n;
      g.fillStyle = `hsl(28, ${45 + rnd() * 10}%, ${36 + rnd() * 10}%)`;
      g.fillRect(0, y, S, S / n);
      for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(60,30,10,${rnd() * 0.15})`; g.fillRect(0, y + rnd() * (S / n), S, 1 + rnd() * 2); }
      g.fillStyle = 'rgba(40,20,5,0.6)'; g.fillRect(0, y, S, 3);
      hg.fillStyle = '#303030'; hg.fillRect(0, y, S, 3);
    }
    const b = 44;
    const frame = (gg, col, hcol) => {
      gg.fillStyle = col;
      gg.fillRect(0, 0, S, b); gg.fillRect(0, S - b, S, b); gg.fillRect(0, 0, b, S); gg.fillRect(S - b, 0, b, S);
      gg.save(); gg.translate(S / 2, S / 2); gg.rotate(Math.PI / 4); gg.fillRect(-S * 0.66, -b / 2, S * 1.32, b); gg.restore();
      if (hcol) { gg.strokeStyle = hcol; gg.lineWidth = 3; gg.strokeRect(b, b, S - 2 * b, S - 2 * b); }
    };
    frame(g, '#8e5a2a', 'rgba(30,15,5,0.6)');
    frame(hg, '#d0d0d0', '#202020');
    noise(g, S, 3000, 0.08, false);
    g.fillStyle = 'rgba(30,30,30,0.6)';
    for (const [x, y] of [[b / 2, b / 2], [S - b / 2, b / 2], [b / 2, S - b / 2], [S - b / 2, S - b / 2]]) { g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
    T.crate = toTex(c, 0);
    T.crateN = normalFrom(hc, 3, 0);
  }

  // Ombre de contact (dégradé doux)
  {
    const S = 128;
    const [c, g] = canvas(S);
    const img = g.createImageData(S, S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const dx = Math.max(0, Math.abs(x - S / 2 + 0.5) / (S / 2) - 0.55) / 0.45;
        const dy = Math.max(0, Math.abs(y - S / 2 + 0.5) / (S / 2) - 0.55) / 0.45;
        const d = Math.min(1, Math.hypot(dx, dy));
        const i = (y * S + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 0;
        img.data[i + 3] = Math.pow(1 - d, 1.8) * 255;
      }
    }
    g.putImageData(img, 0, 0);
    T.ao = new THREE.CanvasTexture(c);
  }
  return T;
}

// Coordonnées de texture « au mètre » calculées à partir de la position (marche aussi pour les bords arrondis).
function meterUV(geo, meters, center) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + center.x, y = pos.getY(i) + center.y, z = pos.getZ(i) + center.z;
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u / meters;
    uv[i * 2 + 1] = v / meters;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
// Texture entière sur chaque face (caisses).
function faceUV(geo, size) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / size.x + 0.5, y = pos.getY(i) / size.y + 0.5, z = pos.getZ(i) / size.z + 0.5;
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u;
    uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function buildWorld(map, quality, renderer) {
  const scene = new THREE.Scene();
  const T = makeTextures();
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const nScale = (k) => new THREE.Vector2(k, k);

  const M = {
    floor: std({ map: T.floor, normalMap: T.floorN, normalScale: nScale(0.6), roughness: 0.78, metalness: 0.0 }),
    concrete: std({ map: T.concrete, normalMap: T.concreteN, normalScale: nScale(0.7), roughness: 0.9 }),
    wall: std({ map: T.wall, normalMap: T.wallN, normalScale: nScale(1), roughness: 0.55, metalness: 0.35 }),
    deck: std({ map: T.deck, normalMap: T.deckN, normalScale: nScale(1), roughness: 0.5, metalness: 0.55 }),
    steel: std({ map: T.steel, normalMap: T.steelN, normalScale: nScale(0.8), roughness: 0.55, metalness: 0.3 }),
    crate: std({ map: T.crate, normalMap: T.crateN, normalScale: nScale(0.9), roughness: 0.82 }),
    teamA: std({ map: T.teamA, normalMap: T.teamAN, normalScale: nScale(1), roughness: 0.5, metalness: 0.3 }),
    teamB: std({ map: T.teamB, normalMap: T.teamBN, normalScale: nScale(1), roughness: 0.5, metalness: 0.3 }),
    frame: std({ color: 0x2a2d33, roughness: 0.6, metalness: 0.5 }),
    beam: std({ color: 0x5c6573, roughness: 0.5, metalness: 0.55 }),
    yellow: std({ color: 0xf0b400, roughness: 0.6 }),
    black: std({ color: 0x18191c, roughness: 0.7 }),
    lamp: new THREE.MeshBasicMaterial({ color: 0xfff6e0 }),
    ao: new THREE.MeshBasicMaterial({ map: T.ao, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
  };
  const corr = (color) => std({ map: T.wall, normalMap: T.wallN, normalScale: nScale(1), color, roughness: 0.5, metalness: 0.3 });
  Object.assign(M, {
    c1: corr(0xd8763a), c2: corr(0x4f8f5f), c3: corr(0x3f7fae), c4: corr(0xe0b440),
    brick: std({ map: T.brick, normalMap: T.brickN, normalScale: nScale(1), roughness: 0.85 }),
    plaster: std({ map: T.concrete, normalMap: T.concreteN, normalScale: nScale(0.35), color: 0xfff2dc, roughness: 0.9 }),
    facade: std({ map: T.facade, normalMap: T.facadeN, normalScale: nScale(1), roughness: 0.8 }),
    road: std({ map: T.road, normalMap: T.roadN, normalScale: nScale(0.7), roughness: 0.92 }),
    glass: std({ color: 0x1d2a36, roughness: 0.08, metalness: 0.6 }),
    tyre: std({ color: 0x151517, roughness: 0.9 }),
    chrome: std({ color: 0xd8dde3, roughness: 0.2, metalness: 1 }),
  });
  const CAR_COLORS = [0xc8372d, 0x2e5fa8, 0xe9e6df, 0x2f3438, 0x4e8a5a, 0xd9a93a];
  let carK = 0;
  const BARREL_COLORS = [0x2f5d9a, 0xa83a2c, 0x4d5d35, 0x2f5d9a];

  const solid = new THREE.Group();
  scene.add(solid);
  const addMesh = (geo, mat, x, y, z, cast = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = cast;
    m.receiveShadow = true;
    solid.add(m);
    return m;
  };
  // Ombre de contact au pied d'un objet
  const contact = (x0, z0, x1, z1, y, pad = 0.45) => {
    const w = x1 - x0 + pad * 2, d = z1 - z0 + pad * 2;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), M.ao);
    m.rotation.x = -Math.PI / 2;
    m.position.set((x0 + x1) / 2, y + 0.005, (z0 + z1) / 2);
    m.renderOrder = 1;
    scene.add(m);
  };
  const rounded = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.05, h / 2.05, d / 2.05));

  // ---------- habillage des blocs de la carte ----------
  for (const b of map.boxes) {
    const [x0, y0, z0, x1, y1, z1, m] = b;
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    const c = new THREE.Vector3((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const onGround = y0 <= 0.01;

    if (m === 'floor') {
      const geo = meterUV(new THREE.BoxGeometry(w, h, d), T.floor.userData.meters, c);
      addMesh(geo, M.floor, c.x, c.y, c.z, false);
      continue;
    }
    if (m === 'wall') {
      const pillar = w <= 1.01 && d <= 1.01;
      if (pillar) {
        // Poteau en béton avec bande de sécurité en bas
        addMesh(meterUV(rounded(w, h, d, 0.06), 2.4, c), M.concrete, c.x, c.y, c.z);
        addMesh(rounded(w + 0.02, 0.6, d + 0.02, 0.06), M.yellow, c.x, 0.3, c.z);
        for (let k = 0; k < 3; k++) addMesh(new THREE.BoxGeometry(w + 0.03, 0.08, d + 0.03), M.black, c.x, 0.12 + k * 0.18, c.z, false);
        contact(x0, z0, x1, z1, 0);
      } else {
        addMesh(meterUV(new THREE.BoxGeometry(w, h, d), T.wall.userData.meters, c), M.wall, c.x, c.y, c.z);
        // Soubassement en béton + lisse métallique en haut
        const inner = (v, lo, hi) => (Math.abs(v - lo) < Math.abs(v - hi) ? lo : hi); // face côté arène
        const along = w > d;
        const face = along ? inner(0, z0, z1) : inner(0, x0, x1);
        const sign = -Math.sign(face);
        const t = 0.06;
        const base = along ? new THREE.BoxGeometry(w, 1.1, t) : new THREE.BoxGeometry(t, 1.1, d);
        const bc = along ? new THREE.Vector3(c.x, 0.55, face + sign * t / 2) : new THREE.Vector3(face + sign * t / 2, 0.55, c.z);
        addMesh(meterUV(base, 2.4, bc), M.concrete, bc.x, bc.y, bc.z, false);
        const cap = along ? new THREE.BoxGeometry(w, 0.25, 0.12) : new THREE.BoxGeometry(0.12, 0.25, d);
        addMesh(cap, M.beam, along ? c.x : face + sign * 0.06, y1 - 0.12, along ? face + sign * 0.06 : c.z);
        // Poteaux de structure tous les 8 m
        const span = along ? w : d;
        for (let s = -span / 2 + 4; s <= span / 2 - 3.9; s += 8) {
          const geo = new THREE.BoxGeometry(along ? 0.3 : 0.12, h, along ? 0.12 : 0.3);
          addMesh(geo, M.beam, along ? c.x + s : face + sign * 0.06, h / 2, along ? face + sign * 0.06 : c.z + s);
        }
      }
      continue;
    }
    if (m === 'concrete') {
      addMesh(meterUV(rounded(w, h, d, 0.05), T.concrete.userData.meters, c), M.concrete, c.x, c.y, c.z);
      contact(x0, z0, x1, z1, y0, 0.35);
      continue;
    }
    if (m === 'metal' || m === 'step') {
      // Dessus en tôle à larmes, côtés en acier peint, nez de marche jaune
      const geo = new THREE.BoxGeometry(w, h, d);
      meterUV(geo, 1.2, c);
      const mats = [M.steel, M.steel, M.deck, M.steel, M.steel, M.steel];
      addMesh(geo, mats, c.x, c.y, c.z);
      // bordure en haut des côtés
      const edge = m === 'step' ? M.yellow : M.frame;
      const eh = m === 'step' ? 0.05 : 0.12;
      addMesh(new THREE.BoxGeometry(w + 0.02, eh, 0.04), edge, c.x, y1 - eh / 2, z0 - 0.01, false);
      addMesh(new THREE.BoxGeometry(w + 0.02, eh, 0.04), edge, c.x, y1 - eh / 2, z1 + 0.01, false);
      addMesh(new THREE.BoxGeometry(0.04, eh, d + 0.02), edge, x0 - 0.01, y1 - eh / 2, c.z, false);
      addMesh(new THREE.BoxGeometry(0.04, eh, d + 0.02), edge, x1 + 0.01, y1 - eh / 2, c.z, false);
      if (onGround) contact(x0, z0, x1, z1, 0, m === 'step' ? 0.25 : 0.5);
      continue;
    }
    if (m === 'crate') {
      const geo = faceUV(rounded(w, h, d, 0.035), new THREE.Vector3(w, h, d));
      addMesh(geo, M.crate, c.x, c.y, c.z);
      contact(x0, z0, x1, z1, y0, 0.3);
      continue;
    }
    if (m === 'road') {
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), T.road.userData.meters, c), M.road, c.x, c.y, c.z, false);
      continue;
    }
    if (m === 'brick' || m === 'plaster' || m === 'facade') {
      const meters = m === 'brick' ? 1 : m === 'facade' ? 3 : 2.4;
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), meters, c), M[m], c.x, c.y, c.z);
      if (onGround) contact(x0, z0, x1, z1, 0, 0.35);
      if (m === 'facade') {
        // corniche en haut + soubassement
        addMesh(new THREE.BoxGeometry(w + 0.3, 0.3, d + 0.3), M.concrete, c.x, y1 - 0.15, c.z);
        addMesh(new THREE.BoxGeometry(w + 0.08, 0.8, d + 0.08), M.concrete, c.x, 0.4, c.z, false);
      }
      continue;
    }
    if (m === 'slab') {
      addMesh(meterUV(new THREE.BoxGeometry(w, h, d), 2.4, c), M.concrete, c.x, c.y, c.z);
      continue;
    }
    if (m === 'car') {
      // Voiture : caisse + habitacle vitré + roues (dans la boîte de collision)
      const alongX = w > d, L = alongX ? w : d, Wd = alongX ? d : w;
      const g = new THREE.Group();
      const paint = std({ color: CAR_COLORS[carK++ % CAR_COLORS.length], roughness: 0.25, metalness: 0.6 });
      const body = new THREE.Mesh(rounded(L, 0.62, Wd, 0.14), paint); body.position.y = 0.66; g.add(body);
      const cab = new THREE.Mesh(rounded(L * 0.52, 0.5, Wd * 0.9, 0.12), M.glass); cab.position.set(-L * 0.04, 1.18, 0); g.add(cab);
      const roof = new THREE.Mesh(rounded(L * 0.46, 0.06, Wd * 0.86, 0.03), paint); roof.position.set(-L * 0.05, 1.42, 0); g.add(roof);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const wh = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 20), M.tyre);
        wh.rotation.x = Math.PI / 2; wh.position.set(sx * L * 0.32, 0.33, sz * (Wd / 2 - 0.12)); g.add(wh);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.25, 14), M.chrome);
        hub.rotation.x = Math.PI / 2; hub.position.copy(wh.position); g.add(hub);
      }
      for (const sz of [-1, 1]) {
        const hl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.12, 0.3), M.lamp); hl.position.set(L / 2, 0.75, sz * Wd * 0.32); g.add(hl);
        const tl = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.1, 0.3), new THREE.MeshBasicMaterial({ color: 0xb0151c })); tl.position.set(-L / 2, 0.8, sz * Wd * 0.32); g.add(tl);
      }
      g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      g.position.set(c.x, y0, c.z);
      if (!alongX) g.rotation.y = Math.PI / 2;
      if ((x0 + z0) % 2 < 0) g.rotation.y += Math.PI;
      solid.add(g);
      contact(x0, z0, x1, z1, 0, 0.5);
      continue;
    }
    if (m === 'teamA' || m === 'teamB' || /^c[1-4]$/.test(m)) {
      // Conteneur : tôle ondulée de couleur + cadre sombre aux arêtes
      addMesh(meterUV(new THREE.BoxGeometry(w - 0.06, h - 0.06, d - 0.06), m[0] === 'c' ? 3 : 2.5, c), M[m], c.x, c.y, c.z);
      const f = 0.09;
      for (const [sx, sz] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) addMesh(new THREE.BoxGeometry(f, h, f), M.frame, sx + (sx === x0 ? f / 2 : -f / 2), c.y, sz + (sz === z0 ? f / 2 : -f / 2));
      for (const y of [y0 + f / 2, y1 - f / 2]) {
        addMesh(new THREE.BoxGeometry(w, f, f), M.frame, c.x, y, z0 + f / 2);
        addMesh(new THREE.BoxGeometry(w, f, f), M.frame, c.x, y, z1 - f / 2);
        addMesh(new THREE.BoxGeometry(f, f, d), M.frame, x0 + f / 2, y, c.z);
        addMesh(new THREE.BoxGeometry(f, f, d), M.frame, x1 - f / 2, y, c.z);
      }
      if (onGround) contact(x0, z0, x1, z1, 0, 0.4);
      continue;
    }
    if (m === 'barrels') {
      // 4 fûts métalliques dans le bloc de collision
      const r = Math.min(w, d) / 4 - 0.02;
      let k = 0;
      for (const fx of [0.25, 0.75]) {
        for (const fz of [0.25, 0.75]) {
          const n = BARREL_COLORS.length, col = BARREL_COLORS[(((k++ + Math.round(x0)) % n) + n) % n];
          const mat = std({ color: col, roughness: 0.45, metalness: 0.45 });
          const bx = x0 + w * fx, bz = z0 + d * fz;
          addMesh(new THREE.CylinderGeometry(r, r, h - 0.02, 24), mat, bx, h / 2, bz);
          for (const y of [0.05, h * 0.36, h * 0.68, h - 0.05]) addMesh(new THREE.TorusGeometry(r, 0.012, 6, 24), mat, bx, y, bz, false).rotation.x = Math.PI / 2;
          addMesh(new THREE.CylinderGeometry(0.04, 0.04, 0.02, 10), M.black, bx + r * 0.5, h, bz, false);
        }
      }
      contact(x0, z0, x1, z1, 0, 0.3);
      continue;
    }
    addMesh(meterUV(rounded(w, h, d, 0.04), 2.4, c), M.concrete, c.x, c.y, c.z);
  }

  if (map.theme === 'hangar') {
    // ---------- charpente métallique (poutres en I) ----------
    const iBeam = (len, hgt, along) => {
      const g = new THREE.Group();
      const fl = 0.035, wb = 0.03, fw = 0.32;
      const mk = (sx, sy, sz, y) => { const m = new THREE.Mesh(along === 'z' ? new THREE.BoxGeometry(sx, sy, sz) : new THREE.BoxGeometry(sz, sy, sx), M.beam); m.position.y = y; m.castShadow = true; g.add(m); };
      mk(fw, fl, len, hgt / 2 - fl / 2);
      mk(fw, fl, len, -hgt / 2 + fl / 2);
      mk(wb, hgt, len, 0);
      return g;
    };
    for (let x = -20; x <= 20; x += 8) {
      const b = iBeam(37.6, 0.7, 'z');
      b.position.set(x, 7.55, 0);
      scene.add(b);
      // Lampes suspendues
      for (const z of [-9, 0, 9]) {
        const shade = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.42, 0.32, 20, 1, true), std({ color: 0x2d3139, roughness: 0.5, metalness: 0.6, side: THREE.DoubleSide }));
        shade.position.set(x, 6.55, z);
        scene.add(shade);
        const bulb = new THREE.Mesh(new THREE.CircleGeometry(0.36, 20), M.lamp);
        bulb.rotation.x = Math.PI / 2;
        bulb.position.set(x, 6.42, z);
        scene.add(bulb);
        const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.65, 4), M.black);
        cable.position.set(x, 7.05, z);
        scene.add(cable);
      }
    }
    for (const z of [-12, 0, 12]) {
      const b = iBeam(49.6, 0.45, 'x');
      b.position.set(0, 7.0, z);
      scene.add(b);
    }

    // Bandes lumineuses de couleur près des zones d'apparition
    const stripA = new THREE.MeshBasicMaterial({ color: 0xff5a66 });
    const stripB = new THREE.MeshBasicMaterial({ color: 0x5aa0ff });
    for (const [x, mat] of [[-23.9, stripA], [23.9, stripB]]) {
      for (const z of [-12, 0, 12]) {
        const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 5), mat);
        s.position.set(x, 4.6, z);
        scene.add(s);
      }
    }
    // Marquages au sol : allée centrale + zones d'apparition
    const paint = (x0, z0, x1, z1, color, opacity = 0.75) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0), new THREE.MeshStandardMaterial({ color, roughness: 0.7, transparent: true, opacity, polygonOffset: true, polygonOffsetFactor: -1 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set((x0 + x1) / 2, 0.004, (z0 + z1) / 2);
      m.receiveShadow = true;
      scene.add(m);
    };
    for (const s of [-1, 1]) {
      paint(-23.4, s * 12.6 - 0.06, 23.4, s * 12.6 + 0.06, 0xe8b100, 0.6);
      paint(s * 19.2 - 0.06, -12.6, s * 19.2 + 0.06, 12.6, s < 0 ? 0xff4d5e : 0x4c8bff, 0.7);
    }

    const la = new THREE.PointLight(0xff4d5e, 14, 14, 1.8);
    la.position.set(-21, 4, 0);
    const lb = new THREE.PointLight(0x4c8bff, 14, 14, 1.8);
    lb.position.set(21, 4, 0);
    scene.add(la, lb);
  }

  // ---------- décor hors carte (on ne peut pas y aller) ----------
  const [bx0, bz0, bx1, bz1] = map.bounds;
  const deco = (geo, mat, x, y, z, cast = false) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true; scene.add(m); return m; };
  if (map.theme === 'port' || map.theme === 'ville') {
    // Sol tout autour
    const out = deco(new THREE.PlaneGeometry(500, 500), map.theme === 'port' ? M.floor : M.road, 0, -0.02, 0);
    out.rotation.x = -Math.PI / 2;
    meterUV(out.geometry, 4, new THREE.Vector3());
  }
  if (map.theme === 'port') {
    // Mer au nord, grues et piles de conteneurs derrière les murs
    const sea = deco(new THREE.PlaneGeometry(600, 200), std({ color: 0x24506e, roughness: 0.15, metalness: 0.3 }), 0, 0.02, bz1 + 112);
    sea.rotation.x = -Math.PI / 2;
    const quay = deco(new THREE.BoxGeometry(600, 0.6, 1.2), M.concrete, 0, 0.3, bz1 + 12);
    quay.receiveShadow = true;
    const crane = (x, z, rot) => {
      const g = new THREE.Group();
      const leg = (lx, lz) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.8, 22, 0.8), M.c1); m.position.set(lx, 11, lz); g.add(m); };
      leg(-5, -4); leg(5, -4); leg(-5, 4); leg(5, 4);
      for (const y of [8, 21]) for (const lz of [-4, 4]) { const m = new THREE.Mesh(new THREE.BoxGeometry(11, 0.7, 0.7), M.c1); m.position.set(0, y, lz); g.add(m); }
      const boom = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.4, 46), M.c1); boom.position.set(0, 23, 10); g.add(boom);
      const cab = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 3), M.c4); cab.position.set(0, 20.6, 2); g.add(cab);
      g.position.set(x, 0, z); g.rotation.y = rot;
      g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      scene.add(g);
    };
    crane(-25, bz1 + 9, 0); crane(10, bz1 + 9, 0); crane(42, bz1 + 9, 0);
    const mats = [M.c1, M.c2, M.c3, M.c4];
    let k = 0;
    for (let x = bx0 - 30; x <= bx1 + 30; x += 7) {
      for (const z of [bz0 - 6, bz0 - 9]) {
        const n = 1 + ((x * 7 + z) & 3) % 3;
        for (let l = 0; l < n; l++) deco(new THREE.BoxGeometry(6, 2.6, 2.4), mats[k++ % 4], x, 1.3 + l * 2.6, z);
      }
    }
    for (const sx of [bx0 - 6, bx1 + 6]) for (let z = bz0; z <= bz1; z += 7) {
      const n = 1 + ((z * 3 + sx) & 3) % 3;
      for (let l = 0; l < n; l++) deco(new THREE.BoxGeometry(2.4, 2.6, 6), mats[k++ % 4], sx, 1.3 + l * 2.6, z);
    }
  }
  if (map.theme === 'ville') {
    // Immeubles tout autour : la ville continue derrière les murs
    let k = 0;
    const tall = (x, z, w, d) => {
      const h = 9 + ((k++ * 37) % 4) * 3;
      const m = deco(meterUV(new THREE.BoxGeometry(w, h, d), 3, new THREE.Vector3(x, h / 2, z)), M.facade, x, h / 2, z);
      m.castShadow = true;
      deco(new THREE.BoxGeometry(w + 0.4, 0.4, d + 0.4), M.concrete, x, h, z);
    };
    for (let x = bx0 - 4; x < bx1 + 4; x += 12) { tall(x + 6, bz0 - 7, 11.5, 10); tall(x + 6, bz1 + 7, 11.5, 10); }
    for (let z = bz0; z < bz1; z += 12) { tall(bx0 - 7, z + 6, 10, 11.5); tall(bx1 + 7, z + 6, 10, 11.5); }
    // Lampadaires le long des murs
    for (let x = bx0 + 6; x < bx1; x += 12) for (const z of [bz0 + 0.4, bz1 - 0.4]) {
      deco(new THREE.CylinderGeometry(0.07, 0.09, 4.2, 10), M.frame, x, 2.1, z, true);
      deco(new THREE.BoxGeometry(0.6, 0.12, 0.3), M.frame, x, 4.2, z - Math.sign(z) * 0.2);
      deco(new THREE.BoxGeometry(0.45, 0.04, 0.2), M.lamp, x, 4.13, z - Math.sign(z) * 0.2);
    }
  }
  // Bandes de couleur des équipes sur les abris
  if (map.theme !== 'hangar') {
    const la = new THREE.PointLight(0xff4d5e, 10, 12, 1.8);
    la.position.set(bx0 + 3, 3, 0);
    const lb = new THREE.PointLight(0x4c8bff, 10, 12, 1.8);
    lb.position.set(bx1 - 3, 3, 0);
    scene.add(la, lb);
  }

  // ---------- ciel ----------
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP;
      void main(){
        float h = vP.y;
        vec3 top = vec3(0.20,0.38,0.75);
        vec3 mid = vec3(0.58,0.72,0.92);
        vec3 hor = vec3(0.93,0.86,0.76);
        vec3 c = h > 0.12 ? mix(mid, top, smoothstep(0.12, 0.85, h)) : mix(hor, mid, smoothstep(-0.05, 0.12, h));
        // soleil
        vec3 sd = normalize(vec3(0.45, 0.8, 0.25));
        float s = max(dot(vP, sd), 0.0);
        c += vec3(1.0,0.9,0.7) * (pow(s, 600.0) * 2.0 + pow(s, 12.0) * 0.12);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), skyMat);
  scene.add(sky);
  scene.fog = new THREE.Fog(0xb9c6dc, 60, 200);

  // Reflets réalistes : l'environnement (ciel) éclaire et se reflète sur les matériaux.
  if (renderer) {
    const envScene = new THREE.Scene();
    envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), skyMat));
    const ground = new THREE.Mesh(new THREE.CircleGeometry(9, 24), new THREE.MeshBasicMaterial({ color: 0x55565c }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.5;
    envScene.add(ground);
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(envScene, 0.02).texture;
    scene.environmentIntensity = 0.45;
    pm.dispose();
  }

  // ---------- lumières ----------
  scene.add(new THREE.HemisphereLight(0xd6e4ff, 0x4d4436, 0.95));
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.6);
  sun.position.set(18, 32, 10);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'basse' ? 1024 : 2048, quality === 'basse' ? 1024 : 2048);
  const sc = sun.shadow.camera;
  const big = map.bounds[2] - map.bounds[0] > 60;
  const R = big ? 34 : 32;
  sc.left = -R; sc.right = R; sc.top = big ? R : 28; sc.bottom = big ? -R : -28; sc.near = 5; sc.far = 110;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  // Grandes cartes : la zone d'ombre suit le joueur (ombres nettes sans énorme texture).
  const sunOff = sun.position.clone();
  const follow = (x, z) => {
    if (!big) return;
    const sx = Math.round(x / 2) * 2, sz = Math.round(z / 2) * 2;
    sun.position.set(sx + sunOff.x, sunOff.y, sz + sunOff.z);
    sun.target.position.set(sx, 0, sz);
  };
  return { scene, mats: M, follow };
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

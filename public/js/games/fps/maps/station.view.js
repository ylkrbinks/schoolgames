// Station Fantôme : rendu 3D (navigateur uniquement).
// Tout est dessiné par le code (textures sur canvas, aucune image externe).
// Les objets fixes sont fusionnés par matériau à la fin (peu d'appels de dessin).
// Lumières : 1 directionnelle (seule à projeter des ombres) + 3 ponctuelles (néon du quai, salle technique,
// train / gyrophare). La 4e lumière ponctuelle est la lueur des tirs, gérée par le jeu.
import * as THREE from '../../../../vendor/three.min.js';
import { mergeGeometries, RoomEnvironment } from '../../../../vendor/three-addons.js';
import { nuance } from '../nuance.js';

let seed = 777;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const pick = (list) => list[Math.floor(rnd() * list.length)];

// ---------- textures sur canvas ----------
function canvas(w, h = w) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, meters, pixel = false) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (pixel) t.magFilter = THREE.NearestFilter;
  t.anisotropy = 4;
  t.userData.meters = meters;
  return t;
}
const rgba = (r, g, b, a = 1) => `rgba(${r},${g},${b},${a})`;
// Taches de crasse (cercles flous) et coulures verticales
function grime(g, w, h, n, col, maxR, alpha = 0.18) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = 4 + rnd() * maxR;
    const grd = g.createRadialGradient(x, y, 0, x, y, r);
    grd.addColorStop(0, col.replace('A', String(alpha * (0.4 + rnd() * 0.6))));
    grd.addColorStop(1, col.replace('A', '0'));
    g.fillStyle = grd;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
}
function drips(g, w, h, n, col) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h * 0.6, len = 20 + rnd() * h * 0.5, wd = 1 + rnd() * 3;
    const grd = g.createLinearGradient(0, y, 0, y + len);
    grd.addColorStop(0, col.replace('A', '0.0'));
    grd.addColorStop(0.2, col.replace('A', String(0.12 + rnd() * 0.15)));
    grd.addColorStop(1, col.replace('A', '0'));
    g.fillStyle = grd;
    g.fillRect(x, y, wd, len);
  }
}
function speckle(g, w, h, n, cols) {
  for (let i = 0; i < n; i++) { g.fillStyle = pick(cols); g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 2); }
}

function makeTextures() {
  seed = 777;
  const T = {};
  // Habillage « céramique de nuit » (lot 3.8) : faïence émaillée, laiton, terrazzo ; surfaces propres.
  // Carreaux brillants : largeur tileW (m), hauteur tileW / ratio ; pose décalée (stagger) ou droite.
  const tiles = (cols, joint, meters, tileW = 0.3, dirt = 4, ratio = 2, stagger = true) => {
    const [c, g] = canvas(256);
    g.fillStyle = joint; g.fillRect(0, 0, 256, 256);
    const tw = 256 / (meters / tileW), th = tw / ratio;
    for (let row = 0; row * th < 256; row++) {
      const off = stagger && row % 2 ? tw / 2 : 0;
      for (let x = -tw; x < 256; x += tw) {
        const [r, gg, b] = pick(cols), v = 0.96 + rnd() * 0.06;
        g.fillStyle = rgba(Math.min(255, Math.round(r * v)), Math.min(255, Math.round(gg * v)), Math.min(255, Math.round(b * v)));
        g.fillRect(x + off + 1, row * th + 1, tw - 2, th - 2);
        g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + off + 1, row * th + 1, tw - 2, 1.5); // reflet du biseau
      }
    }
    grime(g, 256, 256, dirt, 'rgba(60,60,70,A)', 30, 0.06);
    return tex(c, meters);
  };
  // murs : carreaux carrés de 15 cm vert céladon posés droit ; piliers : baguettes verticales lie-de-vin
  T.tileW = tiles([[201, 217, 204], [193, 210, 197], [208, 222, 210], [188, 205, 192]], '#93a89a', 1.8, 0.15, 4, 1, false);
  T.pillar = tiles([[124, 46, 54], [112, 40, 48], [134, 54, 60]], '#4a1c22', 1.2, 0.075, 2, 0.25, false);
  // Panneaux du tunnel : béton clair lisse, joints réguliers
  {
    const [c, g] = canvas(256);
    g.fillStyle = '#9aa59d'; g.fillRect(0, 0, 256, 256);
    speckle(g, 256, 256, 900, ['#a3ada5', '#909b93', '#aab3ab']);
    for (let y = 0; y < 256; y += 64) { g.fillStyle = 'rgba(40,55,48,0.35)'; g.fillRect(0, y, 256, 2); }
    for (let x = 0; x < 256; x += 128) { g.fillStyle = 'rgba(40,55,48,0.3)'; g.fillRect(x, 0, 2, 256); }
    grime(g, 256, 256, 6, 'rgba(70,80,90,A)', 40, 0.08);
    T.tunnelW = tex(c, 4);
  }
  // Sol du quai : granito clair poli avec éclats colorés
  {
    const [c, g] = canvas(256);
    g.fillStyle = '#b3aca1'; g.fillRect(0, 0, 256, 256);
    speckle(g, 256, 256, 2200, ['#bdb6ab', '#a69f94', '#c6c0b6', '#9c958a']);
    speckle(g, 256, 256, 260, ['#7c2e36', '#8fa99a', '#2a2a2a', '#efe9dd']);
    for (let i = 0; i <= 2; i++) { g.fillStyle = '#a8864e'; g.fillRect(i * 128, 0, 1.5, 256); g.fillRect(0, i * 128, 256, 1.5); }
    T.quai = tex(c, 2.4);
  }
  // Sol de la moitié nord : résine grise lisse avec marquage
  {
    const [c, g] = canvas(256);
    g.fillStyle = '#7f8a83'; g.fillRect(0, 0, 256, 256);
    speckle(g, 256, 256, 1200, ['#87928b', '#76817a', '#8e988f']);
    g.fillStyle = 'rgba(40,55,48,0.3)'; for (let i = 0; i <= 2; i++) { g.fillRect(i * 128, 0, 2, 256); g.fillRect(0, i * 128, 256, 2); }
    T.ledge = tex(c, 3);
  }
  // Ballast : cailloux gris clair
  {
    const [c, g] = canvas(256);
    g.fillStyle = '#5e6266'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2200; i++) {
      const v = 95 + rnd() * 70, r = 1.5 + rnd() * 3;
      g.fillStyle = rgba(v, v + 2, v + 6);
      g.beginPath(); g.ellipse(rnd() * 256, rnd() * 256, r, r * (0.6 + rnd() * 0.4), rnd() * 3, 0, 7); g.fill();
    }
    T.ballast = tex(c, 2);
  }
  // Plafond : grandes dalles claires
  {
    const [c, g] = canvas(128);
    g.fillStyle = '#3a4741'; g.fillRect(0, 0, 128, 128);
    speckle(g, 128, 128, 300, ['#424f48', '#333f39']);
    g.fillStyle = '#18201c'; g.fillRect(0, 0, 128, 2); g.fillRect(0, 0, 2, 128);
    T.ceil = tex(c, 3);
  }
  // Tôle larmée en acier clair
  {
    const [c, g] = canvas(128);
    g.fillStyle = '#6c7682'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 16) for (let x = 0; x < 128; x += 16) {
      const o = (y / 16) % 2 ? 8 : 0;
      g.save(); g.translate(x + o + 4, y + 8); g.rotate(((y / 16) % 2 ? 1 : -1) * 0.7);
      g.fillStyle = '#97a2ad'; g.fillRect(-4, -1, 8, 2); g.fillStyle = '#48515b'; g.fillRect(-4, 1, 8, 1);
      g.restore();
    }
    T.grate = tex(c, 1.2);
  }
  // Murs des salles : soubassement bleu vif (1,2 m), haut blanc, liseré orange
  {
    const [c, g] = canvas(128, 256);
    g.fillStyle = '#ece4d2'; g.fillRect(0, 0, 128, 256);
    const band = 256 - 256 * (1.2 / 3.4);
    g.fillStyle = '#6f2a32'; g.fillRect(0, band, 128, 256 - band);
    g.fillStyle = '#c4a062'; g.fillRect(0, band - 6, 128, 6);
    T.roomW = tex(c, 3.4);
  }
  // Tôle peinte (cabine, armoires, casiers, groupe électrogène) : aplats vifs, rivets
  const panel = (col, line, meters) => {
    const [c, g] = canvas(128);
    g.fillStyle = col; g.fillRect(0, 0, 128, 128);
    speckle(g, 128, 128, 200, ['rgba(255,255,255,0.06)', 'rgba(0,0,0,0.05)']);
    g.fillStyle = line; g.fillRect(0, 0, 128, 2); g.fillRect(0, 0, 2, 128); g.fillRect(63, 0, 2, 128);
    for (let x = 6; x < 128; x += 20) { g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, 6, 2, 2); g.fillRect(x, 120, 2, 2); }
    return tex(c, meters);
  };
  T.booth = panel('#2f4a40', '#1f332c', 1.5);
  T.cabinet = panel('#ddd5c3', '#a99f8b', 1);
  T.metalDark = panel('#2a332f', '#1a211e', 1);
  T.locker = panel('#56745f', '#3d5546', 0.6);
  T.generator = panel('#bfa264', '#8f7744', 1.2);
  // Wagon : caisse blanche, bande magenta sous les fenêtres, quelques traces noires (il a brûlé)
  {
    const [c, g] = canvas(256);
    g.fillStyle = '#e6dfcf'; g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#2f5546'; g.fillRect(0, 52, 256, 20);
    g.fillStyle = '#c4a062'; g.fillRect(0, 74, 256, 6);
    for (let x = 0; x < 256; x += 64) { g.fillStyle = 'rgba(80,90,100,0.35)'; g.fillRect(x, 0, 2, 256); }
    grime(g, 256, 256, 8, 'rgba(30,30,35,A)', 40, 0.35);
    T.wagon = tex(c, 2.4);
  }
  // Caisses : bois clair, pochoir
  {
    const [c, g] = canvas(128);
    g.fillStyle = '#bf9a68'; g.fillRect(0, 0, 128, 128);
    for (let y = 0; y < 128; y += 21) { g.fillStyle = '#b2843f'; g.fillRect(0, y, 128, 2); for (let k = 0; k < 14; k++) { g.fillStyle = 'rgba(140,90,40,0.3)'; g.fillRect(rnd() * 128, y + 3 + rnd() * 16, 10 + rnd() * 20, 1); } }
    g.strokeStyle = '#a57636'; g.lineWidth = 10; g.strokeRect(5, 5, 118, 118);
    g.lineWidth = 8; g.beginPath(); g.moveTo(8, 8); g.lineTo(120, 120); g.stroke();
    g.fillStyle = 'rgba(30,30,30,0.7)'; g.font = 'bold 14px monospace'; g.fillText('FRAGILE', 36, 70);
    T.crate = tex(c, 1);
  }
  // Marches : béton clair, nez de marche jaune
  {
    const [c, g] = canvas(64);
    g.fillStyle = '#b7b1a6'; g.fillRect(0, 0, 64, 64);
    speckle(g, 64, 64, 200, ['#c2bcb1', '#aaa499']);
    g.fillStyle = '#c9a54e'; g.fillRect(0, 0, 64, 6);
    T.step = tex(c, 0.38);
  }
  // Tissu des banquettes : bleu vif à motif
  {
    const [c, g] = canvas(64);
    g.fillStyle = '#6a2a31'; g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 8) for (let x = 0; x < 64; x += 8) { g.fillStyle = (x + y) % 16 ? '#8e4a4f' : '#c4a062'; g.fillRect(x + 3, y + 3, 2, 2); }
    T.seat = tex(c, 0.5);
  }
  return T;
}

// Panneau de texte (signalétique de la station, entièrement inventée)
function signTex(lines, { w = 512, h = 96, bg = '#1d3029', fg = '#f1e8d2', border = '#c4a062', font = 'bold 54px sans-serif', arrow = 0 } = {}) {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  if (border) { g.strokeStyle = border; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); }
  g.fillStyle = fg; g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle';
  const list = Array.isArray(lines) ? lines : [lines];
  list.forEach((l, i) => g.fillText(l, w / 2 + (arrow ? 24 * arrow : 0), h / 2 + (i - (list.length - 1) / 2) * (h / (list.length + 0.4))));
  if (arrow) {
    const x = arrow > 0 ? 40 : w - 40;
    g.beginPath(); g.moveTo(x - 20 * arrow, h / 2 - 22); g.lineTo(x + 22 * arrow, h / 2); g.lineTo(x - 20 * arrow, h / 2 + 22); g.fill();
  }
  grime(g, w, h, 3, 'rgba(30,25,10,A)', 30, 0.1);
  const t = tex(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Affiches publicitaires inventées (déchirées)
function posterTex(k) {
  const [c, g] = canvas(192, 288);
  const P = [
    { bg: ['#f4c95d', '#e07a5f'], title: 'LAIT DE LUNE', sub: 'le lait qui brille la nuit', shape: 'moon' },
    { bg: ['#81b29a', '#3d405b'], title: 'CIRQUE PASTEL', sub: 'tous les soirs · 20 h', shape: 'tent' },
    { bg: ['#9bc1bc', '#5d576b'], title: 'BRUME VOYAGES', sub: 'partez loin d’ici', shape: 'wave' },
    { bg: ['#f2cc8f', '#6d597a'], title: 'OPÉRA DES TAUPES', sub: 'saison souterraine', shape: 'mask' },
    { bg: ['#e5989b', '#355070'], title: 'RADIO NÉON', sub: '98.4 · toute la nuit', shape: 'bars' },
    { bg: ['#b5e48c', '#1a535c'], title: 'SAVON GRENOUILLE', sub: 'propre comme un têtard', shape: 'bubbles' },
  ][k % 6];
  const grd = g.createLinearGradient(0, 0, 0, 288);
  grd.addColorStop(0, P.bg[0]); grd.addColorStop(1, P.bg[1]);
  g.fillStyle = grd; g.fillRect(0, 0, 192, 288);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  if (P.shape === 'moon') { g.beginPath(); g.arc(96, 110, 52, 0, 7); g.fill(); g.fillStyle = P.bg[0]; g.beginPath(); g.arc(120, 96, 46, 0, 7); g.fill(); }
  if (P.shape === 'tent') { g.beginPath(); g.moveTo(30, 170); g.lineTo(96, 50); g.lineTo(162, 170); g.fill(); g.fillStyle = '#e07a5f'; for (let i = 0; i < 4; i++) { g.beginPath(); g.moveTo(96, 50); g.lineTo(40 + i * 34, 170); g.lineTo(56 + i * 34, 170); g.fill(); } }
  if (P.shape === 'wave') for (let i = 0; i < 4; i++) { g.beginPath(); g.lineWidth = 8; g.strokeStyle = 'rgba(255,255,255,0.8)'; for (let x = 10; x < 182; x += 4) g.lineTo(x, 80 + i * 26 + Math.sin(x / 14 + i) * 10); g.stroke(); }
  if (P.shape === 'mask') { g.beginPath(); g.ellipse(96, 110, 56, 44, 0, 0, 7); g.fill(); g.fillStyle = P.bg[1]; g.beginPath(); g.ellipse(74, 102, 12, 8, 0.3, 0, 7); g.ellipse(118, 102, 12, 8, -0.3, 0, 7); g.fill(); }
  if (P.shape === 'bars') for (let i = 0; i < 8; i++) { const hh = 20 + rnd() * 90; g.fillRect(24 + i * 19, 170 - hh, 12, hh); }
  if (P.shape === 'bubbles') for (let i = 0; i < 12; i++) { g.beginPath(); g.arc(30 + rnd() * 132, 50 + rnd() * 120, 6 + rnd() * 18, 0, 7); g.fill(); }
  g.fillStyle = '#fffaf0'; g.font = 'bold 22px sans-serif'; g.textAlign = 'center';
  g.fillText(P.title, 96, 215);
  g.font = 'italic 14px serif'; g.fillText(P.sub, 96, 240);
  grime(g, 192, 288, 4, 'rgba(40,30,10,A)', 30, 0.12);
  // Déchirure : un coin arraché (on voit le mur derrière)
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); const cx = rnd() < 0.5 ? 0 : 192, cy = rnd() < 0.5 ? 0 : 288;
  g.moveTo(cx, cy); for (let i = 0; i < 7; i++) g.lineTo(cx + (cx ? -1 : 1) * rnd() * 90, cy + (cy ? -1 : 1) * rnd() * 110);
  g.fill();
  g.globalCompositeOperation = 'source-over';
  const t = tex(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Tags (graffitis inventés)
function graffitiTex(word, col) {
  const [c, g] = canvas(256, 128);
  g.font = 'bold 64px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.save(); g.translate(128, 64); g.rotate((rnd() - 0.5) * 0.25);
  g.lineWidth = 12; g.strokeStyle = '#111'; g.strokeText(word, 0, 0);
  g.fillStyle = col; g.fillText(word, 0, 0);
  g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,0.7)'; g.strokeText(word, -2, -2);
  g.restore();
  for (let i = 0; i < 30; i++) { g.fillStyle = col; g.globalAlpha = 0.4; g.fillRect(rnd() * 256, rnd() * 128, 2, 2); }
  g.globalAlpha = 1;
  const t = tex(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// Plan du réseau (lignes inventées)
function networkTex() {
  const [c, g] = canvas(256);
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#1d3029'; g.fillRect(0, 0, 256, 34);
  g.fillStyle = '#ffffff'; g.font = 'bold 20px sans-serif'; g.textAlign = 'center'; g.fillText('PLAN DU RÉSEAU', 128, 24);
  const cols = ['#b0566a', '#4f8f92', '#c9a04e', '#4c6f9c', '#7d6a9c'];
  for (const col of cols) {
    g.strokeStyle = col; g.lineWidth = 6; g.lineJoin = 'round'; g.beginPath();
    let x = 20 + rnd() * 40, y = 50 + rnd() * 180; g.moveTo(x, y);
    const pts = [[x, y]];
    for (let k = 0; k < 5; k++) { x += 30 + rnd() * 20; y = Math.max(50, Math.min(240, y + (rnd() - 0.5) * 90)); g.lineTo(x, y); pts.push([x, y]); }
    g.stroke();
    for (const [px, py] of pts) { g.fillStyle = '#fff'; g.beginPath(); g.arc(px, py, 5, 0, 7); g.fill(); g.strokeStyle = '#222'; g.lineWidth = 2; g.stroke(); }
  }
  // « Vous êtes ici » barré : la station n'existe plus sur le plan
  g.strokeStyle = '#111'; g.lineWidth = 3; g.beginPath(); g.arc(128, 140, 10, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(114, 126); g.lineTo(142, 154); g.stroke();
  grime(g, 256, 256, 4, 'rgba(60,40,10,A)', 30, 0.1);
  const t = tex(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

function clockTex() {
  const [c, g] = canvas(128);
  g.fillStyle = '#f1ead2'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill();
  g.strokeStyle = '#1b1b1b'; g.lineWidth = 6; g.stroke();
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; g.lineWidth = i % 3 ? 2 : 5; g.beginPath(); g.moveTo(64 + Math.sin(a) * 48, 64 - Math.cos(a) * 48); g.lineTo(64 + Math.sin(a) * 56, 64 - Math.cos(a) * 56); g.stroke(); }
  // arrêtée à 3 h 33
  g.lineWidth = 5; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 30, 64 + 8); g.stroke();
  g.lineWidth = 3; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 - 26, 64 + 40); g.stroke();
  grime(g, 128, 128, 6, 'rgba(60,40,10,A)', 30, 0.4);
  const t = tex(c, 1);
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

// UV au mètre (coordonnées du monde) pour qu'une texture garde la même échelle sur tous les blocs.
function meterUV(geo, meters, cx, cy, cz) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, y = pos.getY(i) + cy, z = pos.getZ(i) + cz;
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u / meters; uv[i * 2 + 1] = v / meters;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}
function faceUV(geo, w, h, d) {
  const pos = geo.attributes.position, nor = geo.attributes.normal;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / w + 0.5, y = pos.getY(i) / h + 0.5, z = pos.getZ(i) / d + 0.5;
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = x; v = z; } else if (nx >= nz) { u = z; v = y; } else { u = x; v = y; }
    uv[i * 2] = u; uv[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

export function buildStation(map, quality, renderer) {
  const scene = new THREE.Scene();
  const T = makeTextures();
  const lam = (o) => new THREE.MeshLambertMaterial(o);
  const std = (o) => new THREE.MeshStandardMaterial(o);
  const M = {
    tileW: std({ map: T.tileW, roughness: 0.28, metalness: 0 }),
    pillar: std({ map: T.pillar, roughness: 0.25, metalness: 0 }),
    tunnelW: lam({ map: T.tunnelW }),
    quai: std({ map: T.quai, roughness: 0.3, metalness: 0 }),
    ledge: lam({ map: T.ledge }),
    ballast: lam({ map: T.ballast }),
    ceil: lam({ map: T.ceil }),
    grate: std({ map: T.grate, roughness: 0.4, metalness: 0.5 }),
    roomW: lam({ map: T.roomW }),
    booth: lam({ map: T.booth }),
    cabinet: lam({ map: T.cabinet }),
    metalDark: lam({ map: T.metalDark }),
    locker: lam({ map: T.locker }),
    generator: lam({ map: T.generator }),
    wagon: std({ map: T.wagon, side: THREE.DoubleSide, roughness: 0.35, metalness: 0.1 }),
    crate: lam({ map: T.crate }),
    step: lam({ map: T.step }),
    seat: lam({ map: T.seat }),
    rail: std({ color: 0x8d949a, roughness: 0.35, metalness: 0.85 }),
    rust: lam({ color: 0x5a3b28 }),
    sleeper: lam({ color: 0x6b5644 }),
    yellow: lam({ color: 0xd2ab45 }),
    white: lam({ color: 0xeceae4 }),
    black: lam({ color: 0x1e2228 }),
    darkGreen: lam({ color: 0x24382f }),
    wood: lam({ color: 0xa87f52 }),
    red: lam({ color: 0x7c2e36 }),
    binGreen: lam({ color: 0x3f6352 }),
    rubber: lam({ color: 0x1d1d1f }),
    sofa: lam({ color: 0x9c6b54 }),
    fridge: lam({ color: 0xe6e5e0 }),
    concrete: lam({ color: 0xa9b0b7 }),
    cable: lam({ color: 0x23272e }),
    pipe: std({ color: 0xb08d55, roughness: 0.4, metalness: 0.6 }),
    pipeRed: std({ color: 0x9c6b54, roughness: 0.45, metalness: 0.3 }),
    water: std({ color: 0x40505e, roughness: 0.03, metalness: 0.4, transparent: true, opacity: 0.6 }),
    // Émissifs (pas de vraie lumière : coût nul). Les néons clignotants et l'éclairage de secours changent de couleur.
    neonA: new THREE.MeshBasicMaterial({ color: 0xf4fbff }),
    neonB: new THREE.MeshBasicMaterial({ color: 0xf4fbff }),
    neonDead: lam({ color: 0x6c7480 }),
    lampWarm: new THREE.MeshBasicMaterial({ color: 0xfff1d6 }),
    // Bandes LED de couleur (signature visuelle de la station)
    ledCyan: new THREE.MeshBasicMaterial({ color: 0x22b5c9 }),
    ledPink: new THREE.MeshBasicMaterial({ color: 0xffb44a }),
    ledOrange: new THREE.MeshBasicMaterial({ color: 0xff6a5a }),
    emergency: new THREE.MeshBasicMaterial({ color: 0x220000 }),
    exitSign: new THREE.MeshBasicMaterial({ color: 0x2bd46b }),
    beacon: new THREE.MeshBasicMaterial({ color: 0x3a0a08 }),
    vendGlow: new THREE.MeshBasicMaterial({ color: 0xc4dde4 }),
    screen: new THREE.MeshBasicMaterial({ color: 0x3f8fd0 }),
    led: new THREE.MeshBasicMaterial({ color: 0x48ff7a }),
    ledRed: new THREE.MeshBasicMaterial({ color: 0xff3b30 }),
    powerGlow: new THREE.MeshBasicMaterial({ color: 0xc04dff }),
    signalRed: new THREE.MeshBasicMaterial({ color: 0xff2a1a }),
    signalGreen: new THREE.MeshBasicMaterial({ color: 0x23ff6a }),
    headlight: new THREE.MeshBasicMaterial({ color: 0xfff4d0 }),
  };
  const neonBase = new THREE.Color(0xfff5e4);
  const neonWarm = new THREE.Color(0xffe2b0);
  const LED = { ledCyan: new THREE.Color(0x5fd0de), ledPink: new THREE.Color(0xe8b25c), ledOrange: new THREE.Color(0xd9766c) };

  // ---------- accumulation des géométries (fusionnées par matériau à la fin) ----------
  const buckets = new Map();
  const put = (geo, mat, x = 0, y = 0, z = 0, o = {}) => {
    let g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    if (o.rx) g.rotateX(o.rx);
    if (o.rz) g.rotateZ(o.rz);
    if (o.ry) g.rotateY(o.ry);
    g.translate(x, y, z);
    for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    const cast = o.cast ?? true;
    const key = mat.uuid + (cast ? '+' : '-');
    if (!buckets.has(key)) buckets.set(key, { mat, cast, list: [] });
    buckets.get(key).list.push(g);
  };
  // Bloc texturé au mètre (coordonnées du monde)
  const block = (x0, y0, z0, x1, y1, z1, mat, o = {}) => {
    const w = x1 - x0, h = y1 - y0, d = z1 - z0;
    if (w <= 0 || h <= 0 || d <= 0) return;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2;
    const geo = new THREE.BoxGeometry(w, h, d);
    if (mat.map) meterUV(geo, o.meters || mat.map.userData.meters || 1, cx, cy, cz);
    put(geo, mat, cx, cy, cz, o);
  };
  const cyl = (x, y, z, r, h, mat, o = {}) => put(new THREE.CylinderGeometry(o.r2 ?? r, r, h, o.seg || 12), mat, x, y + h / 2, z, o);
  // Tube horizontal le long de x ou de z
  const tube = (axis, a0, a1, y, w, r, mat, o = {}) => {
    const L = a1 - a0, geo = new THREE.CylinderGeometry(r, r, L, o.seg || 8);
    if (axis === 'x') put(geo, mat, (a0 + a1) / 2, y, w, { rz: Math.PI / 2, ...o });
    else put(geo, mat, w, y, (a0 + a1) / 2, { rx: Math.PI / 2, ...o });
  };
  const loose = []; // objets non fusionnés (matériaux uniques : panneaux, affiches)
  const plane = (w, h, mat, x, y, z, ry = 0) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z); m.rotation.y = ry; m.receiveShadow = true;
    scene.add(m); loose.push(m);
    return m;
  };
  const sign = (texture, w, h, x, y, z, ry = 0, emissive = false) => {
    const mat = emissive ? new THREE.MeshBasicMaterial({ map: texture, transparent: true }) : lam({ map: texture, transparent: true });
    return plane(w, h, mat, x, y, z, ry);
  };

  // ================= HABILLAGE DES BLOCS DE COLLISION =================
  for (const b of map.boxes) {
    const [x0, y0, z0, x1, y1, z1, m] = b;
    const w = x1 - x0, h = y1 - y0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    switch (m) {
      case 'void': break; // bouche du tunnel : invisible
      case 'ceil': block(x0, y0, z0, x1, y1, z1, M.ceil, { cast: false }); break;
      case 'edge':
        // Dalle du bord du quai : béton, bande d'éveil jaune en relief et liseré blanc au bord
        block(x0, y0, z0, x1, y1, z1, M.quai);
        block(x0, y1, -2.6, x1, y1 + 0.01, -2.15, M.yellow, { cast: false });
        block(x0, y1, -2.1, x1, y1 + 0.006, -2.02, M.white, { cast: false });
        break;
      case 'pillar':
        block(x0, y0, z0, x1, y1, z1, M.pillar);
        block(x0 - 0.04, 0, z0 - 0.04, x1 + 0.04, 0.35, z1 + 0.04, M.darkGreen);
        block(x0 - 0.06, 6.9, z0 - 0.06, x1 + 0.06, 7.1, z1 + 0.06, M.darkGreen);
        break;
      case 'railing': {
        // Garde-corps peint en jaune : main courante, lisse intermédiaire, poteaux
        const along = w > d ? 'x' : 'z', L = Math.max(w, d), mid = along === 'x' ? cz : cx;
        const a0 = along === 'x' ? x0 : z0, a1 = along === 'x' ? x1 : z1;
        tube(along, a0, a1, y1 - 0.03, mid, 0.035, M.yellow);
        tube(along, a0, a1, y0 + (y1 - y0) * 0.5, mid, 0.022, M.yellow);
        const n = Math.max(1, Math.round(L / 1.2));
        for (let k = 0; k <= n; k++) {
          const u = a0 + (L * k) / n;
          if (along === 'x') cyl(u, y0, mid, 0.03, y1 - y0, M.yellow);
          else cyl(mid, y0, u, 0.03, y1 - y0, M.yellow);
        }
        break;
      }
      case 'bench': {
        // Banc en lattes de bois sur pieds en fonte, dossier au milieu (bancs dos à dos)
        const along = w > d ? 'x' : 'z', L = Math.max(w, d), D = Math.min(w, d);
        const seatY = Math.min(0.45, h * 0.5);
        for (let k = 0; k < 4; k++) {
          const off = -D / 2 + 0.08 + (k * (D - 0.16)) / 3;
          if (along === 'x') block(x0, seatY - 0.04, cz + off - 0.05, x1, seatY, cz + off + 0.05, M.wood);
          else block(cx + off - 0.05, seatY - 0.04, z0, cx + off + 0.05, seatY, z1, M.wood);
        }
        for (const s of [-1, 1]) {
          const u = s * (L / 2 - 0.15);
          if (along === 'x') block(cx + u - 0.04, 0, z0 + 0.05, cx + u + 0.04, seatY, z1 - 0.05, M.black);
          else block(x0 + 0.05, 0, cz + u - 0.04, x1 - 0.05, seatY, cz + u + 0.04, M.black);
        }
        if (h > 0.7) {
          if (along === 'x') block(x0 + 0.05, seatY, cz - 0.04, x1 - 0.05, y1, cz + 0.04, M.wood);
          else block(cx - 0.04, seatY, z0 + 0.05, cx + 0.04, y1, z1 - 0.05, M.wood);
        }
        break;
      }
      case 'crate': case 'crateStack': {
        // Caisses en bois (une pile = plusieurs caisses de 1,2 m)
        const sz = m === 'crateStack' ? 1.05 : 0;
        if (!sz) { const g = faceUV(new THREE.BoxGeometry(w, h, d), w, h, d); put(g, M.crate, cx, y0 + h / 2, cz); break; }
        for (let xx = x0; xx < x1 - 0.3; xx += sz) for (let zz = z0; zz < z1 - 0.3; zz += sz) {
          const ww = Math.min(sz, x1 - xx), dd = Math.min(sz, z1 - zz);
          const lv = 1 + Math.floor(rnd() * Math.max(1, Math.round(h / sz)));
          for (let l = 0; l < Math.min(lv, Math.round(h / sz)); l++) {
            const g = faceUV(new THREE.BoxGeometry(ww - 0.04, sz - 0.02, dd - 0.04), ww, sz, dd);
            put(g, M.crate, xx + ww / 2, y0 + l * sz + sz / 2, zz + dd / 2, { ry: (rnd() - 0.5) * 0.08 });
          }
        }
        // Le volume de collision reste plein : bâche sombre par-dessus pour l'habiller
        block(x0 - 0.02, y1 - 0.12, z0 - 0.02, x1 + 0.02, y1, z1 + 0.02, M.darkGreen);
        block(x0, y0, z0, x1, y1 - 0.12, z1, M.metalDark, { cast: false });
        break;
      }
      case 'bin':
        cyl(cx, y0, cz, Math.min(w, d) / 2, h * 0.92, M.binGreen, { r2: Math.min(w, d) / 2 * 1.06 });
        cyl(cx, y0 + h * 0.92, cz, Math.min(w, d) / 2 * 1.1, h * 0.08, M.black);
        break;
      case 'drum': {
        // Touret de câble : deux flasques et le câble enroulé
        const r = Math.min(w, d) / 2;
        cyl(cx, y0, cz, r, 0.08, M.wood);
        cyl(cx, y1 - 0.08, cz, r, 0.08, M.wood);
        cyl(cx, y0 + 0.08, cz, r * 0.82, h - 0.16, M.cable);
        break;
      }
      case 'cart':
        block(x0, 0.25, z0, x1, 0.32, z1, M.rail);
        for (const [ux, uz] of [[x0 + 0.15, z0 + 0.12], [x1 - 0.15, z0 + 0.12], [x0 + 0.15, z1 - 0.12], [x1 - 0.15, z1 - 0.12]]) cyl(ux, 0, uz, 0.12, 0.08, M.rubber, { rx: Math.PI / 2 });
        block(x1 - 0.08, 0.32, z0, x1, y1, z1, M.rail);
        block(x0 + 0.1, 0.32, z0 + 0.05, x0 + 0.85, 0.82, z1 - 0.05, M.red); // valise
        block(x0 + 0.2, 0.82, z0 + 0.12, x0 + 0.75, 1.05, z1 - 0.12, M.sofa); // sac
        break;
      case 'rubble': {
        // Éboulis du plafond : blocs de béton et fers à béton
        block(x0 + 0.1, 0, z0 + 0.1, x1 - 0.1, h * 0.45, z1 - 0.1, M.concrete);
        for (let k = 0; k < 7; k++) {
          const r = 0.25 + rnd() * 0.35;
          const g = new THREE.DodecahedronGeometry(r, 0);
          put(g, M.concrete, x0 + 0.3 + rnd() * (w - 0.6), Math.min(h - r * 0.8, r * 0.7 + rnd() * h * 0.5), z0 + 0.3 + rnd() * (d - 0.6), { ry: rnd() * 3, rx: rnd() * 3 });
        }
        for (let k = 0; k < 4; k++) put(new THREE.CylinderGeometry(0.015, 0.015, 1.2, 4), M.rust, cx + (rnd() - 0.5) * w * 0.6, h * 0.6, cz + (rnd() - 0.5) * d * 0.5, { rz: 0.6 + rnd(), ry: rnd() * 3 });
        // Le trou dans le plafond au-dessus
        block(x0 + 0.3, 7.45, z0 + 0.2, x1 - 0.3, 7.5, z1 - 0.2, M.black, { cast: false });
        break;
      }
      case 'barrier': {
        // Barrière de chantier à rayures
        const [c, g] = canvas(128, 32);
        for (let i = -2; i < 10; i++) { g.fillStyle = i % 2 ? '#d9b323' : '#1a1a1a'; g.beginPath(); g.moveTo(i * 16, 32); g.lineTo(i * 16 + 16, 0); g.lineTo(i * 16 + 32, 0); g.lineTo(i * 16 + 16, 32); g.fill(); }
        M.stripes ??= lam({ map: tex(c, 1) });
        const pg = faceUV(new THREE.BoxGeometry(w, 0.25, d), w, 0.25, d);
        put(pg, M.stripes, cx, y1 - 0.2, cz);
        for (const s of [x0 + 0.1, x1 - 0.1]) block(s - 0.04, 0, z0, s + 0.04, y1 - 0.08, z1, M.white);
        block(x0, 0, z0 - 0.15, x0 + 0.2, 0.06, z1 + 0.15, M.black);
        block(x1 - 0.2, 0, z0 - 0.15, x1, 0.06, z1 + 0.15, M.black);
        break;
      }
      case 'vending': {
        // Distributeur : caisse rouge, vitrine éclairée (bleutée), fente
        block(x0, y0, z0, x1, y1, z1, M.booth);
        const fz = z1 + 0.01; // face vers le quai (+z)
        block(x0 + 0.1, 0.7, z1 - 0.01, x1 - 0.45, 1.85, fz, M.vendGlow, { cast: false });
        block(x1 - 0.38, 1.2, z1 - 0.01, x1 - 0.1, 1.5, fz, M.black, { cast: false });
        block(x0 + 0.1, 0.2, z1 - 0.01, x1 - 0.1, 0.5, fz, M.black, { cast: false });
        break;
      }
      case 'mapboard': {
        // Grand panneau du plan du réseau, deux faces
        block(x0, 0, z0 + 0.25, x1, 0.12, z1 - 0.25, M.black);
        for (const s of [x0 + 0.08, x1 - 0.08]) block(s - 0.05, 0, cz - 0.05, s + 0.05, y1, cz + 0.05, M.black);
        block(x0, 0.6, z0 + 0.2, x1, y1, z1 - 0.2, M.darkGreen);
        M.network ??= lam({ map: networkTex() });
        const net = M.network;
        plane(w - 0.2, y1 - 0.8, net, cx, (0.6 + y1) / 2, z1 - 0.19);
        plane(w - 0.2, y1 - 0.8, net, cx, (0.6 + y1) / 2, z0 + 0.19, Math.PI);
        break;
      }
      case 'kiosk': {
        // Guichet fermé : panneaux émaillés verts, vitre opaque, rideau de fer baissé
        block(x0, y0, z0, x1, y1, z1, M.darkGreen);
        block(x0 + 0.1, 1.0, z1 - 0.02, x1 - 0.1, 2.0, z1 + 0.01, M.metalDark, { cast: false });
        for (let y = 1.05; y < 2.0; y += 0.08) block(x0 + 0.1, y, z1, x1 - 0.1, y + 0.02, z1 + 0.02, M.cabinet, { cast: false });
        block(x0 - 0.05, 0.95, z1, x1 + 0.05, 1.0, z1 + 0.25, M.wood);
        sign(signTex('GUICHET', { w: 256, h: 64, font: 'bold 34px sans-serif' }), 1.8, 0.4, cx, 2.25, z1 + 0.02);
        break;
      }
      case 'ticketm':
        // Distributeurs de titres (trois bornes)
        for (let k = 0; k < 3; k++) {
          const a = x0 + (k * w) / 3, bx = a + w / 3 - 0.05;
          block(a + 0.02, 0, z0, bx, h, z1, M.cabinet);
          block(a + 0.15, 1.1, z0 - 0.01, bx - 0.13, 1.45, z0, M.screen, { cast: false });
          block(a + 0.2, 0.8, z0 - 0.02, bx - 0.2, 0.9, z0, M.black, { cast: false });
        }
        break;
      case 'validator':
        block(x0, 0, z0, x1, h * 0.85, z1, M.cabinet);
        block(x0 - 0.02, h * 0.85, z0 - 0.02, x1 + 0.02, h, z1 + 0.02, M.black);
        block(x0 + 0.1, h * 0.9, z1, x1 - 0.1, h * 0.95, z1 + 0.01, M.led, { cast: false });
        break;
      case 'cabinet':
        // Armoire électrique : tôle grise, grilles d'aération, voyants
        block(x0, y0, z0, x1, y1, z1, M.cabinet);
        for (let k = 0; k < 3; k++) {
          const ly = y0 + 0.4 + k * 0.5;
          if (d < w) { block(x0 + 0.1, ly, z0 - 0.01, x0 + 0.16, ly + 0.05, z0, k ? M.led : M.ledRed, { cast: false }); block(x0 + 0.1, ly, z1, x0 + 0.16, ly + 0.05, z1 + 0.01, M.led, { cast: false }); }
          else { block(x0 - 0.01, ly, z0 + 0.1, x0, ly + 0.05, z0 + 0.16, k ? M.led : M.ledRed, { cast: false }); block(x1, ly, z0 + 0.1, x1 + 0.01, ly + 0.05, z0 + 0.16, M.led, { cast: false }); }
        }
        break;
      case 'locker': {
        // Rangée de casiers bleus, portes avec fentes
        block(x0, y0, z0, x1, y1, z1, M.locker);
        const along = w > d ? 'x' : 'z', L = Math.max(w, d);
        for (let u = 0.45; u < L; u += 0.45) {
          if (along === 'x') block(x0 + u - 0.01, y0 + 0.05, z0 - 0.01, x0 + u + 0.01, y1 - 0.05, z1 + 0.01, M.metalDark, { cast: false });
          else block(x0 - 0.01, y0 + 0.05, z0 + u - 0.01, x1 + 0.01, y1 - 0.05, z0 + u + 0.01, M.metalDark, { cast: false });
        }
        break;
      }
      case 'generator':
        // Groupe électrogène : carter jaune, grilles, pot d'échappement, câbles
        block(x0, y0, z0, x1, y1 - 0.3, z1, M.generator);
        block(x0 + 0.2, y1 - 0.3, z0 + 0.2, x1 - 0.2, y1, z1 - 0.2, M.metalDark);
        for (let u = x0 + 0.3; u < x1 - 0.3; u += 0.25) block(u, y0 + 0.5, z0 - 0.01, u + 0.12, y1 - 0.6, z0, M.black, { cast: false });
        cyl(x1 - 0.4, y1, cz, 0.08, 0.6, M.rust);
        tube('z', z0 - 0.6, z0, 0.06, x0 + 0.4, 0.05, M.cable);
        break;
      case 'transformer':
        // Transformateur : ailettes de refroidissement, panneau « danger »
        block(x0 + 0.15, y0, z0 + 0.15, x1 - 0.15, y1, z1 - 0.15, M.cabinet);
        for (let u = x0 + 0.2; u < x1 - 0.2; u += 0.18) block(u, 0.2, z0, u + 0.05, y1 - 0.3, z0 + 0.15, M.metalDark);
        for (const s of [-1, 1]) cyl(cx + s * 0.6, y1, cz, 0.1, 0.4, M.white);
        sign(signTex(['DANGER', 'HAUTE TENSION'], { w: 256, h: 160, bg: '#d9b323', fg: '#111', border: '#111', font: 'bold 34px sans-serif' }), 0.7, 0.44, cx, 1.4, z0 - 0.01, Math.PI);
        block(x0 + 0.3, 1.9, z0 - 0.02, x1 - 0.3, 2.0, z0, M.powerGlow, { cast: false });
        break;
      case 'console':
        // Pupitre : pied, plateau incliné avec écrans et boutons
        block(x0, y0, z0, x1, y1 - 0.15, z1, M.metalDark);
        block(x0, y1 - 0.15, z0, x1, y1, z1, M.cabinet);
        block(x0 + 0.1, y1, z0 + 0.15, x0 + 0.8, y1 + 0.01, z1 - 0.15, M.screen, { cast: false });
        for (let k = 0; k < 6; k++) block(x0 + 0.95 + k * 0.15, y1, cz - 0.05, x0 + 1.03 + k * 0.15, y1 + 0.03, cz + 0.03, k % 2 ? M.ledRed : M.led, { cast: false });
        break;
      case 'desk':
        block(x0, y1 - 0.08, z0, x1, y1, z1, M.metalDark);
        block(x0 + 0.05, y0, z1 - 0.1, x1 - 0.05, y1 - 0.08, z1, M.metalDark);
        for (let k = 0; k < 4; k++) {
          const mx = x0 + 0.6 + k * 1.7;
          block(mx - 0.35, y1, z1 - 0.45, mx + 0.35, y1 + 0.45, z1 - 0.38, M.black);
          block(mx - 0.31, y1 + 0.04, z1 - 0.46, mx + 0.31, y1 + 0.41, z1 - 0.45, M.screen, { cast: false });
        }
        break;
      case 'table':
        block(x0, y1 - 0.06, z0, x1, y1, z1, M.wood);
        for (const [ux, uz] of [[x0 + 0.1, z0 + 0.1], [x1 - 0.1, z0 + 0.1], [x0 + 0.1, z1 - 0.1], [x1 - 0.1, z1 - 0.1]]) block(ux - 0.04, 0, uz - 0.04, ux + 0.04, y1 - 0.06, uz + 0.04, M.black);
        cyl(cx - 0.4, y1, cz, 0.05, 0.11, M.white); // tasse
        block(cx + 0.1, y1, cz - 0.2, cx + 0.5, y1 + 0.01, cz + 0.1, M.white, { cast: false }); // journal
        break;
      case 'sofa':
        block(x0, 0.1, z0, x1, 0.45, z1, M.sofa);
        block(x1 - 0.25, 0.45, z0, x1, y1, z1, M.sofa);
        block(x0, 0.45, z0, x1, 0.7, z0 + 0.2, M.sofa);
        block(x0, 0.45, z1 - 0.2, x1, 0.7, z1, M.sofa);
        break;
      case 'fridge':
        block(x0, y0, z0, x1, y1, z1, M.fridge);
        block(x0 + 0.05, 1.2, z0 - 0.01, x0 + 0.1, 1.6, z0, M.black, { cast: false });
        break;
      case 'counter':
        block(x0, y0, z0, x1, y1 - 0.05, z1, M.cabinet);
        block(x0 - 0.02, y1 - 0.05, z0 - 0.02, x1 + 0.02, y1, z1 + 0.02, M.wood);
        block(x0 + 0.1, y1, z0 + 0.3, x0 + 0.45, y1 + 0.35, z0 + 0.65, M.black); // cafetière
        break;
      case 'seat':
        block(x0, y0, z0, x1, y1, z1, M.seat);
        // dossier contre la paroi du wagon
        if (z0 > 3) block(x0, y1, z1 - 0.12, x1, y1 + 0.5, z1, M.seat);
        else block(x0, y1, z0, x1, y1 + 0.5, z0 + 0.12, M.seat);
        break;
      case 'column':
        // Poteau métallique en I
        block(x0, y0, cz - 0.04, x1, y1, cz + 0.04, M.metalDark);
        block(x0, y0, z0, x0 + 0.06, y1, z1, M.metalDark);
        block(x1 - 0.06, y0, z0, x1, y1, z1, M.metalDark);
        break;
      case 'wagonDeck':
        block(x0, y1 - 0.12, z0, x1, y1, z1, M.metalDark);
        // bogies et roues
        for (const bx of [x0 + 2.2, x1 - 2.2]) {
          block(bx - 1.2, y0 + 0.05, z0 + 0.35, bx + 1.2, y1 - 0.12, z1 - 0.35, M.black);
          for (const s of [-0.8, 0.8]) for (const wz of [1.88, 3.32]) cyl(bx + s, y0 + 0.02, wz, 0.33, 0.12, M.rust, { rx: Math.PI / 2, seg: 14 });
        }
        break;
      case 'wagon': block(x0, y0, z0, x1, y1, z1, M.wagon); break;
      case 'wagonRoof': block(x0, y0, z0, x1, y1, z1, M.metalDark); break;
      case 'hatch': {
        // Grille de la trappe sur la corniche
        block(x0, y0, z0, x1, y1 - 0.02, z1, M.ledge);
        for (let u = x0 + 0.1; u < x1; u += 0.15) block(u, y1 - 0.02, z0 + 0.1, u + 0.04, y1 + 0.01, Math.min(z1, 7) - 0.1, M.rail, { cast: false });
        break;
      }
      case 'booth': block(x0, y0, z0, x1, y1, z1, M.booth); break;
      case 'boothRoof': block(x0, y0, z0, x1, y1, z1, M.metalDark); break;
      default: {
        const mat = M[m] || M.concrete;
        block(x0, y0, z0, x1, y1, z1, mat);
      }
    }
  }

  // ================= DÉCOR (sans collision) =================
  // --- Voies : rails, traverses, tunnel ferroviaire au-delà des bouches ---
  const TRACKS = [-0.55, 2.6];
  for (const tz of TRACKS) for (const s of [-0.72, 0.72]) {
    block(-90, -1.5, tz + s - 0.035, 90, -1.33, tz + s + 0.035, M.rail, { cast: false });
    block(-90, -1.5, tz + s - 0.07, 90, -1.47, tz + s + 0.07, M.rail, { cast: false });
  }
  // Traverses : une seule géométrie instanciée
  {
    const geo = new THREE.BoxGeometry(0.24, 0.12, 2.3);
    const n = Math.floor(180 / 0.7) * TRACKS.length;
    const inst = new THREE.InstancedMesh(geo, M.sleeper, n);
    const mtx = new THREE.Matrix4();
    let k = 0;
    for (const tz of TRACKS) for (let x = -90; x < 90 && k < n; x += 0.7) {
      // pas de traverses visibles sous le wagon (cachées)
      mtx.makeRotationY((rnd() - 0.5) * 0.04);
      mtx.setPosition(x, -1.5 + 0.03, tz + (rnd() - 0.5) * 0.06);
      inst.setMatrixAt(k++, mtx);
    }
    inst.count = k;
    inst.receiveShadow = true;
    scene.add(inst);
  }
  // Tunnel ferroviaire noir au-delà des bouches (on voit le train arriver du fond)
  for (const s of [-1, 1]) {
    const xa = s * 26.5, xb = s * 92;
    block(Math.min(xa, xb), -2, -3.6, Math.max(xa, xb), -1.5, 5.2, M.ballast, { cast: false });
    block(Math.min(xa, xb), -1.5, -4, Math.max(xa, xb), 3.4, -3.6, M.tunnelW, { cast: false });
    block(Math.min(xa, xb), -1.5, 5.2, Math.max(xa, xb), 3.4, 5.6, M.tunnelW, { cast: false });
    block(Math.min(xa, xb), 3.4, -4, Math.max(xa, xb), 3.8, 5.6, M.tunnelW, { cast: false });
    // Feux de signalisation le long du tunnel
    for (let k = 1; k <= 4; k++) {
      const x = s * (26.5 + k * 14);
      block(x - 0.12, 1.0, -3.6, x + 0.12, 1.6, -3.45, M.black, { cast: false });
      block(x - 0.06, 1.35, -3.46, x + 0.06, 1.47, -3.42, k % 2 ? M.signalGreen : M.signalRed, { cast: false });
    }
    // Gyrophares au-dessus des bouches (s'allument à l'annonce du train)
    for (const bz of [-2.6, 4.2]) {
      cyl(s * 25.9, 3.25, bz, 0.12, 0.08, M.black);
      cyl(s * 25.9, 3.33, bz, 0.1, 0.18, M.beacon, { cast: false });
    }
    // Encadrement de la bouche
    block(s * 26 - 0.15, 3.0, -3.4, s * 26 + 0.15, 3.25, 5, M.yellow);
    sign(signTex(s < 0 ? 'VOIE 1  ⟵  VOIE 2' : 'VOIE 2  ⟶  VOIE 1', { w: 512, h: 64, font: 'bold 30px sans-serif', bg: '#111', fg: '#d9b323', border: '#d9b323' }), 3, 0.38, s * 25.98, 4.0, 0.8, s < 0 ? Math.PI / 2 : -Math.PI / 2);
  }

  // --- Quai : signalétique, affiches, horloge, bande de sécurité, câbles de la niche ---
  const nameTex = signTex('FANTÔME', { w: 512, h: 96, font: 'bold 60px sans-serif', bg: '#6f2a32' });
  for (const x of [-18, -6, 6, 18]) sign(nameTex, 3.2, 0.6, x, 3.75, -12.18); // mur du couloir (vers le quai)
  for (const x of [-10, 10]) sign(nameTex, 3.2, 0.6, x, 2.55, 6.98, Math.PI); // mur des salles (vers la fosse)
  // Affiches entre les portes
  const posterXs = [-25, -16.5, -12.5, -9.5, -3.5, 0, 9.5, 12.8, 16.5, 24];
  posterXs.forEach((x, i) => {
    block(x - 0.68, 1.15, -12.2, x + 0.68, 3.15, -12.16, M.darkGreen, { cast: false });
    sign(posterTex(i), 1.2, 1.8, x, 2.15, -12.15);
  });
  // Bancs muraux sous les affiches : petites plaques « ne pas s'adosser »
  // Horloge arrêtée, accrochée entre deux piliers
  {
    const clk = sign(clockTex(), 0.8, 0.8, 0, 5.2, -7.42);
    const clk2 = sign(clockTex(), 0.8, 0.8, 0, 5.2, -8.18, Math.PI);
    void clk; void clk2;
    block(-0.05, 5.6, -7.85, 0.05, 7.5, -7.75, M.black, { cast: false });
    block(-0.45, 4.75, -8.15, 0.45, 5.65, -7.45, M.black);
  }
  // Panneaux « sortie » au-dessus des passages du couloir
  const exitTex = signTex('SORTIE', { w: 256, h: 64, bg: '#0f5d34', fg: '#e9ffe9', border: null, font: 'bold 38px sans-serif', arrow: 1 });
  for (const x of [-21.5, -6.2, 6.2, 21.5]) sign(exitTex, 1.1, 0.28, x, 2.75, -12.15, 0, true);
  // Panneaux danger au bord du quai (sur les piliers, côté voie)
  const dangerTex = signTex(['DANGER', 'NE PAS DESCENDRE', 'SUR LES VOIES'], { w: 256, h: 192, bg: '#d9b323', fg: '#111', border: '#111', font: 'bold 28px sans-serif' });
  for (const x of [-15, -3, 9, 21]) sign(dangerTex, 0.62, 0.46, x, 1.7, -7.39);
  // Câbles et chemin de câbles dans la niche de sécurité (sous le bord du quai)
  for (const [y, r] of [[-0.55, 0.05], [-0.7, 0.04], [-0.82, 0.035]]) tube('x', -26, 26, y, -3.36, r, M.cable, { cast: false });
  block(-26, -0.95, -3.4, 26, -0.92, -3.1, M.metalDark, { cast: false });
  // Petites plaques « ABRI » dans la niche (on s'y accroupit quand le train passe)
  const abriTex = signTex('ABRI ⟱', { w: 256, h: 64, bg: '#f1ead2', fg: '#9e2b25', border: '#9e2b25', font: 'bold 36px sans-serif' });
  for (const x of [-20, -4, 13, 22]) sign(abriTex, 0.7, 0.18, x, -0.42, -3.39);
  // Poutres du plafond au-dessus de chaque pilier
  for (const x of [-21, -15, -9, -3, 3, 9, 15, 21]) block(x - 0.25, 7.0, -12.2, x + 0.25, 7.5, 7, M.metalDark, { cast: false });
  // Papiers par terre
  {
    const paper = lam({ color: 0xcfc8b0, side: THREE.DoubleSide });
    for (let k = 0; k < 40; k++) put(new THREE.PlaneGeometry(0.2 + rnd() * 0.15, 0.28), paper, -25 + rnd() * 50, 0.012 + rnd() * 0.004, -11.8 + rnd() * 8.5, { rx: -Math.PI / 2, ry: rnd() * 6, cast: false });
  }

  // --- Couloir des guichets (sud) : tuyaux, lampes grillagées, tags ---
  tube('x', -26, 26, 2.95, -14.85, 0.09, M.pipe);
  tube('x', -26, 26, 2.72, -14.85, 0.06, M.pipeRed);
  for (let x = -24; x <= 24; x += 6) {
    block(x - 0.35, 3.08, -13.9, x + 0.35, 3.2, -13.6, M.metalDark, { cast: false });
    block(x - 0.3, 3.02, -13.85, x + 0.3, 3.08, -13.65, rnd() < 0.2 ? M.neonDead : M.lampWarm, { cast: false });
  }
  const tags = [['FNTM', '#ff4f8b'], ['RAIL 2', '#46d1ff'], ['ZORBAX', '#c6ff3d'], ['BOO!', '#ffb13d'], ['3:33', '#b37dff']];
  [[-20, -14.98], [-8, -14.98], [8.5, -14.98], [21, -14.98]].forEach(([x, z], i) => {
    const [w, c] = tags[i % tags.length];
    sign(graffitiTex(w, c), 2.2, 1.1, x, 1.3, z + 0.02);
  });
  sign(graffitiTex('3:33', '#b37dff'), 2, 1, -24.5, -0.7, 5.02, Math.PI); // dans la fosse, sur le mur nord
  sign(graffitiTex('RAIL 2', '#46d1ff'), 2, 1, 14, -0.8, -3.38); // dans la niche
  sign(signTex('GUICHETS', { w: 384, h: 64, font: 'bold 36px sans-serif' }), 1.8, 0.3, 0, 2.7, -12.52, Math.PI);

  // --- Fosse : flaques, débris sur la voie 2 ---
  for (const [x, z, r] of [[-17, 3.5, 1.2], [-6, -0.9, 0.9], [11, 2.0, 1.4], [20, -1.2, 1.0], [-23, 1.5, 1.1]]) {
    const geo = new THREE.CircleGeometry(r, 18);
    geo.scale(1, 0.6, 1);
    put(geo, M.water, x, -1.47, z, { rx: -Math.PI / 2, ry: rnd() * 3, cast: false });
  }
  // Câbles et boîtiers sur le mur nord de la fosse
  tube('x', -26, 26, -0.4, 4.98, 0.06, M.cable, { cast: false });
  for (let x = -22; x < 26; x += 9) block(x, -1.0, 4.9, x + 0.5, -0.4, 5.0, M.cabinet, { cast: false });

  // --- Corniche nord, salles : signalétique ---
  const roomSign = (txt, x, y, z, ry) => sign(signTex(txt, { w: 384, h: 64, font: 'bold 30px sans-serif', bg: '#20262a', fg: '#e8e4d8', border: '#e8e4d8' }), 1.5, 0.25, x, y, z, ry);
  roomSign('VESTIAIRES', -10, 2.6, 6.98, Math.PI);
  roomSign('SALLE DE REPOS', 10, 2.6, 6.98, Math.PI);
  roomSign('VESTIAIRES', -8, 2.55, 12.82);
  roomSign('REPOS', 8, 2.55, 12.82);
  sign(signTex(['SALLE TECHNIQUE', 'ACCÈS INTERDIT'], { w: 384, h: 128, bg: '#9e2b25', fg: '#fff', border: '#fff', font: 'bold 34px sans-serif' }), 1.3, 0.43, 2.7, 2.62, 12.82);
  sign(signTex('GALERIE DE SERVICE', { w: 512, h: 64, font: 'bold 34px sans-serif', bg: '#20262a', fg: '#d9b323', border: '#d9b323' }), 2.4, 0.3, -13.6, 2.6, 14.97, Math.PI);
  sign(signTex('POSTE DE CONTRÔLE', { w: 512, h: 64, font: 'bold 34px sans-serif', bg: '#20262a', fg: '#7fd0ff', border: '#7fd0ff' }), 2.6, 0.32, 0, 6.0, 11.48, Math.PI);
  // Trappe ouverte (couvercle relevé contre la rambarde dans la salle technique)
  block(-3.6, 0, 9.12, -2.4, 1.1, 9.18, M.metalDark);
  // Tuyaux de la galerie de service
  tube('x', -14.3, 14.3, 3.05, 14.85, 0.1, M.pipe);
  tube('x', -14.3, 14.3, 2.8, 14.85, 0.07, M.pipeRed);
  for (let x = -12; x <= 12; x += 6) block(x - 0.3, 3.2, 13.7, x + 0.3, 3.32, 14.0, rnd() < 0.25 ? M.neonDead : M.lampWarm, { cast: false });
  // Lampes des salles (sous la mezzanine)
  for (const x of [-9.5, 0, 9.5]) block(x - 0.6, 3.24, 9.6, x + 0.6, 3.33, 9.9, x === 0 ? M.neonB : M.neonA, { cast: false });
  // Lampes des halls et de la corniche (sous la dalle de la mezzanine)
  for (const x of [-20, -16, 15]) block(x - 0.6, 3.24, 10.8, x + 0.6, 3.33, 11.1, M.neonA, { cast: false });
  // Éclairage de secours (rouge) : bandes au-dessus des portes et le long des murs
  for (const x of [-21.5, -6.2, 6.2, 21.5]) block(x - 0.5, 2.5, -12.17, x + 0.5, 2.56, -12.13, M.emergency, { cast: false });
  block(-26, 2.9, 14.95, 26, 2.95, 15, M.emergency, { cast: false });
  block(-26, 6.0, -12.17, 26, 6.06, -12.13, M.emergency, { cast: false });
  block(-26, 0.8, -3.39, 26, 0.84, -3.36, M.emergency, { cast: false }); // à l'intérieur de la niche : bien visible pendant le noir

  // --- Mezzanine : caméras, câbles pendants, néons ---
  for (const [x, z] of [[-24, 14.8], [16, 14.8]]) {
    block(x - 0.05, 6.4, z - 0.3, x + 0.05, 6.5, z, M.metalDark);
    block(x - 0.12, 6.2, z - 0.55, x + 0.12, 6.42, z - 0.2, M.white);
    block(x - 0.03, 6.28, z - 0.56, x + 0.03, 6.32, z - 0.55, M.ledRed, { cast: false });
  }
  // Câbles qui pendent du plafond (courbes)
  for (let k = 0; k < 9; k++) {
    const x = -24 + rnd() * 48, z = -10 + rnd() * 24, L = 1 + rnd() * 2.2;
    const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(x, 7.5, z), new THREE.Vector3(x + 0.3, 7.5 - L * 0.6, z + 0.2), new THREE.Vector3(x + 0.1, 7.5 - L, z - 0.1)]);
    put(new THREE.TubeGeometry(curve, 8, 0.02, 4), M.cable, 0, 0, 0, { cast: false });
  }

  // --- Néons au plafond : quai (deux rangées), fosse, mezzanine ---
  const neonRows = [[-5.5, -25, 25], [-10.4, -25, 25], [1.4, -25, 25], [9.5, -22, 16], [13.2, -22, 16]];
  for (const [z, xa, xb] of neonRows) {
    for (let x = xa; x <= xb; x += 3) {
      const r = rnd(), mat = r < 0.04 ? M.neonDead : r < 0.16 ? M.neonB : M.neonA;
      block(x - 0.7, 6.92, z - 0.1, x + 0.7, 7.0, z + 0.1, M.metalDark, { cast: false });
      block(x - 0.65, 6.86, z - 0.04, x + 0.65, 6.92, z + 0.04, mat, { cast: false });
      block(x - 0.01, 7.0, z - 0.01, x + 0.01, 7.5, z + 0.01, M.cable, { cast: false });
    }
  }

  // --- Bandes LED de couleur : lisibilité des niveaux et identité de la station ---
  const C = { cast: false };
  // Nez du quai (vu depuis la fosse) : cyan
  for (const [a, b] of [[-26, -10], [-8.4, 7.6], [9.2, 26]]) block(a, -0.2, -2.03, b, -0.1, -1.99, M.ledCyan, C);
  // Mur du couloir côté quai : bandeau rose en haut, plinthe cyan entre les passages
  block(-26, 3.3, -12.19, 26, 3.38, -12.15, M.ledPink, C);
  for (const [a, b] of [[-26, -22.5], [-20.5, -7], [-5.4, 5.4], [7, 20.5], [22.5, 26]]) {
    block(a, 0, -12.2, b, 1.05, -12.16, M.darkGreen, C);
    block(a, 1.05, -12.2, b, 1.1, -12.15, M.ledCyan, C);
  }
  // Mur nord de la fosse : rose
  for (const [a, b] of [[-26, -3.6], [-2.4, 26]]) block(a, -0.14, 4.96, b, -0.07, 5.0, M.ledPink, C);
  // Tranche de la mezzanine et de la passerelle : orange (on repère le niveau haut de loin)
  block(-22.6, 3.37, 6.96, 18, 3.47, 7.0, M.ledOrange, C);
  block(-24.64, 3.37, -5, -24.6, 3.47, 7, M.ledOrange, C);
  block(-22.6, 3.37, -5, -22.56, 3.47, 7, M.ledOrange, C);
  block(17.98, 3.37, 7, 18.02, 3.47, 15, M.ledOrange, C);
  // Anneaux lumineux autour des piliers
  for (const x of [-21, -15, -9, -3, 3, 9, 15, 21]) block(x - 0.43, 2.5, -8.23, x + 0.43, 2.6, -7.37, M.ledCyan, C);
  // Couloirs : plinthes cyan et orange (on suit le couloir même dans le noir)
  block(-26, 0.04, -14.99, 26, 0.1, -14.95, M.ledCyan, C);
  block(-26, 0, 14.96, 26, 1.05, 15, M.darkGreen, C);
  block(-26, 1.05, 14.95, 26, 1.1, 15, M.ledOrange, C);
  // Cabine de contrôle : liseré cyan sous le toit
  block(-5.02, 6.12, 11.46, 5.02, 6.2, 11.5, M.ledCyan, C);

  // ================= FUSION =================
  const solid = new THREE.Group();
  scene.add(solid);
  for (const { mat, cast, list } of buckets.values()) {
    const geo = mergeGeometries(list, false);
    list.forEach((g) => g.dispose());
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = cast; mesh.receiveShadow = true;
    solid.add(mesh);
  }

  // ================= TRAIN DE FRET (animé, hors fusion) =================
  // Tête à x = 0, le convoi s'étend vers -x (on le tourne pour l'autre sens). Voie 1 : z = -0.55.
  const train = new THREE.Group();
  {
    const TB = new Map();
    const tput = (geo, mat, x, y, z, o = {}) => {
      let g = geo.index ? geo.toNonIndexed() : geo;
      if (o.rx) g.rotateX(o.rx);
      if (o.rz) g.rotateZ(o.rz);
      g.translate(x, y, z);
      for (const n of Object.keys(g.attributes)) if (n !== 'position' && n !== 'normal' && n !== 'uv') g.deleteAttribute(n);
      if (!TB.has(mat)) TB.set(mat, []);
      TB.get(mat).push(g);
    };
    const tb = (x0, y0, z0, x1, y1, z1, mat) => tput(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), mat, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    const Z0 = -1.25, Z1 = 1.25; // demi-largeur 1,25 m autour de l'axe de la voie
    const loco = lam({ color: 0xb8471f });
    const boxcar = lam({ color: 0x6e3326 });
    const boxcar2 = lam({ color: 0x46505a });
    const tank = std({ color: 0x2a2d30, roughness: 0.4, metalness: 0.6 });
    // Locomotive (12 m)
    tb(-12, 0.95, Z0, 0, 3.6, Z1, loco);
    tb(-2.2, 2.2, Z0 - 0.01, -0.3, 3.3, Z0, M.black); // vitres latérales de la cabine
    tb(-2.2, 2.2, Z1, -0.3, 3.3, Z1 + 0.01, M.black);
    tb(-0.01, 2.35, Z0 + 0.2, 0.03, 3.25, -0.06, M.black); // pare-brise en deux parties
    tb(-0.01, 2.35, 0.06, 0.03, 3.25, Z1 - 0.2, M.black);
    tb(-0.01, 3.3, Z0, 0.04, 3.6, Z1, M.metalDark);
    tb(-2.4, 2.25, Z0 - 0.01, -1.4, 3.2, Z0, M.lampWarm);
    tb(-0.02, 0.95, Z0, 0, 1.7, Z1, M.yellow);
    for (let k = 0; k < 6; k++) tb(-0.01, 1.0 + k * 0.12, Z0 + 0.1, 0.02, 1.06 + k * 0.12, Z1 - 0.1, k % 2 ? M.black : M.yellow);
    for (const s of [-0.85, 0.85]) tb(0, 1.9, s - 0.18, 0.05, 2.15, s + 0.18, M.headlight);
    tb(-11, 3.6, -0.6, -6, 3.9, 0.6, M.metalDark);
    // Wagons (3 x 10 m) : couvert rouille, couvert gris, citerne
    const cars = [[-12.7, boxcar], [-23.4, boxcar2], [-34.1, null]];
    for (const [x1, mat] of cars) {
      const x0 = x1 - 9.9;
      tb(x0, 0.6, Z0, x1, 0.95, Z1, M.metalDark);
      if (mat) {
        tb(x0 + 0.1, 0.95, Z0 + 0.05, x1 - 0.1, 3.3, Z1 - 0.05, mat);
        for (let x = x0 + 0.6; x < x1 - 0.3; x += 1.1) { tb(x, 0.95, Z0 - 0.04, x + 0.1, 3.3, Z0 + 0.05, M.metalDark); tb(x, 0.95, Z1 - 0.05, x + 0.1, 3.3, Z1 + 0.04, M.metalDark); }
        tb((x0 + x1) / 2 - 1.2, 1.0, Z0 - 0.06, (x0 + x1) / 2 + 1.2, 3.1, Z0, M.rust);
      } else {
        tput(new THREE.CylinderGeometry(1.2, 1.2, 9.4, 16), tank, (x0 + x1) / 2, 2.15, 0, { rz: Math.PI / 2 });
        tb((x0 + x1) / 2 - 0.4, 3.3, -0.4, (x0 + x1) / 2 + 0.4, 3.5, 0.4, M.metalDark);
      }
    }
    // Bogies et roues de tout le convoi
    for (let x = -1.5; x > -44; x -= 5.3) {
      tb(x - 1.2, 0.15, -1.0, x + 1.2, 0.6, 1.0, M.black);
      for (const s of [-0.8, 0.8]) for (const wz of [-0.72, 0.72]) tput(new THREE.CylinderGeometry(0.42, 0.42, 0.1, 14), M.rust, x + s, 0.42, wz, { rx: Math.PI / 2 });
    }
    for (const [mat, list] of TB) {
      const g = mergeGeometries(list, false);
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = true;
      train.add(mesh);
    }
    train.position.set(0, -1.5, -0.55);
    train.visible = false;
    scene.add(train);
  }

  // ================= LUMIÈRES =================
  scene.background = new THREE.Color(map.skyColor ?? 0x0d1626);
  const fogC = map.fog || { color: 0x0b1310, near: 8, far: 58 };
  scene.fog = new THREE.Fog(fogC.color, fogC.near, fogC.far);
  if (renderer) {
    const pm = new THREE.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.3;
    pm.dispose();
  }
  const hemi = new THREE.HemisphereLight(0xf4ecdc, 0x48524b, 1.05);
  scene.add(hemi);
  // Directionnelle presque verticale (la lumière « tombe » des néons) : seule source d'ombres.
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.75);
  sun.position.set(5, 40, -6);
  sun.target.position.set(0, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(quality === 'basse' ? 1024 : 2048, quality === 'basse' ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 18, bottom: -18, near: 20, far: 60 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  // 1) Néon chaud qui grésille au-dessus du quai
  const neonLight = new THREE.PointLight(0xffe6c2, 16, 26, 1.4);
  neonLight.position.set(0, 6.3, -7.8);
  // 2) Lueur violette de la salle technique (là où est la puissance)
  const techLight = new THREE.PointLight(0xc04dff, 14, 9, 1.6);
  techLight.position.set(0.5, 2.6, 9.2);
  // 3) Gyrophare rouge à l'annonce, puis phare du train
  const trainLight = new THREE.PointLight(0xff2a1a, 0, 20, 1.5);
  trainLight.position.set(-25, 3, -0.5);
  scene.add(neonLight, techLight, trainLight);

  // ================= ANIMATION : néons, coupure, train =================
  const S = {
    t: 0,
    darkUntil: 0, darkFrom: 0, power: 1,
    warnUntil: 0, warnDir: 1,
    train: null, // { dir, speed, length, x0, t0 }
    flick: 1, flickT: 0,
  };
  const base = { hemi: hemi.intensity, sun: sun.intensity, neon: neonLight.intensity, tech: techLight.intensity };
  const tmp = new THREE.Color();
  function update(dt) {
    const now = performance.now();
    S.t += dt;
    // Coupure : extinction en clignotant, noir, rallumage en clignotant
    let target = 1;
    if (now < S.darkUntil) {
      const since = now - S.darkFrom, left = S.darkUntil - now;
      target = since < 450 ? (Math.sin(since * 0.06) > 0 ? 0.6 : 0.05) : left < 500 ? (Math.sin(left * 0.05) > 0 ? 0.8 : 0.05) : 0.16;
    }
    S.power += (target - S.power) * Math.min(1, dt * 30);
    const P = S.power;
    // Grésillement des néons du groupe B (et de la lumière du quai)
    S.flickT -= dt;
    if (S.flickT <= 0) { S.flick = rnd() < 0.22 ? 0.15 + rnd() * 0.3 : 1; S.flickT = 0.04 + rnd() * (S.flick < 1 ? 0.12 : 1.4); }
    hemi.intensity = base.hemi * (0.18 + 0.82 * P);
    sun.intensity = base.sun * P;
    neonLight.intensity = base.neon * P * (0.65 + 0.35 * S.flick);
    techLight.intensity = base.tech * (0.3 + 0.7 * P) * (0.8 + 0.2 * Math.sin(S.t * 5));
    M.neonA.color.copy(neonBase).multiplyScalar(0.05 + 0.95 * P);
    M.neonB.color.copy(neonBase).multiplyScalar((0.05 + 0.95 * P) * S.flick);
    M.lampWarm.color.copy(neonWarm).multiplyScalar(0.05 + 0.95 * P);
    for (const k in LED) M[k].color.copy(LED[k]).multiplyScalar(0.25 + 0.75 * P);
    M.vendGlow.color.setHex(0xc4dde4).multiplyScalar(0.1 + 0.9 * P);
    M.screen.color.setHex(0x7fa6c4).multiplyScalar(0.35 + 0.65 * P);
    M.emergency.color.setRGB(0.03 + 0.97 * (1 - P), 0.01 * (1 - P), 0.005);
    M.powerGlow.color.setHex(0xc04dff).multiplyScalar(0.7 + 0.3 * Math.sin(S.t * 5));

    // Annonce du train : gyrophares rouges qui tournent (clignotent) + lumière rouge à la bouche d'arrivée
    const warning = now < S.warnUntil;
    const blink = Math.sin(now * 0.02) > 0;
    M.beacon.color.setHex(warning && blink ? 0xff2a1a : 0x3a0a08);
    if (warning) {
      trainLight.color.setHex(0xff2a1a);
      trainLight.intensity = blink ? 14 : 2;
      trainLight.position.set(-S.warnDir * 24.5, 3.1, 0.5);
    }
    // Passage du train
    const tr = S.train;
    if (tr) {
      const t = (now - tr.t0) / 1000;
      const head = tr.dir * (-tr.x0 + tr.speed * t);
      if (t > (2 * tr.x0 + tr.length) / tr.speed + 0.3) { S.train = null; train.visible = false; trainLight.intensity = 0; }
      else {
        train.visible = true;
        train.position.x = head;
        train.rotation.y = tr.dir > 0 ? 0 : Math.PI;
        trainLight.color.setHex(0xfff0c8);
        trainLight.intensity = 16;
        trainLight.position.set(head + tr.dir * 2.5, 0.6, -0.55);
      }
    } else if (!warning) trainLight.intensity = 0;
  }
  // Évènements envoyés par le serveur
  function env(d) {
    const now = performance.now();
    if (d.ev === 'dark') { S.darkFrom = now; S.darkUntil = now + d.dur; }
    if (d.ev === 'warn') { S.warnUntil = now + d.in; S.warnDir = d.dir; }
    if (d.ev === 'train') { S.train = { dir: d.dir, speed: d.speed, length: d.length, x0: d.x0, t0: now }; S.warnUntil = 0; }
  }
  // Tremblement de la caméra près du train (0..1)
  function shakeAt(x, z) {
    const tr = S.train;
    if (!tr || !train.visible) return 0;
    const head = train.position.x, tail = head - tr.dir * tr.length;
    const dx = x < Math.min(head, tail) ? Math.min(head, tail) - x : x > Math.max(head, tail) ? x - Math.max(head, tail) : 0;
    const dist = Math.hypot(dx, z + 0.55);
    return Math.max(0, 1 - dist / 14);
  }
  // Intensité de la coupure (0 = noir, 1 = allumé) et alerte en cours : pour l'interface et le son.
  const state = () => ({ power: S.power, warning: performance.now() < S.warnUntil, train: !!S.train });

  nuance(scene, 0.82);
  return { scene, mats: M, follow: () => {}, update, env, shakeAt, state };
}

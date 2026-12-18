// Turbo : maisons et bâtiments du décor (style dessin animé, couleurs vives, gros toits).
// Toutes les maisons d'une zone (~160 m) sont fusionnées en deux maillages : les murs (texture de façades,
// teinte par sommet) et le reste (toits, cheminées, porches, poutres : couleur par sommet). Peu d'appels de
// dessin, et la caméra anti-décor peut tester chaque zone rapidement.
// Repère : mètres ; une maison « regarde » vers +z local (porte), tournée de rot autour de Y.
import * as THREE from '../../../vendor/three.min.js';

// ---------- styles ----------
// walls : teintes des murs ; roofs : teintes des toits ; roof : 'gable' (deux pans), 'flat' (toit plat, rebord),
// 'chalet' (deux pans larges, neige) ; porch : probabilité d'un auvent sur poteaux ; front : fronton en façade (western)
export const TOWN_STYLES = {
  village: { walls: [0xfff3dc, 0xffd9b8, 0xfff0a8, 0xd8ecff, 0xffe2e6], roofs: [0xd2553f, 0xb8452f, 0x4a5a78, 0xe0743a], roof: 'gable', porch: 0.25, chimney: 0.7, floors: [1, 2], shutter: '#3f9b5a', tile: 'plaster' },
  western: { walls: [0xc98a54, 0xb7763f, 0xd9a066, 0xa86a3a, 0xe0b27a], roofs: [0x7a4a2a, 0x8e5a32, 0x6a3f22], roof: 'flat', porch: 0.8, chimney: 0.2, floors: [1, 2], front: true, shutter: '#5b3a22', tile: 'planks' },
  chalet: { walls: [0xc07a43, 0xa9683a, 0xd18a50], roofs: [0x6b3f2a, 0x5a3424, 0x7a4630], roof: 'chalet', porch: 0, chimney: 0.8, floors: [2, 2], shutter: '#c0392b', tile: 'chalet' },
  harbour: { walls: [0xffffff, 0xffe9a8, 0xa8e3ff, 0xffc2b0, 0xc8f0c0, 0xf6c8ff], roofs: [0xd8663f, 0xc8553a, 0xe07a48], roof: 'gable', porch: 0.15, chimney: 0.3, floors: [2, 3], shutter: '#1f7fd6', tile: 'plaster' },
  pueblo: { walls: [0xe0a070, 0xd8905e, 0xeab184, 0xcf8452], roofs: [0xc97e4e], roof: 'flat', porch: 0, chimney: 0, floors: [1, 2], stack: true, shutter: '#2a6f7f', tile: 'adobe' },
};

// ---------- texture des façades : 4 carreaux (étage à fenêtres, rez-de-chaussée avec porte, mur nu, vitrine) ----------
const atlasCache = {};
function facadeAtlas(style) {
  if (atlasCache[style]) return atlasCache[style];
  const st = TOWN_STYLES[style];
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 256;
  const g = c.getContext('2d');
  const T = 256;
  for (let k = 0; k < 4; k++) {
    const x0 = k * T;
    // fond du mur (clair : la couleur de la maison le teinte)
    if (st.tile === 'planks') {
      g.fillStyle = '#f2e6d6'; g.fillRect(x0, 0, T, T);
      g.strokeStyle = 'rgba(90,60,30,0.45)'; g.lineWidth = 3;
      for (let y = 0; y < T; y += 22) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x0 + T, y); g.stroke(); }
    } else if (st.tile === 'chalet') {
      g.fillStyle = '#f0e2d0'; g.fillRect(x0, 0, T, T);
      g.strokeStyle = 'rgba(80,45,20,0.4)'; g.lineWidth = 3;
      for (let x = 0; x < T; x += 20) { g.beginPath(); g.moveTo(x0 + x, 0); g.lineTo(x0 + x, T); g.stroke(); }
      if (k === 1) { g.fillStyle = '#d7d4cf'; g.fillRect(x0, T * 0.55, T, T * 0.45); g.fillStyle = 'rgba(0,0,0,0.12)'; for (let i = 0; i < 18; i++) g.fillRect(x0 + (i * 53) % T, T * 0.6 + ((i * 37) % 90), 34, 16); }
    } else if (st.tile === 'adobe') {
      g.fillStyle = '#fbeee0'; g.fillRect(x0, 0, T, T);
      g.fillStyle = 'rgba(160,90,50,0.12)'; for (let i = 0; i < 40; i++) g.fillRect(x0 + (i * 97) % T, (i * 61) % T, 10, 6);
    } else {
      g.fillStyle = '#fbf7f0'; g.fillRect(x0, 0, T, T);
      g.fillStyle = 'rgba(0,0,0,0.05)'; for (let i = 0; i < 30; i++) g.fillRect(x0 + (i * 89) % T, (i * 53) % T, 14, 8);
    }
    // soubassement / bandeau
    g.fillStyle = 'rgba(60,40,30,0.18)'; g.fillRect(x0, T - 10, T, 10);
    const win = (x, y, w, h, shutters = true, box = false) => {
      if (shutters && st.tile !== 'adobe') { g.fillStyle = st.shutter; g.fillRect(x - w * 0.42, y, w * 0.4, h); g.fillRect(x + w, y, w * 0.4, h); }
      g.fillStyle = '#ffffff'; g.fillRect(x - 6, y - 6, w + 12, h + 12);
      g.fillStyle = '#2e4f86'; g.fillRect(x, y, w, h);
      g.fillStyle = '#7fb6ff'; g.fillRect(x + 4, y + 4, w * 0.4, h * 0.35); // reflet
      g.fillStyle = '#ffffff'; g.fillRect(x + w / 2 - 3, y, 6, h); g.fillRect(x, y + h / 2 - 3, w, 6);
      if (box) { g.fillStyle = '#7a4a2a'; g.fillRect(x - 6, y + h + 6, w + 12, 12); g.fillStyle = '#ff4f6a'; for (let i = 0; i < 5; i++) { g.beginPath(); g.arc(x + i * (w / 4), y + h + 6, 7, 0, 7); g.fill(); } }
    };
    if (k === 0) { win(x0 + 46, 60, 52, 80, true, st.tile === 'plaster'); win(x0 + 158, 60, 52, 80, true, st.tile === 'plaster'); }
    if (k === 1) {
      g.fillStyle = '#ffffff'; g.fillRect(x0 + 88, 70, 80, 186);
      g.fillStyle = st.tile === 'planks' ? '#6a3f22' : st.shutter; g.fillRect(x0 + 96, 80, 64, 176);
      g.fillStyle = '#ffd24a'; g.beginPath(); g.arc(x0 + 148, 170, 6, 0, 7); g.fill();
      win(x0 + 20, 90, 44, 64, st.tile !== 'chalet'); win(x0 + 192, 90, 44, 64, st.tile !== 'chalet');
    }
    if (k === 3) {
      g.fillStyle = '#ffffff'; g.fillRect(x0 + 16, 90, T - 32, 150);
      g.fillStyle = '#2e4f86'; g.fillRect(x0 + 26, 100, T - 52, 140);
      g.fillStyle = '#ffe48a'; g.fillRect(x0 + 34, 108, T * 0.3, 50);
      for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ffffff' : st.shutter; g.fillRect(x0 + i * 32, 40, 32, 40); }
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  atlasCache[style] = t;
  return t;
}

// ---------- géométrie ----------
// Accumulateur de triangles : position, normale, uv, couleur
function acc() { return { pos: [], nrm: [], uv: [], col: [] }; }
function quadTo(a, P, n, uv, col) {
  // P : 4 coins (dans l'ordre), n : normale, uv : 4 uv
  for (const i of [0, 1, 2, 0, 2, 3]) { a.pos.push(...P[i]); a.nrm.push(...n); a.uv.push(...uv[i]); a.col.push(col.r, col.g, col.b); }
}
function triTo(a, P, n, uv, col) {
  for (let i = 0; i < 3; i++) { a.pos.push(...P[i]); a.nrm.push(...n); a.uv.push(...uv[i]); a.col.push(col.r, col.g, col.b); }
}
function geoOf(a) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(a.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(a.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(a.col, 3));
  g.computeBoundingSphere();
  return g;
}

// Transformation locale -> monde d'une maison
function frame(x, z, rot, y = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return {
    p: (lx, ly, lz) => [x + lx * c + lz * s, y + ly, z - lx * s + lz * c],
    n: (nx, ny, nz) => [nx * c + nz * s, ny, -nx * s + nz * c],
  };
}

const TILE = (k) => [k * 0.25 + 0.004, (k + 1) * 0.25 - 0.004];

// Pavé texturé (murs) : façades découpées en carreaux de ~4 m × 3 m. door : la face avant (+z) a une porte.
function wallBox(a, F, w, h, d, y0, col, { door = false, shop = false, floorH = 3 } = {}) {
  const floors = Math.max(1, Math.round(h / floorH));
  const fh = h / floors;
  const faces = [
    { n: [0, 0, 1], len: w, at: (t, y) => [-w / 2 + t, y, d / 2], front: true },
    { n: [0, 0, -1], len: w, at: (t, y) => [w / 2 - t, y, -d / 2] },
    { n: [1, 0, 0], len: d, at: (t, y) => [w / 2, y, d / 2 - t] },
    { n: [-1, 0, 0], len: d, at: (t, y) => [-w / 2, y, -d / 2 + t] },
  ];
  for (const f of faces) {
    const segs = Math.max(1, Math.round(f.len / 4));
    const sw = f.len / segs;
    const n = F.n(...f.n);
    for (let s = 0; s < segs; s++) {
      for (let fl = 0; fl < floors; fl++) {
        let k = 0;
        if (fl === 0 && f.front && s === Math.floor(segs / 2) && door) k = 1;
        else if (fl === 0 && f.front && shop) k = 3;
        else if (f.len < 3.5 && fl === 0) k = 2;
        const [u0, u1] = TILE(k);
        const ya = y0 + fl * fh, yb = ya + fh;
        const P = [f.at(s * sw, ya), f.at((s + 1) * sw, ya), f.at((s + 1) * sw, yb), f.at(s * sw, yb)].map((q) => F.p(...q));
        quadTo(a, P, n, [[u0, 0], [u1, 0], [u1, 1], [u0, 1]], col);
      }
    }
  }
}

// Pavé uni (toits plats, cheminées, poteaux, poutres)
function plainBox(a, F, cx, cy, cz, w, h, d, col) {
  const X0 = cx - w / 2, X1 = cx + w / 2, Y0 = cy - h / 2, Y1 = cy + h / 2, Z0 = cz - d / 2, Z1 = cz + d / 2;
  const z = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const Q = (pts, n) => quadTo(a, pts.map((q) => F.p(...q)), F.n(...n), z, col);
  Q([[X0, Y0, Z1], [X1, Y0, Z1], [X1, Y1, Z1], [X0, Y1, Z1]], [0, 0, 1]);
  Q([[X1, Y0, Z0], [X0, Y0, Z0], [X0, Y1, Z0], [X1, Y1, Z0]], [0, 0, -1]);
  Q([[X1, Y0, Z1], [X1, Y0, Z0], [X1, Y1, Z0], [X1, Y1, Z1]], [1, 0, 0]);
  Q([[X0, Y0, Z0], [X0, Y0, Z1], [X0, Y1, Z1], [X0, Y1, Z0]], [-1, 0, 0]);
  Q([[X0, Y1, Z1], [X1, Y1, Z1], [X1, Y1, Z0], [X0, Y1, Z0]], [0, 1, 0]);
  Q([[X0, Y0, Z0], [X1, Y0, Z0], [X1, Y0, Z1], [X0, Y0, Z1]], [0, -1, 0]);
}

// Toit à deux pans : faîtage le long de x local ; pignons (murs) dans l'accumulateur des murs
function gableRoof(aw, ap, F, w, d, y0, rh, over, col, wallCol, snow = null) {
  const X0 = -w / 2 - over, X1 = w / 2 + over, Z0 = -d / 2 - over, Z1 = d / 2 + over, Y1 = y0 + rh;
  const slope = Math.hypot(d / 2 + over, rh);
  const nz = rh / slope, ny = (d / 2 + over) / slope;
  const z = [[0, 0], [0, 0], [0, 0], [0, 0]];
  const yE = y0 - over * (rh / (d / 2)); // le bord descend un peu sous l'égout
  quadTo(ap, [[X0, yE, Z1], [X1, yE, Z1], [X1, Y1, 0], [X0, Y1, 0]].map((q) => F.p(...q)), F.n(0, ny, nz), z, col);
  quadTo(ap, [[X1, yE, Z0], [X0, yE, Z0], [X0, Y1, 0], [X1, Y1, 0]].map((q) => F.p(...q)), F.n(0, ny, -nz), z, col);
  // dessous du débord (sombre)
  const dark = col.clone().multiplyScalar(0.45);
  quadTo(ap, [[X1, yE - 0.01, Z1], [X0, yE - 0.01, Z1], [X0, Y1 - 0.25, 0], [X1, Y1 - 0.25, 0]].map((q) => F.p(...q)), F.n(0, -1, 0), z, dark);
  quadTo(ap, [[X0, yE - 0.01, Z0], [X1, yE - 0.01, Z0], [X1, Y1 - 0.25, 0], [X0, Y1 - 0.25, 0]].map((q) => F.p(...q)), F.n(0, -1, 0), z, dark);
  if (snow) {
    const lift = 0.18, f = 0.82;
    quadTo(ap, [[X0, yE + (Y1 - yE) * (1 - f) + lift, Z1 * f], [X1, yE + (Y1 - yE) * (1 - f) + lift, Z1 * f], [X1, Y1 + lift, 0], [X0, Y1 + lift, 0]].map((q) => F.p(...q)), F.n(0, ny, nz), z, snow);
    quadTo(ap, [[X1, yE + (Y1 - yE) * (1 - f) + lift, Z0 * f], [X0, yE + (Y1 - yE) * (1 - f) + lift, Z0 * f], [X0, Y1 + lift, 0], [X1, Y1 + lift, 0]].map((q) => F.p(...q)), F.n(0, ny, -nz), z, snow);
  }
  // pignons (triangles de mur)
  const [u0, u1] = TILE(2);
  for (const sx of [1, -1]) {
    const x = sx * w / 2;
    const P = sx > 0 ? [[x, y0, d / 2], [x, y0, -d / 2], [x, Y1, 0]] : [[x, y0, -d / 2], [x, y0, d / 2], [x, Y1, 0]];
    triTo(aw, P.map((q) => F.p(...q)), F.n(sx, 0, 0), [[u0, 0], [u1, 0], [(u0 + u1) / 2, 0.9]], wallCol);
  }
}

// Une maison. o : { x, z, rot, w, d, floors, y } en mètres ; rnd : hasard du circuit
function house(aw, ap, style, o, rnd) {
  const st = TOWN_STYLES[style];
  const pick = (arr) => arr[Math.floor(rnd() * arr.length) % arr.length];
  const wallCol = new THREE.Color(o.wall ?? pick(st.walls));
  const roofCol = new THREE.Color(o.roof ?? pick(st.roofs));
  const F = frame(o.x, o.z, o.rot, o.y || 0);
  const fh = 3;
  const h = o.floors * fh;
  const shop = o.shop ?? (rnd() < 0.2);
  wallBox(aw, F, o.w, h, o.d, 0, wallCol, { door: true, shop });
  const trim = new THREE.Color(0xffffff);
  if (st.roof === 'gable' || st.roof === 'chalet') {
    const chalet = st.roof === 'chalet';
    // faîtage parallèle à la façade : la porte est sous la pente
    gableRoof(aw, ap, frame(o.x, o.z, o.rot, o.y || 0), o.w, o.d, h, o.d * (chalet ? 0.36 : 0.5), chalet ? 1.1 : 0.45, roofCol, wallCol, chalet ? new THREE.Color(0xffffff) : null);
    if (chalet) { // balcon en bois sur la façade
      const wood = wallCol.clone().multiplyScalar(0.6);
      plainBox(ap, F, 0, fh + 0.5, o.d / 2 + 0.6, o.w * 0.8, 0.12, 1.2, wood);
      plainBox(ap, F, 0, fh + 1.0, o.d / 2 + 1.15, o.w * 0.8, 1.0, 0.12, wood);
    }
    if (rnd() < st.chimney) plainBox(ap, F, o.w * 0.25, h + o.d * 0.4, -o.d * 0.15, 0.8, 2.2, 0.8, new THREE.Color(0x9a5a40));
  } else {
    // toit plat avec rebord ; western : fronton plus haut sur la façade
    plainBox(ap, F, 0, h + 0.1, 0, o.w + 0.3, 0.2, o.d + 0.3, roofCol);
    plainBox(ap, F, 0, h + 0.45, o.d / 2, o.w + 0.3, 0.7, 0.25, wallCol.clone().multiplyScalar(0.9));
    if (st.front) {
      const ff = frame(o.x, o.z, o.rot, o.y || 0);
      const [u0, u1] = TILE(2);
      const fz = o.d / 2 + 0.13, yb = h + 0.8, yt = h + 2.6;
      quadTo(aw, [[-o.w / 2, yb, fz], [o.w / 2, yb, fz], [o.w / 2, yt, fz], [-o.w / 2, yt, fz]].map((q) => ff.p(...q)), ff.n(0, 0, 1), [[u0, 0], [u1, 0], [u1, 0.6], [u0, 0.6]], wallCol);
      plainBox(ap, F, 0, h + 1.7, o.d / 2 + 0.05, o.w, 1.8, 0.1, wallCol.clone().multiplyScalar(0.75));
      // enseigne
      plainBox(ap, F, 0, h + 1.7, o.d / 2 + 0.25, o.w * 0.6, 0.7, 0.1, new THREE.Color(pick([0xffd24a, 0xffffff, 0x2f9cf6])));
    }
    if (st.stack && o.w > 7) {
      // pueblo : étage en retrait, poutres qui dépassent
      const w2 = o.w * 0.55, d2 = o.d * 0.6;
      const F2 = frame(o.x - Math.cos(o.rot) * o.w * 0.15, o.z + Math.sin(o.rot) * o.w * 0.15, o.rot, (o.y || 0) + h);
      wallBox(aw, F2, w2, fh, d2, 0, wallCol, { door: false });
      plainBox(ap, F2, 0, fh + 0.1, 0, w2 + 0.3, 0.2, d2 + 0.3, roofCol);
    }
    if (st.stack) {
      const beam = new THREE.Color(0x6a3f22);
      for (let i = -2; i <= 2; i++) plainBox(ap, F, i * o.w * 0.2, h - 0.35, o.d / 2 + 0.35, 0.22, 0.22, 0.9, beam);
    }
  }
  if (rnd() < st.porch) {
    // auvent sur deux poteaux devant la porte
    const c = roofCol.clone().multiplyScalar(0.9), post = new THREE.Color(0xf4efe6);
    plainBox(ap, F, 0, 2.7, o.d / 2 + 1.1, Math.min(o.w - 0.4, 4.5), 0.18, 2.2, c);
    for (const sx of [-1, 1]) plainBox(ap, F, sx * Math.min(o.w - 0.6, 4.2) / 2, 1.3, o.d / 2 + 2.0, 0.2, 2.6, 0.2, post);
  }
  // marche devant la porte
  plainBox(ap, F, 0, 0.12, o.d / 2 + 0.35, 1.6, 0.24, 0.7, trim.clone().multiplyScalar(0.85));
}

// Construit les maisons, regroupées par zones de ~160 m. sites : liste d'objets maison (voir house()).
export function buildTown(sites, style, rnd, keep) {
  const group = new THREE.Group();
  if (!sites.length) return group;
  const atlas = keep(facadeAtlas(style));
  const wallMat = keep(new THREE.MeshStandardMaterial({ map: atlas, vertexColors: true, roughness: 0.85 }));
  const plainMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, flatShading: true }));
  const cells = new Map();
  for (const s of sites) {
    const key = `${Math.floor(s.x / 160)},${Math.floor(s.z / 160)}`;
    if (!cells.has(key)) cells.set(key, { aw: acc(), ap: acc() });
    const c = cells.get(key);
    house(c.aw, c.ap, s.style || style, s, rnd);
  }
  for (const { aw, ap } of cells.values()) {
    for (const [a, m] of [[aw, wallMat], [ap, plainMat]]) {
      if (!a.pos.length) continue;
      const mesh = new THREE.Mesh(keep(geoOf(a)), m);
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.userData.town = true;
      group.add(mesh);
    }
  }
  return group;
}

// Maisons alignées le long de la route (rue de village) : de part et d'autre, façade vers la route.
// track : chemin (pts, tangents en unités) ; ranges : [[u0, u1, côté 1 | -1 | 0 (les deux)]] ; ok(x, y, marge) : place libre
// S : mètres par unité. Renvoie des sites en mètres.
export function streetSites(path, ranges, ok, rnd, S, style) {
  const st = TOWN_STYLES[style];
  const out = [];
  const half = path.W + path.band;
  for (const [u0, u1, side = 0, gap = 1] of ranges) { // gap : écart entre maisons (1 : rue serrée, 4 : fermes isolées)
    const i0 = path.idxOfU(u0), i1 = path.idxOfU(u1);
    const len = (i1 - i0 + path.N) % path.N;
    for (const sd of side ? [side] : [1, -1]) {
      let k = 0;
      while (k <= len) {
        const i = (i0 + k) % path.N;
        const w = 6 + Math.floor(rnd() * 3) * 1.5, d = 6 + rnd() * 2;
        const floors = st.floors[0] + Math.floor(rnd() * (st.floors[1] - st.floors[0] + 1));
        const [x, y] = path.pts[i], [tx, ty] = path.tangents[i];
        const off = half + 50 + (d / 2) / S + rnd() * 25 * gap; // derrière le mur, la façade à ~3 m (plus loin à la campagne)
        const px = x - ty * off * sd, py = y + tx * off * sd;
        // façade (+z local) vers la route : direction (ty, -tx) * sd en (x, y) ; z monde = y
        const fx = ty * sd, fz = -tx * sd;
        const rot = Math.atan2(fx, fz);
        // la maison entière (et sa profondeur) doit être libre
        // …et ne pas toucher une maison déjà posée (à l'intérieur d'un virage, les façades se rapprochent)
        const r0 = Math.hypot(w, d) / 2 + 1.5;
        const free = !out.some((o) => Math.hypot(o.x - px * S, o.z - py * S) < r0 + Math.hypot(o.w, o.d) / 2);
        // les quatre coins (auvent compris) : un talus de rampe voisin ne doit pas mordre dans la maison
        const ax = (w / 2 + 0.6) / S, af = (d / 2 + 1.3) / S, ab = (d / 2 + 0.6) / S;
        const corners = [[ax, af], [-ax, af], [ax, -ab], [-ax, -ab]].map(([a, f]) => [px + tx * a + ty * sd * f, py + ty * a - tx * sd * f]);
        if (free && ok(px, py, 30) && corners.every(([cx, cy]) => ok(cx, cy, 20))) {
          out.push({ x: px * S, z: py * S, rot, w, d, floors });
          k += Math.ceil(((w + 2.5 + rnd() * 4) * gap + (gap > 1 ? rnd() * 10 * gap : 0)) / S / 25);
        } else k += 2;
      }
    }
  }
  return out;
}

// Hameau : quelques maisons autour d'une place, à l'écart (orientées vers le centre)
export function hamletSites(cx, cz, n, rnd, style, ok, S) {
  const st = TOWN_STYLES[style];
  const out = [];
  for (let k = 0; k < n * 3 && out.length < n; k++) {
    const a = rnd() * Math.PI * 2, r = 10 + rnd() * 18;
    const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
    if (!ok(x / S, z / S, 40 + Math.hypot(9, 8) / 2 / S)) continue; // maison entière, loin de la route et des talus
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 10)) continue;
    const rot = Math.atan2(cx - x, cz - z);
    out.push({ x, z, rot, w: 6 + rnd() * 3, d: 6 + rnd() * 2, floors: st.floors[0] + Math.floor(rnd() * (st.floors[1] - st.floors[0] + 1)) });
  }
  return out;
}

// ---------- monuments ----------
// Chaque fonction renvoie un groupe posé au sol en (0, 0, 0), façade vers +z. spin : pièces qui tournent (ailes).
const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.8, flatShading: true, ...o });
function mesh(geo, mat, x, y, z, g) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; g.add(m); return m; }
function gableGeo(w, d, rh) { // prisme de toit, faîtage le long de x
  const sh = new THREE.Shape(); sh.moveTo(-d / 2, 0); sh.lineTo(d / 2, 0); sh.lineTo(0, rh); sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: w, bevelEnabled: false }); g.translate(0, 0, -w / 2); g.rotateY(Math.PI / 2); return g;
}
export const LANDMARKS = {
  windmill(keep, spin) {
    const g = new THREE.Group();
    mesh(keep(new THREE.CylinderGeometry(2.6, 3.8, 13, 8)), keep(M(0xfbf4e6)), 0, 6.5, 0, g);
    mesh(keep(new THREE.ConeGeometry(3.3, 4, 8)), keep(M(0xc8553a)), 0, 15, 0, g);
    mesh(keep(new THREE.BoxGeometry(1.6, 2.6, 0.3)), keep(M(0x6b3f2a)), 0, 1.3, 3.5, g);
    const hub = new THREE.Group(); hub.position.set(0, 13.2, 3.3); g.add(hub);
    mesh(keep(new THREE.CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2)), keep(M(0x5a3a22)), 0, 0, 0, hub);
    const sailM = keep(M(0xfff7e0, { side: THREE.DoubleSide })), armM = keep(M(0x6b3f2a));
    for (let k = 0; k < 4; k++) {
      const arm = new THREE.Group(); arm.rotation.z = (k * Math.PI) / 2; hub.add(arm);
      mesh(keep(new THREE.BoxGeometry(0.35, 9.5, 0.25)), armM, 0, 4.9, 0.3, arm);
      mesh(keep(new THREE.BoxGeometry(2.2, 7, 0.1)), sailM, 1.25, 5.6, 0.35, arm);
    }
    spin.push({ o: hub, axis: 'z', v: 0.9 });
    return g;
  },
  church(keep) {
    const g = new THREE.Group();
    const wall = keep(M(0xf6eedc)), roof = keep(M(0x4a5a78));
    mesh(keep(new THREE.BoxGeometry(9, 7, 16)), wall, 0, 3.5, -2, g);
    mesh(keep(gableGeo(16.8, 10, 4.5).rotateY(Math.PI / 2)), roof, 0, 7, -2, g);
    mesh(keep(new THREE.BoxGeometry(5, 16, 5)), wall, 0, 8, 7.5, g);
    mesh(keep(new THREE.ConeGeometry(3.8, 8, 4).rotateY(Math.PI / 4)), roof, 0, 20, 7.5, g);
    mesh(keep(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 20).rotateX(Math.PI / 2)), keep(M(0xffffff)), 0, 13, 10.05, g);
    mesh(keep(new THREE.BoxGeometry(0.12, 1.0, 0.1)), keep(M(0x222222)), 0, 13.3, 10.25, g);
    mesh(keep(new THREE.BoxGeometry(2.2, 3.6, 0.3)), keep(M(0x6b3f2a)), 0, 1.8, 10.05, g);
    mesh(keep(new THREE.ConeGeometry(0.25, 1.2, 6)), keep(M(0xffd24a, { metalness: 0.6, roughness: 0.3 })), 0, 24.4, 7.5, g);
    return g;
  },
  barn(keep) {
    const g = new THREE.Group();
    mesh(keep(new THREE.BoxGeometry(14, 7, 10)), keep(M(0xc83a2e)), 0, 3.5, 0, g);
    mesh(keep(gableGeo(14.6, 11, 4.5)), keep(M(0x5a5f6a)), 0, 7, 0, g);
    const white = keep(M(0xffffff));
    mesh(keep(new THREE.BoxGeometry(5, 5, 0.2)), keep(M(0x8e2a22)), 0, 2.5, 5.05, g);
    for (const r of [0.79, -0.79]) { const m = mesh(keep(new THREE.BoxGeometry(0.3, 6.8, 0.1)), white, 0, 2.5, 5.2, g); m.rotation.z = r; }
    mesh(keep(new THREE.CylinderGeometry(2.6, 2.6, 13, 14)), keep(M(0xd8dbe2)), 10, 6.5, -1, g);
    mesh(keep(new THREE.SphereGeometry(2.6, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2)), keep(M(0x8e98a8)), 10, 13, -1, g);
    for (let k = 0; k < 4; k++) mesh(keep(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 14).rotateZ(Math.PI / 2)), keep(M(0xe8c45a)), -10 + (k % 2) * 2.2, 0.9 + Math.floor(k / 2) * 1.5, 3, g);
    return g;
  },
  watertower(keep) {
    const g = new THREE.Group();
    const wood = keep(M(0x8e5a32));
    for (const [x, z] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) { const m = mesh(keep(new THREE.BoxGeometry(0.4, 10, 0.4)), wood, x * 0.9, 5, z * 0.9, g); m.rotation.set(z * 0.03, 0, -x * 0.03); }
    mesh(keep(new THREE.CylinderGeometry(3.2, 3.2, 4.5, 14)), keep(M(0xa86a3a)), 0, 12.2, 0, g);
    mesh(keep(new THREE.ConeGeometry(3.6, 2.2, 14)), keep(M(0x6a3f22)), 0, 15.5, 0, g);
    for (const y of [10.6, 13.8]) mesh(keep(new THREE.TorusGeometry(3.25, 0.12, 6, 20).rotateX(Math.PI / 2)), keep(M(0x333333)), 0, y, 0, g);
    return g;
  },
  hotel(keep) {
    // grand hôtel de montagne : trois étages de bois sur un socle de pierre, toit enneigé, balcons, enseigne
    const g = new THREE.Group();
    const wood = keep(M(0xb8743f)), stone = keep(M(0xb9b6b0)), snow = keep(M(0xffffff)), dark = keep(M(0x5a3424));
    mesh(keep(new THREE.BoxGeometry(22, 4, 12)), stone, 0, 2, 0, g);
    mesh(keep(new THREE.BoxGeometry(22, 8, 12)), wood, 0, 8, 0, g);
    mesh(keep(gableGeo(26, 15, 5)), dark, 0, 12, 0, g);
    mesh(keep(gableGeo(25, 13, 4.4)), snow, 0, 12.5, 0, g);
    const glass = keep(M(0x2e4f86, { emissive: 0xffc870, emissiveIntensity: 0.25 }));
    for (let fl = 0; fl < 3; fl++) for (let k = -4; k <= 4; k++) mesh(keep(new THREE.BoxGeometry(1.2, 1.5, 0.1)), glass, k * 2.3, 2.2 + fl * 3.3, 6.05, g);
    for (const y of [4.6, 7.9]) { mesh(keep(new THREE.BoxGeometry(21, 0.2, 1.4)), dark, 0, y, 6.7, g); mesh(keep(new THREE.BoxGeometry(21, 0.9, 0.12)), dark, 0, y + 0.5, 7.35, g); }
    mesh(keep(new THREE.BoxGeometry(8, 1.4, 0.3)), keep(M(0xe23b3b)), 0, 10.9, 6.2, g);
    mesh(keep(new THREE.BoxGeometry(1.2, 3, 1.2)), stone, 6, 16, -1, g);
    return g;
  },
  minehead(keep, spin) {
    // chevalement de mine : tour en A en bois, grande roue qui tourne, wagonnets sur des rails
    const g = new THREE.Group();
    const wood = keep(M(0x7a4a2a)), dark = keep(M(0x3b2a20));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const m = mesh(keep(new THREE.BoxGeometry(0.5, 15, 0.5)), wood, sx * 2.2, 7.2, sz * 2.2, g);
      m.rotation.set(-sz * 0.12, 0, sx * 0.12);
    }
    for (const y of [4, 8, 12]) for (const sz of [-1, 1]) mesh(keep(new THREE.BoxGeometry(5.5 - y * 0.25, 0.3, 0.3)), wood, 0, y, sz * (2.2 - y * 0.12), g);
    mesh(keep(new THREE.BoxGeometry(3, 0.4, 3)), wood, 0, 14.6, 0, g);
    const wheel = new THREE.Group(); wheel.position.set(0, 15.8, 0); g.add(wheel);
    mesh(keep(new THREE.TorusGeometry(2.4, 0.22, 8, 24)), dark, 0, 0, 0, wheel);
    for (let k = 0; k < 4; k++) { const sp = mesh(keep(new THREE.BoxGeometry(0.15, 4.8, 0.15)), dark, 0, 0, 0, wheel); sp.rotation.z = (k * Math.PI) / 4; }
    spin.push({ o: wheel, axis: 'z', v: 0.7 });
    // cabane et rails
    mesh(keep(new THREE.BoxGeometry(6, 3.5, 5)), keep(M(0xa86a3a)), 0, 1.75, -6, g);
    mesh(keep(new THREE.BoxGeometry(6.6, 0.3, 5.6)), keep(M(0x6a3f22)), 0, 3.6, -6, g);
    for (const sx of [-0.6, 0.6]) mesh(keep(new THREE.BoxGeometry(0.15, 0.15, 14)), keep(M(0x555555, { metalness: 0.5 })), sx, 0.1, 6, g);
    for (let k = 0; k < 2; k++) {
      mesh(keep(new THREE.BoxGeometry(1.6, 1.0, 2.0)), keep(M(0x6a6f78, { metalness: 0.4 })), 0, 0.9, 4 + k * 3, g);
      mesh(keep(new THREE.DodecahedronGeometry(0.6, 0)), keep(M(0xffd24a, { metalness: 0.6, roughness: 0.3 })), 0, 1.5, 4 + k * 3, g);
    }
    return g;
  },
  mission(keep) {
    // mission en adobe : nef à toit plat, clocher-mur à fronton courbe avec deux cloches, contreforts, croix
    const g = new THREE.Group();
    const adobe = keep(M(0xe8b48a)), white = keep(M(0xf7ecdc)), wood = keep(M(0x5a3424)), bronze = keep(M(0xb8862e, { metalness: 0.6, roughness: 0.35 }));
    mesh(keep(new THREE.BoxGeometry(10, 7, 18)), adobe, 0, 3.5, -3, g);
    mesh(keep(new THREE.BoxGeometry(10.6, 0.6, 18.6)), white, 0, 7.2, -3, g);
    for (const sx of [-1, 1]) for (const z of [-9, -3, 3]) mesh(keep(new THREE.BoxGeometry(1.2, 5, 1.6)), adobe, sx * 5.4, 2.5, z, g);
    // façade-clocher : mur plus haut, fronton arrondi, deux baies avec cloches
    mesh(keep(new THREE.BoxGeometry(12, 11, 1.6)), white, 0, 5.5, 6.4, g);
    mesh(keep(new THREE.CylinderGeometry(4, 4, 1.6, 20, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2)), white, 0, 11, 6.4, g);
    for (const sx of [-1.8, 1.8]) {
      mesh(keep(new THREE.BoxGeometry(1.6, 2.2, 1.7)), wood, sx, 11.6, 6.4, g);
      mesh(keep(new THREE.CylinderGeometry(0.25, 0.6, 1.1, 10)), bronze, sx, 11.4, 6.4, g);
    }
    mesh(keep(new THREE.BoxGeometry(0.3, 2, 0.3)), wood, 0, 16, 6.4, g);
    mesh(keep(new THREE.BoxGeometry(1.2, 0.3, 0.3)), wood, 0, 16.4, 6.4, g);
    mesh(keep(new THREE.BoxGeometry(2.6, 4, 0.3)), wood, 0, 2, 7.25, g);
    mesh(keep(new THREE.CylinderGeometry(1.3, 1.3, 0.3, 16, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2)), wood, 0, 4, 7.25, g);
    return g;
  },
  arch(keep) {
    // arche de roche rouge : deux piliers et un pont de pierre, en strates
    const g = new THREE.Group();
    const rock = [keep(M(0xb4532f)), keep(M(0xc8673a)), keep(M(0x9c4426))];
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) mesh(keep(new THREE.CylinderGeometry(3.6 - k * 0.3, 4 - k * 0.3, 4.5, 7)), rock[k % 3], sx * 11, 2.25 + k * 4.5, 0, g);
    for (let k = -3; k <= 3; k++) {
      const m = mesh(keep(new THREE.BoxGeometry(5, 3.4 - Math.abs(k) * 0.15, 5.5)), rock[(k + 3) % 3], k * 3.2, 19.5 + Math.cos(k * 0.45) * 1.6, 0, g);
      m.rotation.z = -k * 0.06;
    }
    return g;
  },
};

// Butte de relief : un dôme facetté (pour que la campagne ne soit pas plate)
export function moundGeo(keep) {
  const g = keep(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2));
  return g;
}

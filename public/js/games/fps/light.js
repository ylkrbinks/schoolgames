// Arène : lumière de nuit calculée au chargement et rangée dans les sommets du décor.
// Lune et ciel (masqués par les murs) + lanternes avec leurs ombres : rien à recalculer pendant la partie.

// Lancer de rayons rapide contre les blocs de la carte, rangés dans une grille de 2 m.
export function makeTracer(boxes, bounds) {
  const C = 2, x0 = bounds[0] - 6, z0 = bounds[1] - 6, nx = Math.ceil((bounds[2] - bounds[0] + 12) / C), nz = Math.ceil((bounds[3] - bounds[1] + 12) / C);
  const cells = Array.from({ length: nx * nz }, () => []);
  const cl = (v, n) => Math.max(0, Math.min(n - 1, v));
  boxes.forEach((b, i) => {
    if (b[4] <= 0.02) return; // le sol ne masque rien : on ne trace que vers le haut ou à l'horizontale
    for (let a = cl(Math.floor((b[0] - x0) / C), nx); a <= cl(Math.floor((b[3] - x0) / C), nx); a++) for (let c = cl(Math.floor((b[2] - z0) / C), nz); c <= cl(Math.floor((b[5] - z0) / C), nz); c++) cells[c * nx + a].push(i);
  });
  const seen = new Int32Array(boxes.length);
  let stamp = 0;
  // Le rayon touche-t-il ce bloc avant max ? (un rayon parti de l'intérieur l'ignore)
  function hits(b, ox, oy, oz, ix, iy, iz, max) {
    let t1 = (b[0] - ox) * ix, t2 = (b[3] - ox) * ix, a = Math.min(t1, t2), z = Math.max(t1, t2);
    t1 = (b[1] - oy) * iy; t2 = (b[4] - oy) * iy; a = Math.max(a, Math.min(t1, t2)); z = Math.min(z, Math.max(t1, t2));
    t1 = (b[2] - oz) * iz; t2 = (b[5] - oz) * iz; a = Math.max(a, Math.min(t1, t2)); z = Math.min(z, Math.max(t1, t2));
    return a > 0 && a < z && a < max;
  }
  const inv = (d) => 1 / (Math.abs(d) < 1e-6 ? 1e-6 : d);
  function blocked(ox, oy, oz, dx, dy, dz, max) {
    stamp++;
    const ix = inv(dx), iy = inv(dy), iz = inv(dz), sx = dx > 0 ? 1 : -1, sz = dz > 0 ? 1 : -1;
    let cx = Math.floor((ox - x0) / C), cz = Math.floor((oz - z0) / C);
    let tx = ((cx + (sx > 0 ? 1 : 0)) * C + x0 - ox) * ix, tz = ((cz + (sz > 0 ? 1 : 0)) * C + z0 - oz) * iz;
    const ax = Math.abs(C * ix), az = Math.abs(C * iz);
    while (cx >= 0 && cz >= 0 && cx < nx && cz < nz) {
      const list = cells[cz * nx + cx];
      for (let q = 0; q < list.length; q++) {
        const i = list[q];
        if (seen[i] === stamp) continue;
        seen[i] = stamp;
        // shortcut: une pente masque comme une boîte pleine, à affiner si une ombre fausse se voit
        if (!boxes[i][7] && hits(boxes[i], ox, oy, oz, ix, iy, iz, max)) return true;
      }
      const t = Math.min(tx, tz);
      if (t > max) return false;
      if (tx < tz) { cx += sx; tx += ax; } else { cz += sz; tz += az; }
    }
    return false;
  }
  function inside(x, y, z) {
    const a = Math.floor((x - x0) / C), c = Math.floor((z - z0) / C);
    if (a < 0 || c < 0 || a >= nx || c >= nz) return false;
    return cells[c * nx + a].some((i) => { const b = boxes[i]; return x > b[0] && x < b[3] && y > b[1] && y < b[4] && z > b[2] && z < b[5]; });
  }
  return { blocked, inside };
}

// Emplacements muraux : le long de chaque mur assez haut, tous les `step` mètres, là où un joueur peut passer devant.
export function wallSpots(map, tracer, step) {
  const out = [], [bx0, bz0, bx1, bz1] = map.bounds;
  for (const b of map.boxes) {
    if (b[7] || b[4] < 3.1 || b[1] > 0.6 || b[6] === 'trunk' || b[4] - b[1] < 2.6) continue;
    for (const [axis, side] of [['z', -1], ['z', 1], ['x', -1], ['x', 1]]) {
      const along = axis === 'z' ? 0 : 2, face = axis === 'z' ? (side < 0 ? b[2] : b[5]) : side < 0 ? b[0] : b[3];
      const len = b[along + 3] - b[along];
      if (len < 1.2) continue;
      const n = Math.max(1, Math.round(len / step));
      for (let i = 0; i < n; i++) {
        const u = b[along] + ((i + 0.5) * len) / n, x = axis === 'z' ? u : face, z = axis === 'z' ? face : u;
        const nx = axis === 'x' ? side : 0, nz = axis === 'z' ? side : 0, fx = x + nx * 0.6, fz = z + nz * 0.6;
        if (fx < bx0 || fx > bx1 || fz < bz0 || fz > bz1) continue;
        if (tracer.inside(fx, 1.5, fz) || tracer.inside(fx, 2.6, fz) || tracer.inside(x + nx * 0.05, 2.6, z + nz * 0.05)) continue;
        out.push({ x, z, nx, nz, room: Math.min(len / n, step), top: b[4], m: b[6] });
      }
    }
  }
  return out;
}

// Lanternes : sur les murs d'abord, puis posées sur les objets (caisses, colonnes) des zones encore sombres.
export function placeLanterns(map, spots, gap = 8.5) {
  const lamps = [], far = (x, z, d) => lamps.every((l) => Math.hypot(l.x - x, l.z - z) > d);
  const order = spots.map((s) => [Math.abs(Math.sin(s.x * 12.9 + s.z * 78.2) * 4375.5) % 1, s]).sort((a, b) => a[0] - b[0]);
  for (const [, s] of order) if (far(s.x + s.nx * 0.35, s.z + s.nz * 0.35, gap)) { lamps.push({ x: s.x + s.nx * 0.35, y: 2.55, z: s.z + s.nz * 0.35, wall: s }); s.lamp = true; }
  for (const b of map.boxes) {
    const h = b[4] - b[1], w = b[3] - b[0], d = b[5] - b[2], x = (b[0] + b[3]) / 2, z = (b[2] + b[5]) / 2;
    if (b[6] === 'lamp') { lamps.push({ x, y: b[4] - 0.4, z: z + 1.1, street: true }); continue; }
    if (b[7] || h < 0.8 || h > 3 || w > 3 || d > 3 || b[4] > 3.2 || !far(x, z, gap)) continue;
    if (map.boxes.some((o) => o !== b && x > o[0] && x < o[3] && z > o[2] && z < o[5] && o[4] > b[4] && o[1] < b[4] + 0.6)) continue; // un autre bloc est posé dessus
    lamps.push({ x, y: b[4] + 0.2, z, ground: true });
  }
  return lamps;
}

// Ciel vu depuis un point : 10 directions fixes par orientation de face.
const DIRS = Array.from({ length: 10 }, (_, i) => { const u = (i + 0.5) / 10, a = i * 2.399963; return [Math.sqrt(u) * Math.cos(a), Math.sqrt(u) * Math.sin(a), Math.sqrt(1 - u)]; });
const RANGE = 13;
// Lumière reçue par chaque sommet (P : positions, N : normales, à plat). Renvoie un tableau r, v, b.
export function bake(tracer, lamps, P, N, night) {
  const n = P.length / 3, L = new Float32Array(n * 3), known = new Map();
  const near = new Map(), key2 = (x, z) => Math.round(x / 4) * 4096 + Math.round(z / 4);
  const lampsNear = (x, z) => {
    const k = key2(x, z);
    if (!near.has(k)) near.set(k, lamps.filter((l) => Math.hypot(l.x - Math.round(x / 4) * 4, l.z - Math.round(z / 4) * 4) < RANGE + 3));
    return near.get(k);
  };
  for (let i = 0; i < n; i++) {
    const o = i * 3, nx = N[o], ny = N[o + 1], nz = N[o + 2];
    // beaucoup de sommets sont partagés par plusieurs triangles : on ne calcule qu'une fois
    const k = ((Math.round(P[o] * 20) + 16384) * 32768 + Math.round(P[o + 2] * 20) + 16384) * 8192 + (Math.round(P[o + 1] * 20) & 1023) * 8 + (ny > 0.5 ? 0 : ny < -0.5 ? 1 : nx > 0.5 ? 2 : nx < -0.5 ? 3 : nz > 0 ? 4 : 5);
    const j = known.get(k);
    if (j !== undefined) { L[o] = L[j]; L[o + 1] = L[j + 1]; L[o + 2] = L[j + 2]; continue; }
    known.set(k, o);
    const x = P[o] + nx * 0.07, y = Math.max(0.05, P[o + 1] + ny * 0.07), z = P[o + 2] + nz * 0.07;
    // repère de la face
    let tx = 0, ty = 1, tz = 0;
    if (Math.abs(ny) > 0.9) { tx = 1; ty = 0; }
    let bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
    const q = Math.hypot(bx, by, bz) || 1; bx /= q; by /= q; bz /= q;
    tx = by * nz - bz * ny; ty = bz * nx - bx * nz; tz = bx * ny - by * nx;
    let open = 0, sky = 0;
    for (const v of DIRS) {
      const dx = tx * v[0] + bx * v[1] + nx * v[2], dy = ty * v[0] + by * v[1] + ny * v[2], dz = tz * v[0] + bz * v[1] + nz * v[2];
      if (dy < 0.02) { open += 0.5; continue; }
      if (!tracer.blocked(x, y, z, dx, dy, dz, 16)) { sky++; open++; }
    }
    sky /= DIRS.length; open /= DIRS.length;
    let r = night.sky[0] * sky + night.fill[0] * (0.4 + 0.6 * open), g = night.sky[1] * sky + night.fill[1] * (0.4 + 0.6 * open), b = night.sky[2] * sky + night.fill[2] * (0.4 + 0.6 * open);
    for (const l of lampsNear(P[o], P[o + 2])) {
      const ax = l.x - x, ay = l.y - y, az = l.z - z, d2 = ax * ax + ay * ay + az * az;
      if (d2 > RANGE * RANGE) continue;
      const d = Math.sqrt(d2), nl = (ax * nx + ay * ny + az * nz) / d, w = (1 - d2 / (RANGE * RANGE)) ** 2;
      let e = (0.16 * (0.6 + 0.4 * nl) * w) / (d2 * 0.12 + 1); // lueur renvoyée par les murs voisins
      if (nl > 0 && !tracer.blocked(x, y, z, ax / d, ay / d, az / d, d - 0.3)) e += (nl * w) / (d2 + 0.6);
      r += night.lamp[0] * e; g += night.lamp[1] * e; b += night.lamp[2] * e;
    }
    L[o] = r; L[o + 1] = g; L[o + 2] = b;
  }
  return L;
}

// Turbo : course de voitures en 3D, vue de derrière la voiture (1 à 8 joueurs), 3 tours.
// Commandes : flèches ou ZQSD (Z/W = accélérer, S = freiner / reculer, Q/A et D = tourner),
// Espace = dérapage, C = changer de caméra. Sur téléphone : boutons à l'écran.
// Chaque navigateur calcule la physique de sa voiture (en 2D, « unités ») et envoie sa position ;
// le serveur (server/games/course.js) relaie les positions et gère l'arrivée.
import * as THREE from '../../vendor/three.min.js';
import { S, buildCircuit, buildCar, nameTag } from './course/build.js';

// ---------- circuits (doit correspondre à TRACK_COUNT dans server/games/course.js) ----------
const TRACKS = [
  { name: 'Circuit du Lycée', pts: [[0, 0], [900, 0], [1300, 200], [1300, 600], [900, 800], [500, 700], [300, 900], [-200, 900], [-400, 500], [-300, 100]] },
  { name: 'Le Serpent', pts: [[0, 0], [600, -100], [1100, 100], [1500, 0], [1900, 200], [1900, 700], [1500, 900], [1100, 700], [700, 900], [300, 800], [-100, 900], [-300, 500]] },
  { name: "L'Épingle", pts: [[0, 0], [1000, 0], [1400, 300], [1200, 650], [700, 600], [500, 850], [900, 1100], [1400, 1150], [1500, 1500], [900, 1650], [0, 1500], [-300, 900], [-200, 300]] },
];
const SCALE = 1.5;
const STEP = 25; // distance entre deux points du tracé
const W = 90; // demi-largeur de la route (6 m)
const BAND = 70; // bas-côté entre la route et le mur
const CAR_R = 17; // rayon de collision d'une voiture
const COLORS = ['#e5484d', '#3b82f6', '#f2b705', '#a855f7', '#f97316', '#14b8a6', '#ec4899', '#f4f4f5'];

// Physique (unités par seconde ; 15 unités = 1 m)
const ACCEL = 600;
const BRAKE = 1100;
const MAX_SPEED = 600; // ≈ 144 km/h
const GRASS_SPEED = 260;
const REVERSE_SPEED = 180;
const TURN_SPEED = 2.5;
const GRIP = 8;
const DRIFT_GRIP = 1.6;

function buildTrack(pts) {
  pts = pts.map(([x, y]) => [x * SCALE, y * SCALE]);
  const n = pts.length;
  const dense = [];
  // Courbe lissée (Catmull-Rom) passant par les points.
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    for (let k = 0; k < 30; k++) {
      const t = k / 30, t2 = t * t, t3 = t2 * t;
      dense.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  // Points régulièrement espacés.
  const out = [dense[0]];
  let acc = 0;
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    let ax = a[0], ay = a[1];
    let d = Math.hypot(b[0] - ax, b[1] - ay);
    while (acc + d >= STEP) {
      const r = (STEP - acc) / d;
      ax += (b[0] - ax) * r;
      ay += (b[1] - ay) * r;
      out.push([ax, ay]);
      d = Math.hypot(b[0] - ax, b[1] - ay);
      acc = 0;
    }
    acc += d;
  }
  if (Math.hypot(out[out.length - 1][0] - out[0][0], out[out.length - 1][1] - out[0][1]) < STEP * 0.5) out.pop();
  const N = out.length;
  const tangents = out.map((p, i) => {
    const q = out[(i + 1) % N], o = out[(i - 1 + N) % N];
    const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy);
    return [dx / l, dy / l];
  });
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of out) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  return { pts: out, tangents, N, box: { minX, minY, maxX, maxY } };
}

// Point le plus proche du tracé (recherche autour de l'indice précédent si fourni).
function nearest(track, x, y, around = null, win = 16) {
  const { pts, N } = track;
  let best = -1, bestD = Infinity;
  const check = (i) => {
    const d = (pts[i][0] - x) ** 2 + (pts[i][1] - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  };
  if (around === null) for (let i = 0; i < N; i++) check(i);
  else for (let k = -win; k <= win; k++) check((around + k + N) % N);
  // Projection sur le segment voisin pour une distance précise.
  let px = pts[best][0], py = pts[best][1], bestSeg = Infinity;
  for (const j of [(best - 1 + N) % N, best]) {
    const a = pts[j], b = pts[(j + 1) % N];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy)));
    const qx = a[0] + dx * t, qy = a[1] + dy * t;
    const d = (qx - x) ** 2 + (qy - y) ** 2;
    if (d < bestSeg) { bestSeg = d; px = qx; py = qy; }
  }
  return { i: best, dist: Math.sqrt(bestSeg), px, py };
}

const fmtTime = (ms) => {
  const s = Math.max(0, ms) / 1000;
  return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
};
const place = (n) => `${n}${n === 1 ? 'er' : 'e'}`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Angle 2D (cap) -> rotation Y d'un objet 3D dont l'avant pointe vers -z.
const yawOf = (a) => -a - Math.PI / 2;

export default {
  mount(root, api) {
    const TEST = new URLSearchParams(location.search).has('fpstest');
    const canvas = el('canvas', 't-canvas');
    const hud = el('div', 't-hud');
    // haut gauche : position + tour + temps
    const posBox = el('div', 't-pos');
    const posNum = el('b', null, '1');
    const posSup = el('sup', null, 'er');
    const posOf = el('span', null, '/1');
    posBox.append(posNum, posSup, posOf);
    const infoBox = el('div', 't-info');
    const lapTxt = el('div', 'lap', 'Tour 1/3');
    const timeTxt = el('div', 'time', '0:00.0');
    infoBox.append(lapTxt, timeTxt);
    const tl = el('div', 't-tl');
    tl.append(posBox, infoBox);
    // haut droite : classement + mini-carte
    const rank = el('ol', 't-rank');
    const mini = el('canvas', 't-mini');
    const tr = el('div', 't-tr');
    tr.append(mini, rank);
    // bas droite : compteur de vitesse
    const speedo = el('div', 't-speed');
    const spNum = el('b', null, '0');
    speedo.append(spNum, el('span', null, 'km/h'));
    const big = el('div', 't-big');
    const help = el('div', 't-help', 'Flèches ou ZQSD : conduire · Espace : déraper · C : caméra');
    const touch = el('div', 't-touch');
    hud.append(tl, tr, speedo, big, help, touch);
    root.append(canvas, hud);

    // ---------- 3D ----------
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 1500);
    let circuit = null;
    const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
    let camMode = 0; // 0 = derrière, 1 = plus loin, 2 = capot

    const keys = { up: false, down: false, left: false, right: false, drift: false };
    let track = null, laps = 3, grid = [], names = {};
    let startAt = 0;
    const me = { x: 0, y: 0, a: 0, vx: 0, vy: 0, idx: 0, lap: -1, cp1: false, cp2: false, finished: false, place: 0, finishTime: 0, wrongWay: 0, steer: 0, slip: 0, accel: 0 };
    let myCar = null;
    const others = new Map(); // id -> { x, y, a, tx, ty, ta, p, car, tag, px, py, speed }
    const finishedIds = new Map(); // id -> place
    let raf = 0, last = 0, acc = 0, sendTimer = 0, bigTimer = 0, bigText = '';
    let trackIndex = 0, hudTimer = 0;

    // ---------- commandes ----------
    const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'drift' };
    const onKey = (down) => (e) => {
      if (down && e.code === 'KeyC' && !e.repeat) { camMode = (camMode + 1) % 3; return; }
      const k = KEYMAP[e.code];
      if (!k) return;
      keys[k] = down;
      e.preventDefault();
    };
    const kd = onKey(true), ku = onKey(false);
    const blur = () => { for (const k in keys) keys[k] = false; };
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);

    function touchBtn(label, key, cls = '') {
      const b = el('button', cls, label);
      const set = (v) => (e) => { e.preventDefault(); keys[key] = v; b.classList.toggle('on', v); };
      b.addEventListener('pointerdown', set(true));
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, set(false));
      return b;
    }
    const gl = el('div', 'grp'), gr = el('div', 'grp');
    gl.append(touchBtn('◀', 'left'), touchBtn('▶', 'right'));
    gr.append(touchBtn('Frein', 'down', 'small'), touchBtn('▲', 'up', 'gas'));
    touch.append(gl, gr);

    // ---------- taille ----------
    function resize() {
      const w = root.clientWidth, h = root.clientHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const ms = mini.clientWidth || 150;
      mini.width = Math.round(ms * dpr);
      mini.height = Math.round(ms * dpr);
    }
    const ro = new ResizeObserver(resize);
    ro.observe(root);

    // ---------- départ ----------
    function placeOnGrid() {
      const slot = Math.max(0, grid.indexOf(api.me));
      const row = Math.floor(slot / 2);
      const side = slot % 2 === 0 ? 1 : -1;
      const i = (track.N - 3 - row * 3 + track.N) % track.N;
      const [tx, ty] = track.tangents[i];
      me.x = track.pts[i][0] + -ty * side * W * 0.45;
      me.y = track.pts[i][1] + tx * side * W * 0.45;
      me.a = Math.atan2(ty, tx);
      me.vx = me.vy = 0;
      me.idx = i;
      me.lap = -1;
      me.cp1 = me.cp2 = false;
    }

    function showBig(text, ms = 0) {
      bigText = text;
      clearTimeout(bigTimer);
      if (ms) bigTimer = setTimeout(() => { bigText = ''; }, ms);
    }

    // ---------- physique de ma voiture ----------
    function step(dt) {
      const racing = Date.now() >= startAt && !me.finished;
      const fx = Math.cos(me.a), fy = Math.sin(me.a);
      let vf = me.vx * fx + me.vy * fy; // vitesse vers l'avant
      let vl = -me.vx * fy + me.vy * fx; // vitesse de côté
      const vf0 = vf;

      const near = nearest(track, me.x, me.y, me.idx);
      const onRoad = near.dist <= W + 14; // les vibreurs comptent comme la route

      const up = racing && keys.up, down = racing && keys.down;
      if (up) vf += ACCEL * (1 - Math.max(0, vf) / (MAX_SPEED * 1.25)) * dt;
      if (down) vf -= (vf > 0 ? BRAKE : ACCEL * 0.6) * dt;
      if (!up && !down) vf -= vf * Math.min(1, 0.9 * dt);
      if (me.finished) vf -= vf * Math.min(1, 2 * dt);
      const max = onRoad ? MAX_SPEED : GRASS_SPEED;
      if (vf > max) vf -= (vf - max) * Math.min(1, 3 * dt);
      if (vf < -REVERSE_SPEED) vf = -REVERSE_SPEED;

      const steer = racing ? (keys.right ? 1 : 0) - (keys.left ? 1 : 0) : 0;
      me.steer += (steer - me.steer) * Math.min(1, dt * 9); // volant progressif
      const turnFactor = Math.min(1, Math.abs(vf) / 160) * (1 - Math.min(0.35, Math.abs(vf) / MAX_SPEED * 0.35));
      const drifting = racing && keys.drift && Math.abs(vf) > 150;
      me.a += me.steer * TURN_SPEED * (drifting ? 1.25 : 1) * turnFactor * dt * Math.sign(vf);

      const grip = drifting ? DRIFT_GRIP : GRIP;
      vl *= Math.exp(-grip * dt);

      const nfx = Math.cos(me.a), nfy = Math.sin(me.a);
      me.vx = nfx * vf - nfy * vl;
      me.vy = nfy * vf + nfx * vl;
      me.x += me.vx * dt;
      me.y += me.vy * dt;
      me.slip = vl * S;
      me.accel = (vf - vf0) / dt * S;

      // Mur au bord du bas-côté.
      const n2 = nearest(track, me.x, me.y, near.i);
      const limit = W + BAND - CAR_R;
      if (n2.dist > limit) {
        const nx = (me.x - n2.px) / n2.dist, ny = (me.y - n2.py) / n2.dist;
        me.x = n2.px + nx * limit;
        me.y = n2.py + ny * limit;
        const out = me.vx * nx + me.vy * ny;
        if (out > 0) { me.vx -= out * nx * 1.5; me.vy -= out * ny * 1.5; }
        me.vx *= 0.8; me.vy *= 0.8;
      }

      // Collisions avec les autres voitures (on se pousse soi-même).
      for (const o of others.values()) {
        const dx = me.x - o.x, dy = me.y - o.y, d = Math.hypot(dx, dy);
        if (d > 0 && d < CAR_R * 2) {
          const nx = dx / d, ny = dy / d, push = CAR_R * 2 - d;
          me.x += nx * push;
          me.y += ny * push;
          const into = me.vx * nx + me.vy * ny;
          if (into < 0) { me.vx -= into * nx * 1.4; me.vy -= into * ny * 1.4; }
        }
      }

      // Progression : tours et points de passage.
      const prev = me.idx;
      me.idx = nearest(track, me.x, me.y, prev).i;
      const N = track.N;
      if (me.idx > N / 3 && me.idx < N / 2) me.cp1 = true;
      if (me.idx > (2 * N) / 3 && me.cp1) me.cp2 = true;
      if (prev > N * 0.85 && me.idx < N * 0.15) {
        // Ligne franchie en avant.
        if (me.lap === -1 || (me.cp1 && me.cp2)) {
          me.lap += 1;
          me.cp1 = me.cp2 = false;
          if (me.lap >= laps && !me.finished) {
            me.finished = true;
            me.finishTime = Date.now() - startAt;
            api.send({ a: 'finish' });
            showBig('Arrivé !');
          } else if (me.lap > 0) {
            showBig(me.lap === laps - 1 ? 'Dernier tour !' : `Tour ${me.lap + 1}`, 1500);
          }
        }
      } else if (prev < N * 0.15 && me.idx > N * 0.85) {
        // Ligne franchie à l'envers.
        if (me.lap > -1) { me.lap -= 1; me.cp1 = me.cp2 = true; }
      }

      // Mauvais sens ?
      const [tx, ty] = track.tangents[me.idx];
      const along = me.vx * tx + me.vy * ty;
      me.wrongWay = racing && along < -80 ? me.wrongWay + dt : 0;
    }

    function progress() {
      if (me.finished) return laps + 0.5;
      return Math.max(0, me.lap + me.idx / track.N);
    }

    // ---------- monde 3D ----------
    function setupWorld() {
      circuit = buildCircuit(track, W, BAND, nearest, renderer, trackIndex + 1);
      const myColor = COLORS[Math.max(0, grid.indexOf(api.me)) % 8];
      myCar = buildCar(myColor, Math.max(0, grid.indexOf(api.me)) + 1);
      circuit.scene.add(myCar.root);
      placeCamera(true);
      resize();
    }

    function otherCar(id) {
      let o = others.get(id);
      if (o.car || !circuit) return o;
      const color = COLORS[Math.max(0, grid.indexOf(id)) % 8];
      o.car = buildCar(color, Math.max(0, grid.indexOf(id)) + 1);
      o.tag = nameTag(names[id] || '?', color);
      o.tag.position.y = 2.4;
      o.car.root.add(o.tag);
      circuit.scene.add(o.car.root);
      return o;
    }

    function placeCamera(instant, dt = 0) {
      const fx = Math.cos(me.a), fz = Math.sin(me.a);
      const speed = Math.hypot(me.vx, me.vy) * S;
      const x = me.x * S, z = me.y * S;
      let back, up, ahead, lookUp;
      if (camMode === 2) { back = -0.4; up = 1.25; ahead = 10; lookUp = 1.0; }
      else if (camMode === 1) { back = 10 + speed * 0.05; up = 4.2; ahead = 4; lookUp = 1.0; }
      else { back = 6.2 + speed * 0.04; up = 2.5; ahead = 3; lookUp = 1.1; }
      const tx = x - fx * back, tz = z - fz * back;
      const k = instant || camMode === 2 ? 1 : 1 - Math.exp(-dt * 7);
      camPos.x += (tx - camPos.x) * k;
      camPos.z += (tz - camPos.z) * k;
      camPos.y += (up - camPos.y) * k;
      if (instant) camPos.set(tx, up, tz);
      // la caméra ne s'éloigne jamais trop (rattrapage dans les virages)
      const dx = camPos.x - x, dz = camPos.z - z, d = Math.hypot(dx, dz);
      if (camMode !== 2 && d > back * 1.35) { camPos.x = x + (dx / d) * back * 1.35; camPos.z = z + (dz / d) * back * 1.35; }
      camLook.set(x + fx * ahead, lookUp, z + fz * ahead);
      camera.position.copy(camPos);
      camera.lookAt(camLook);
      const fov = 66 + Math.min(14, speed * 0.32);
      if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
      myCar.root.visible = camMode !== 2;
    }

    function drawMini() {
      const c = mini.getContext('2d');
      const w = mini.width, h = mini.height;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, w, h);
      const b = track.box;
      const pad = w * 0.1;
      const s = (w - pad * 2) / Math.max(b.maxX - b.minX, b.maxY - b.minY);
      const ox = pad + ((w - pad * 2) - (b.maxX - b.minX) * s) / 2 - b.minX * s;
      const oy = pad + ((h - pad * 2) - (b.maxY - b.minY) * s) / 2 - b.minY * s;
      c.setTransform(s, 0, 0, s, ox, oy);
      c.beginPath();
      const p = track.pts;
      c.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]);
      c.closePath();
      c.lineJoin = 'round';
      c.strokeStyle = 'rgba(255,255,255,0.9)';
      c.lineWidth = 7 / s * (w / 150);
      c.stroke();
      c.fillStyle = '#111';
      const [sx, sy] = p[0];
      c.beginPath(); c.arc(sx, sy, 4 / s * (w / 150), 0, 7); c.fill();
      for (const [id, o] of others) {
        c.fillStyle = COLORS[Math.max(0, grid.indexOf(id)) % 8];
        c.beginPath(); c.arc(o.x, o.y, 6 / s * (w / 150), 0, 7); c.fill();
      }
      c.fillStyle = COLORS[Math.max(0, grid.indexOf(api.me)) % 8];
      c.strokeStyle = '#fff';
      c.lineWidth = 2.5 / s * (w / 150);
      c.beginPath(); c.arc(me.x, me.y, 8 / s * (w / 150), 0, 7); c.fill(); c.stroke();
    }

    // ---------- affichages HTML ----------
    function updateHud() {
      const now = Date.now();
      const all = [{ id: api.me, p: progress() }, ...[...others].map(([id, o]) => ({ id, p: o.p }))];
      all.sort((a, b) => {
        const fa = finishedIds.get(a.id), fb = finishedIds.get(b.id);
        if (fa && fb) return fa - fb;
        if (fa) return -1;
        if (fb) return 1;
        return b.p - a.p;
      });
      const pos = all.findIndex((x) => x.id === api.me) + 1;
      posNum.textContent = String(pos);
      posSup.textContent = pos === 1 ? 'er' : 'e';
      posOf.textContent = `/${all.length}`;
      const t = me.finished ? me.finishTime : now - startAt;
      lapTxt.textContent = `Tour ${Math.min(laps, Math.max(1, me.lap + 1))}/${laps}`;
      timeTxt.textContent = fmtTime(t);
      spNum.textContent = String(Math.round(Math.hypot(me.vx, me.vy) * S * 3.6));

      rank.replaceChildren();
      all.forEach((x, i) => {
        const li = el('li', x.id === api.me ? 'me' : '');
        const dot = el('i');
        dot.style.background = COLORS[Math.max(0, grid.indexOf(x.id)) % 8];
        li.append(el('span', 'n', String(i + 1)), dot, el('span', 'nm', (names[x.id] || '?') + (finishedIds.has(x.id) ? ' ✓' : '')));
        rank.append(li);
      });

      let text = bigText;
      let sub = '';
      let cls = '';
      if (now < startAt) {
        const s = Math.ceil((startAt - now) / 1000);
        text = s > 3 ? TRACKS[trackIndex].name : String(s);
        if (s > 3) { sub = `${laps} tours`; cls = 'title'; } else cls = 'count';
      } else if (now - startAt < 900 && !me.finished) {
        text = 'Partez !';
        cls = 'go';
      } else if (me.finished) {
        text = 'Arrivé !';
        sub = me.place ? `${place(me.place)} en ${fmtTime(me.finishTime)}` : fmtTime(me.finishTime);
        cls = 'title';
      } else if (me.wrongWay > 0.8) {
        text = 'Mauvais sens !';
        cls = 'warn';
      }
      big.className = 't-big ' + cls;
      big.replaceChildren();
      if (text) {
        big.append(el('b', null, text));
        if (sub) big.append(el('small', null, sub));
      }
      drawMini();
    }

    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (!track || !circuit) return;
      const dt = Math.min(0.1, (ts - (last || ts)) / 1000);
      last = ts;
      acc += dt;
      const STEP_DT = 1 / 120;
      while (acc >= STEP_DT) { step(STEP_DT); acc -= STEP_DT; }

      // ma voiture
      myCar.root.position.set(me.x * S, 0, me.y * S);
      myCar.root.rotation.y = yawOf(me.a);
      const vf = me.vx * Math.cos(me.a) + me.vy * Math.sin(me.a);
      myCar.animate(vf * S, me.steer, me.slip, me.accel, dt);

      // les autres (interpolées)
      const k = Math.min(1, dt * 12);
      for (const [id, o] of others) {
        const ox = o.x, oy = o.y;
        o.x += (o.tx - o.x) * k;
        o.y += (o.ty - o.y) * k;
        let da = o.ta - o.a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        o.a += da * k;
        otherCar(id);
        if (o.car) {
          o.car.root.position.set(o.x * S, 0, o.y * S);
          o.car.root.rotation.y = yawOf(o.a);
          const sp = dt > 0 ? (Math.hypot(o.x - ox, o.y - oy) / dt) * S : 0;
          o.car.animate(sp, Math.max(-1, Math.min(1, -da * 8)), 0, 0, dt);
        }
      }

      placeCamera(false, dt);
      circuit.followSun(me.x * S, me.y * S);
      renderer.render(circuit.scene, camera);
      hudTimer += dt;
      if (hudTimer > 0.1) { hudTimer = 0; updateHud(); }
    }
    raf = requestAnimationFrame(frame);

    sendTimer = setInterval(() => {
      if (track) api.send({ a: 'pos', x: me.x, y: me.y, ang: me.a, p: progress() });
    }, 1000 / 15);

    if (TEST) window.__turbo = { me, keys, others, get camMode() { return camMode; }, setCam(m) { camMode = m; } };

    return {
      onMessage(d) {
        if (d.type === 'init') {
          const first = !track;
          trackIndex = d.track;
          track = buildTrack(TRACKS[d.track].pts);
          laps = d.laps;
          grid = d.grid;
          names = d.names;
          startAt = Date.now() + d.startIn;
          for (const f of d.finished) finishedIds.set(f.id, finishedIds.size + 1);
          if (d.me) {
            // Retour après une déconnexion : on reprend là où on était.
            [me.x, me.y, me.a] = d.me;
            const p = d.me[3];
            me.idx = nearest(track, me.x, me.y).i;
            me.lap = Math.round(p - me.idx / track.N);
            me.cp1 = me.idx > track.N / 3;
            me.cp2 = me.idx > (2 * track.N) / 3;
            me.vx = me.vy = 0;
          } else {
            placeOnGrid();
          }
          if (finishedIds.has(api.me)) { me.finished = true; me.place = finishedIds.get(api.me); }
          if (first) setupWorld();
        } else if (d.type === 'cars') {
          const seen = new Set();
          for (const [id, x, y, a, p] of d.c) {
            if (id === api.me) continue;
            seen.add(id);
            let o = others.get(id);
            if (!o) { o = { x, y, a }; others.set(id, o); }
            if (Math.hypot(o.x - x, o.y - y) > 400) { o.x = x; o.y = y; o.a = a; }
            o.tx = x; o.ty = y; o.ta = a; o.p = p;
          }
          for (const [id, o] of others) {
            if (seen.has(id)) continue;
            if (o.car) { circuit.scene.remove(o.car.root); o.car.dispose(); o.tag.material.map.dispose(); o.tag.material.dispose(); }
            others.delete(id);
          }
        } else if (d.type === 'finish') {
          finishedIds.set(d.id, d.place);
          if (d.id === api.me) {
            me.place = d.place;
            me.finishTime = d.time;
          } else {
            api.toast(`${d.name} a fini ${place(d.place)} !`);
          }
        }
      },
      unmount() {
        cancelAnimationFrame(raf);
        clearInterval(sendTimer);
        clearTimeout(bigTimer);
        ro.disconnect();
        window.removeEventListener('keydown', kd);
        window.removeEventListener('keyup', ku);
        window.removeEventListener('blur', blur);
        for (const o of others.values()) o.car?.dispose();
        myCar?.dispose();
        circuit?.dispose();
        renderer.dispose();
        if (TEST) delete window.__turbo;
      },
    };
  },
};

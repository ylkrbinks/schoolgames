// Bolides : course de voitures vue de dessus.
// Commandes : flèches ou ZQSD (Z/W = accélérer, S = freiner/reculer, Q/A et D = tourner), Espace = dérapage.

// ---------- circuits (doit correspondre à TRACK_COUNT dans server/games/course.js) ----------
const TRACKS = [
  { name: 'Circuit du Lycée', pts: [[0, 0], [900, 0], [1300, 200], [1300, 600], [900, 800], [500, 700], [300, 900], [-200, 900], [-400, 500], [-300, 100]] },
  { name: 'Le Serpent', pts: [[0, 0], [600, -100], [1100, 100], [1500, 0], [1900, 200], [1900, 700], [1500, 900], [1100, 700], [700, 900], [300, 800], [-100, 900], [-300, 500]] },
  { name: "L'Épingle", pts: [[0, 0], [1000, 0], [1400, 300], [1200, 650], [700, 600], [500, 850], [900, 1100], [1400, 1150], [1500, 1500], [900, 1650], [0, 1500], [-300, 900], [-200, 300]] },
];
const SCALE = 1.5;
const STEP = 25; // distance entre deux points du tracé
const W = 90; // demi-largeur de la route
const BAND = 70; // herbe entre la route et le mur
const CAR_R = 17; // rayon de collision d'une voiture
const COLORS = ['#e5484d', '#3b82f6', '#f2b705', '#a855f7', '#f97316', '#14b8a6', '#ec4899', '#f4f4f5'];

// Physique (unités par seconde)
const ACCEL = 620;
const BRAKE = 1000;
const MAX_SPEED = 560;
const GRASS_SPEED = 230;
const REVERSE_SPEED = 180;
const TURN_SPEED = 2.9;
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

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

export default {
  mount(root, api) {
    const canvas = el('canvas');
    const hud = el('div', 'r-hud', 'Chargement…');
    const rank = el('div', 'r-rank');
    const big = el('div', 'r-big');
    const help = el('div', 'r-help', 'Flèches ou ZQSD pour conduire · Espace pour déraper');
    const touch = el('div', 'r-touch');
    root.append(canvas, hud, rank, big, help, touch);
    const ctx = canvas.getContext('2d');

    const keys = { up: false, down: false, left: false, right: false, drift: false };
    let track = null, laps = 3, grid = [], names = {};
    let startAt = 0;
    const me = { x: 0, y: 0, a: 0, vx: 0, vy: 0, idx: 0, lap: -1, cp1: false, cp2: false, finished: false, place: 0, finishTime: 0, wrongWay: 0 };
    const others = new Map(); // id -> { x, y, a, tx, ty, ta, p }
    const finishedIds = new Map(); // id -> place
    let raf = 0, last = 0, acc = 0, sendTimer = 0, bigTimer = 0, bigText = '';

    // ---------- commandes ----------
    const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'drift' };
    const onKey = (down) => (e) => {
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

    function touchBtn(label, key) {
      const b = el('button', null, label);
      const set = (v) => (e) => { e.preventDefault(); keys[key] = v; b.classList.toggle('on', v); };
      b.addEventListener('pointerdown', set(true));
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, set(false));
      return b;
    }
    const gl = el('div', 'grp'), gr = el('div', 'grp');
    gl.append(touchBtn('◀', 'left'), touchBtn('▶', 'right'));
    gr.append(touchBtn('▼', 'down'), touchBtn('▲', 'up'));
    touch.append(gl, gr);

    // ---------- taille du canvas ----------
    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(root.clientWidth * dpr);
      canvas.height = Math.round(root.clientHeight * dpr);
    }
    const ro = new ResizeObserver(resize);
    ro.observe(root);
    resize();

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

      const near = nearest(track, me.x, me.y, me.idx);
      const onRoad = near.dist <= W;

      const up = racing && keys.up, down = racing && keys.down;
      if (up) vf += ACCEL * dt;
      if (down) vf -= (vf > 0 ? BRAKE : ACCEL * 0.6) * dt;
      if (!up && !down) vf -= vf * Math.min(1, 1.1 * dt);
      if (me.finished) vf -= vf * Math.min(1, 2 * dt);
      const max = onRoad ? MAX_SPEED : GRASS_SPEED;
      if (vf > max) vf -= (vf - max) * Math.min(1, 4 * dt);
      if (vf < -REVERSE_SPEED) vf = -REVERSE_SPEED;

      const steer = racing ? (keys.right ? 1 : 0) - (keys.left ? 1 : 0) : 0;
      const turnFactor = Math.min(1, Math.abs(vf) / 180);
      me.a += steer * TURN_SPEED * turnFactor * dt * Math.sign(vf);

      const grip = racing && keys.drift ? DRIFT_GRIP : GRIP;
      vl *= Math.exp(-grip * dt);

      const nfx = Math.cos(me.a), nfy = Math.sin(me.a);
      me.vx = nfx * vf - nfy * vl;
      me.vy = nfy * vf + nfx * vl;
      me.x += me.vx * dt;
      me.y += me.vy * dt;

      // Mur au bord de l'herbe.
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

    // ---------- dessin ----------
    function tracePath(c) {
      c.beginPath();
      const p = track.pts;
      c.moveTo(p[0][0], p[0][1]);
      for (let i = 1; i < p.length; i++) c.lineTo(p[i][0], p[i][1]);
      c.closePath();
    }

    function drawCar(c, x, y, a, color, name, isMe) {
      c.save();
      c.translate(x, y);
      c.rotate(a);
      c.fillStyle = 'rgba(0,0,0,0.25)';
      c.fillRect(-19, -10, 42, 24);
      c.fillStyle = color;
      c.strokeStyle = isMe ? '#fff' : 'rgba(0,0,0,0.5)';
      c.lineWidth = isMe ? 3 : 1.5;
      c.beginPath();
      c.roundRect(-21, -12, 42, 24, 6);
      c.fill();
      c.stroke();
      c.fillStyle = 'rgba(20,30,50,0.75)';
      c.fillRect(2, -9, 9, 18); // pare-brise
      c.fillStyle = '#111';
      for (const [wx, wy] of [[-14, -14], [8, -14], [-14, 11], [8, 11]]) c.fillRect(wx, wy, 8, 3);
      c.restore();
      c.font = 'bold 13px system-ui, sans-serif';
      c.textAlign = 'center';
      c.lineWidth = 3;
      c.strokeStyle = 'rgba(0,0,0,0.6)';
      c.strokeText(name, x, y - 26);
      c.fillStyle = isMe ? '#ffe066' : '#fff';
      c.fillText(name, x, y - 26);
    }

    function draw() {
      const dpr = canvas.width / Math.max(1, root.clientWidth);
      const w = canvas.width, h = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#2f6b2b';
      ctx.fillRect(0, 0, w, h);

      const zoom = Math.max(0.45, Math.min(1.1, Math.min(root.clientWidth, root.clientHeight) / 950)) * dpr;
      const camX = me.x + me.vx * 0.25, camY = me.y + me.vy * 0.25;
      ctx.setTransform(zoom, 0, 0, zoom, w / 2 - camX * zoom, h / 2 - camY * zoom);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';

      tracePath(ctx);
      ctx.strokeStyle = '#c9ccd6'; ctx.lineWidth = 2 * (W + BAND) + 14; ctx.stroke(); // mur
      ctx.strokeStyle = '#4fa24a'; ctx.lineWidth = 2 * (W + BAND); ctx.stroke(); // herbe
      ctx.strokeStyle = '#f4f4f5'; ctx.lineWidth = 2 * W + 10; ctx.stroke(); // bordure
      ctx.strokeStyle = '#5b5f6b'; ctx.lineWidth = 2 * W; ctx.stroke(); // route
      ctx.setLineDash([30, 30]);
      ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 4; ctx.stroke();
      ctx.setLineDash([]);

      // Ligne de départ / arrivée (damier).
      const [sx, sy] = track.pts[0], [tx, ty] = track.tangents[0];
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(Math.atan2(ty, tx));
      const sq = 15;
      for (let r = 0; r < 2; r++) {
        for (let k = -W; k < W; k += sq) {
          ctx.fillStyle = ((k + W) / sq + r) % 2 === 0 ? '#fff' : '#111';
          ctx.fillRect(r * sq - sq, k, sq, sq);
        }
      }
      ctx.restore();

      // Voitures.
      for (const [id, o] of others) drawCar(ctx, o.x, o.y, o.a, COLORS[grid.indexOf(id) % 8] || '#999', names[id] || '?', false);
      drawCar(ctx, me.x, me.y, me.a, COLORS[grid.indexOf(api.me) % 8] || '#fff', names[api.me] || 'Moi', true);

      // Mini-carte.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const mm = 130, pad = 10;
      const b = track.box;
      const s = mm / Math.max(b.maxX - b.minX, b.maxY - b.minY);
      const ox = pad + 6, oy = 66; // en haut à gauche, sous le compteur
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.roundRect(pad, oy - 6, mm + 12, mm + 12, 10);
      ctx.fill();
      ctx.save();
      ctx.translate(ox - b.minX * s, oy - b.minY * s);
      ctx.scale(s, s);
      tracePath(ctx);
      ctx.strokeStyle = 'rgba(255,255,255,0.8)';
      ctx.lineWidth = 3 / s;
      ctx.stroke();
      for (const [id, o] of others) {
        ctx.fillStyle = COLORS[grid.indexOf(id) % 8] || '#999';
        ctx.beginPath(); ctx.arc(o.x, o.y, 5 / s, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = '#ffe066';
      ctx.beginPath(); ctx.arc(me.x, me.y, 6 / s, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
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
      const t = me.finished ? me.finishTime : now - startAt;
      const lapShown = Math.min(laps, Math.max(1, me.lap + 1));
      hud.textContent = `Tour ${lapShown}/${laps} · ${pos}${pos === 1 ? 'er' : 'e'}/${all.length} · ${fmtTime(t)}`;

      rank.replaceChildren();
      const ol = el('ol');
      for (const x of all) {
        const li = el('li', x.id === api.me ? 'me' : '', (names[x.id] || '?') + (finishedIds.has(x.id) ? ' ✓' : ''));
        ol.append(li);
      }
      rank.append(ol);

      let text = bigText;
      let sub = '';
      if (now < startAt) {
        const s = Math.ceil((startAt - now) / 1000);
        text = s > 3 ? TRACKS[trackIndex].name : String(s);
        if (s > 3) sub = `${laps} tours`;
      } else if (now - startAt < 900 && !me.finished) {
        text = 'GO !';
      } else if (me.finished) {
        text = 'Arrivé !';
        sub = me.place ? `${me.place}${me.place === 1 ? 'er' : 'e'} en ${fmtTime(me.finishTime)}` : fmtTime(me.finishTime);
      } else if (me.wrongWay > 0.8) {
        text = 'Mauvais sens !';
      }
      big.replaceChildren(document.createTextNode(text));
      if (sub) big.append(el('small', null, sub));
      big.style.fontSize = text.length > 6 ? '3rem' : '';
    }

    let trackIndex = 0;
    let hudTimer = 0;

    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (!track) return;
      const dt = Math.min(0.1, (ts - (last || ts)) / 1000);
      last = ts;
      acc += dt;
      const STEP_DT = 1 / 120;
      while (acc >= STEP_DT) { step(STEP_DT); acc -= STEP_DT; }

      const k = Math.min(1, dt * 12);
      for (const o of others.values()) {
        o.x += (o.tx - o.x) * k;
        o.y += (o.ty - o.y) * k;
        let da = o.ta - o.a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        o.a += da * k;
      }

      draw();
      hudTimer += dt;
      if (hudTimer > 0.1) { hudTimer = 0; updateHud(); }
    }
    raf = requestAnimationFrame(frame);

    sendTimer = setInterval(() => {
      if (track) api.send({ a: 'pos', x: me.x, y: me.y, ang: me.a, p: progress() });
    }, 1000 / 15);

    return {
      onMessage(d) {
        if (d.type === 'init') {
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
          for (const id of others.keys()) if (!seen.has(id)) others.delete(id);
        } else if (d.type === 'finish') {
          finishedIds.set(d.id, d.place);
          if (d.id === api.me) {
            me.place = d.place;
            me.finishTime = d.time;
          } else {
            api.toast(`${d.name} a fini ${d.place}${d.place === 1 ? 'er' : 'e'} !`);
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
      },
    };
  },
};

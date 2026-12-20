// Turbo : effets du dérapage — fumée, traces de pneus (réservoirs fixes, aucune allocation en jeu)
// et son de crissement (WebAudio : bruit filtré dont la hauteur suit la glisse).
import * as THREE from '../../../vendor/three.min.js';

const SMOKE_N = 96; // particules de fumée (un seul appel de dessin)
const MARK_N = 700; // segments de traces (un seul appel de dessin)

// ---------- fumée : points dont la taille et la transparence évoluent ----------
function makeSmoke() {
  const pos = new Float32Array(SMOKE_N * 3);
  const life = new Float32Array(SMOKE_N); // 0 = morte, sinon âge relatif 0..1
  const size = new Float32Array(SMOKE_N);
  const vel = new Float32Array(SMOKE_N * 3);
  const age = new Float32Array(SMOKE_N), dur = new Float32Array(SMOKE_N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('life', new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { scale: { value: 260 }, tint: { value: new THREE.Color(0xe9e6df) } },
    vertexShader: `
      attribute float life; attribute float size; varying float vLife; uniform float scale;
      void main() {
        vLife = life;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = life > 0.0 ? min(160.0, size * (0.5 + life * 1.4) * scale / max(1.0, -mv.z)) : 0.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vLife; uniform vec3 tint;
      void main() {
        if (vLife <= 0.0) discard;
        vec2 p = gl_PointCoord - 0.5;
        float d = length(p) * 2.0;
        float a = smoothstep(1.0, 0.25, d) * (1.0 - vLife) * (1.0 - vLife) * 0.32;
        if (a < 0.01) discard;
        gl_FragColor = vec4(tint * (0.92 + 0.08 * (1.0 - d)), a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 2;
  let next = 0;
  return {
    object: points,
    emit(x, y, z, vx, vz, s) {
      const i = next; next = (next + 1) % SMOKE_N;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel[i * 3] = vx + (Math.random() - 0.5) * 1.2; vel[i * 3 + 1] = 0.6 + Math.random() * 0.6; vel[i * 3 + 2] = vz + (Math.random() - 0.5) * 1.2;
      age[i] = 0; dur[i] = 0.7 + Math.random() * 0.6; life[i] = 0.001; size[i] = s * (0.8 + Math.random() * 0.5);
    },
    update(dt) {
      for (let i = 0; i < SMOKE_N; i++) {
        if (life[i] <= 0) continue;
        age[i] += dt;
        const k = age[i] / dur[i];
        if (k >= 1) { life[i] = 0; continue; }
        life[i] = Math.max(0.001, k);
        const drag = Math.exp(-2.5 * dt);
        vel[i * 3] *= drag; vel[i * 3 + 2] *= drag; vel[i * 3 + 1] *= Math.exp(-1 * dt);
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.life.needsUpdate = true;
      geo.attributes.size.needsUpdate = true;
    },
    setScale(h) { mat.uniforms.scale.value = h * 0.36; }, // h : hauteur de l'image en pixels
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

// ---------- étincelles de dérapage : gerbe de points brillants qui retombent (un seul appel de dessin) ----------
const SPARK_N = 900;
export const SPARK_RGB = [null, [1, 0.95, 0.75], [0.29, 0.87, 0.5], [1, 0.82, 0.2], [1, 0.23, 0.18]]; // dérapage, puis vert, jaune, rouge
function makeSparks() {
  const pos = new Float32Array(SPARK_N * 3), vel = new Float32Array(SPARK_N * 3), col = new Float32Array(SPARK_N * 3);
  const life = new Float32Array(SPARK_N), age = new Float32Array(SPARK_N), dur = new Float32Array(SPARK_N);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('life', new THREE.BufferAttribute(life, 1).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, // couleur pleine (en additif, elles se délavaient sur le ciel et l'herbe)
    uniforms: { scale: { value: 260 } },
    vertexShader: `
      attribute float life; attribute vec3 color; varying float vLife; varying vec3 vCol; uniform float scale;
      void main() {
        vLife = life; vCol = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = life > 0.0 ? min(56.0, 0.6 * (1.0 - life * 0.5) * scale / max(1.0, -mv.z)) : 0.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vLife; varying vec3 vCol;
      void main() {
        if (vLife <= 0.0) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float a = smoothstep(1.0, 0.55, d) * (1.0 - vLife * vLife);
        gl_FragColor = vec4(mix(vCol, vec3(1.0), smoothstep(0.35, 0.0, d) * 0.6), a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  let next = 0;
  return {
    object: points,
    // une étincelle en (x, y, z), lancée à (vx, vy, vz) m/s, couleur du palier lvl
    emit(x, y, z, vx, vy, vz, lvl) {
      const i = next; next = (next + 1) % SPARK_N;
      const c = SPARK_RGB[lvl] || SPARK_RGB[1];
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
      vel[i * 3] = vx; vel[i * 3 + 1] = vy; vel[i * 3 + 2] = vz;
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      age[i] = 0; dur[i] = 0.22 + Math.random() * 0.3; life[i] = 0.001;
    },
    update(dt) {
      for (let i = 0; i < SPARK_N; i++) {
        if (life[i] <= 0) continue;
        age[i] += dt;
        const k = age[i] / dur[i];
        if (k >= 1) { life[i] = 0; continue; }
        life[i] = Math.max(0.001, k);
        vel[i * 3 + 1] -= 16 * dt; // elles retombent
        pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      geo.attributes.life.needsUpdate = true;
    },
    setScale(h) { mat.uniforms.scale.value = h * 0.36; },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

// ---------- traces de pneus : anneau de segments (le plus ancien est réutilisé) ----------
function makeMarks() {
  const pos = new Float32Array(MARK_N * 4 * 3);
  const col = new Float32Array(MARK_N * 4 * 4);
  const idx = new Uint32Array(MARK_N * 6);
  for (let i = 0; i < MARK_N; i++) {
    const v = i * 4;
    idx.set([v, v + 1, v + 2, v + 2, v + 1, v + 3], i * 6);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  const mat = new THREE.MeshBasicMaterial({ color: 0x15161a, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  let next = 0;
  const last = new Map(); // roue -> dernier point [x, y, z, alpha]
  return {
    object: mesh,
    // Prolonge la trace de la roue « id » jusqu'à (x, y, z), largeur w, opacité a (0 = lever la trace)
    add(id, x, y, z, w, a) {
      const p = last.get(id);
      if (!a) { last.delete(id); return; }
      if (!p) { last.set(id, [x, y, z, a]); return; }
      const dx = x - p[0], dz = z - p[2], d = Math.hypot(dx, dz);
      if (d < 0.25) return;
      if (d > 3) { last.set(id, [x, y, z, a]); return; } // téléportation : on ne relie pas
      const nx = (-dz / d) * w * 0.5, nz = (dx / d) * w * 0.5;
      const i = next; next = (next + 1) % MARK_N;
      pos.set([p[0] + nx, p[1], p[2] + nz, p[0] - nx, p[1], p[2] - nz, x + nx, y, z + nz, x - nx, y, z - nz], i * 12);
      col.set([1, 1, 1, p[3], 1, 1, 1, p[3], 1, 1, 1, a, 1, 1, 1, a], i * 16);
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
      last.set(id, [x, y, z, a]);
    },
    clear() {
      pos.fill(0); col.fill(0); last.clear();
      geo.attributes.position.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
    dispose() { geo.dispose(); mat.dispose(); },
  };
}

// ---------- son : crissement (bruit filtré) + petit « whoosh » des mini-turbos ----------
function makeSound() {
  let ctx = null, src = null, band = null, gain = null, master = null, vol = 1, onReady = null, noiseBuf = null;
  // bruit filtré joué une fois (grésillement, explosion, fuite d'air)
  const noise = (t, len, type, freq, q, peak, attack = 0.005) => {
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseBuf; n.playbackRate.value = 1 + Math.random() * 0.2;
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    n.connect(f).connect(g).connect(master);
    n.start(t, Math.random() * 0.5); n.stop(t + len + 0.05);
    return f;
  };
  const ok = () => ctx && ctx.state === 'running' && noiseBuf;
  const start = () => {
    // déjà créé : on le relance (sur téléphone, seul un geste « relâché » autorise le son)
    if (ctx) { if (ctx.state === 'suspended') ctx.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ctx = new AC();
      const len = ctx.sampleRate * 1.5;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      let b = 0;
      for (let i = 0; i < len; i++) { b = 0.6 * b + 0.4 * (Math.random() * 2 - 1); ch[i] = b; }
      src = ctx.createBufferSource();
      src.buffer = buf; src.loop = true;
      band = ctx.createBiquadFilter(); band.type = 'bandpass'; band.frequency.value = 900; band.Q.value = 6;
      gain = ctx.createGain(); gain.gain.value = 0;
      master = ctx.createGain(); master.gain.value = 0.5 * vol;
      src.connect(band).connect(gain).connect(master).connect(ctx.destination);
      src.start();
      noiseBuf = buf;
      onReady?.(ctx);
    } catch { ctx = null; }
  };
  return {
    start,
    // glisse 0..1 (angle de dérive), vitesse m/s
    skid(slide, speed) {
      if (!ctx || ctx.state !== 'running') { if (ctx?.state === 'suspended') ctx.resume().catch(() => {}); return; }
      const t = ctx.currentTime;
      const v = slide > 0.05 && speed > 4 ? Math.min(1, slide * 1.4) * Math.min(1, speed / 14) : 0;
      gain.gain.setTargetAtTime(v * 0.32, t, 0.05);
      band.frequency.setTargetAtTime(650 + slide * 900 + speed * 12, t, 0.05);
      src.playbackRate.setTargetAtTime(0.85 + slide * 0.5, t, 0.08);
    },
    whoosh(level) {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(180 + level * 60, t);
      o.frequency.exponentialRampToValueAtTime(700 + level * 200, t + 0.35);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.12, t + 0.04);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.5);
    },
    chime(level) {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle';
      o.frequency.value = [0, 660, 880, 1175][level] || 660;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.08, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.3);
    },
    // arrivée : petite fanfare montante (do-mi-sol-do, puis accord tenu)
    fanfare() {
      if (!ctx || ctx.state !== 'running') return;
      const t0 = ctx.currentTime;
      const notes = [[523, 0, 0.14], [659, 0.14, 0.14], [784, 0.28, 0.14], [1047, 0.42, 0.7], [784, 0.42, 0.7], [659, 0.42, 0.7]];
      for (const [f, at, len] of notes) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle';
        o.frequency.value = f;
        const t = t0 + at;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.09, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(g).connect(master);
        o.start(t); o.stop(t + len + 0.05);
      }
    },
    // éclair reçu : grésillement électrique (salves de bruit aigu + bourdonnement)
    zap() {
      if (!ok()) return;
      const t0 = ctx.currentTime;
      for (let i = 0; i < 7; i++) noise(t0 + i * 0.09 + Math.random() * 0.04, 0.08, 'bandpass', 2500 + Math.random() * 3000, 1.5, 0.35);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = 95;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.07, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.8);
      o.connect(g).connect(master); o.start(t0); o.stop(t0 + 0.85);
    },
    // explosion : grondement grave + souffle
    boom() {
      if (!ok()) return;
      const t0 = ctx.currentTime;
      noise(t0, 1.2, 'lowpass', 700, 0.7, 0.9, 0.01);
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(120, t0); o.frequency.exponentialRampToValueAtTime(32, t0 + 0.7);
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.5, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.9);
      o.connect(g).connect(master); o.start(t0); o.stop(t0 + 1);
    },
    // tic-tac de la bombe
    tick(hi) {
      if (!ok()) return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'square'; o.frequency.value = hi ? 1500 : 1100;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.06);
    },
    // confettis / huile : petit « pouf »
    puff() { if (ok()) noise(ctx.currentTime, 0.25, 'bandpass', 900, 0.8, 0.3); },
    // bouclier qui casse : verre
    shatter() {
      if (!ok()) return;
      const t0 = ctx.currentTime;
      for (let i = 0; i < 5; i++) noise(t0 + i * 0.03, 0.12, 'bandpass', 4000 + i * 700, 6, 0.25);
    },
    // caisse en bois qui éclate : coup sourd + craquements secs
    crack() {
      if (!ok()) return;
      const t0 = ctx.currentTime;
      this.thud(0.9);
      noise(t0, 0.18, 'lowpass', 600, 1, 0.5, 0.002);
      for (let i = 0; i < 4; i++) noise(t0 + 0.015 + i * 0.035 + Math.random() * 0.02, 0.06, 'bandpass', 1400 + Math.random() * 1600, 3, 0.4, 0.001);
    },
    // atterrissage après un saut : bruit sourd (force 0..1)
    thud(force) {
      if (!ctx || ctx.state !== 'running') return;
      const t = ctx.currentTime;
      const o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(110, t);
      o.frequency.exponentialRampToValueAtTime(45, t + 0.18);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05 + force * 0.2, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(master);
      o.start(t); o.stop(t + 0.3);
    },
    mute() { if (gain && ctx) gain.gain.setTargetAtTime(0, ctx.currentTime, 0.03); },
    // volume des effets (0..1) ; la musique (course/music.js) utilise le même contexte audio
    setVolume(v) { vol = v; if (master) master.gain.setTargetAtTime(0.5 * vol, ctx.currentTime, 0.05); },
    get ctx() { return ctx; },
    set onReady(f) { onReady = f; if (ctx) f(ctx); },
    dispose() { try { src?.stop(); ctx?.close(); } catch { /* déjà fermé */ } ctx = null; },
  };
}

export function createDriftFx(scene) {
  const smoke = makeSmoke();
  const marks = makeMarks();
  const sparks = makeSparks();
  scene.add(smoke.object, marks.object, sparks.object);
  const sound = makeSound();
  let puff = 0;
  const mine = {}; // reste d’émission des étincelles de mon kart
  return {
    smoke, marks, sound, sparks,
    // gerbe d'étincelles sous les roues arrière d'un kart (m, cap a) qui dérape au palier lvl (1 : dérapage,
    // 2 vert, 3 jaune, 4 rouge) ; st garde le reste d'émission d'une image à l'autre pour ce kart
    spray(x, y, z, a, vx, vz, lvl, dt, st) {
      if (!lvl) { st.acc = 0; return; }
      const fx = Math.cos(a), fz = Math.sin(a), lx = -fz, lz = fx;
      st.acc = (st.acc || 0) + dt * [0, 30, 160, 230, 320][lvl];
      while (st.acc >= 1) {
        st.acc -= 1;
        const side = Math.random() < 0.5 ? -1 : 1, out = 1.5 + Math.random() * 4.5, back = 2 + Math.random() * 5;
        sparks.emit(x - fx * 0.95 + lx * side * 0.75, y + 0.12, z - fz * 0.95 + lz * side * 0.75,
          vx * 0.7 - fx * back + lx * side * out, 2 + Math.random() * 4.5, vz * 0.7 - fz * back + lz * side * out, lvl);
      }
    },
    // Appelé à chaque image avec l'état du kart (repère du monde, mètres)
    // car : { x, z, a (cap), vx, vz, slide 0..1, drifting, ground y }
    update(car, dt) {
      const fx = Math.cos(car.a), fz = Math.sin(car.a);
      const lx = -fz, lz = fx; // côté
      const on = !car.air && car.slide > 0.12 && car.speed > 5; // pas de traces en l'air
      for (const side of [-1, 1]) {
        const wx = car.x - fx * 0.76 + lx * side * 0.7, wz = car.z - fz * 0.76 + lz * side * 0.7;
        marks.add(side, wx, car.y + 0.035, wz, 0.26, on ? Math.min(0.42, 0.12 + car.slide * 0.45) : 0);
      }
      if (on) {
        puff += dt * (10 + car.slide * 22);
        while (puff >= 1) {
          puff -= 1;
          const side = Math.random() < 0.5 ? -1 : 1;
          smoke.emit(car.x - fx * 0.9 + lx * side * 0.7, car.y + 0.25, car.z - fz * 0.9 + lz * side * 0.7, car.vx * 0.25, car.vz * 0.25, 0.6 + car.slide * 0.6);
        }
      } else puff = 0;
      if (!car.air) this.spray(car.x, car.y, car.z, car.a, car.vx, car.vz, car.lvl || 0, dt, mine);
      smoke.update(dt);
      sparks.update(dt);
      sound.skid(car.slide, car.speed);
    },
    dispose() {
      scene.remove(smoke.object, marks.object, sparks.object);
      smoke.dispose(); marks.dispose(); sparks.dispose(); sound.dispose();
    },
  };
}

// Arène : FPS en duel, en manches (le premier à 10 manches gagne).
// ZQSD/WASD : se déplacer · souris : viser · clic gauche : tirer · clic droit : viser / lunette
// Espace : sauter · Maj ou C : s'accroupir (en courant = glissade)
// 1 / 2 / 3 ou molette : arme principale / pistolet / couteau · R : recharger · B : classe · Tab : scores · Échap : menu
import * as THREE from '../../vendor/three.min.js';
import { RoomEnvironment } from '../../vendor/three-addons.js';
import { MAPS, PLAYER, WEAPONS, CLASSES, RULES, SWITCH_MS, loadout, rayMap, rayPlayer } from './fps/shared.js';
import { buildWorld, glowTexture } from './fps/world.js';
import { createAvatar, TEAM_COLORS } from './fps/avatar.js';
import { BUILDERS, VIEWMODEL as VIEW, buildArms, weaponPreviews } from './fps/guns.js';

// Physique du joueur (mètres, secondes)
const MOVE = {
  speed: 8.2, // vitesse max au sol
  crouchSpeed: 3.6, // accroupi
  adsSpeed: 5.6, // en visant
  accel: 12,
  airSteer: 1.8, // contrôle en l'air (jamais plus vite qu'au décollage : pas de bunny hop)
  friction: 7,
  stopSpeed: 2.2,
  jump: 7.6,
  gravity: 21,
  step: 0.55, // hauteur de marche franchie automatiquement
  slideMin: 5.5, // vitesse mini pour glisser
  slideBoost: 2.6,
  slideFriction: 1.1,
  slideTime: 0.75,
  maxHoriz: 15, // plafond de vitesse (le serveur tolère 30 m/s)
};
const SUBSTEP = 1 / 120;
const SEND_MS = 33;
const INTERP_MS = 100;
const BASE_SENS = 0.0022;
const EPS = 1e-4;

const KEYS = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b',
  KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
  Space: 'jump', KeyR: 'reload', Tab: 'score',
  ShiftLeft: 'crouch', ShiftRight: 'crouch', KeyC: 'crouch',
  Digit1: 'w1', Digit2: 'w2', Digit3: 'w3', Numpad1: 'w1', Numpad2: 'w2', Numpad3: 'w3',
  KeyB: 'class',
};
const CROSS_COLORS = { blanc: '#ffffff', vert: '#3dff8a', cyan: '#36e6ff', jaune: '#ffe23d', rose: '#ff5cc8', rouge: '#ff3b4a' };
const DEFAULTS = { sens: 1, adsSens: 0.7, fov: 80, quality: 'haute', cross: 'blanc', fullscreen: true, showFps: false, bob: true };

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
const fmtClock = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const clamp01 = (v) => Math.max(0, Math.min(1, v));

function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('fps-settings') || '{}') }; } catch { return { ...DEFAULTS }; }
}

export default {
  mount(root, api) {
    const settings = loadSettings();
    const saveSettings = () => localStorage.setItem('fps-settings', JSON.stringify(settings));
    document.documentElement.classList.add('fps-on'); // pas de défilement de la page

    // ---------- interface ----------
    const canvas = el('canvas', 'f-canvas');
    const hud = el('div', 'f-hud');
    const cross = el('div', 'f-cross');
    for (let i = 0; i < 4; i++) cross.append(el('i'));
    const hitm = el('div', 'f-hit');
    for (let i = 0; i < 4; i++) hitm.append(el('i'));
    const scope = el('div', 'f-scope hidden');
    scope.append(el('div', 'lens'));
    const vignette = el('div', 'f-vignette');
    const dmgRing = el('div', 'f-dmg');
    const top = el('div', 'f-top');
    const clockBox = el('div', 'f-clock');
    const roundLbl = el('small', null, 'Manche 1');
    const clock = el('b', null, '2:00');
    clockBox.append(roundLbl, clock);
    const scoreL = el('div', 'f-score a');
    const scoreR = el('div', 'f-score b');
    top.append(scoreL, clockBox, scoreR);
    const feed = el('div', 'f-feed');
    const center = el('div', 'f-center');
    const health = el('div', 'f-health');
    const hpNum = el('b', null, '100');
    const hpBar = el('div', 'bar');
    const hpFill = el('div');
    hpBar.append(hpFill);
    health.append(el('span', 'ico', '+'), hpNum, hpBar);
    const ammo = el('div', 'f-ammo');
    const wname = el('div', 'wname');
    const ammoNum = el('b', null, '30');
    const ammoMax = el('span', null, '/ 30');
    const ammoHint = el('div', 'hint');
    const slots = el('div', 'slots');
    ammo.append(wname, ammoNum, ammoMax, ammoHint, slots);
    const fpsBox = el('div', 'f-fps hidden');
    const board = el('div', 'f-board hidden');
    hud.append(scope, vignette, dmgRing, cross, hitm, top, feed, center, health, ammo, fpsBox, board);

    const menu = el('div', 'f-menu');
    const menuBox = el('div', 'box');
    menu.append(menuBox);
    root.append(canvas, hud, menu);
    let menuTab = 'jouer';

    // ---------- 3D ----------
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = settings.quality === 'haute';
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.autoClear = false;
    const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.05, 500);
    camera.rotation.order = 'YXZ';

    // Arme en main : scène séparée dessinée par-dessus (ne rentre jamais dans les murs).
    const gunScene = new THREE.Scene();
    const gunCam = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    gunScene.environment = roomEnv;
    gunScene.environmentIntensity = 0.55;
    gunScene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3328, 1.3));
    const gunSun = new THREE.DirectionalLight(0xfff0d8, 2.2);
    gunSun.position.set(1, 2, 1);
    gunScene.add(gunSun);
    const gunFill = new THREE.DirectionalLight(0xb8c8ff, 0.6);
    gunFill.position.set(-1, 0.5, 0.5);
    gunScene.add(gunFill);

    let world = null;
    let map = null;
    const fx = { tracers: [], sparks: [], decals: [] };
    const glowTex = glowTexture();
    const bloodTex = glowTexture('rgba(255,90,90,1)', 'rgba(160,0,0,0)');
    let flashLight = null;

    // ---------- état ----------
    const me = {
      pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, pitch: 0, recoil: 0,
      grounded: false, alive: true, hp: PLAYER.maxHp, seq: 0,
      reloadEnd: 0, nextShot: 0, bloom: 0, protectUntil: 0,
      eyeOffset: 0, deathAt: 0, killer: '', respawnAt: 0,
      crouch: false, crouchK: 0, slideT: 0, slideReady: true, jumpReady: true, airCap: 0, ads: false, adsK: 0,
      cls: 0, nextCls: 0, slot: 0, weapon: 0, ammo: {}, switchEnd: 0, boltUntil: 0, swingT: 0, slot0: 0,
    };
    const remotes = new Map(); // id -> { avatar, snaps, ... }
    const info = new Map(); // id -> { name, slot, rounds, kills, deaths }
    const keys = {};
    let firing = false; // clic gauche maintenu
    let fireQueued = false; // un clic (armes semi-automatiques)
    let firing2 = false; // clic droit : viser
    let locked = false;
    let phase = 'countdown';
    let round = 1;
    let phaseEnd = 0;
    let roundMsg = null; // { text, cls, until }
    let over = null;
    let raf = 0, lastFrame = 0, sendTimer = 0;
    let hitTimer = 0, dmgTimer = 0;
    let fpsCount = 0, fpsTime = 0;

    const isTouch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
    // Mode test (adresse avec ?fpstest) : pas besoin de capturer la souris, état visible dans la console.
    const TEST = new URLSearchParams(location.search).has('fpstest');

    const W = () => WEAPONS[me.weapon];

    // ---------- armes en main ----------
    const views = new Map(); // index d'arme -> vue
    let view = null;
    let teamColor = TEAM_COLORS[0];
    function getView(wi) {
      if (views.has(wi)) return views.get(wi);
      const w = WEAPONS[wi];
      const cfg = VIEW[w.id];
      const model = BUILDERS[wi](true);
      const arms = buildArms(model, teamColor);
      model.group.add(arms.group);
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      flash.position.copy(model.muzzle);
      flash.scale.set(0.2, 0.2, 1);
      flash.visible = false;
      if (!w.melee) model.group.add(flash);
      const holder = new THREE.Group(); // la vue bouge le support, le modèle reste à l'échelle
      holder.add(model.group);
      holder.scale.setScalar(cfg.scale);
      const s = cfg.scale;
      const v = {
        ...model, holder, arms, flash, cfg,
        hip: new THREE.Vector3(...cfg.hip),
        ads: new THREE.Vector3(-model.sight.x * s, -model.sight.y * s, -model.sight.z * s - cfg.adsDist),
        kick: 0, swayX: 0, swayY: 0, bob: 0, flashT: 0,
      };
      views.set(wi, v);
      return v;
    }
    function showView(wi) {
      if (view) gunScene.remove(view.holder);
      view = getView(wi);
      gunScene.add(view.holder);
    }
    function resetViews() {
      for (const v of views.values()) {
        gunScene.remove(v.holder);
        v.holder.traverse((o) => { o.geometry?.dispose(); });
        v.arms.dispose();
      }
      views.clear();
      view = null;
    }

    function applyLoadout(cls) {
      me.cls = cls;
      const lo = loadout(cls);
      me.ammo = {};
      for (const wi of lo) me.ammo[wi] = WEAPONS[wi].mag;
      me.reloadEnd = 0;
      selectSlot(0, true);
    }
    function selectSlot(slot, instant = false) {
      const lo = loadout(me.cls);
      const wi = lo[slot];
      if (wi == null || (wi === me.weapon && view && !instant)) return;
      me.slot = slot;
      me.weapon = wi;
      me.reloadEnd = 0;
      me.boltUntil = 0;
      me.switchEnd = performance.now() + (instant ? 0 : SWITCH_MS);
      me.nextShot = Math.max(me.nextShot, me.switchEnd);
      showView(wi);
    }

    // ---------- carte et collisions ----------
    const bodyHeight = () => (me.crouch ? PLAYER.crouchHeight : PLAYER.height);
    function overlaps(x, y, z, b, height = bodyHeight()) {
      const h = PLAYER.half;
      return x - h < b[3] - EPS && x + h > b[0] + EPS && y < b[4] - EPS && y + height > b[1] + EPS && z - h < b[5] - EPS && z + h > b[2] + EPS;
    }
    function blockedAt(x, y, z, height) {
      for (const b of map.boxes) if (overlaps(x, y, z, b, height)) return b;
      return null;
    }
    function moveAxis(axis, amount, canStep) {
      if (!amount) return;
      const p = me.pos;
      p[axis] += amount;
      for (const b of map.boxes) {
        if (!overlaps(p[0], p[1], p[2], b)) continue;
        if (axis !== 1) {
          const rise = b[4] - p[1];
          if (canStep && rise > 0 && rise <= MOVE.step && !blockedAt(p[0], b[4] + 0.001, p[2])) {
            p[1] = b[4] + 0.001;
            me.eyeOffset -= rise;
            continue;
          }
          p[axis] = amount > 0 ? b[axis] - PLAYER.half - EPS : b[axis + 3] + PLAYER.half + EPS;
          me.vel[axis] = 0;
        } else {
          if (amount < 0) { p[1] = b[4]; me.grounded = true; } else { p[1] = b[1] - bodyHeight() - EPS; }
          me.vel[1] = 0;
        }
      }
    }
    function groundBelow(maxDrop) {
      const p = me.pos, h = PLAYER.half;
      let best = -Infinity;
      for (const b of map.boxes) {
        if (p[0] - h < b[3] && p[0] + h > b[0] && p[2] - h < b[5] && p[2] + h > b[2] && b[4] <= p[1] + 0.01 && b[4] >= p[1] - maxDrop) best = Math.max(best, b[4]);
      }
      return best;
    }

    function accelerate(dx, dz, wishSpeed, accel, dt) {
      const cur = me.vel[0] * dx + me.vel[2] * dz;
      const add = wishSpeed - cur;
      if (add <= 0) return;
      const a = Math.min(accel * dt * MOVE.speed, add);
      me.vel[0] += a * dx;
      me.vel[2] += a * dz;
    }

    function physics(dt) {
      const canMove = me.alive && (phase === 'play' || phase === 'roundEnd');
      const f = canMove ? (keys.f ? 1 : 0) - (keys.b ? 1 : 0) : 0;
      const s = canMove ? (keys.r ? 1 : 0) - (keys.l ? 1 : 0) : 0;
      const sy = Math.sin(me.yaw), cy = Math.cos(me.yaw);
      let wx = -sy * f + cy * s, wz = -cy * f - sy * s;
      const wl = Math.hypot(wx, wz);
      if (wl > 0) { wx /= wl; wz /= wl; }

      // Accroupi : on ne se relève que s'il y a la place au-dessus.
      const wantCrouch = me.alive && phase !== 'over' && !!keys.crouch;
      if (!keys.crouch) me.slideReady = true;
      if (wantCrouch) me.crouch = true;
      else if (me.crouch && !blockedAt(me.pos[0], me.pos[1], me.pos[2], PLAYER.height)) me.crouch = false;
      if (!me.crouch) me.slideT = 0;

      const sp = Math.hypot(me.vel[0], me.vel[2]);
      // Glissade : s'accroupir en pleine course (ou en retombant d'un saut)
      if (me.grounded && me.crouch && me.slideReady && sp > MOVE.slideMin) {
        me.slideReady = false;
        me.slideT = MOVE.slideTime;
        const k = Math.min(sp + MOVE.slideBoost, MOVE.speed * W().speed + MOVE.slideBoost) / sp;
        me.vel[0] *= k; me.vel[2] *= k;
      }
      me.slideT = Math.max(0, me.slideT - dt);

      const wSpeed = W().speed;
      const wasGrounded = me.grounded;
      if (!keys.jump) me.jumpReady = true;
      if (me.grounded && canMove && keys.jump && me.jumpReady) {
        // Saut : il faut relâcher Espace entre deux sauts (pas de sauts enchaînés)
        me.jumpReady = false;
        me.vel[1] = MOVE.jump;
        me.grounded = false;
        me.slideT = 0;
        me.airCap = Math.max(MOVE.speed * wSpeed, sp);
      } else if (me.grounded) {
        if (sp > 0) {
          const fr = me.slideT > 0 ? MOVE.slideFriction : MOVE.friction;
          const drop = Math.max(sp, MOVE.stopSpeed) * fr * dt;
          const k = Math.max(0, sp - drop) / sp;
          me.vel[0] *= k; me.vel[2] *= k;
        }
        const max = me.slideT > 0 ? 0 : (me.crouch ? MOVE.crouchSpeed : me.ads ? MOVE.adsSpeed : MOVE.speed) * wSpeed;
        if (wl > 0 && max > 0) accelerate(wx, wz, max, MOVE.accel, dt);
      } else if (wl > 0) {
        accelerate(wx, wz, MOVE.speed * wSpeed, MOVE.airSteer, dt); // avancer / tourner un peu en l'air
      }
      // En l'air, on ne gagne jamais de vitesse (pas de bunny hop ni de « strafe jump »).
      const cap = me.grounded ? MOVE.maxHoriz : Math.min(MOVE.maxHoriz, me.airCap || MOVE.speed * wSpeed);
      const hs = Math.hypot(me.vel[0], me.vel[2]);
      if (hs > cap) { me.vel[0] *= cap / hs; me.vel[2] *= cap / hs; }
      me.vel[1] -= MOVE.gravity * dt;

      moveAxis(0, me.vel[0] * dt, wasGrounded);
      moveAxis(2, me.vel[2] * dt, wasGrounded);
      const jumping = me.vel[1] > 0;
      me.grounded = false;
      moveAxis(1, me.vel[1] * dt, false);
      // Descente des marches sans « sauter »
      if (!me.grounded && wasGrounded && !jumping) {
        const g = groundBelow(MOVE.step);
        if (g > -Infinity) {
          me.eyeOffset += me.pos[1] - g;
          me.pos[1] = g;
          me.vel[1] = 0;
          me.grounded = true;
        }
      }
      // À l'atterrissage, on retombe à la vitesse de course (impossible d'enchaîner les sauts pour accélérer).
      if (me.grounded && !wasGrounded) {
        const run = MOVE.speed * wSpeed, h2 = Math.hypot(me.vel[0], me.vel[2]);
        if (h2 > run) { me.vel[0] *= run / h2; me.vel[2] *= run / h2; }
      }
      if (me.pos[1] < -20) { me.pos = [0, 3, 0]; me.vel = [0, 0, 0]; } // sécurité
    }

    // ---------- tir ----------
    function aimDir(spread) {
      const pitch = me.pitch + me.recoil;
      const e = new THREE.Euler(pitch, me.yaw, 0, 'YXZ');
      const d = new THREE.Vector3(0, 0, -1).applyEuler(e);
      if (spread > 0) {
        const r = Math.sqrt(Math.random()) * spread, a = Math.random() * Math.PI * 2;
        d.addScaledVector(new THREE.Vector3(1, 0, 0).applyEuler(e), Math.cos(a) * r)
          .addScaledVector(new THREE.Vector3(0, 1, 0).applyEuler(e), Math.sin(a) * r).normalize();
      }
      return d;
    }
    function currentSpread() {
      const w = W(), sp = w.spread;
      const speed = Math.hypot(me.vel[0], me.vel[2]);
      const base = sp.base + Math.min(1, speed / MOVE.speed) * sp.move + (me.grounded ? 0 : sp.air) + me.bloom;
      // Lunette du sniper : précis seulement une fois la lunette en place.
      const ads = w.scope ? (me.adsK > 0.92 ? 1 : 0) : me.adsK;
      return base * (1 - (1 - sp.ads) * ads) * (me.crouch && me.slideT <= 0 ? 0.8 : 1);
    }
    const eyeHeight = () => PLAYER.eye + (PLAYER.crouchEye - PLAYER.eye) * me.crouchK;
    function muzzleWorld() {
      if (!view) return camera.position.clone();
      view.holder.updateMatrixWorld(true);
      const p = view.muzzle.clone();
      view.group.localToWorld(p); // repère de la caméra de l'arme (= repère caméra)
      return p.applyMatrix4(camera.matrixWorld);
    }

    function tryFire(now) {
      const w = W();
      const want = w.auto ? firing || fireQueued : fireQueued;
      if (!want || !locked || !me.alive || phase !== 'play' || now < me.nextShot || now < me.switchEnd) return;
      fireQueued = false;
      if (me.reloadEnd) return;
      if (!w.melee && me.ammo[me.weapon] <= 0) { startReload(now); return; }
      if (!w.melee) me.ammo[me.weapon] -= 1;
      me.nextShot = now + w.fireDelay;
      const d = aimDir(currentSpread());
      const o = [me.pos[0], me.pos[1] + eyeHeight(), me.pos[2]];
      api.send({ a: 'shot', w: me.weapon, o: o.map((v) => +v.toFixed(3)), d: [d.x, d.y, d.z].map((v) => +v.toFixed(4)) });

      // Effet local immédiat (le serveur confirme les touches).
      const dir = [d.x, d.y, d.z];
      const wall = rayMap(map, o, dir, w.range);
      let endT = Math.min(wall.t, w.range), flesh = false;
      for (const r of remotes.values()) {
        if (!r.alive) continue;
        const h = rayPlayer(o, dir, [r.root.position.x, r.root.position.y, r.root.position.z], r.crouch);
        if (h && h.t < endT) { endT = h.t; flesh = true; }
      }
      const end = new THREE.Vector3(o[0] + dir[0] * endT, o[1] + dir[1] * endT, o[2] + dir[2] * endT);
      if (w.melee) {
        me.swingT = 1;
        if (flesh) addSparks(end, null, true);
        else if (wall.t <= w.range) addSparks(end, wall.n, false);
        return;
      }
      const scoped = w.scope && me.adsK > 0.9;
      addTracer(scoped ? camera.position.clone().add(new THREE.Vector3(0, -0.12, 0)) : muzzleWorld(), end);
      if (flesh) addSparks(end, null, true);
      else if (wall.t <= w.range) { addSparks(end, wall.n, false); addDecal(end, wall.n); }

      view.kick = 1;
      view.flashT = 0.05;
      me.recoil += w.recoil * (0.8 + Math.random() * 0.4) * (1 - 0.4 * me.adsK);
      me.yaw += (Math.random() - 0.5) * w.recoil * 0.4;
      me.bloom = Math.min(w.spread.bloomMax, me.bloom + w.spread.bloom);
      if (w.id === 'sniper') me.boltUntil = now + 650; // réarmement : la lunette se baisse un instant
      if (flashLight) { flashLight.intensity = 6; flashLight.position.copy(camera.position); }
      if (me.ammo[me.weapon] === 0) startReload(now);
    }

    function startReload(now) {
      const w = W();
      if (w.melee || me.reloadEnd || me.ammo[me.weapon] === w.mag || !me.alive) return;
      me.reloadEnd = now + w.reloadMs;
    }

    // ---------- effets ----------
    const tracerGeo = new THREE.CylinderGeometry(0.01, 0.01, 1, 6, 1, true);
    tracerGeo.rotateX(Math.PI / 2);
    tracerGeo.translate(0, 0, 0.5);
    function addTracer(from, to) {
      const m = new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.position.copy(from);
      m.lookAt(to);
      m.scale.set(1, 1, from.distanceTo(to));
      world.scene.add(m);
      fx.tracers.push({ m, life: 0.07, max: 0.07 });
    }
    function addSparks(at, n, blood) {
      for (let i = 0; i < (blood ? 6 : 5); i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: blood ? bloodTex : glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
        sp.position.copy(at);
        const s = blood ? 0.22 : 0.12;
        sp.scale.set(s, s, 1);
        const v = new THREE.Vector3((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3);
        if (n) v.add(new THREE.Vector3(n[0], n[1], n[2]).multiplyScalar(2.5));
        world.scene.add(sp);
        fx.sparks.push({ m: sp, v, life: 0.28, max: 0.28 });
      }
    }
    const decalGeo = new THREE.CircleGeometry(0.05, 10);
    const decalMat = new THREE.MeshBasicMaterial({ color: 0x15161c, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    function addDecal(at, n) {
      if (!n) return;
      const m = new THREE.Mesh(decalGeo, decalMat);
      const normal = new THREE.Vector3(n[0], n[1], n[2]);
      m.position.copy(at).addScaledVector(normal, 0.01);
      m.lookAt(m.position.clone().add(normal));
      world.scene.add(m);
      fx.decals.push(m);
      if (fx.decals.length > 80) world.scene.remove(fx.decals.shift());
    }
    function clearFx() {
      for (const list of [fx.tracers, fx.sparks]) { for (const p of list) { world.scene.remove(p.m); p.m.material.dispose(); } list.length = 0; }
      for (const m of fx.decals) world.scene.remove(m);
      fx.decals.length = 0;
    }
    function updateFx(dt) {
      for (const list of [fx.tracers, fx.sparks]) {
        for (let i = list.length - 1; i >= 0; i--) {
          const p = list[i];
          p.life -= dt;
          if (p.v) { p.v.y -= 9 * dt; p.m.position.addScaledVector(p.v, dt); }
          p.m.material.opacity = Math.max(0, p.life / p.max);
          if (p.life <= 0) { world.scene.remove(p.m); p.m.material.dispose(); list.splice(i, 1); }
        }
      }
      if (flashLight) flashLight.intensity = Math.max(0, flashLight.intensity - dt * 120);
    }

    // ---------- interface ----------
    function showHit(head, kill) {
      hitm.className = 'f-hit on' + (kill ? ' kill' : '') + (head ? ' head' : '');
      clearTimeout(hitTimer);
      hitTimer = setTimeout(() => { hitm.className = 'f-hit'; }, kill ? 350 : 140);
    }
    function showHurt(from) {
      vignette.classList.remove('hurt');
      void vignette.offsetWidth;
      vignette.classList.add('hurt');
      if (from) {
        const ang = Math.atan2(from[0] - me.pos[0], from[1] - me.pos[2]);
        // angle de l'attaquant par rapport à la direction du regard
        const rel = ang - Math.atan2(-Math.sin(me.yaw), -Math.cos(me.yaw));
        dmgRing.style.setProperty('--a', `${(-rel * 180) / Math.PI}deg`);
        dmgRing.classList.remove('on');
        void dmgRing.offsetWidth;
        dmgRing.classList.add('on');
      }
    }
    function addFeed(killer, victim, head, w) {
      const row = el('div', 'row');
      const k = info.get(killer), v = info.get(victim);
      const kn = el('b', 's' + (k?.slot ?? 0), k ? k.name : '');
      const vn = el('b', 's' + (v?.slot ?? 0), v ? v.name : '?');
      row.append(kn, el('span', 'gun', (WEAPONS[w]?.name ?? '') + (head ? ' · tête' : '')), vn);
      if (!killer) row.replaceChildren(vn, el('span', 'gun', 's’est éliminé'));
      feed.prepend(row);
      setTimeout(() => row.classList.add('out'), 4000);
      setTimeout(() => row.remove(), 4600);
      while (feed.children.length > 5) feed.lastChild.remove();
    }
    function setScores(scores) {
      for (const [id, r, k, dd] of scores) { const p = info.get(id); if (p) { p.rounds = r; p.kills = k; p.deaths = dd; } }
      renderScores();
    }
    function renderScores() {
      const ids = [...info.keys()].sort((a, b) => info.get(a).slot - info.get(b).slot);
      const box = (id, elx) => {
        elx.replaceChildren();
        if (!id) { elx.classList.add('empty'); elx.append(el('span', null, 'Entraînement')); return; }
        const p = info.get(id);
        elx.classList.remove('empty');
        const pips = el('div', 'pips');
        for (let i = 0; i < RULES.roundsToWin; i++) pips.append(el('i', i < p.rounds ? 'on' : ''));
        const txt = el('div', 'txt');
        txt.append(el('span', 'n', p.name + (id === api.me ? ' (toi)' : '')), pips);
        elx.append(txt, el('b', null, String(p.rounds)));
      };
      box(ids[0], scoreL);
      box(ids[1], scoreR);
      // tableau détaillé (Tab)
      board.replaceChildren(el('h3', null, `Duel : premier à ${RULES.roundsToWin} manches`));
      const head = el('div', 'row head');
      head.append(el('span', 'n', 'Joueur'), el('span', null, 'Manches'), el('span', null, 'Élim.'), el('span', null, 'Morts'));
      board.append(head);
      for (const id of ids) {
        const p = info.get(id);
        const row = el('div', 'row s' + p.slot);
        row.append(el('span', 'n', p.name), el('span', null, String(p.rounds)), el('span', null, String(p.kills)), el('span', null, String(p.deaths)));
        board.append(row);
      }
    }
    function renderSlots() {
      slots.replaceChildren();
      loadout(me.cls).forEach((wi, i) => {
        const s = el('span', i === me.slot ? 'on' : '', `${i + 1} ${WEAPONS[wi].name}`);
        slots.append(s);
      });
    }

    // ---------- menu (Jouer / Classe / Paramètres / Commandes) ----------
    function renderMenu() {
      menuBox.replaceChildren();
      const tabs = el('div', 'tabs');
      for (const [id, t] of [['jouer', 'Jouer'], ['classe', 'Classe'], ['params', 'Paramètres'], ['touches', 'Commandes']]) {
        const b = el('button', 'tab' + (menuTab === id ? ' on' : ''), t);
        b.onclick = () => { menuTab = id; renderMenu(); };
        tabs.append(b);
      }
      menuBox.append(tabs);
      const body = el('div', 'tabbody');
      menuBox.append(body);
      const play = el('button', 'btn primary big', locked ? 'Reprendre' : phase === 'over' ? 'Partie terminée' : 'Cliquer pour jouer');
      play.disabled = phase === 'over';
      play.onclick = () => lock();

      if (menuTab === 'jouer') {
        body.append(el('h2', null, 'Arène : Duel'));
        if (isTouch) body.append(el('p', 'warn', 'Ce jeu se joue sur ordinateur, avec un clavier et une souris.'));
        body.append(el('p', 'goal', `Une élimination = une manche gagnée. Le premier à ${RULES.roundsToWin} manches gagne.`));
        const c = CLASSES[me.cls];
        body.append(el('p', 'goal', `Classe : ${c.name}${me.nextCls !== me.cls ? ` → ${CLASSES[me.nextCls].name} à la prochaine manche` : ''} (touche B pour changer).`));
        body.append(play);
      } else if (menuTab === 'classe') {
        body.append(el('p', 'goal', 'Choisis ta classe. Elle s’applique à la prochaine manche (tout de suite pendant le compte à rebours).'));
        const list = el('div', 'classes');
        const pics = weaponPreviews(RoomEnvironment);
        const img = (wi, cls) => {
          const im = el('img', cls);
          if (pics[wi]) im.src = pics[wi];
          im.alt = WEAPONS[wi].name;
          im.draggable = false;
          return im;
        };
        CLASSES.forEach((c, i) => {
          const pw = WEAPONS[c.primary];
          const card = el('button', 'cls' + (i === me.nextCls ? ' on' : ''));
          const pic = el('div', 'pic');
          pic.append(img(c.primary, 'main'));
          const info = el('div', 'info');
          info.append(el('b', null, `${i + 1}. ${c.name}`), el('span', null, c.desc));
          // Caractéristiques de l'arme principale (0 à 1)
          const stats = el('div', 'stats');
          for (const [label, v] of [
            ['Dégâts', pw.damage / 85],
            ['Cadence', Math.min(1, 75 / pw.fireDelay)],
            ['Portée', pw.range / 300],
            ['Mobilité', (pw.speed - 0.9) / 0.18],
          ]) {
            const st = el('div', 'stat');
            const bar = el('i');
            bar.style.setProperty('--v', String(Math.max(0.08, Math.min(1, v))));
            st.append(el('span', null, label), bar);
            stats.append(st);
          }
          info.append(stats);
          const extra = el('div', 'extra');
          for (const wi of loadout(i).slice(1)) {
            const x = el('span');
            x.append(img(wi, 'mini'), el('em', null, WEAPONS[wi].name));
            extra.append(x);
          }
          info.append(extra);
          card.append(pic, info);
          card.onclick = () => chooseClass(i);
          list.append(card);
        });
        body.append(list, play);
      } else if (menuTab === 'params') {
        const range = (label, key, min, max, step, fmt) => {
          const row = el('label', 'set');
          const val = el('span', 'val', fmt(settings[key]));
          const r = el('input');
          r.type = 'range'; r.min = String(min); r.max = String(max); r.step = String(step); r.value = String(settings[key]);
          r.oninput = () => { settings[key] = Number(r.value); val.textContent = fmt(settings[key]); saveSettings(); applySettings(); };
          row.append(el('span', null, label), r, val);
          return row;
        };
        const select = (label, key, opts) => {
          const row = el('label', 'set');
          const s = el('select');
          for (const [v, t] of opts) { const o = el('option', null, t); o.value = v; if (String(settings[key]) === v) o.selected = true; s.append(o); }
          s.onchange = () => {
            settings[key] = s.value === 'true' ? true : s.value === 'false' ? false : s.value;
            saveSettings();
            applySettings(key === 'quality');
          };
          row.append(el('span', null, label), s);
          return row;
        };
        body.append(
          range('Sensibilité', 'sens', 0.2, 3, 0.05, (v) => v.toFixed(2)),
          range('Sensibilité en visant', 'adsSens', 0.2, 1.5, 0.05, (v) => v.toFixed(2)),
          range('Champ de vision', 'fov', 65, 105, 1, (v) => `${v}°`),
          select('Qualité', 'quality', [['haute', 'Haute (ombres)'], ['basse', 'Basse (PC lent)']]),
          select('Viseur', 'cross', Object.keys(CROSS_COLORS).map((k) => [k, k[0].toUpperCase() + k.slice(1)])),
          select('Plein écran', 'fullscreen', [['true', 'Oui'], ['false', 'Non']]),
          select('Balancement', 'bob', [['true', 'Oui'], ['false', 'Non']]),
          select('Images/s', 'showFps', [['false', 'Masquer'], ['true', 'Afficher']]),
        );
        const reset = el('button', 'btn small', 'Valeurs par défaut');
        reset.onclick = () => { Object.assign(settings, DEFAULTS); saveSettings(); applySettings(true); renderMenu(); };
        body.append(reset, play);
      } else {
        const ctl = el('div', 'controls');
        for (const [k, v] of [
          ['ZQSD / WASD', 'Se déplacer'], ['Souris', 'Viser'], ['Clic gauche', 'Tirer'], ['Clic droit', 'Viser / lunette'],
          ['Espace', 'Sauter'], ['Maj / C', "S'accroupir · glisser"], ['1 2 3 / molette', 'Changer d’arme'],
          ['R', 'Recharger'], ['B', 'Choisir sa classe'], ['Tab', 'Scores'], ['Échap', 'Menu'],
        ]) {
          const r = el('div');
          r.append(el('kbd', null, k), el('span', null, v));
          ctl.append(r);
        }
        body.append(ctl, play);
      }
    }

    function chooseClass(i) {
      if (!CLASSES[i]) return;
      me.nextCls = i;
      api.send({ a: 'cls', c: i });
      renderMenu();
    }

    function applySettings(quality = false) {
      cross.style.setProperty('--c', CROSS_COLORS[settings.cross] || '#fff');
      fpsBox.classList.toggle('hidden', !settings.showFps);
      if (quality) applyQuality();
    }

    function applyQuality() {
      const high = settings.quality === 'haute';
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 0.85));
      renderer.shadowMap.enabled = high;
      world?.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      resize();
    }

    function lock() {
      if (phase === 'over') return;
      if (TEST) { locked = true; menu.classList.add('hidden'); return; }
      if (isTouch) return;
      if (settings.fullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {});
      }
      const p = canvas.requestPointerLock?.();
      if (p && p.catch) p.catch(() => {});
    }
    function openMenu(tab) {
      menuTab = tab;
      if (TEST) { locked = false; menu.classList.remove('hidden'); renderMenu(); return; }
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      else renderMenu();
    }

    // ---------- réseau ----------
    function setupWorld(mapIndex) {
      if (world) return;
      map = MAPS[mapIndex];
      world = buildWorld(map, settings.quality, renderer);
      flashLight = new THREE.PointLight(0xffc66b, 0, 9, 2);
      world.scene.add(flashLight);
      applyQuality();
    }

    function ensureRemote(p) {
      if (p.id === api.me || remotes.has(p.id)) return;
      const avatar = createAvatar(TEAM_COLORS[p.slot % 2], p.name);
      world.scene.add(avatar.root);
      avatar.root.position.set(p.pos[0], p.pos[1], p.pos[2]);
      remotes.set(p.id, { ...avatar, snaps: [], alive: p.alive, last: new THREE.Vector3(...p.pos), speed: 0, protectUntil: 0, crouch: false });
      avatar.setDead(!p.alive);
      avatar.setWeapon(loadout(p.cls ?? 0)[0]);
    }

    function setPhase(p, r, inMs) {
      phase = p;
      if (r) round = r;
      phaseEnd = inMs ? performance.now() + inMs : 0;
      if (p === 'countdown') { roundMsg = null; clearFx(); }
    }

    function onInit(d) {
      setupWorld(d.map);
      setPhase(d.phase, d.round, d.phaseIn);
      for (const p of d.players) {
        info.set(p.id, { name: p.name, slot: p.slot, rounds: p.rounds, kills: p.kills, deaths: p.deaths });
        if (p.id === api.me) {
          me.pos = [...p.pos];
          me.vel = [0, 0, 0];
          me.yaw = p.yaw;
          me.pitch = 0;
          me.seq = p.seq;
          me.alive = p.alive;
          me.hp = p.hp;
          me.nextCls = p.nextCls;
          if (teamColor !== TEAM_COLORS[p.slot % 2]) { teamColor = TEAM_COLORS[p.slot % 2]; resetViews(); }
          applyLoadout(p.cls);
        } else {
          ensureRemote(p);
        }
      }
      renderScores();
      renderSlots();
      renderMenu();
    }

    function onSpawn(d) {
      if (d.id === api.me) {
        me.pos = [...d.pos];
        me.vel = [0, 0, 0];
        me.yaw = d.yaw;
        me.pitch = 0;
        me.recoil = 0;
        me.bloom = 0;
        me.seq = d.seq;
        me.alive = true;
        me.hp = PLAYER.maxHp;
        me.eyeOffset = 0;
        me.crouch = false; me.crouchK = 0; me.slideT = 0;
        me.protectUntil = performance.now() + d.protect;
        applyLoadout(d.cls ?? me.cls);
        renderSlots();
        if (!locked) renderMenu();
        return;
      }
      const r = remotes.get(d.id);
      if (!r) return;
      r.alive = true;
      r.setDead(false);
      r.snaps = [{ t: performance.now(), pos: [...d.pos], yaw: d.yaw, pitch: 0, crouch: false, w: loadout(d.cls ?? 0)[0] }];
      r.root.position.set(...d.pos);
      r.root.rotation.y = d.yaw;
      r.protectUntil = performance.now() + d.protect;
    }

    function onSnap(d) {
      const now = performance.now();
      for (const [id, x, y, z, yaw, pitch, alive, hp, crouch, w] of d.p) {
        if (id === api.me) { if (me.alive && alive) me.hp = hp; continue; }
        const r = remotes.get(id);
        if (!r || !alive) continue;
        r.snaps.push({ t: now, pos: [x, y, z], yaw, pitch, crouch: crouch === 1, w });
        if (r.snaps.length > 30) r.snaps.shift();
      }
    }

    function onMsg(d) {
      switch (d.type) {
        case 'init': onInit(d); break;
        case 'spawn': if (world) onSpawn(d); break;
        case 'snap': if (world) onSnap(d); break;
        case 'ping': api.send({ a: 'pong', t: d.t }); break;
        case 'phase': setPhase(d.phase, d.round, d.phaseIn); if (!locked) renderMenu(); break;
        case 'cls': {
          me.nextCls = d.next;
          if (d.cls !== me.cls) { applyLoadout(d.cls); renderSlots(); }
          if (!locked) renderMenu();
          break;
        }
        case 'roundEnd': {
          setScores(d.scores);
          const mine = d.winner === api.me;
          const text = d.winner === null ? 'Égalité' : mine ? 'Manche gagnée !' : 'Manche perdue';
          const who = d.winner ? info.get(d.winner)?.name ?? '' : '';
          roundMsg = { text, cls: d.winner === null ? '' : mine ? 'win' : 'lose', sub: d.last ? 'Fin du duel…' : d.winner ? `${who} remporte la manche ${d.round}` : 'Personne ne marque' };
          firing = fireQueued = false;
          break;
        }
        case 'tp': if (d.seq === me.seq) { me.pos = [...d.pos]; me.vel = [0, 0, 0]; } break;
        case 'hit': showHit(d.head, d.kill); break;
        case 'hurt': me.hp = d.hp; showHurt(d.from); break;
        case 'shot': {
          if (!world) break;
          const r = remotes.get(d.id);
          const w = WEAPONS[d.w] ?? WEAPONS[0];
          if (r) { r.setWeapon(d.w); r.fire(w.melee); }
          const end = new THREE.Vector3(...d.e);
          if (!w.melee) {
            const from = r ? r.muzzleWorld() : new THREE.Vector3(...d.o);
            addTracer(from, end);
          }
          if (d.flesh) addSparks(end, null, true);
          else if (d.n) { addSparks(end, d.n, false); addDecal(end, d.n); }
          break;
        }
        case 'kill': {
          setScores(d.scores);
          addFeed(d.killer, d.victim, d.head, d.w);
          if (d.victim === api.me) {
            me.alive = false;
            me.hp = 0;
            me.deathAt = performance.now();
            me.respawnAt = d.respawn ? performance.now() + d.respawn : 0;
            me.killer = d.killer && d.killer !== api.me ? info.get(d.killer)?.name ?? '' : '';
            firing = fireQueued = false;
          } else {
            const r = remotes.get(d.victim);
            if (r) { r.alive = false; r.setDead(true); }
          }
          break;
        }
        case 'over': {
          setScores(d.scores);
          phase = 'over';
          over = { winner: d.winner };
          firing = fireQueued = false;
          if (document.pointerLockElement === canvas) document.exitPointerLock();
          renderMenu();
          break;
        }
      }
    }

    // ---------- boucle ----------
    function updateRemotes(dt, now) {
      const t = now - INTERP_MS;
      for (const r of remotes.values()) {
        const s = r.snaps;
        if (r.alive && s.length) {
          let a = s[0], b = s[0];
          for (let i = s.length - 1; i >= 0; i--) { if (s[i].t <= t) { a = s[i]; b = s[i + 1] || s[i]; break; } }
          const k = b === a ? 0 : Math.min(1, (t - a.t) / Math.max(1, b.t - a.t));
          r.root.position.set(a.pos[0] + (b.pos[0] - a.pos[0]) * k, a.pos[1] + (b.pos[1] - a.pos[1]) * k, a.pos[2] + (b.pos[2] - a.pos[2]) * k);
          r.root.rotation.y = lerpAngle(a.yaw, b.yaw, k);
          r.setAim(a.pitch + (b.pitch - a.pitch) * k);
          const near = k < 0.5 ? a : b;
          r.crouch = near.crouch;
          r.setCrouch(r.crouch);
          if (near.w != null) r.setWeapon(near.w);
        }
        const dx = r.root.position.x - r.last.x, dz = r.root.position.z - r.last.z;
        r.speed += (Math.hypot(dx, dz) / Math.max(dt, 1e-3) - r.speed) * Math.min(1, dt * 10);
        r.last.copy(r.root.position);
        r.animate(r.speed, dt);
        r.setProtected(now < r.protectUntil && Math.floor(now / 120) % 2 === 0);
      }
    }

    function updateGun(dt, now, mouseDX, mouseDY) {
      if (!view) return;
      const w = W();
      const v = view;
      const speed = Math.hypot(me.vel[0], me.vel[2]);
      const bobOn = settings.bob ? 1 : 0.25;
      const moving = me.grounded ? Math.min(1, speed / MOVE.speed) * bobOn : 0;
      v.bob += dt * (6 + speed);
      v.swayX += (-mouseDX * 0.0003 - v.swayX) * Math.min(1, dt * 10);
      v.swayY += (mouseDY * 0.0003 - v.swayY) * Math.min(1, dt * 10);
      v.kick = Math.max(0, v.kick - dt * (w.id === 'sniper' ? 5 : 12));
      me.swingT = Math.max(0, me.swingT - dt * 3.2);
      let reloadK = 0;
      if (me.reloadEnd) reloadK = Math.sin(clamp01(1 - (me.reloadEnd - now) / w.reloadMs) * Math.PI);
      const drawK = clamp01((me.switchEnd - now) / SWITCH_MS); // 1 = arme encore baissée
      const a = me.adsK, free = 1 - 0.85 * a;
      const p = v.hip.clone().lerp(v.ads, a);
      p.x += (Math.sin(v.bob) * 0.012 * moving + v.swayX) * free;
      p.y += (Math.abs(Math.cos(v.bob)) * 0.01 * moving - v.swayY + (me.grounded ? 0 : 0.012)) * free - reloadK * 0.08 - drawK * 0.25;
      p.z += v.kick * (w.id === 'sniper' ? 0.08 : 0.045) * (1 - 0.5 * a);
      v.holder.position.copy(p);
      const swing = me.swingT > 0 ? Math.sin((1 - me.swingT) * Math.PI) : 0;
      v.holder.rotation.set(
        (v.cfg.rotX || 0) + v.kick * (w.id === 'pistol' ? 0.25 : 0.07) * free - reloadK * 0.5 - drawK * 0.9 - swing * 0.9,
        v.cfg.rotY * (1 - a) + v.swayX * 2 * free + swing * 0.7,
        (v.cfg.rotZ || 0) + reloadK * 0.4 + (me.slideT > 0 ? 0.22 : 0) * (1 - a) - swing * 0.6,
      );
      // Petites animations : culasse du pistolet, levier du sniper.
      if (v.slide) v.slide.position.z = v.kick * 0.03;
      if (v.bolt) {
        const bk = me.boltUntil > now ? Math.sin(clamp01(1 - (me.boltUntil - now) / 650) * Math.PI) : 0;
        v.bolt.rotation.z = -bk * 1.1;
        v.bolt.position.z = -0.02 + bk * 0.05;
      }
      v.flashT = Math.max(0, v.flashT - dt);
      v.flash.visible = v.flashT > 0;
      v.flash.material.rotation = Math.random() * 6;
      const fs = 0.14 + Math.random() * 0.08;
      v.flash.scale.set(fs, fs, 1);
      if (v.dot) v.dot.material.opacity = 0.4 + a * 0.6;
    }

    function updateHud(now) {
      const w = W();
      const scoped = w.scope && me.adsK > 0.92 && me.alive;
      scope.classList.toggle('hidden', !scoped);
      // Viseur qui s'écarte avec l'imprécision
      const gap = 5 + currentSpread() * 600;
      cross.style.setProperty('--g', `${Math.min(70, gap)}px`);
      cross.classList.toggle('hidden', !me.alive || phase === 'over' || (!w.scope && me.adsK > 0.6) || scoped);
      cross.classList.toggle('dot', !!w.melee);
      hpNum.textContent = String(Math.max(0, Math.round(me.hp)));
      hpFill.style.width = `${Math.max(0, me.hp)}%`;
      health.classList.toggle('low', me.hp <= 30);
      vignette.classList.toggle('low', me.alive && me.hp <= 30);
      wname.textContent = w.name;
      ammo.classList.toggle('melee', !!w.melee);
      ammoNum.textContent = w.melee ? '∞' : String(me.ammo[me.weapon] ?? 0);
      ammoMax.textContent = w.melee ? '' : `/ ${w.mag}`;
      ammo.classList.toggle('low', !w.melee && me.ammo[me.weapon] <= Math.ceil(w.mag / 4));
      ammoHint.textContent = me.reloadEnd ? 'Rechargement…' : !w.melee && me.ammo[me.weapon] <= Math.ceil(w.mag / 4) ? 'R pour recharger' : '';
      const left = phaseEnd ? phaseEnd - now : 0;
      roundLbl.textContent = remotes.size || info.size > 1 ? `Manche ${round}` : 'Entraînement';
      clock.textContent = phase === 'play' ? (phaseEnd ? fmtClock(left) : '∞') : phase === 'countdown' ? fmtClock(RULES.roundMs) : '0:00';
      clockBox.classList.toggle('low', phase === 'play' && phaseEnd > 0 && left < 20000);

      let msg = '', sub = '', cls = '';
      if (phase === 'over' && over) {
        msg = over.winner === null ? 'Égalité !' : over.winner === api.me ? 'Victoire !' : 'Défaite';
        cls = over.winner === api.me ? 'win' : 'lose';
        sub = over.winner && over.winner !== api.me ? `${info.get(over.winner)?.name ?? ''} gagne le duel` : 'Retour au salon dans un instant…';
      } else if (phase === 'roundEnd' && roundMsg) {
        msg = roundMsg.text; cls = roundMsg.cls; sub = roundMsg.sub;
      } else if (phase === 'countdown') {
        const s = Math.ceil(left / 1000);
        msg = s > 0 ? String(s) : 'Combattez !';
        sub = `Manche ${round} · ${CLASSES[me.cls].name} · B pour changer de classe`;
      } else if (!me.alive) {
        msg = 'Éliminé';
        sub = (me.killer ? `par ${me.killer}` : '') + (me.respawnAt ? ` · retour dans ${Math.max(0, Math.ceil((me.respawnAt - now) / 1000))} s` : '');
      } else if (now < me.protectUntil) {
        sub = 'Protégé quelques instants';
      }
      center.replaceChildren();
      if (msg) center.append(el('b', cls, msg));
      if (sub) center.append(el('span', null, sub));
      board.classList.toggle('hidden', !(keys.score || phase === 'over'));
    }

    let mouseDX = 0, mouseDY = 0;
    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (!world) return;
      const now = performance.now();
      const dt = Math.min(0.05, (ts - (lastFrame || ts)) / 1000);
      lastFrame = ts;
      fpsCount++;
      if (now - fpsTime > 500) { fpsBox.textContent = `${Math.round((fpsCount * 1000) / (now - fpsTime))} i/s`; fpsCount = 0; fpsTime = now; }

      let left = dt;
      while (left > 1e-6) { const h = Math.min(SUBSTEP, left); physics(h); left -= h; }

      const w = W();
      if (me.reloadEnd && now >= me.reloadEnd) { me.reloadEnd = 0; me.ammo[me.weapon] = w.mag; }
      tryFire(now);
      me.recoil *= Math.exp(-7 * dt);
      me.bloom = Math.max(0, me.bloom - dt * 0.06);
      me.eyeOffset *= Math.exp(-14 * dt);
      me.crouchK += ((me.crouch ? 1 : 0) - me.crouchK) * Math.min(1, dt * 14);
      me.ads = firing2 && me.alive && locked && !w.melee && !me.reloadEnd && now >= me.switchEnd && now >= me.boltUntil && phase !== 'over';
      me.adsK += ((me.ads ? 1 : 0) - me.adsK) * Math.min(1, dt * (w.scope ? 12 : 16));
      const fov = settings.fov + (w.adsFov - settings.fov) * (w.scope ? (me.adsK > 0.92 ? 1 : me.adsK * 0.3) : me.adsK * 0.7);
      if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

      // Caméra
      let eye = eyeHeight() + me.eyeOffset;
      let roll = 0;
      if (!me.alive) {
        const k = Math.min(1, (now - me.deathAt) / 400);
        eye = eyeHeight() - k * (eyeHeight() - 0.3);
        roll = k * 0.35;
      }
      camera.position.set(me.pos[0], me.pos[1] + eye, me.pos[2]);
      camera.rotation.set(me.pitch + me.recoil, me.yaw, roll + (me.slideT > 0 ? 0.04 : 0));
      camera.updateMatrixWorld();

      updateRemotes(dt, now);
      updateFx(dt);
      updateGun(dt, now, mouseDX, mouseDY);
      mouseDX = mouseDY = 0;
      updateHud(now);

      renderer.clear();
      renderer.render(world.scene, camera);
      const scoped = w.scope && me.adsK > 0.92;
      if (me.alive && phase !== 'over' && !scoped && view) {
        renderer.clearDepth();
        renderer.render(gunScene, gunCam);
      }
    }
    raf = requestAnimationFrame(frame);

    sendTimer = setInterval(() => {
      if (!world || !me.alive || phase === 'over') return;
      api.send({ a: 'st', s: me.seq, p: me.pos.map((v) => +v.toFixed(3)), y: +me.yaw.toFixed(4), pi: +(me.pitch + me.recoil).toFixed(4), c: me.crouch ? 1 : 0, w: me.weapon });
    }, SEND_MS);

    // ---------- entrées ----------
    const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA');
    const onKeyDown = (e) => {
      const k = KEYS[e.code];
      if (!k || typing(e)) return;
      e.preventDefault(); // pas de défilement de la page (espace, flèches) ni de focus (Tab)
      if (e.repeat && k !== 'f' && k !== 'b' && k !== 'l' && k !== 'r') { keys[k] = true; return; }
      if (k === 'class') { if (phase !== 'over') { if (!locked && menuTab === 'classe') lock(); else openMenu('classe'); } return; }
      if (!locked && menuTab === 'classe' && k[0] === 'w') { chooseClass(Number(k[1]) - 1); return; }
      if (k === 'reload') startReload(performance.now());
      if (k === 'w1' || k === 'w2' || k === 'w3') selectSlot(Number(k[1]) - 1);
      keys[k] = true;
      if (k[0] === 'w') renderSlots();
    };
    const onKeyUp = (e) => {
      const k = KEYS[e.code];
      if (k) keys[k] = false;
    };
    const onMouseMove = (e) => {
      if (!locked) return;
      if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return; // saut parasite de certains navigateurs
      const s = BASE_SENS * settings.sens * (1 + (settings.adsSens * (W().scope && me.adsK > 0.9 ? 0.45 : 1) - 1) * me.adsK);
      me.yaw -= e.movementX * s;
      me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * s));
      mouseDX += e.movementX;
      mouseDY += e.movementY;
    };
    const onMouseDown = (e) => {
      if (!locked) return;
      if (e.button === 0) { firing = true; fireQueued = true; }
      if (e.button === 2) firing2 = true;
    };
    const onMouseUp = (e) => {
      if (e.button === 0) firing = false;
      if (e.button === 2) firing2 = false;
    };
    const onContext = (e) => { if (locked || root.contains(e.target)) e.preventDefault(); };
    // La molette change d'arme et ne fait jamais défiler la page.
    let wheelAt = 0;
    const onWheel = (e) => {
      if (!locked && menu.contains(e.target)) return; // laisser défiler le menu
      e.preventDefault();
      if (!locked || !me.alive) return;
      const now = performance.now();
      if (now - wheelAt < 120) return;
      wheelAt = now;
      selectSlot((me.slot + (e.deltaY > 0 ? 1 : 2)) % 3);
      renderSlots();
    };
    const onLockChange = () => {
      locked = document.pointerLockElement === canvas;
      menu.classList.toggle('hidden', locked);
      if (!locked) { firing = firing2 = fireQueued = false; for (const k in keys) keys[k] = false; }
      renderMenu();
    };
    canvas.addEventListener('click', () => { if (!locked && phase !== 'over') lock(); });
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('contextmenu', onContext);
    document.addEventListener('pointerlockchange', onLockChange);
    window.addEventListener('wheel', onWheel, { passive: false });
    const onBlur = () => { firing = firing2 = fireQueued = false; for (const k in keys) keys[k] = false; };
    window.addEventListener('blur', onBlur);

    function resize() {
      const w = root.clientWidth, h = root.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = gunCam.aspect = w / h;
      camera.updateProjectionMatrix();
      gunCam.updateProjectionMatrix();
    }
    const ro = new ResizeObserver(resize);
    ro.observe(root);
    applyLoadout(0);
    applySettings();
    renderMenu();
    if (TEST) {
      window.__fps = {
        me, remotes, keys, lock, camera, openMenu, chooseClass, selectSlot,
        setFiring: (v) => { firing = v; if (v) fireQueued = true; }, setAds: (v) => { firing2 = v; },
        get phase() { return phase; }, get round() { return round; }, info,
      };
    }

    return {
      onMessage: onMsg,
      unmount() {
        cancelAnimationFrame(raf);
        clearInterval(sendTimer);
        clearTimeout(hitTimer);
        clearTimeout(dmgTimer);
        ro.disconnect();
        document.documentElement.classList.remove('fps-on');
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mousedown', onMouseDown);
        document.removeEventListener('mouseup', onMouseUp);
        document.removeEventListener('contextmenu', onContext);
        document.removeEventListener('pointerlockchange', onLockChange);
        window.removeEventListener('wheel', onWheel);
        window.removeEventListener('blur', onBlur);
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
        for (const r of remotes.values()) r.dispose();
        resetViews();
        world?.scene.traverse((o) => {
          o.geometry?.dispose();
          if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
        });
        roomEnv.dispose();
        pmrem.dispose();
        renderer.dispose();
      },
    };
  },
};

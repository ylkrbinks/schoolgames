// Arène : FPS jusqu'à 8 joueurs. Modes : Duel, Équipes (en manches) et Chacun pour soi. 3 cartes.
// ZQSD/WASD : se déplacer · souris : viser · clic gauche : tirer · clic droit : viser / lunette
// Espace : sauter · Maj ou C : s'accroupir (en courant = glissade) · F : inspecter l'arme
// 1 / 2 / 3 ou molette : arme principale / pistolet / couteau · R : recharger · B : classe · Tab : scores · Échap : menu
import * as THREE from '../../vendor/three.min.js';
import { RoomEnvironment } from '../../vendor/three-addons.js';
import { MAPS, MODES, PLAYER, WEAPONS, CLASSES, KNIVES, SWITCH_MS, loadout, rayMap, rayPlayer } from './fps/shared.js';
import { buildWorld, glowTexture } from './fps/world.js';
import { createAvatar, playerColor } from './fps/avatar.js';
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
  KeyB: 'class', KeyF: 'inspect',
};
const CROSS_COLORS = { blanc: '#ffffff', vert: '#3dff8a', cyan: '#36e6ff', jaune: '#ffe23d', rose: '#ff5cc8', rouge: '#ff3b4a' };
const CROSS_STYLES = [['croix', 'Croix'], ['croixpoint', 'Croix + point'], ['t', 'En T'], ['point', 'Point'], ['cercle', 'Cercle'], ['cerclepoint', 'Cercle + point']];
const DEFAULTS = {
  sens: 1, adsSens: 0.7, fov: 80, quality: 'haute', fullscreen: true, showFps: false, bob: true, knife: 0,
  // viseur
  crossStyle: 'croix', crossColor: '#ffffff', crossSize: 9, crossThick: 2, crossGap: 5, crossOutline: true, crossDyn: true, crossAlpha: 1,
};
const TEAM_NAMES = ['Rouges', 'Bleus'];
const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const easeOut = (k) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
// Dépasse un peu la cible avant de s'y poser (effet « ressort »).
const easeOutBack = (k) => { k = Math.min(1, Math.max(0, k)); const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

// Dessine le viseur au centre d'un canvas de 160 px. gap = écart au centre (px).
function drawCross(cv, o, gap, melee) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const S = 160;
  if (cv.width !== S * dpr) cv.width = cv.height = S * dpr;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, S, S);
  const c = S / 2, t = o.crossThick, L = o.crossSize, gp = Math.round(gap);
  const style = melee ? 'point' : o.crossStyle;
  const rects = [];
  let circle = 0;
  if (style === 'croix' || style === 'croixpoint' || style === 't') {
    const a = Math.round(c - t / 2);
    if (style !== 't') rects.push([a, c - gp - L, t, L]);
    rects.push([a, c + gp, t, L], [c - gp - L, a, L, t], [c + gp, a, L, t]);
  }
  if (style === 'cercle' || style === 'cerclepoint') circle = gp + L * 0.6;
  if (style === 'point' || style.endsWith('point')) {
    const d = Math.max(2, t + (melee ? 2 : 0));
    rects.push([Math.round(c - d / 2), Math.round(c - d / 2), d, d]);
  }
  g.globalAlpha = o.crossAlpha;
  const paint = (color, grow) => {
    g.fillStyle = color;
    for (const [x, y, w, h] of rects) g.fillRect(x - grow, y - grow, w + grow * 2, h + grow * 2);
    if (circle) {
      g.strokeStyle = color;
      g.lineWidth = Math.max(1, t * 0.75) + grow * 2;
      g.beginPath(); g.arc(c, c, circle, 0, Math.PI * 2); g.stroke();
    }
  };
  if (o.crossOutline) paint('rgba(0,0,0,0.85)', 1);
  paint(o.crossColor, 0);
}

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
  let s;
  try { s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('fps-settings') || '{}') }; } catch { s = { ...DEFAULTS }; }
  if (s.cross && CROSS_COLORS[s.cross] && s.crossColor === DEFAULTS.crossColor) s.crossColor = CROSS_COLORS[s.cross]; // ancien réglage
  delete s.cross;
  if (!KNIVES[s.knife]) s.knife = 0;
  return s;
}

export default {
  mount(root, api) {
    const settings = loadSettings();
    const saveSettings = () => localStorage.setItem('fps-settings', JSON.stringify(settings));
    document.documentElement.classList.add('fps-on'); // pas de défilement de la page

    // ---------- interface ----------
    const canvas = el('canvas', 'f-canvas');
    const hud = el('div', 'f-hud');
    const cross = el('canvas', 'f-cross');
    let crossKey = '';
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
    const fx = { tracers: [], sparks: [], decals: [], shells: [] };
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
      knife: settings.knife, inspectT: 0, inspectDur: 0, drawT: 0, team: 0, color: 0,
    };
    const remotes = new Map(); // id -> { avatar, snaps, ... }
    const info = new Map(); // id -> { name, team, color, kills, deaths }
    let mode = 'duel', M = MODES.duel, mapIndex = 0, solo = true, teamRounds = [0, 0];
    let spect = null; // coéquipier regardé quand on est éliminé (en manches)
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
    let teamColor = playerColor(0, 0);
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
        kick: 0, bob: 0, flashT: 0,
        sp: [0, 0, 0], spv: [0, 0, 0], sr: [0, 0, 0], srv: [0, 0, 0], // ressorts position / rotation
      };
      views.set(wi, v);
      return v;
    }
    function showView(wi) {
      if (view) gunScene.remove(view.holder);
      view = getView(wi);
      gunScene.add(view.holder);
    }
    // Prépare les armes en arrière-plan (les mains sont calculées une seule fois) pour éviter un à-coup au premier changement.
    let warmAlive = true;
    const warmViews = (i = 0) => {
      if (!warmAlive || i >= WEAPONS.length) return;
      getView(i);
      setTimeout(() => warmViews(i + 1), 80);
    };
    setTimeout(() => warmViews(), 1200);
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
      const lo = loadout(cls, me.knife);
      me.ammo = {};
      for (const wi of lo) me.ammo[wi] = WEAPONS[wi].mag;
      me.reloadEnd = 0;
      selectSlot(0, true);
    }
    function selectSlot(slot, instant = false) {
      const lo = loadout(me.cls, me.knife);
      const wi = lo[slot];
      if (wi == null || (wi === me.weapon && view && !instant)) return;
      stopInspect();
      if (WEAPONS[wi].knife && !instant) me.drawT = performance.now();
      me.slot = slot;
      me.weapon = wi;
      me.reloadEnd = 0;
      me.boltUntil = 0;
      me.switchEnd = performance.now() + (instant ? 0 : SWITCH_MS);
      me.nextShot = Math.max(me.nextShot, me.switchEnd);
      showView(wi);
    }

    // Inspection (touche F) : on regarde son arme sous toutes les coutures.
    function startInspect() {
      const now = performance.now();
      if (!me.alive || phase === 'over' || me.reloadEnd || now < me.switchEnd || me.ads || !view) return;
      if (me.inspectT && now - me.inspectT < me.inspectDur * 0.85) return;
      me.drawT = 0;
      me.inspectT = now;
      me.inspectDur = W().knife ? 2700 : 2300;
    }
    function stopInspect() {
      if (!me.inspectT) return;
      me.inspectT = 0;
      view?.trick?.(0, 'inspect');
    }
    function chooseKnife(k) {
      if (KNIVES[k] == null) return;
      settings.knife = k;
      saveSettings();
      me.knife = k;
      api.send({ a: 'knife', k });
      if (me.slot === 2) { me.weapon = -1; selectSlot(2); }
      renderSlots();
      renderMenu();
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
        me.jumpKick = 1;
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
      const vyBefore = me.vel[1];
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
        // Atterrissage : petit tassement de la caméra et de l'arme, proportionnel à la chute.
        const fall = Math.max(0, -vyBefore);
        if (fall > 2) { me.eyeOffset -= Math.min(0.14, fall * 0.011); me.landKick = Math.max(me.landKick || 0, Math.min(1, fall / 12)); }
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
      stopInspect();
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
        me.swingDir = -(me.swingDir || -1); // un coup de droite à gauche, le suivant en revers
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
      // Recul « à ressort » : l'arme part en arrière et se cabre, puis revient toute seule.
      const rk = w.id === 'sniper' ? 2.2 : w.id === 'pistol' ? 1.5 : 1;
      view.spv[2] += 0.9 * rk * (1 - 0.5 * me.adsK);
      view.spv[1] += 0.12 * rk;
      view.srv[0] += 4.5 * rk * (1 - 0.6 * me.adsK);
      view.srv[2] += (Math.random() - 0.5) * 3 * rk;
      if (w.id !== 'sniper') ejectShell(); // le sniper éjecte au réarmement
      me.recoil += w.recoil * (0.8 + Math.random() * 0.4) * (1 - 0.4 * me.adsK);
      me.yaw += (Math.random() - 0.5) * w.recoil * 0.4;
      me.bloom = Math.min(w.spread.bloomMax, me.bloom + w.spread.bloom);
      if (w.id === 'sniper') { me.boltUntil = now + 650; setTimeout(() => { if (view && W().id === 'sniper') ejectShell(); }, 330); } // réarmement : la lunette se baisse un instant
      if (flashLight) { flashLight.intensity = 6; flashLight.position.copy(camera.position); }
      if (me.ammo[me.weapon] === 0) startReload(now);
    }

    function startReload(now) {
      const w = W();
      if (w.melee || me.reloadEnd || me.ammo[me.weapon] === w.mag || !me.alive) return;
      stopInspect();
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
    // Douilles : éjectées à droite de l'arme, elles tombent, rebondissent et restent un peu au sol.
    const shellGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.018, 8);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xe0b040, metalness: 0.85, roughness: 0.3, emissive: 0x3a2800 });
    function ejectShell() {
      if (!view || !view.eject || !world) return;
      view.holder.updateMatrixWorld(true);
      const p = view.eject.clone();
      view.group.localToWorld(p);
      p.applyMatrix4(camera.matrixWorld);
      const q = camera.quaternion;
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), back = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
      const v = new THREE.Vector3(me.vel[0], Math.max(0, me.vel[1]), me.vel[2])
        .addScaledVector(right, 2.2 + Math.random() * 1.2).addScaledVector(up, 1.8 + Math.random()).addScaledVector(back, 0.4 + Math.random() * 0.6);
      const m = new THREE.Mesh(shellGeo, shellMat);
      m.position.copy(p);
      m.rotation.set(Math.random() * 3, Math.random() * 3, Math.PI / 2);
      const down = rayMap(map, [p.x, p.y, p.z], [0, -1, 0], 6);
      const floor = down.t <= 6 ? p.y - down.t : me.pos[1];
      world.scene.add(m);
      fx.shells.push({ m, v, floor: floor + 0.0045, spin: new THREE.Vector3((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30), life: 3 });
      if (fx.shells.length > 40) world.scene.remove(fx.shells.shift().m);
    }
    function updateShells(dt) {
      for (let i = fx.shells.length - 1; i >= 0; i--) {
        const s = fx.shells[i];
        s.life -= dt;
        if (!s.rest) {
          s.v.y -= 15 * dt;
          s.m.position.addScaledVector(s.v, dt);
          s.m.rotation.x += s.spin.x * dt; s.m.rotation.y += s.spin.y * dt; s.m.rotation.z += s.spin.z * dt;
          if (s.m.position.y < s.floor) {
            s.m.position.y = s.floor;
            if (Math.abs(s.v.y) < 1) { s.rest = true; s.m.rotation.x = 0; s.m.rotation.z = Math.PI / 2; }
            else { s.v.y *= -0.35; s.v.x *= 0.55; s.v.z *= 0.55; s.spin.multiplyScalar(0.5); }
          }
        }
        if (s.life < 0.4) s.m.scale.setScalar(Math.max(0.01, s.life / 0.4));
        if (s.life <= 0) { world.scene.remove(s.m); fx.shells.splice(i, 1); }
      }
    }
    function clearFx() {
      for (const s of fx.shells) world.scene.remove(s.m);
      fx.shells.length = 0;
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
      updateShells(dt);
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
      const kn = el('b', null, k ? k.name : '');
      const vn = el('b', null, v ? v.name : '?');
      if (k) kn.style.color = hex(playerColor(k.team, k.color));
      if (v) vn.style.color = hex(playerColor(v.team, v.color));
      row.append(kn, el('span', 'gun', (WEAPONS[w]?.name ?? '') + (head ? ' · tête' : '')), vn);
      if (!killer) row.replaceChildren(vn, el('span', 'gun', 's’est éliminé'));
      feed.prepend(row);
      setTimeout(() => row.classList.add('out'), 4000);
      setTimeout(() => row.remove(), 4600);
      while (feed.children.length > 5) feed.lastChild.remove();
    }
    function setScores(scores) {
      for (const [id, k, dd] of scores) { const p = info.get(id); if (p) { p.kills = k; p.deaths = dd; } }
      renderScores();
    }
    const teamLabel = (t) => (mode === 'duel' ? [...info.values()].find((p) => p.team === t)?.name ?? TEAM_NAMES[t] : TEAM_NAMES[t]);
    function renderScores() {
      const ids = [...info.keys()];
      const fill = (elx, title, value, pips, mine, color) => {
        elx.replaceChildren();
        elx.classList.remove('empty');
        elx.style.setProperty('--tc', hex(color));
        const txt = el('div', 'txt');
        txt.append(el('span', 'n', title + (mine ? ' (toi)' : '')));
        if (pips) {
          const row = el('div', 'pips');
          for (let i = 0; i < pips[1]; i++) row.append(el('i', i < pips[0] ? 'on' : ''));
          txt.append(row);
        }
        elx.append(txt, el('b', null, String(value)));
      };
      top.classList.toggle('ffa', !M.teams && !solo);
      if (solo) {
        scoreL.replaceChildren(el('span', null, 'Entraînement'));
        scoreL.classList.add('empty');
        scoreR.replaceChildren();
        scoreR.classList.add('empty');
      } else if (M.teams) {
        for (const t of [0, 1]) fill(t ? scoreR : scoreL, teamLabel(t), teamRounds[t], [teamRounds[t], M.roundsToWin], me.team === t, playerColor(t, 0));
      } else {
        // Chacun pour soi : moi à gauche, le meilleur des autres à droite
        const mine = info.get(api.me);
        const best = ids.filter((id) => id !== api.me).sort((a, b) => info.get(b).kills - info.get(a).kills)[0];
        if (mine) fill(scoreL, mine.name, mine.kills, null, true, playerColor(-1, mine.color));
        if (best) { const p = info.get(best); fill(scoreR, p.name, p.kills, null, false, playerColor(-1, p.color)); }
        else { scoreR.replaceChildren(); scoreR.classList.add('empty'); }
      }
      // tableau détaillé (Tab)
      const title = solo ? 'Entraînement' : M.teams ? `${M.name} : ${mode === 'duel' ? 'premier' : 'première équipe'} à ${M.roundsToWin} manches` : `${M.name} : premier à ${M.killsToWin} éliminations`;
      board.replaceChildren(el('h3', null, `${title} · ${MAPS[mapIndex].name}`));
      const head = el('div', 'row head');
      head.append(el('span', 'n', 'Joueur'), el('span', null, 'Élim.'), el('span', null, 'Morts'));
      board.append(head);
      const order = ids.sort((a, b) => {
        const pa = info.get(a), pb = info.get(b);
        return (M.teams ? pa.team - pb.team : 0) || pb.kills - pa.kills || pa.deaths - pb.deaths;
      });
      for (const id of order) {
        const p = info.get(id);
        const row = el('div', 'row' + (id === api.me ? ' me' : ''));
        const n = el('span', 'n', p.name);
        n.style.color = hex(playerColor(p.team, p.color));
        row.append(n, el('span', null, String(p.kills)), el('span', null, String(p.deaths)));
        board.append(row);
      }
    }
    function renderSlots() {
      slots.replaceChildren();
      loadout(me.cls, me.knife).forEach((wi, i) => {
        const s = el('span', i === me.slot ? 'on' : '', `${i + 1} ${WEAPONS[wi].short ?? WEAPONS[wi].name}`);
        slots.append(s);
      });
    }

    // ---------- menu (Jouer / Classe / Paramètres / Commandes) ----------
    function renderMenu() {
      menuBox.replaceChildren();
      const tabs = el('div', 'tabs');
      for (const [id, t] of [['jouer', 'Jouer'], ['classe', 'Classe'], ['viseur', 'Viseur'], ['params', 'Paramètres'], ['touches', 'Commandes']]) {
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
        body.append(el('h2', null, `Arène : ${solo ? 'Entraînement' : M.name}`));
        body.append(el('p', 'mapname', `Carte : ${MAPS[mapIndex].name}`));
        if (isTouch) body.append(el('p', 'warn', 'Ce jeu se joue sur ordinateur, avec un clavier et une souris.'));
        let goal;
        if (solo) goal = 'Tu es seul : entraîne-toi à viser et à te déplacer sur la carte. Invite des potes pour jouer pour de vrai !';
        else if (mode === 'duel') goal = `Une élimination = une manche gagnée. Le premier à ${M.roundsToWin} manches gagne.`;
        else if (M.teams) goal = `Tu es chez les ${TEAM_NAMES[me.team]}. Élimine toute l’équipe adverse pour gagner la manche (pas de réapparition pendant la manche). Première équipe à ${M.roundsToWin} manches.`;
        else goal = `Tout le monde contre tout le monde. On réapparaît 2 s après avoir été éliminé. Le premier à ${M.killsToWin} éliminations gagne (${Math.round(M.timeMs / 60000)} min max).`;
        body.append(el('p', 'goal', goal));
        const c = CLASSES[me.cls];
        const later = M.rounds && !solo ? 'à la prochaine manche' : 'à ta prochaine apparition';
        body.append(el('p', 'goal', `Classe : ${c.name}${me.nextCls !== me.cls ? ` → ${CLASSES[me.nextCls].name} ${later}` : ''} (touche B pour changer).`));
        body.append(play);
      } else if (menuTab === 'classe') {
        body.append(el('p', 'goal', M.rounds && !solo ? 'Choisis ta classe. Elle s’applique à la prochaine manche (tout de suite pendant le compte à rebours).' : 'Choisis ta classe. Elle s’applique à ta prochaine apparition.'));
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
          for (const wi of loadout(i, me.knife).slice(1)) {
            const x = el('span');
            x.append(img(wi, 'mini'), el('em', null, WEAPONS[wi].name));
            extra.append(x);
          }
          info.append(extra);
          card.append(pic, info);
          card.onclick = () => chooseClass(i);
          list.append(card);
        });
        body.append(list);
        // Choix du couteau (même dégâts, seul le style change)
        body.append(el('h3', 'sub', 'Ton couteau'));
        const kl = el('div', 'knives');
        KNIVES.forEach((wi, k) => {
          const b = el('button', 'knife' + (k === me.knife ? ' on' : ''));
          b.append(img(wi, 'kimg'), el('b', null, WEAPONS[wi].name));
          b.onclick = () => chooseKnife(k);
          kl.append(b);
        });
        body.append(kl, el('p', 'hint', 'Touche F : inspecter ton arme (et faire tourner ton couteau).'), play);
      } else if (menuTab === 'viseur') {
        renderCrossTab(body);
        body.append(play);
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
          ['R', 'Recharger'], ['F', 'Inspecter l’arme'], ['B', 'Classe et couteau'], ['Tab', 'Scores'], ['Échap', 'Menu'],
        ]) {
          const r = el('div');
          r.append(el('kbd', null, k), el('span', null, v));
          ctl.append(r);
        }
        body.append(ctl, play);
      }
    }

    // Onglet Viseur : forme, taille, écart, épaisseur, couleur, contour, aperçu en direct.
    function renderCrossTab(body) {
      const wrap = el('div', 'crosstab');
      const prev = el('div', 'crossprev');
      const pc = el('canvas');
      prev.append(pc);
      const redraw = () => { drawCross(pc, settings, settings.crossGap, false); crossKey = ''; saveSettings(); };
      const ctl = el('div', 'crossctl');
      const styles = el('div', 'chips');
      for (const [v, t] of CROSS_STYLES) {
        const b = el('button', 'chip' + (settings.crossStyle === v ? ' on' : ''), t);
        b.onclick = () => { settings.crossStyle = v; redraw(); for (const x of styles.children) x.classList.toggle('on', x === b); };
        styles.append(b);
      }
      ctl.append(el('span', 'lbl', 'Forme'), styles);
      const colors = el('div', 'chips colors');
      const picker = el('input');
      picker.type = 'color';
      picker.value = settings.crossColor;
      picker.title = 'Couleur perso';
      const mark = () => { for (const x of colors.querySelectorAll('.sw')) x.classList.toggle('on', x.dataset.c === settings.crossColor); };
      for (const [name, c] of Object.entries(CROSS_COLORS)) {
        const b = el('button', 'sw');
        b.style.background = c;
        b.dataset.c = c;
        b.title = name;
        b.onclick = () => { settings.crossColor = c; picker.value = c; mark(); redraw(); };
        colors.append(b);
      }
      picker.oninput = () => { settings.crossColor = picker.value; mark(); redraw(); };
      colors.append(picker);
      mark();
      ctl.append(el('span', 'lbl', 'Couleur'), colors);
      const slider = (label, key, min, max, step, fmt = (v) => String(v)) => {
        const row = el('label', 'set');
        const val = el('span', 'val', fmt(settings[key]));
        const r = el('input');
        r.type = 'range'; r.min = String(min); r.max = String(max); r.step = String(step); r.value = String(settings[key]);
        r.oninput = () => { settings[key] = Number(r.value); val.textContent = fmt(settings[key]); redraw(); };
        row.append(el('span', null, label), r, val);
        return row;
      };
      const toggle = (label, key) => {
        const row = el('label', 'set check');
        const c = el('input');
        c.type = 'checkbox';
        c.checked = !!settings[key];
        c.onchange = () => { settings[key] = c.checked; redraw(); };
        row.append(el('span', null, label), c);
        return row;
      };
      ctl.append(
        slider('Longueur', 'crossSize', 2, 24, 1, (v) => `${v} px`),
        slider('Écart', 'crossGap', 0, 20, 1, (v) => `${v} px`),
        slider('Épaisseur', 'crossThick', 1, 6, 1, (v) => `${v} px`),
        slider('Opacité', 'crossAlpha', 0.2, 1, 0.05, (v) => `${Math.round(v * 100)} %`),
        toggle('Contour noir', 'crossOutline'),
        toggle('S’écarte quand on bouge ou qu’on tire', 'crossDyn'),
      );
      const reset = el('button', 'btn small', 'Viseur par défaut');
      reset.onclick = () => {
        for (const k of Object.keys(DEFAULTS)) if (k.startsWith('cross')) settings[k] = DEFAULTS[k];
        redraw();
        renderMenu();
      };
      ctl.append(reset);
      wrap.append(prev, ctl);
      body.append(wrap);
      redraw();
    }

    function chooseClass(i) {
      if (!CLASSES[i]) return;
      me.nextCls = i;
      api.send({ a: 'cls', c: i });
      renderMenu();
    }

    function applySettings(quality = false) {
      crossKey = '';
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
      const avatar = createAvatar(playerColor(p.team, p.color), p.name);
      world.scene.add(avatar.root);
      avatar.root.position.set(p.pos[0], p.pos[1], p.pos[2]);
      remotes.set(p.id, { ...avatar, id: p.id, snaps: [], alive: p.alive, last: new THREE.Vector3(...p.pos), speed: 0, protectUntil: 0, crouch: false, pitch: 0 });
      avatar.setDead(!p.alive);
      avatar.setWeapon(loadout(p.cls ?? 0, p.knife ?? 0)[0]);
    }
    function dropRemote(id) {
      const r = remotes.get(id);
      if (r) { world?.scene.remove(r.root); r.dispose(); remotes.delete(id); }
      if (spect === id) spect = null;
    }

    function setPhase(p, r, inMs) {
      phase = p;
      if (r) round = r;
      phaseEnd = inMs ? performance.now() + inMs : 0;
      if (p === 'countdown') { roundMsg = null; clearFx(); stopSpectate(); }
    }

    function onInit(d) {
      mode = MODES[d.mode] ? d.mode : 'duel';
      M = MODES[mode];
      mapIndex = MAPS[d.map] ? d.map : 0;
      solo = !!d.solo;
      teamRounds = d.teamRounds || [0, 0];
      setupWorld(mapIndex);
      setPhase(d.phase, d.round, d.phaseIn);
      for (const p of d.players) {
        info.set(p.id, { name: p.name, team: p.team, color: p.color, kills: p.kills, deaths: p.deaths });
        if (p.id === api.me) {
          me.pos = [...p.pos];
          me.vel = [0, 0, 0];
          me.yaw = p.yaw;
          me.pitch = 0;
          me.seq = p.seq;
          me.alive = p.alive;
          me.hp = p.hp;
          me.nextCls = p.nextCls;
          me.team = p.team;
          me.color = p.color;
          const col = playerColor(p.team, p.color);
          if (teamColor !== col) { teamColor = col; resetViews(); }
          if (p.knife !== me.knife) api.send({ a: 'knife', k: me.knife }); // couteau choisi dans les réglages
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
        stopSpectate();
        applyLoadout(d.cls ?? me.cls);
        renderSlots();
        if (!locked) renderMenu();
        return;
      }
      const r = remotes.get(d.id);
      if (!r) return;
      r.alive = true;
      r.setDead(false);
      r.snaps = [{ t: performance.now(), pos: [...d.pos], yaw: d.yaw, pitch: 0, crouch: false, w: loadout(d.cls ?? 0, d.knife ?? 0)[0] }];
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
          teamRounds = d.teamRounds || teamRounds;
          setScores(d.scores);
          const mine = d.team === me.team;
          const text = d.team === null ? 'Égalité' : mine ? 'Manche gagnée !' : 'Manche perdue';
          const who = d.team === null ? '' : mode === 'duel' ? `${teamLabel(d.team)} remporte` : `Les ${TEAM_NAMES[d.team]} remportent`;
          roundMsg = { text, cls: d.team === null ? '' : mine ? 'win' : 'lose', sub: d.last ? 'Fin de la partie…' : d.team !== null ? `${who} la manche ${d.round}` : 'Personne ne marque' };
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
            stopInspect();
            me.killer = d.killer && d.killer !== api.me ? info.get(d.killer)?.name ?? '' : '';
            firing = fireQueued = false;
          } else {
            const r = remotes.get(d.victim);
            if (r) { r.alive = false; r.setDead(true); }
            if (spect === d.victim) stopSpectate();
          }
          break;
        }
        case 'left': {
          dropRemote(d.id);
          info.delete(d.id);
          renderScores();
          break;
        }
        case 'over': {
          if (d.teamRounds) teamRounds = d.teamRounds;
          setScores(d.scores);
          phase = 'over';
          over = { winner: d.winner, team: d.team };
          stopSpectate();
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
          r.pitch = a.pitch + (b.pitch - a.pitch) * k;
          r.setAim(r.pitch);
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
      const bobOn = settings.bob ? 1 : 0.3;
      const moving = me.grounded && me.slideT <= 0 ? Math.min(1, speed / MOVE.speed) * bobOn : 0;
      v.bob += dt * (2.2 + speed * 1.05);
      v.kick = Math.max(0, v.kick - dt * (w.id === 'sniper' ? 5 : 12));
      me.swingT = Math.max(0, me.swingT - dt * 3.2);
      const a = me.adsK, free = 1 - 0.85 * a;

      // --- Ressorts : l'arme « traîne » derrière les mouvements puis revient en place, avec un léger rebond.
      const sx = Math.sin(me.yaw), cx = Math.cos(me.yaw);
      const vRight = me.vel[0] * cx - me.vel[2] * sx; // vitesse vers la droite (repère du joueur)
      const vFwd = -me.vel[0] * sx - me.vel[2] * cx;
      const turn = dt > 0 ? (mouseDX * BASE_SENS * settings.sens) / dt : 0; // rad/s
      const look = dt > 0 ? (mouseDY * BASE_SENS * settings.sens) / dt : 0;
      const lim = (x, m) => Math.max(-m, Math.min(m, x));
      const tp = [
        (lim(-turn * 0.006, 0.035) - vRight * 0.0025) * free,
        (lim(look * 0.004, 0.025) + (me.grounded ? 0 : lim(-me.vel[1] * 0.0035, 0.03))) * free,
        (vFwd > 0 ? vFwd * 0.0022 : 0) * free,
      ];
      const tr = [
        lim(look * 0.02, 0.09) * free,
        lim(-turn * 0.03, 0.14) * free,
        (lim(turn * 0.02, 0.1) - vRight * 0.012) * free,
      ];
      if (me.landKick) { v.spv[1] -= 0.55 * me.landKick; v.srv[0] -= 2.5 * me.landKick; me.landKick = 0; }
      if (me.jumpKick) { v.spv[1] -= 0.25; v.srv[0] += 1.2; me.jumpKick = 0; }
      const K = 210, C = 2 * 0.58 * Math.sqrt(K); // raideur, amortissement (un peu sous-amorti = vivant)
      for (let i = 0; i < 3; i++) {
        v.spv[i] += (K * (tp[i] - v.sp[i]) - C * v.spv[i]) * dt;
        v.sp[i] += v.spv[i] * dt;
        v.srv[i] += (K * (tr[i] - v.sr[i]) - C * v.srv[i]) * dt;
        v.sr[i] += v.srv[i] * dt;
      }

      // --- Changement d'arme : elle remonte du bas en tournant et se pose avec un petit rebond.
      const drawK = clamp01((me.switchEnd - now) / SWITCH_MS); // 1 = arme encore baissée
      const dk = 1 - easeOutBack(1 - drawK);
      // --- Rechargement : l'arme plonge hors de l'écran en pivotant, puis remonte.
      let rk = 0;
      if (me.reloadEnd) {
        const t = clamp01(1 - (me.reloadEnd - now) / w.reloadMs);
        rk = t < 0.7 ? ease(t / 0.24) : 1 - easeOutBack((t - 0.7) / 0.3);
      }
      // --- Coup de couteau : arc rapide puis retour plus lent, une fois à droite, une fois en revers.
      const sp = 1 - me.swingT;
      const swing = me.swingT > 0 ? (sp < 0.38 ? easeOut(sp / 0.38) : 1 - ease((sp - 0.38) / 0.62)) : 0;
      const sd = me.swingDir || 1;
      // entaille en travers de l'écran (sd > 0) ou estoc vers l'avant (sd < 0)
      const S = sd > 0 ? [-0.11, 0.025, -0.02, 0.1, 0.75, -0.55] : [-0.05, 0.04, -0.09, 0.35, 0.3, 0.35];

      // Inspection : on amène l'arme au centre et on la tourne ; le couteau fait son tour.
      let ins = 0, it = 0;
      if (me.inspectT) {
        it = (now - me.inspectT) / me.inspectDur;
        if (it >= 1 || me.ads || !me.alive) { stopInspect(); it = 0; } else ins = ease(Math.min(it / 0.15, (1 - it) / 0.15, 1));
      }
      if (v.trick) {
        if (me.inspectT) v.trick(clamp01((it - 0.18) / 0.62), 'inspect');
        else if (me.drawT) {
          const k = (now - me.drawT) / 650;
          v.trick(clamp01(k), 'draw');
          if (k >= 1) me.drawT = 0;
        }
      }
      const p = v.hip.clone().lerp(v.ads, a);
      if (ins) {
        if (w.knife) p.add(new THREE.Vector3(-0.045 * ins, 0.045 * ins, -0.01 * ins));
        else p.add(new THREE.Vector3(-0.05 * ins, 0.03 * ins, 0.04 * ins));
      }
      // Balancement de marche en « 8 » + respiration au repos
      const breath = Math.sin(now * 0.0016) * 0.0025 * (1 - moving) * free;
      p.x += (Math.sin(v.bob) * 0.013 * moving) * free + v.sp[0] + dk * 0.05 + rk * 0.03 + swing * S[0];
      p.y += (-Math.abs(Math.sin(v.bob)) * 0.011 * moving + breath) * free + v.sp[1] - dk * 0.3 - rk * 0.3 + swing * S[1];
      p.z += v.sp[2] + rk * 0.04 + swing * S[2];
      p.z += v.kick * (w.id === 'sniper' ? 0.02 : 0.01) * (1 - 0.5 * a);
      v.holder.position.copy(p);
      // Rotation d'inspection : couteau tourné pour montrer la lame, arme penchée d'un côté puis de l'autre.
      const side = Math.cos(Math.PI * clamp01((it - 0.2) / 0.6));
      const sway = Math.sin(it * Math.PI * 3) * 0.12;
      const insX = w.knife ? (-0.2 + sway * 0.5) * ins : -0.12 * ins;
      const insY = w.knife ? (1.3 + sway) * ins : 0.75 * ins;
      const insZ = w.knife ? (0.3 + sway * 0.6) * ins : 0.5 * side * ins;
      const bobRoll = Math.sin(v.bob) * 0.025 * moving * free;
      v.holder.rotation.set(
        (v.cfg.rotX || 0) + v.sr[0] - rk * 0.6 - dk * 0.9 + swing * S[3] + insX,
        v.cfg.rotY * (1 - a) + v.sr[1] + rk * 0.3 + dk * 0.25 + swing * S[4] + insY,
        (v.cfg.rotZ || 0) + v.sr[2] + bobRoll + rk * 0.75 + dk * 0.35 + (me.slideT > 0 ? 0.22 : 0) * (1 - a) + swing * S[5] + insZ,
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
      const gap = Math.min(60, settings.crossGap + (settings.crossDyn ? currentSpread() * 600 - 3 : 0));
      const key = `${Math.round(Math.max(0, gap))}|${!!w.melee}`;
      if (key !== crossKey) { crossKey = key; drawCross(cross, settings, Math.max(0, gap), !!w.melee); }
      cross.classList.toggle('hidden', !me.alive || phase === 'over' || (!w.scope && me.adsK > 0.6) || scoped);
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
      roundLbl.textContent = solo ? 'Entraînement' : M.rounds ? `Manche ${round}` : M.name;
      clock.textContent = phase === 'play' ? (phaseEnd ? fmtClock(left) : '∞') : phase === 'countdown' ? (solo ? '∞' : fmtClock(M.rounds ? M.roundMs : M.timeMs)) : '0:00';
      clockBox.classList.toggle('low', phase === 'play' && phaseEnd > 0 && left < 20000);

      let msg = '', sub = '', cls = '';
      if (phase === 'over' && over) {
        const tie = M.teams ? over.team == null : over.winner == null;
        const won = M.teams ? over.team === me.team : over.winner === api.me;
        msg = tie ? 'Égalité !' : won ? 'Victoire !' : 'Défaite';
        cls = tie ? '' : won ? 'win' : 'lose';
        if (!tie && !won) sub = mode === 'equipes' ? `Les ${TEAM_NAMES[over.team]} gagnent la partie` : `${info.get(over.winner)?.name ?? ''} gagne la partie`;
        else sub = 'Retour au salon dans un instant…';
      } else if (phase === 'roundEnd' && roundMsg) {
        msg = roundMsg.text; cls = roundMsg.cls; sub = roundMsg.sub;
      } else if (phase === 'countdown') {
        const s = Math.ceil(left / 1000);
        msg = s > 0 ? String(s) : 'Combattez !';
        const what = solo ? 'Entraînement' : M.rounds ? `Manche ${round}` : `Premier à ${M.killsToWin} éliminations`;
        sub = `${what} · ${CLASSES[me.cls].name} · B pour changer de classe`;
      } else if (!me.alive) {
        msg = spect ? '' : 'Éliminé';
        sub = (me.killer ? `Éliminé par ${me.killer}` : '') + (me.respawnAt ? ` · retour dans ${Math.max(0, Math.ceil((me.respawnAt - now) / 1000))} s` : '');
        if (spect) sub = `Tu regardes ${info.get(spect)?.name ?? ''}${me.killer ? ` · éliminé par ${me.killer}` : ''}`;
      } else if (now < me.protectUntil) {
        sub = 'Protégé quelques instants';
      }
      center.replaceChildren();
      if (msg) center.append(el('b', cls, msg));
      if (sub) center.append(el('span', null, sub));
      board.classList.toggle('hidden', !(keys.score || phase === 'over'));
    }

    // ---------- spectateur ----------
    function stopSpectate() {
      if (!spect) return;
      const r = remotes.get(spect);
      if (r) r.root.visible = true;
      spect = null;
    }
    function updateSpectate(now) {
      if (me.alive || !M.rounds || solo || phase === 'over' || now - me.deathAt < 1500) { if (me.alive) stopSpectate(); return; }
      if (spect && remotes.get(spect)?.alive) return;
      stopSpectate();
      const mate = [...remotes.values()].find((r) => r.alive && info.get(r.id)?.team === me.team);
      if (!mate) return;
      spect = mate.id;
      mate.root.visible = false; // on est « dans sa tête »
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
      updateRemotes(dt, now);
      updateSpectate(now);
      const sp = spect && remotes.get(spect);
      if (sp) {
        // Éliminé en manches : on regarde un coéquipier encore en vie.
        camera.position.set(sp.root.position.x, sp.root.position.y + (sp.crouch ? PLAYER.crouchEye : PLAYER.eye), sp.root.position.z);
        camera.rotation.set(sp.pitch, sp.root.rotation.y, 0);
      } else {
        camera.position.set(me.pos[0], me.pos[1] + eye, me.pos[2]);
        camera.rotation.set(me.pitch + me.recoil, me.yaw, roll + (me.slideT > 0 ? 0.04 : 0));
      }
      camera.updateMatrixWorld();
      world.follow?.(camera.position.x, camera.position.z);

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
      if (k === 'inspect' && locked) startInspect();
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
        me, remotes, keys, lock, camera, openMenu, chooseClass, chooseKnife, selectSlot, startInspect, settings,
        get mode() { return mode; }, get spect() { return spect; }, get teamRounds() { return teamRounds; },
        setFiring: (v) => { firing = v; if (v) fireQueued = true; }, setAds: (v) => { firing2 = v; },
        look: (dx, dy) => { mouseDX += dx; mouseDY += dy; },
        get phase() { return phase; }, get round() { return round; }, info,
      };
    }

    return {
      onMessage: onMsg,
      unmount() {
        cancelAnimationFrame(raf);
        warmAlive = false;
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
          for (const m of [o.material].flat()) { if (!m) continue; m.map?.dispose?.(); m.dispose(); }
        });
        roomEnv.dispose();
        pmrem.dispose();
        renderer.dispose();
      },
    };
  },
};

// Arène : FPS en duel. Commandes : ZQSD/WASD ou flèches, souris pour viser, clic pour tirer,
// clic droit pour viser à la lunette, Maj/C pour s'accroupir (glissade en courant),
// Espace pour sauter (maintenu = sauts enchaînés), R pour recharger, Tab pour les scores, Échap pour le menu.
import * as THREE from '../../vendor/three.min.js';
import { MAPS, PLAYER, WEAPON, RULES, rayMap, rayPlayer } from './fps/shared.js';
import { buildWorld, glowTexture } from './fps/world.js';
import { createAvatar, TEAM_COLORS } from './fps/avatar.js';

// Physique du joueur (mètres, secondes)
const MOVE = {
  speed: 8.2, // vitesse max au sol
  crouchSpeed: 3.6, // accroupi
  adsSpeed: 5.6, // en visant
  accel: 12,
  airAccel: 16,
  airSteer: 1.8,
  airSpeed: 1.2, // contrôle en l'air (permet de « straffer » en sautant)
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
const FOV = 78, ADS_FOV = 52;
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
};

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

export default {
  mount(root, api) {
    // ---------- réglages ----------
    const settings = {
      sens: Number(localStorage.getItem('fps-sens')) || 1,
      quality: localStorage.getItem('fps-quality') || 'haute',
    };

    // ---------- interface ----------
    const canvas = el('canvas', 'f-canvas');
    const hud = el('div', 'f-hud');
    const cross = el('div', 'f-cross');
    for (let i = 0; i < 4; i++) cross.append(el('i'));
    const hitm = el('div', 'f-hit');
    for (let i = 0; i < 4; i++) hitm.append(el('i'));
    const vignette = el('div', 'f-vignette');
    const dmgRing = el('div', 'f-dmg');
    const top = el('div', 'f-top');
    const clock = el('div', 'f-clock', '5:00');
    const scoreL = el('div', 'f-score a');
    const scoreR = el('div', 'f-score b');
    top.append(scoreL, clock, scoreR);
    const feed = el('div', 'f-feed');
    const center = el('div', 'f-center');
    const health = el('div', 'f-health');
    const hpNum = el('b', null, '100');
    const hpBar = el('div', 'bar');
    const hpFill = el('div');
    hpBar.append(hpFill);
    health.append(el('span', 'ico', '+'), hpNum, hpBar);
    const ammo = el('div', 'f-ammo');
    const ammoNum = el('b', null, '30');
    const ammoMax = el('span', null, `/ ${WEAPON.mag}`);
    const ammoHint = el('div', 'hint');
    ammo.append(el('div', 'wname', WEAPON.name), ammoNum, ammoMax, ammoHint);
    const board = el('div', 'f-board hidden');
    hud.append(vignette, dmgRing, cross, hitm, top, feed, center, health, ammo, board);

    const menu = el('div', 'f-menu');
    const menuBox = el('div', 'box');
    menu.append(menuBox);
    root.append(canvas, hud, menu);

    // ---------- 3D ----------
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: settings.quality === 'haute', powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = settings.quality === 'haute';
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.autoClear = false;
    const camera = new THREE.PerspectiveCamera(78, 1, 0.05, 500);
    camera.rotation.order = 'YXZ';

    // Arme en main : scène séparée dessinée par-dessus (ne rentre jamais dans les murs).
    const gunScene = new THREE.Scene();
    const gunCam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
    gunScene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3328, 1.6));
    const gunSun = new THREE.DirectionalLight(0xfff0d8, 2);
    gunSun.position.set(1, 2, 1);
    gunScene.add(gunSun);

    let world = null;
    let map = null;
    const fx = { tracers: [], sparks: [], decals: [] };
    const glowTex = glowTexture();
    const bloodTex = glowTexture('rgba(255,90,90,1)', 'rgba(160,0,0,0)');
    let flashLight = null;
    const gun = buildGun();
    gunScene.add(gun.group);

    // ---------- état ----------
    const me = {
      pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, pitch: 0, recoil: 0,
      grounded: false, alive: true, hp: PLAYER.maxHp, seq: 0,
      ammo: WEAPON.mag, reloadEnd: 0, nextShot: 0, bloom: 0, protectUntil: 0,
      eyeOffset: 0, deathAt: 0, killer: '', respawnAt: 0,
      crouch: false, crouchK: 0, slideT: 0, slideReady: true, ads: false, adsK: 0,
    };
    const remotes = new Map(); // id -> { avatar, snaps, name, slot, last }
    const info = new Map(); // id -> { name, slot, kills, deaths }
    const keys = {};
    let firing = false;
    let firing2 = false; // clic droit : viser
    let locked = false;
    let phase = 'countdown';
    let startAt = 0, endAt = 0;
    let over = null;
    let raf = 0, lastFrame = 0, sendTimer = 0;
    let hitTimer = 0, dmgTimer = 0;

    const isTouch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
    // Mode test (adresse avec ?fpstest) : pas besoin de capturer la souris, état visible dans la console.
    const TEST = new URLSearchParams(location.search).has('fpstest');

    // ---------- arme en main ----------
    function buildGun() {
      const group = new THREE.Group();
      const body = new THREE.MeshStandardMaterial({ color: 0x4a5063, roughness: 0.5, metalness: 0.1 });
      const dark = new THREE.MeshStandardMaterial({ color: 0x272a35, roughness: 0.6, metalness: 0.1 });
      const accent = new THREE.MeshStandardMaterial({ color: 0x7c5cff, roughness: 0.4, metalness: 0.05, emissive: 0x3a1fa8, emissiveIntensity: 0.3 });
      const dot = new THREE.MeshBasicMaterial({ color: 0xff3048 });
      const part = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); group.add(m); return m; };
      part(new THREE.BoxGeometry(0.08, 0.11, 0.42), body, 0, 0, 0);
      part(new THREE.BoxGeometry(0.07, 0.07, 0.26), accent, 0, 0.005, -0.3);
      const barrel = part(new THREE.CylinderGeometry(0.016, 0.016, 0.22, 10), dark, 0, 0.015, -0.52);
      barrel.rotation.x = Math.PI / 2;
      part(new THREE.BoxGeometry(0.055, 0.15, 0.08), accent, 0, -0.12, -0.04);
      part(new THREE.BoxGeometry(0.06, 0.12, 0.06), dark, 0, -0.1, 0.13);
      part(new THREE.BoxGeometry(0.07, 0.09, 0.18), dark, 0, -0.02, 0.27);
      part(new THREE.BoxGeometry(0.05, 0.05, 0.1), dark, 0, 0.085, -0.02);
      part(new THREE.BoxGeometry(0.012, 0.012, 0.012), dot, 0, 0.11, -0.04);
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      flash.position.set(0, 0.015, -0.68);
      flash.scale.set(0.22, 0.22, 1);
      flash.visible = false;
      group.add(flash);
      group.position.set(0.2, -0.19, -0.42);
      group.scale.setScalar(0.78);
      return { group, flash, base: group.position.clone(), kick: 0, swayX: 0, swayY: 0, bob: 0, flashT: 0 };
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
      const canMove = me.alive && phase !== 'over';
      const f = canMove ? (keys.f ? 1 : 0) - (keys.b ? 1 : 0) : 0;
      const s = canMove ? (keys.r ? 1 : 0) - (keys.l ? 1 : 0) : 0;
      const sy = Math.sin(me.yaw), cy = Math.cos(me.yaw);
      let wx = -sy * f + cy * s, wz = -cy * f - sy * s;
      const wl = Math.hypot(wx, wz);
      if (wl > 0) { wx /= wl; wz /= wl; }

      // Accroupi : on ne se relève que s'il y a la place au-dessus.
      const wantCrouch = canMove && !!keys.crouch;
      if (!keys.crouch) me.slideReady = true;
      if (wantCrouch) me.crouch = true;
      else if (me.crouch && !blockedAt(me.pos[0], me.pos[1], me.pos[2], PLAYER.height)) me.crouch = false;
      if (!me.crouch) me.slideT = 0;

      const sp = Math.hypot(me.vel[0], me.vel[2]);
      // Glissade : s'accroupir en pleine course (ou en retombant d'un saut)
      if (me.grounded && me.crouch && me.slideReady && sp > MOVE.slideMin) {
        me.slideReady = false;
        me.slideT = MOVE.slideTime;
        const k = (sp + MOVE.slideBoost) / sp;
        me.vel[0] *= k; me.vel[2] *= k;
      }
      me.slideT = Math.max(0, me.slideT - dt);

      const wasGrounded = me.grounded;
      if (me.grounded && canMove && keys.jump) {
        // Saut (sans friction le jour où l'on retombe : sauts enchaînés = on garde sa vitesse)
        me.vel[1] = MOVE.jump;
        me.grounded = false;
        me.slideT = 0;
        if (wl > 0) accelerate(wx, wz, MOVE.airSpeed, MOVE.airAccel, dt);
      } else if (me.grounded) {
        if (sp > 0) {
          const fr = me.slideT > 0 ? MOVE.slideFriction : MOVE.friction;
          const drop = Math.max(sp, MOVE.stopSpeed) * fr * dt;
          const k = Math.max(0, sp - drop) / sp;
          me.vel[0] *= k; me.vel[2] *= k;
        }
        const max = me.slideT > 0 ? 0 : me.crouch ? MOVE.crouchSpeed : me.ads ? MOVE.adsSpeed : MOVE.speed;
        if (wl > 0 && max > 0) accelerate(wx, wz, max, MOVE.accel, dt);
      } else if (wl > 0) {
        accelerate(wx, wz, MOVE.speed, MOVE.airSteer, dt); // avancer en l'air jusqu'à la vitesse de course
        accelerate(wx, wz, MOVE.airSpeed, MOVE.airAccel, dt); // + gain en straffant (sauts enchaînés)
      }
      const hs = Math.hypot(me.vel[0], me.vel[2]);
      if (hs > MOVE.maxHoriz) { me.vel[0] *= MOVE.maxHoriz / hs; me.vel[2] *= MOVE.maxHoriz / hs; }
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
      if (me.pos[1] < -20) { me.pos = [0, 3, 0]; me.vel = [0, 0, 0]; } // sécurité
    }

    // ---------- tir ----------
    function aimDir(spread) {
      const pitch = me.pitch + me.recoil;
      const d = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(pitch, me.yaw, 0, 'YXZ'));
      if (spread > 0) {
        const r = Math.sqrt(Math.random()) * spread, a = Math.random() * Math.PI * 2;
        const right = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(pitch, me.yaw, 0, 'YXZ'));
        const up = new THREE.Vector3(0, 1, 0).applyEuler(new THREE.Euler(pitch, me.yaw, 0, 'YXZ'));
        d.addScaledVector(right, Math.cos(a) * r).addScaledVector(up, Math.sin(a) * r).normalize();
      }
      return d;
    }
    function currentSpread() {
      const speed = Math.hypot(me.vel[0], me.vel[2]);
      const base = 0.004 + Math.min(1, speed / MOVE.speed) * 0.018 + (me.grounded ? 0 : 0.045) + me.bloom;
      return base * (1 - 0.65 * me.adsK) * (me.crouch && me.slideT <= 0 ? 0.8 : 1);
    }
    const eyeHeight = () => PLAYER.eye + (PLAYER.crouchEye - PLAYER.eye) * me.crouchK;
    function muzzleWorld() {
      return new THREE.Vector3(0.17, -0.13, -0.85).applyQuaternion(camera.quaternion).add(camera.position);
    }

    function tryFire(now) {
      if (!firing || !locked || !me.alive || phase !== 'play' || now < me.nextShot) return;
      if (me.reloadEnd) return;
      if (me.ammo <= 0) { startReload(now); return; }
      me.ammo -= 1;
      me.nextShot = now + WEAPON.fireDelay;
      const d = aimDir(currentSpread());
      const o = [me.pos[0], me.pos[1] + eyeHeight(), me.pos[2]];
      api.send({ a: 'shot', o: o.map((v) => +v.toFixed(3)), d: [d.x, d.y, d.z].map((v) => +v.toFixed(4)) });

      // Effet local immédiat (le serveur confirme les touches).
      const dir = [d.x, d.y, d.z];
      const wall = rayMap(map, o, dir, WEAPON.range);
      let endT = Math.min(wall.t, WEAPON.range), flesh = false;
      for (const r of remotes.values()) {
        if (!r.alive) continue;
        const h = rayPlayer(o, dir, [r.root.position.x, r.root.position.y, r.root.position.z], r.crouch);
        if (h && h.t < endT) { endT = h.t; flesh = true; }
      }
      const end = new THREE.Vector3(o[0] + dir[0] * endT, o[1] + dir[1] * endT, o[2] + dir[2] * endT);
      addTracer(muzzleWorld(), end);
      if (flesh) addSparks(end, null, true);
      else if (wall.t <= WEAPON.range) { addSparks(end, wall.n, false); addDecal(end, wall.n); }

      gun.kick = 1;
      gun.flashT = 0.05;
      me.recoil += (0.014 + Math.random() * 0.006) * (1 - 0.4 * me.adsK);
      me.yaw += (Math.random() - 0.5) * 0.006;
      me.bloom = Math.min(0.045, me.bloom + 0.007);
      if (flashLight) { flashLight.intensity = 6; flashLight.position.copy(camera.position); }
      if (me.ammo === 0) startReload(now);
    }

    function startReload(now) {
      if (me.reloadEnd || me.ammo === WEAPON.mag || !me.alive) return;
      me.reloadEnd = now + WEAPON.reloadMs;
    }

    // ---------- effets ----------
    const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 6, 1, true);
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
    const decalGeo = new THREE.CircleGeometry(0.06, 10);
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
    function addFeed(killer, victim, head) {
      const row = el('div', 'row');
      const k = info.get(killer), v = info.get(victim);
      const kn = el('b', 's' + (k?.slot ?? 0), k ? k.name : '');
      const vn = el('b', 's' + (v?.slot ?? 0), v ? v.name : '?');
      row.append(kn, el('span', 'gun', head ? '⌖ tête' : '▸'), vn);
      if (!killer) row.replaceChildren(vn, el('span', 'gun', 's’est éliminé'));
      feed.prepend(row);
      setTimeout(() => row.classList.add('out'), 4000);
      setTimeout(() => row.remove(), 4600);
      while (feed.children.length > 5) feed.lastChild.remove();
    }
    function renderScores() {
      const ids = [...info.keys()].sort((a, b) => info.get(a).slot - info.get(b).slot);
      const box = (id, elx) => {
        elx.replaceChildren();
        if (!id) { elx.classList.add('empty'); elx.append(el('span', null, 'Entraînement')); return; }
        const p = info.get(id);
        elx.classList.remove('empty');
        elx.append(el('span', 'n', p.name + (id === api.me ? ' (toi)' : '')), el('b', null, String(p.kills)));
      };
      box(ids[0], scoreL);
      box(ids[1], scoreR);
      // tableau détaillé (Tab)
      board.replaceChildren(el('h3', null, `Duel : premier à ${RULES.killsToWin}`));
      for (const id of ids) {
        const p = info.get(id);
        const row = el('div', 'row s' + p.slot);
        row.append(el('span', 'n', p.name), el('span', null, `${p.kills} élim.`), el('span', null, `${p.deaths} morts`));
        board.append(row);
      }
    }

    function renderMenu() {
      menuBox.replaceChildren();
      menuBox.append(el('h2', null, 'Arène : Duel'));
      if (isTouch) {
        menuBox.append(el('p', 'warn', 'Ce jeu se joue sur ordinateur, avec un clavier et une souris.'));
      }
      menuBox.append(el('p', 'goal', `Le premier à ${RULES.killsToWin} éliminations gagne (5 min max).`));
      const play = el('button', 'btn primary big', locked ? 'Reprendre' : 'Cliquer pour jouer');
      play.onclick = () => lock();
      menuBox.append(play);
      const ctl = el('div', 'controls');
      for (const [k, v] of [['ZQSD / WASD', 'Se déplacer'], ['Souris', 'Viser'], ['Clic gauche', 'Tirer'], ['Clic droit', 'Viser'], ['Espace', 'Sauter (maintenu : enchaîner)'], ['Maj / C', "S'accroupir · glisser en courant"], ['R', 'Recharger'], ['Tab', 'Scores'], ['Échap', 'Menu']]) {
        const r = el('div');
        r.append(el('kbd', null, k), el('span', null, v));
        ctl.append(r);
      }
      menuBox.append(ctl);
      const sens = el('label', 'set');
      const sv = el('span', null, settings.sens.toFixed(2));
      const range = el('input');
      range.type = 'range'; range.min = '0.2'; range.max = '3'; range.step = '0.05'; range.value = String(settings.sens);
      range.oninput = () => { settings.sens = Number(range.value); sv.textContent = settings.sens.toFixed(2); localStorage.setItem('fps-sens', range.value); };
      sens.append(el('span', null, 'Sensibilité'), range, sv);
      const q = el('label', 'set');
      const sel = el('select');
      for (const [v, t] of [['haute', 'Haute (ombres)'], ['basse', 'Basse (PC lent)']]) {
        const o = el('option', null, t); o.value = v; if (v === settings.quality) o.selected = true; sel.append(o);
      }
      sel.onchange = () => { settings.quality = sel.value; localStorage.setItem('fps-quality', sel.value); applyQuality(); };
      q.append(el('span', null, 'Qualité'), sel);
      menuBox.append(sens, q);
    }

    function applyQuality() {
      const high = settings.quality === 'haute';
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 0.85));
      renderer.shadowMap.enabled = high;
      world?.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      resize();
    }

    function lock() {
      if (TEST) { locked = true; menu.classList.add('hidden'); return; }
      if (isTouch) return;
      const p = canvas.requestPointerLock?.();
      if (p && p.catch) p.catch(() => {});
    }

    // ---------- réseau ----------
    function setupWorld(mapIndex) {
      if (world) return;
      map = MAPS[mapIndex];
      world = buildWorld(map, settings.quality);
      flashLight = new THREE.PointLight(0xffc66b, 0, 9, 2);
      world.scene.add(flashLight);
      applyQuality();
    }

    function ensureRemote(p) {
      if (p.id === api.me || remotes.has(p.id)) return;
      const avatar = createAvatar(TEAM_COLORS[p.slot % 2], p.name);
      world.scene.add(avatar.root);
      avatar.root.position.set(p.pos[0], p.pos[1], p.pos[2]);
      remotes.set(p.id, { ...avatar, snaps: [], alive: p.alive, last: new THREE.Vector3(...p.pos), speed: 0, protectUntil: 0 });
      avatar.setDead(!p.alive);
    }

    function onInit(d) {
      setupWorld(d.map);
      phase = d.phase;
      const now = performance.now();
      startAt = now + d.startIn;
      endAt = now + d.endIn;
      for (const p of d.players) {
        info.set(p.id, { name: p.name, slot: p.slot, kills: p.kills, deaths: p.deaths });
        if (p.id === api.me) {
          me.pos = [...p.pos];
          me.vel = [0, 0, 0];
          me.yaw = p.yaw;
          me.pitch = 0;
          me.seq = p.seq;
          me.alive = p.alive;
          me.hp = p.hp;
          gun.group.children[1].material.color.set(TEAM_COLORS[p.slot % 2]);
          gun.group.children[1].material.emissive.set(TEAM_COLORS[p.slot % 2]).multiplyScalar(0.3);
        } else {
          ensureRemote(p);
        }
      }
      renderScores();
    }

    function onSpawn(d) {
      if (d.id === api.me) {
        me.pos = [...d.pos];
        me.vel = [0, 0, 0];
        me.yaw = d.yaw;
        me.pitch = 0;
        me.recoil = 0;
        me.seq = d.seq;
        me.alive = true;
        me.hp = PLAYER.maxHp;
        me.ammo = WEAPON.mag;
        me.reloadEnd = 0;
        me.eyeOffset = 0;
        me.crouch = false; me.crouchK = 0; me.slideT = 0;
        me.protectUntil = performance.now() + d.protect;
        return;
      }
      const r = remotes.get(d.id);
      if (!r) return;
      r.alive = true;
      r.setDead(false);
      r.snaps = [{ t: performance.now(), pos: [...d.pos], yaw: d.yaw, pitch: 0 }];
      r.root.position.set(...d.pos);
      r.protectUntil = performance.now() + d.protect;
    }

    function onSnap(d) {
      const now = performance.now();
      for (const [id, x, y, z, yaw, pitch, alive, hp, crouch] of d.p) {
        if (id === api.me) { if (me.alive && alive) me.hp = hp; continue; }
        const r = remotes.get(id);
        if (!r || !alive) continue;
        r.snaps.push({ t: now, pos: [x, y, z], yaw, pitch, crouch: crouch === 1 });
        if (r.snaps.length > 30) r.snaps.shift();
      }
    }

    function onMsg(d) {
      switch (d.type) {
        case 'init': onInit(d); break;
        case 'spawn': if (world) onSpawn(d); break;
        case 'snap': if (world) onSnap(d); break;
        case 'ping': api.send({ a: 'pong', t: d.t }); break;
        case 'phase': phase = d.phase; endAt = performance.now() + d.endIn; break;
        case 'tp': if (d.seq === me.seq) { me.pos = [...d.pos]; me.vel = [0, 0, 0]; } break;
        case 'hit': showHit(d.head, d.kill); break;
        case 'hurt': me.hp = d.hp; showHurt(d.from); break;
        case 'shot': {
          if (!world) break;
          const r = remotes.get(d.id);
          const from = r ? new THREE.Vector3(r.root.position.x, r.root.position.y + 1.35, r.root.position.z) : new THREE.Vector3(...d.o);
          const end = new THREE.Vector3(...d.e);
          addTracer(from, end);
          if (d.flesh) addSparks(end, null, true);
          else if (d.n) { addSparks(end, d.n, false); addDecal(end, d.n); }
          break;
        }
        case 'kill': {
          for (const [id, k, dd] of d.scores) { const p = info.get(id); if (p) { p.kills = k; p.deaths = dd; } }
          renderScores();
          addFeed(d.killer, d.victim, d.head);
          if (d.victim === api.me) {
            me.alive = false;
            me.hp = 0;
            me.deathAt = performance.now();
            me.respawnAt = performance.now() + d.respawn;
            me.killer = d.killer && d.killer !== api.me ? info.get(d.killer)?.name ?? '' : '';
            firing = false;
          } else {
            const r = remotes.get(d.victim);
            if (r) { r.alive = false; r.setDead(true); }
          }
          break;
        }
        case 'over': {
          for (const [id, k, dd] of d.scores) { const p = info.get(id); if (p) { p.kills = k; p.deaths = dd; } }
          renderScores();
          phase = 'over';
          over = { winner: d.winner };
          firing = false;
          if (document.pointerLockElement === canvas) document.exitPointerLock();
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
          r.crouch = (k < 0.5 ? a : b).crouch;
          r.setCrouch(r.crouch);
        }
        const dx = r.root.position.x - r.last.x, dz = r.root.position.z - r.last.z;
        r.speed += (Math.hypot(dx, dz) / Math.max(dt, 1e-3) - r.speed) * Math.min(1, dt * 10);
        r.last.copy(r.root.position);
        r.animate(r.speed, dt);
        r.setProtected(now < r.protectUntil && Math.floor(now / 120) % 2 === 0);
      }
    }

    function updateGun(dt, now, mouseDX, mouseDY) {
      const speed = Math.hypot(me.vel[0], me.vel[2]);
      const moving = me.grounded ? Math.min(1, speed / MOVE.speed) : 0;
      gun.bob += dt * (6 + speed);
      gun.swayX += (-mouseDX * 0.0004 - gun.swayX) * Math.min(1, dt * 10);
      gun.swayY += (mouseDY * 0.0004 - gun.swayY) * Math.min(1, dt * 10);
      gun.kick = Math.max(0, gun.kick - dt * 12);
      let reloadRot = 0;
      if (me.reloadEnd) {
        const p = 1 - (me.reloadEnd - now) / WEAPON.reloadMs;
        reloadRot = Math.sin(Math.min(1, Math.max(0, p)) * Math.PI) * 0.9;
      }
      const g = gun.group;
      const a = me.adsK, free = 1 - 0.8 * a;
      g.position.set(
        gun.base.x * (1 - a) + (Math.sin(gun.bob) * 0.012 * moving + gun.swayX) * free,
        gun.base.y + (-0.112 - gun.base.y) * a + (Math.abs(Math.cos(gun.bob)) * 0.012 * moving - gun.swayY + (me.grounded ? 0 : 0.015)) * free - reloadRot * 0.12,
        gun.base.z + (-0.56 - gun.base.z) * a + gun.kick * 0.06 * (1 - 0.5 * a),
      );
      g.rotation.set(gun.kick * 0.09 * free - reloadRot, gun.swayX * 2 * free, reloadRot * 0.5 + (me.slideT > 0 ? 0.25 : 0) * (1 - a));
      gun.flashT = Math.max(0, gun.flashT - dt);
      gun.flash.visible = gun.flashT > 0;
      gun.flash.material.rotation = Math.random() * 6;
      const fs = 0.18 + Math.random() * 0.1;
      gun.flash.scale.set(fs, fs, 1);
    }

    function updateHud(now) {
      // Viseur qui s'écarte avec l'imprécision
      const gap = 5 + currentSpread() * 650;
      cross.style.setProperty('--g', `${Math.min(60, gap)}px`);
      cross.classList.toggle('hidden', !me.alive || phase === 'over' || me.adsK > 0.6);
      hpNum.textContent = String(Math.max(0, Math.round(me.hp)));
      hpFill.style.width = `${Math.max(0, me.hp)}%`;
      health.classList.toggle('low', me.hp <= 30);
      vignette.classList.toggle('low', me.alive && me.hp <= 30);
      ammoNum.textContent = String(me.ammo);
      ammo.classList.toggle('low', me.ammo <= 8);
      ammoHint.textContent = me.reloadEnd ? 'Rechargement…' : me.ammo <= 8 ? 'R pour recharger' : '';
      const left = phase === 'countdown' ? RULES.durationMs : endAt - now;
      clock.textContent = fmtClock(left);
      clock.classList.toggle('low', phase === 'play' && left < 30000);

      let msg = '', sub = '';
      if (phase === 'over' && over) {
        msg = over.winner === null ? 'Égalité !' : over.winner === api.me ? 'Victoire !' : 'Défaite';
        sub = over.winner && over.winner !== api.me ? `${info.get(over.winner)?.name ?? ''} gagne le duel` : 'Retour au salon dans un instant…';
      } else if (phase === 'countdown') {
        const s = Math.ceil((startAt - now) / 1000);
        msg = s > 0 ? String(s) : 'GO !';
        sub = 'Prépare-toi : le duel commence';
      } else if (!me.alive) {
        msg = 'Éliminé';
        const s = Math.max(0, Math.ceil((me.respawnAt - now) / 1000));
        sub = (me.killer ? `par ${me.killer} · ` : '') + `retour dans ${s} s`;
      } else if (now < me.protectUntil) {
        sub = 'Protégé quelques instants';
      }
      center.replaceChildren();
      if (msg) center.append(el('b', phase === 'over' ? (over?.winner === api.me ? 'win' : 'lose') : '', msg));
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

      let left = dt;
      while (left > 1e-6) { const h = Math.min(SUBSTEP, left); physics(h); left -= h; }

      if (me.reloadEnd && now >= me.reloadEnd) { me.reloadEnd = 0; me.ammo = WEAPON.mag; }
      tryFire(now);
      me.recoil *= Math.exp(-7 * dt);
      me.bloom = Math.max(0, me.bloom - dt * 0.06);
      me.eyeOffset *= Math.exp(-14 * dt);
      me.crouchK += ((me.crouch ? 1 : 0) - me.crouchK) * Math.min(1, dt * 14);
      me.ads = firing2 && me.alive && locked && !me.reloadEnd && phase !== 'over';
      me.adsK += ((me.ads ? 1 : 0) - me.adsK) * Math.min(1, dt * 16);
      const fov = FOV + (ADS_FOV - FOV) * me.adsK;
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

      updateRemotes(dt, now);
      updateFx(dt);
      updateGun(dt, now, mouseDX, mouseDY);
      mouseDX = mouseDY = 0;
      updateHud(now);

      renderer.clear();
      renderer.render(world.scene, camera);
      if (me.alive && phase !== 'over') {
        renderer.clearDepth();
        renderer.render(gunScene, gunCam);
      }
    }
    raf = requestAnimationFrame(frame);

    sendTimer = setInterval(() => {
      if (!world || !me.alive || phase === 'over') return;
      api.send({ a: 'st', s: me.seq, p: me.pos.map((v) => +v.toFixed(3)), y: +me.yaw.toFixed(4), pi: +(me.pitch + me.recoil).toFixed(4), c: me.crouch ? 1 : 0 });
    }, SEND_MS);

    // ---------- entrées ----------
    const onKeyDown = (e) => {
      const k = KEYS[e.code];
      if (!k) return;
      if (k === 'reload') startReload(performance.now());
      keys[k] = true;
      if (locked || k === 'score') e.preventDefault();
    };
    const onKeyUp = (e) => {
      const k = KEYS[e.code];
      if (k) keys[k] = false;
    };
    const onMouseMove = (e) => {
      if (!locked) return;
      if (Math.abs(e.movementX) > 500 || Math.abs(e.movementY) > 500) return; // saut parasite de certains navigateurs
      const s = BASE_SENS * settings.sens * (1 - 0.3 * me.adsK);
      me.yaw -= e.movementX * s;
      me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - e.movementY * s));
      mouseDX += e.movementX;
      mouseDY += e.movementY;
    };
    const onMouseDown = (e) => {
      if (!locked) return;
      if (e.button === 0) firing = true;
      if (e.button === 2) firing2 = true;
    };
    const onMouseUp = (e) => {
      if (e.button === 0) firing = false;
      if (e.button === 2) firing2 = false;
    };
    const onContext = (e) => { if (locked || root.contains(e.target)) e.preventDefault(); };
    const onLockChange = () => {
      locked = document.pointerLockElement === canvas;
      menu.classList.toggle('hidden', locked);
      if (!locked) { firing = firing2 = false; for (const k in keys) keys[k] = false; }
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
    const onBlur = () => { firing = firing2 = false; for (const k in keys) keys[k] = false; };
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
    renderMenu();
    if (TEST) window.__fps = { me, remotes, keys, setFiring: (v) => { firing = v; }, setAds: (v) => { firing2 = v; }, lock, camera };

    return {
      onMessage: onMsg,
      unmount() {
        cancelAnimationFrame(raf);
        clearInterval(sendTimer);
        clearTimeout(hitTimer);
        clearTimeout(dmgTimer);
        ro.disconnect();
        document.removeEventListener('keydown', onKeyDown);
        document.removeEventListener('keyup', onKeyUp);
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mousedown', onMouseDown);
        document.removeEventListener('mouseup', onMouseUp);
        document.removeEventListener('contextmenu', onContext);
        document.removeEventListener('pointerlockchange', onLockChange);
        window.removeEventListener('blur', onBlur);
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        for (const r of remotes.values()) r.dispose();
        world?.scene.traverse((o) => {
          o.geometry?.dispose();
          if (o.material) { o.material.map?.dispose(); o.material.dispose(); }
        });
        renderer.dispose();
      },
    };
  },
};

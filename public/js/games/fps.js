// Arène : FPS jusqu'à 8 joueurs. Modes : Duel, Équipes (en manches) et Chacun pour soi. 3 cartes.
// ZQSD/WASD : se déplacer · souris : viser · clic gauche : tirer · clic droit : viser / lunette
// Espace : sauter (maintenu = sauts enchaînés) · Maj ou C : s'accroupir (en courant = glissade) · F : inspecter l'arme
// 1 / 2 / 3 ou molette : arme principale / pistolet / couteau · R : recharger · B : classe · Tab : scores · Échap : menu
import * as THREE from '../../vendor/three.min.js';
import { RoomEnvironment } from '../../vendor/three-addons.js';
import { MAPS, MODES, PLAYER, WEAPONS, CLASSES, SWITCH_MS, SWITCH_DOWN, loadout, rayMap, rayPlayer, rampTop } from './fps/shared.js';
import { COMMON, KNIFE_SKINS, recoilAt, adsFov, spreadCone, pelletOffsets, offsetDir, netCone } from './fps/weapons.js';
import { buildWorld, glowTexture } from './fps/world.js';
import { createAvatar, playerColor } from './fps/avatar.js';
import { createPickups, PICKUP_INFO } from './fps/pickups.js';
import { createPerfDebug } from './fps/perfdebug.js';
import { BUILDERS, VIEWMODEL as VIEW, buildArms } from './fps/guns.js';
import { mountLoadout } from '../../ui/loadout.js';
import { icon, weaponArt } from '../../ui/icons.js';
import { sfx, setVolume, getVolume } from '../../ui/ui-sfx.js';
import { DEMO } from '../../ui/demo-data.js';

// Physique du joueur (mètres, secondes). Pas de temps fixe : la physique est la même quel que soit le nombre d'images/s.
const MOVE = {
  speed: 7.5, // vitesse de course (multipliée par l'arme en main)
  accel: 110, // accélération au sol (m/s²) : pleine vitesse en ~70 ms, très nerveux
  friction: 16, // freinage au sol quand on lâche ZQSD : arrêt en ~100 ms
  stopSpeed: 4,
  crouchSpeed: 3.4,
  adsMul: 0.65, // en visant
  gravity: 32, // gravité lourde : saut court et sec
  jump: 10.7, // ~1,8 m : on monte sur les caisses de 1,5 m
  jumpBuffer: 0.12, // appuyer sur Espace 120 ms avant de toucher le sol suffit
  hopWindow: 0.06, // sauter dans les 60 ms après l'atterrissage : aucun élan perdu
  fastFall: 46, // accroupi en l'air : gravité ×2,4, on retombe très vite
  slideMin: 4, // vitesse mini pour glisser
  slideTime: 0.6,
  slideFriction: 0.8,
  slideBoost: 0.16, // +16 % à chaque glissade…
  slideFloor: 1.45, // …et au moins 1,45 × la vitesse de course
  softCap: 24, // le gain fond en approchant 24 m/s
  moonJump: 1.15, // lâcher l'accroupi juste avant de sauter en glissade : saut plus haut
  airAccel: 3, // en l'air : on corrige un peu sa trajectoire, sans jamais gagner de vitesse (pas d'air-strafe)
  step: 0.55, // hauteur de marche franchie automatiquement
  maxHoriz: 26,
};
const FIXED_DT = 1 / 60;
const HIP_SPREAD = [1.55, 1.4];
const SEND_MS = 33;
const INTERP_MS = 100;
const BASE_SENS = 0.0022;
const EPS = 1e-4;
const BOUND_AXES = [[0, 0, 2], [2, 1, 3]]; // [axe de position, borne min, borne max] dans map.bounds
const DEG = Math.PI / 180;

// Touches : deux touches réglables par action (Paramètres → Contrôles).
// Ce sont des codes physiques : KeyW est la touche Z sur un clavier AZERTY.
const ACTIONS = [
  ['f', 'Avancer'], ['b', 'Reculer'], ['l', 'Aller à gauche'], ['r', 'Aller à droite'],
  ['jump', 'Sauter'], ['crouch', 'S’accroupir · glisser'], ['reload', 'Recharger'], ['inspect', 'Inspecter l’arme'],
  ['w1', 'Arme principale'], ['w2', 'Pistolet'], ['w3', 'Couteau'], ['class', 'Changer de classe'], ['score', 'Tableau des scores'],
];
const DEFAULT_BINDS = {
  f: ['KeyW', 'ArrowUp'], b: ['KeyS', 'ArrowDown'], l: ['KeyA', 'ArrowLeft'], r: ['KeyD', 'ArrowRight'],
  jump: ['Space', ''], crouch: ['ShiftLeft', 'KeyC'], reload: ['KeyR', ''], inspect: ['KeyF', ''],
  w1: ['Digit1', 'Numpad1'], w2: ['Digit2', 'Numpad2'], w3: ['Digit3', 'Numpad3'], class: ['KeyB', ''], score: ['Tab', ''],
};
const FIXED_KEYS = { Digit4: 'w4', Numpad4: 'w4' }; // 4e classe dans l'écran Équipement
const RESERVED = new Set(['Escape', 'Digit4', 'Numpad4', 'MetaLeft', 'MetaRight', 'ContextMenu', 'F5', 'F11', 'F12']);
const buildKeyMap = (binds) => {
  const m = { ...FIXED_KEYS };
  for (const [a, codes] of Object.entries(binds)) for (const c of codes) if (c) m[c] = a;
  return m;
};
const KEY_NAMES = {
  Space: 'Espace', ShiftLeft: 'Maj gauche', ShiftRight: 'Maj droite', ControlLeft: 'Ctrl gauche', ControlRight: 'Ctrl droite',
  AltLeft: 'Alt', AltRight: 'Alt Gr', Tab: 'Tab', Enter: 'Entrée', CapsLock: 'Verr. Maj', Backquote: '²',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', NumpadEnter: 'Entrée (pavé)',
};
// Sans l'API de disposition du clavier (Firefox), on devine l'AZERTY d'après la langue.
const AZERTY = { KeyW: 'Z', KeyA: 'Q', KeyQ: 'A', KeyZ: 'W', Semicolon: 'M', KeyM: ',' };
let layoutMap = null;
navigator.keyboard?.getLayoutMap?.().then((m) => { layoutMap = m; }).catch(() => {});
const keyName = (c) => {
  if (!c) return '';
  if (KEY_NAMES[c]) return KEY_NAMES[c];
  const l = layoutMap?.get(c);
  if (l && l.trim()) return l.toUpperCase();
  if (!layoutMap && AZERTY[c] && /^fr/i.test(navigator.language || '')) return AZERTY[c];
  if (c.startsWith('Key')) return c.slice(3);
  if (c.startsWith('Digit')) return c.slice(5);
  if (c.startsWith('Numpad')) return c.slice(6) + ' (pavé)';
  return c;
};
const CROSS_COLORS = { blanc: '#ffffff', 'vert fluo': '#39ff14', cyan: '#00e5ff', rouge: '#ff2b3b', jaune: '#ffe600' };
const CROSS_STYLES = [['croix', 'Croix'], ['point', 'Point seul'], ['croixpoint', 'Croix + point'], ['t', 'En T'], ['cercle', 'Cercle']];
const DEFAULTS = {
  v: 2, sens: 1, adsSens: 0.7, invertY: false, rawInput: true, fov: 90, quality: 'haute', fullscreen: true, bob: true, knife: 0, hitSound: true, vol: 0.8,
  binds: DEFAULT_BINDS,
  // viseur
  crossStyle: 'croix', crossColor: '#ffffff', crossSize: 8, crossThick: 2, crossGap: 4, crossOutline: 1, crossDyn: true, crossAlpha: 1,
  // interface en jeu
  hudScale: 1, hudAlpha: 1, hudNet: true,
};
const TEAM_NAMES = ['Rouges', 'Bleus'];
const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const easeOut = (k) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
// Dépasse un peu la cible avant de s'y poser (effet « ressort »).
const easeOutBack = (k) => { k = Math.min(1, Math.max(0, k)); const c = 1.9; return 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; };
const hex = (c) => '#' + c.toString(16).padStart(6, '0');

// Dessine le viseur au centre d'un canvas de 160 px. gap = écart au centre (px).
// reload (0 à 1) : à la place du viseur, un cercle blanc qui se remplit pendant le rechargement.
function drawCross(cv, o, gap, reload = -1) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const S = 160;
  if (cv.width !== S * dpr) cv.width = cv.height = S * dpr;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, S, S);
  const c = S / 2;
  if (reload >= 0) {
    const arc = (color, w, a1) => { g.strokeStyle = color; g.lineWidth = w; g.beginPath(); g.arc(c, c, 11, -Math.PI / 2, a1); g.stroke(); };
    g.lineCap = 'round';
    arc('rgba(0,0,0,0.5)', 5, Math.PI * 1.5);
    arc('rgba(255,255,255,0.22)', 3, Math.PI * 1.5);
    if (reload > 0) arc('#fff', 3, -Math.PI / 2 + Math.PI * 2 * reload);
    return;
  }
  const t = o.crossThick, L = o.crossSize, gp = Math.round(gap), ol = Math.max(0, Math.min(3, Number(o.crossOutline) || 0));
  const style = o.crossStyle;
  const rects = [];
  let circle = 0;
  if (style === 'croix' || style === 'croixpoint' || style === 't') {
    const a = Math.round(c - t / 2);
    if (style !== 't') rects.push([a, c - gp - L, t, L]);
    rects.push([a, c + gp, t, L], [c - gp - L, a, L, t], [c + gp, a, L, t]);
  }
  if (style === 'cercle') circle = gp + L * 0.6;
  if (style === 'point' || style === 'croixpoint') {
    const d = Math.max(2, t);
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
  if (ol) paint('rgba(0,0,0,0.9)', ol);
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
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
// Petite icône « tir à la tête » (tête + viseur), pour le fil des éliminations.
const lerpAngle = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
// Champ de vision : on règle l'angle horizontal mesuré sur un écran 4:3 (comme la plupart des FPS),
// three.js veut l'angle vertical.
const vfov = (h) => (2 * Math.atan(Math.tan((h * Math.PI) / 360) * 0.75) * 180) / Math.PI;

function loadSettings() {
  let s;
  try { s = { ...DEFAULTS, ...JSON.parse(localStorage.getItem('fps-settings') || '{}') }; } catch { s = { ...DEFAULTS }; }
  delete s.cross;
  // Anciens réglages : champ de vision mesuré autrement, contour oui/non, formes retirées.
  if (s.v !== DEFAULTS.v) { s.fov = DEFAULTS.fov; s.v = DEFAULTS.v; }
  if (typeof s.crossOutline === 'boolean') s.crossOutline = s.crossOutline ? 1 : 0;
  if (!CROSS_STYLES.some(([id]) => id === s.crossStyle)) s.crossStyle = s.crossStyle === 'cerclepoint' ? 'cercle' : DEFAULTS.crossStyle;
  s.crossSize = Math.max(2, Math.min(20, s.crossSize));
  s.crossGap = Math.max(0, Math.min(20, s.crossGap));
  delete s.showFps;
  if (!KNIFE_SKINS[s.knife]) s.knife = 0;
  s.hudScale = Math.max(0.7, Math.min(1.3, Number(s.hudScale) || 1));
  s.hudAlpha = Math.max(0.4, Math.min(1, Number(s.hudAlpha) || 1));
  s.vol = Math.max(0, Math.min(1, Number.isFinite(Number(s.vol)) ? Number(s.vol) : DEFAULTS.vol));
  // touches : on repart des touches par défaut pour toute action absente ou abîmée
  const b = {};
  for (const [a] of ACTIONS) {
    const v = s.binds?.[a];
    b[a] = Array.isArray(v) && v.length === 2 && v.every((c) => typeof c === 'string' && !RESERVED.has(c)) ? [...v] : [...DEFAULT_BINDS[a]];
  }
  s.binds = b;
  return s;
}

export default {
  mount(root, api) {
    const settings = loadSettings();
    let KEYS = buildKeyMap(settings.binds);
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
    // Haut, au centre : plaques des équipes (ou classement compact en chacun pour soi) autour du chrono
    const top = el('div', 'f-top');
    const scoreL = el('div', 'f-score a');
    const scoreR = el('div', 'f-score b');
    const clockBox = el('div', 'f-clock');
    const clock = el('b', null, '04:00');
    const roundLbl = el('small', null, '');
    clockBox.append(clock, roundLbl);
    top.append(scoreL, clockBox, scoreR);
    // Haut gauche : images/s et ping (option)
    const netBox = el('div', 'f-net', '— FPS · — ms');
    // Haut droite : fil des éliminations
    const feed = el('div', 'f-feed');
    const center = el('div', 'f-center');
    const pops = el('div', 'f-pops'); // +100 ÉLIMINATION, HEADSHOT, SÉRIE x3…
    // Bas gauche : vie (cœur, chiffre, barre biseautée) + bonus en cours
    const health = el('div', 'f-health');
    const heart = el('span', 'heart');
    heart.innerHTML = icon('heart');
    const hpNum = el('b', null, '100');
    const hpBar = el('div', 'bar');
    const hpFill = el('i');
    hpBar.append(hpFill);
    // Bonus en cours : armure (absorbe des dégâts) et puissance (dégâts x1,35)
    const buffs = el('div', 'f-buffs');
    const armorTag = el('span', 'armor hidden');
    const powerTag = el('span', 'power hidden');
    buffs.append(armorTag, powerTag);
    const hpCol = el('div', 'hpcol');
    hpCol.append(buffs, hpBar);
    health.append(heart, hpNum, hpCol);
    // Bandeau d'alerte (train en approche, coupure de courant)
    const alertBox = el('div', 'f-alert hidden');
    // Bas droite : emplacements 1-2-3, puis l'arme en main (silhouette, chargeur / capacité)
    const ammo = el('div', 'f-ammo');
    const slots = el('div', 'slots');
    const ammoBox = el('div', 'box');
    const wArt = el('div', 'art');
    const wname = el('small', 'wname');
    const ammoLine = el('div', 'line');
    const ammoNum = el('b', null, '30');
    const ammoMax = el('span', null, '/ 30');
    ammoLine.append(ammoNum, ammoMax);
    const ammoCol = el('div', 'col');
    ammoCol.append(wname, ammoLine);
    ammoBox.append(wArt, ammoCol);
    const ammoHint = el('div', 'hint'); // contrôles contextuels (R : recharger…)
    ammo.append(ammoHint, slots, ammoBox);
    const board = el('div', 'f-board hidden');
    // Échauffement : les règles du mode (et de la carte) + qui est prêt
    const warm = el('div', 'f-warm hidden');
    // Écran de mort : qui, avec quoi, ses PV restants, retour dans… et « Changer de classe »
    const deathBox = el('div', 'f-death hidden');
    // Écran de fin de partie : podium, MVP, stats, XP, REJOUER / MENU (au-dessus de tout)
    const endBox = el('div', 'f-end hidden');
    hud.append(scope, vignette, dmgRing, cross, hitm, top, netBox, feed, center, pops, health, ammo, deathBox, board, alertBox, warm);
    let ping = null;

    const menu = el('div', 'f-menu');
    const menuBox = el('div', 'box');
    menu.append(menuBox);
    root.append(canvas, hud, menu, endBox);
    let menuTab = 'jouer';

    // Écran Équipement (ui/loadout.js) : touche B ou onglet « Équipement » du menu
    const loHost = el('section');
    root.append(loHost);
    const lo = mountLoadout(loHost, {
      equipped: () => me.nextCls,
      onEquip: (c) => chooseClass(c),
      note: () => {
        if (me.nextCls === me.cls) return '';
        const later = M.rounds && !solo ? 'à la prochaine manche' : 'à ta prochaine apparition';
        return `Tu l’auras ${phase === 'countdown' || phase === 'warmup' || solo ? 'tout de suite' : later}.`;
      },
      onClose: (how) => { root.classList.remove('lo-open'); if (how === 'back') renderMenu(); else lock(); },
    });
    function openLoadout() {
      if (phase === 'over' || lo.isOpen) return;
      menuTab = 'jouer';
      if (TEST) { locked = false; menu.classList.remove('hidden'); }
      else if (document.pointerLockElement === canvas) document.exitPointerLock();
      renderMenu();
      root.classList.add('lo-open'); // le menu pause ne se voit pas derrière
      lo.open();
    }

    // ---------- 3D ----------
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = settings.quality === 'haute';
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.autoClear = false;
    const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.05, 1200);
    camera.rotation.order = 'YXZ';

    // Arme en main : scène séparée dessinée par-dessus (ne rentre jamais dans les murs).
    const gunScene = new THREE.Scene();
    // Caméra des armes : champ plus large que l'ancien (58°) = arme ~30 % plus petite à l’écran.
    // La position à la hanche est écartée vers le coin d'autant (HIP_SPREAD) pour qu'elle reste ancrée en bas à droite.
    const gunCam = new THREE.PerspectiveCamera(76, 1, 0.01, 10);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    gunScene.environment = roomEnv;
    gunScene.environmentIntensity = 0.55;
    gunScene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a3328, 0.85));
    const gunSun = new THREE.DirectionalLight(0xfff0d8, 1.5);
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
    let pickups = null; // bonus à ramasser (cartes qui en ont)
    const powerTex = glowTexture('rgba(225,140,255,1)', 'rgba(140,40,255,0)');

    // ---------- état ----------
    const me = {
      pos: [0, 0, 0], vel: [0, 0, 0], yaw: 0, pitch: 0, recoil: 0, recoilYaw: 0, shotK: 0, lastShot: 0, shake: 0,
      grounded: false, alive: true, hp: PLAYER.maxHp, seq: 0,
      reloadEnd: 0, nextShot: 0, bloom: 0, protectUntil: 0,
      eyeOffset: 0, deathAt: 0, killer: '', respawnAt: 0,
      crouch: false, crouchK: 0, slideT: 0, slideReady: true, jumpBuf: 0, roll: 0, strafeT: 0, ads: false, adsK: 0, adsT: 0, prev: null, rpos: [0, 0, 0],
      cls: 0, nextCls: 0, slot: 0, weapon: 0, ammo: {}, switchEnd: 0, boltUntil: 0, swingT: 0, slot0: 0,
      inspectT: 0, inspectDur: 0, team: 0, color: 0, pumpUntil: 0, reloadDur: 0, reloadNext: 0, slashSide: 1,
      armor: 0, powerEnd: 0,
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
    let warmKey = '';
    let raf = 0, lastFrame = 0, sendTimer = 0;
    let hitTimer = 0, dmgTimer = 0;
    let fpsCount = 0, fpsTime = 0, fpsShown = 0;

    const isTouch = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
    // Mode test (adresse avec ?fpstest) : pas besoin de capturer la souris, état visible dans la console.
    const TEST = new URLSearchParams(location.search).has('fpstest');
    const perf = createPerfDebug({ renderer, host: root });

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
      let arms;
      if (model.pump) {
        const a1 = buildArms({ hand: model.hand }, teamColor), a2 = buildArms({ hand2: model.hand2 }, teamColor);
        model.group.add(a1.group);
        model.pump.add(a2.group); // la main gauche suit le garde-main quand on pompe
        arms = { group: a1.group, dispose() { a1.dispose(); a2.dispose(); } };
      } else {
        arms = buildArms(model, teamColor);
        model.group.add(arms.group);
      }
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
        ...model, holder, arms, flash, cfg, w,
        hip: new THREE.Vector3(cfg.hip[0] * HIP_SPREAD[0], cfg.hip[1] * HIP_SPREAD[1], cfg.hip[2]),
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
      view.holder.visible = true;
      gunScene.add(view.holder);
    }
    // Prépare les armes en arrière-plan (les mains sont calculées une seule fois) pour éviter un à-coup au premier changement.
    let warmAlive = true;
    const warmViews = (i = 0) => {
      if (!warmAlive) return;
      if (i >= WEAPONS.length) {
        // Shaders des armes compilés d'avance (sinon petit gel à la première sortie de chaque arme).
        // Compilation en tâche de fond (compileAsync), sans bloquer l'image, puis un vrai dessin (warmDraw).
        const extra = [...views.values()].filter((v) => v !== view);
        for (const v of extra) { v.holder.visible = false; gunScene.add(v.holder); }
        const done = () => {
          for (const v of extra) { v.holder.visible = true; if (v !== view) gunScene.remove(v.holder); }
          if (warmAlive) warmGun = extra.filter((v) => v !== view).map((v) => v.holder);
        };
        try { (renderer.compileAsync ? renderer.compileAsync(gunScene, gunCam) : Promise.resolve(renderer.compile(gunScene, gunCam))).then(done, done); } catch { done(); }
        return;
      }
      getView(i);
      setTimeout(() => warmViews(i + 1), 80);
    };
    setTimeout(() => warmViews(), 1200);
    // Chauffe des shaders par un VRAI dessin de tout ce qui peut apparaître (objets cachés et hors champ compris),
    // dans un carré de 1 pixel juste avant l'image normale, qui l'efface aussitôt. compile() ne suffit pas :
    // certains pilotes (ANGLE / Direct3D sous Windows) finissent de préparer un shader au premier dessin réel,
    // ce qui gelait l'image (jusqu'à ~1 s) la première fois qu'un objet entrait dans le champ en tournant la vue.
    let warmPending = 0, warmGun = null;
    const warmVp = new THREE.Vector4(), warmObjs = [], warmVis = [], warmCull = [];
    function warmDraw() {
      renderer.getViewport(warmVp);
      renderer.setViewport(0, 0, 1, 1);
      try {
        if (warmPending && world) {
          world.scene.traverse((o) => { warmObjs.push(o); warmVis.push(o.visible); warmCull.push(o.frustumCulled); o.visible = true; o.frustumCulled = false; });
          renderer.render(world.scene, camera);
          for (let i = 0; i < warmObjs.length; i++) { warmObjs[i].visible = warmVis[i]; warmObjs[i].frustumCulled = warmCull[i]; }
          warmObjs.length = warmVis.length = warmCull.length = 0;
          warmPending = 0;
        }
        if (warmGun) {
          // L'arme en main a pu changer depuis : on ne retire jamais celle qui est affichée.
          for (const h of warmGun) if (h !== view?.holder) gunScene.add(h);
          renderer.render(gunScene, gunCam);
          for (const h of warmGun) if (h !== view?.holder) gunScene.remove(h);
          warmGun = null;
        }
      } catch { warmPending = 0; warmGun = null; }
      renderer.setViewport(warmVp);
      renderer.clear();
    }
    function resetViews() {
      for (const v of views.values()) {
        gunScene.remove(v.holder);
        v.holder.traverse((o) => { o.geometry?.dispose(); });
        v.arms.dispose();
      }
      views.clear();
      view = null;
      warmGun = null; // ces armes viennent d'être libérées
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
      stopInspect();
      const now = performance.now();
      me.slot = slot;
      me.weapon = wi;
      me.reloadEnd = 0;
      me.boltUntil = 0;
      me.pumpUntil = 0;
      me.reloadNext = 0;
      me.pendingMelee = null;
      // On range l'arme en main (120 ms), puis on sort la nouvelle : chaque arme a son temps (draw, de 0,3 s
      // pour le couteau à 0,65 s pour le sniper). Pas de tir, de visée ni de rechargement avant la fin.
      const draw = WEAPONS[wi].drawMs;
      me.switchAt = instant || !view ? 0 : now;
      me.switchDraw = draw;
      me.switchEnd = now + (instant ? 0 : (view ? SWITCH_DOWN : 0) + draw);
      me.nextShot = Math.max(me.nextShot, me.switchEnd);
      if (!me.switchAt) { showView(wi); if (!instant) me.switchAt = now - SWITCH_DOWN; }
      if (!instant) {
        playKit('swap');
        const token = me.switchEnd;
        later(() => { if (me.switchEnd === token && me.alive) playKit(WEAPONS[wi].melee ? 'swap' : 'in'); }, me.switchEnd - now - 40);
      }
      renderSlots(); // la case surlignée suit toujours l'arme en main, quel que soit le chemin (touche, molette, réapparition)
    }

    // Inspection (touche F) : on regarde son arme sous toutes les coutures.
    function startInspect() {
      const now = performance.now();
      if (!me.alive || phase === 'over' || me.reloadEnd || now < me.switchEnd || me.ads || !view) return;
      me.inspectHold = now;
      if (me.inspectT && now - me.inspectT < me.inspectDur * 0.85) return;
      me.inspectT = now;
      me.inspectDur = 2300;
    }
    function stopInspect() {
      if (!me.inspectT) return;
      me.inspectT = 0;
    }

    // ---------- carte et collisions ----------
    const bodyHeight = () => (me.crouch ? PLAYER.crouchHeight : PLAYER.height);
    function overlaps(x, y, z, b, height = bodyHeight()) {
      const h = PLAYER.half;
      if (!(x - h < b[3] - EPS && x + h > b[0] + EPS && y + height > b[1] + EPS && z - h < b[5] - EPS && z + h > b[2] + EPS)) return false;
      return y < (b[7] ? rampTop(b, x, z) : b[4]) - EPS; // pente : on compare au dessus de la pente sous le joueur
    }
    function blockedAt(x, y, z, height) {
      for (const b of map.boxes) if (overlaps(x, y, z, b, height)) return b;
      return null;
    }
    function moveAxis(axis, amount, canStep) {
      if (!amount) return;
      const p = me.pos, from = p[axis], fromY = p[1];
      p[axis] += amount;
      for (const b of map.boxes) {
        if (!overlaps(p[0], p[1], p[2], b)) continue;
        // Bloc déjà touché avant ce mouvement vertical : ce n'est ni un sol ni un plafond (sinon un saut
        // contre un bloc frôlé de côté renverrait le joueur sous le sol).
        if (axis === 1 && overlaps(p[0], fromY, p[2], b)) continue;
        const top = b[7] ? rampTop(b, p[0], p[2]) : b[4];
        if (axis !== 1) {
          const rise = top - p[1];
          // Marche (ou pente : on la monte même en l'air si on la frôle)
          const maxRise = canStep ? MOVE.step : b[7] ? 0.35 : 0;
          if (rise > 0 && rise <= maxRise && !blockedAt(p[0], top + 0.001, p[2])) {
            p[1] = top + 0.001;
            if (!b[7] || rise > 0.3) me.eyeOffset -= rise;
            continue;
          }
          p[axis] = amount > 0 ? b[axis] - PLAYER.half - EPS : b[axis + 3] + PLAYER.half + EPS;
          me.vel[axis] = 0;
        } else {
          if (amount < 0) { p[1] = top; me.grounded = true; } else { p[1] = b[1] - bodyHeight() - EPS; }
          me.vel[1] = 0;
        }
      }
      // Passage juste de la largeur du joueur : la correction l'a poussé dans un autre bloc. On annule ce pas.
      if (blockedAt(p[0], p[1], p[2]) && !blockedAt(axis === 0 ? from : p[0], fromY, axis === 2 ? from : p[2])) {
        p[axis] = from;
        p[1] = fromY;
        if (axis !== 1) me.vel[axis] = 0;
      }
    }
    function groundBelow(maxDrop) {
      const p = me.pos, h = PLAYER.half;
      let best = -Infinity;
      for (const b of map.boxes) {
        if (!(p[0] - h < b[3] && p[0] + h > b[0] && p[2] - h < b[5] && p[2] + h > b[2])) continue;
        const top = b[7] ? rampTop(b, p[0], p[2]) : b[4];
        if (top <= p[1] + 0.01 && top >= p[1] - maxDrop) best = Math.max(best, top);
      }
      return best;
    }
    // Pente sous les pieds (le centre du joueur est au-dessus de la partie inclinée).
    function rampUnder() {
      const p = me.pos, h = PLAYER.half;
      for (const b of map.boxes) {
        if (!b[7] || !(p[0] - h < b[3] && p[0] + h > b[0] && p[2] - h < b[5] && p[2] + h > b[2])) continue;
        const ax = b[7][1] === 'x' ? 0 : 2;
        if (p[ax] < b[ax] || p[ax] > b[ax + 3]) continue;
        if (Math.abs(rampTop(b, p[0], p[2]) - p[1]) < 0.06) return b;
      }
      return null;
    }

    // Accélération « à la Quake » : on ne gagne de la vitesse que dans la direction voulue, jusqu'à wishSpeed.
    function accelerate(dx, dz, wishSpeed, accel, dt) {
      const cur = me.vel[0] * dx + me.vel[2] * dz;
      const add = wishSpeed - cur;
      if (add <= 0) return;
      const a = Math.min(accel * dt, add);
      me.vel[0] += a * dx;
      me.vel[2] += a * dz;
    }
    const hspeed = () => Math.hypot(me.vel[0], me.vel[2]);
    function scaleH(k) { me.vel[0] *= k; me.vel[2] *= k; }

    // Glissade : +12 % de vitesse (de moins en moins près de 28 m/s), dirigée en partie vers le regard.
    function startSlide(fromAir = false) {
      const sp = hspeed();
      me.slideReady = false;
      me.slideT = MOVE.slideTime;
      me.slideKick = 1;
      const fx = -Math.sin(me.yaw), fz = -Math.cos(me.yaw);
      let dx = me.vel[0] / sp, dz = me.vel[2] / sp;
      const dot = dx * fx + dz * fz;
      if (dot > 0) { dx += fx * dot; dz += fz * dot; const l = Math.hypot(dx, dz); dx /= l; dz /= l; }
      const run = MOVE.speed * W().speed;
      // En retombant d'un saut : toujours le boost (c'est le slide-hop). Depuis le sol, il ne revient
      // qu'au bout de 0,8 s : spammer l'accroupi sur place ne fait pas gagner de vitesse.
      const boost = fromAir || (me.slideCd || 0) <= 0;
      me.slideCd = 0.8;
      const ns = boost ? Math.max(sp * (1 + MOVE.slideBoost * Math.max(0, 1 - sp / MOVE.softCap)), Math.min(run * MOVE.slideFloor, MOVE.softCap)) : sp;
      me.vel[0] = dx * ns; me.vel[2] = dz * ns;
    }
    function doJump(run) {
      me.vel[1] = MOVE.jump;
      me.grounded = false;
      me.jumpKick = 1;
      me.jumpBuf = 0;
      me.slideReady = true; // on pourra glisser en retombant
      // « Saut lunaire » : accroupi lâché juste avant de sauter pendant une glissade.
      const moon = me.moonT > 0;
      if (moon) me.vel[1] = MOVE.jump * MOVE.moonJump;
      me.moonT = 0;
      // Saut pendant une glissade, ou juste en touchant le sol (bon timing) : on garde tout l'élan.
      // Sinon on repart à la vitesse de course.
      const perfect = (me.groundT || 0) <= MOVE.hopWindow;
      if (me.slideT <= 0 && !moon && !perfect) { const sp = hspeed(); if (sp > run) scaleH(run / sp); }
      me.slideT = 0;
    }

    function physics(dt) {
      const canMove = me.alive && (phase === 'play' || phase === 'roundEnd' || phase === 'warmup');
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
      me.moonT = Math.max(0, (me.moonT || 0) - dt);
      if (!me.crouch) { if (me.slideT > 0) me.moonT = 0.15; me.slideT = 0; }

      const run = MOVE.speed * W().speed * (1 - (1 - (W().ads?.move ?? 1)) * me.adsK);
      me.jumpBuf = Math.max(0, me.jumpBuf - dt);
      const wantJump = canMove && (keys.jump || me.jumpBuf > 0); // Espace maintenu = saut automatique
      const wasGrounded = me.grounded;

      if (me.grounded) {
        if (me.crouch && me.slideReady && hspeed() > MOVE.slideMin) startSlide();
        if (wantJump) doJump(run);
      }
      if (me.grounded) {
        const sp = hspeed();
        if (me.slideT > 0) {
          // Glissade : presque pas de frottement, on peut juste infléchir un peu.
          if (sp > 0) scaleH(Math.max(0, sp - sp * MOVE.slideFriction * dt) / sp);
          if (wl > 0) accelerate(wx, wz, run, MOVE.airAccel * 3, dt);
        } else if ((me.groundT || 0) < MOVE.hopWindow && sp > run) {
          // Juste après l'atterrissage avec de l'élan : on laisse le temps de ressauter sans freiner.
        } else if (wl > 0) {
          const max = (me.crouch ? MOVE.crouchSpeed : run) * (me.ads ? MOVE.adsMul : 1);
          if (sp > max) scaleH(Math.max(max, sp - Math.max(sp, MOVE.stopSpeed) * MOVE.friction * dt) / sp);
          // On va vers la vitesse voulue (demi-tour net, sans glisser).
          let dx = wx * max - me.vel[0], dz = wz * max - me.vel[2];
          const dl = Math.hypot(dx, dz), a = MOVE.accel * dt;
          if (dl > a) { dx *= a / dl; dz *= a / dl; }
          me.vel[0] += dx; me.vel[2] += dz;
        } else if (sp > 0) {
          scaleH(Math.max(0, sp - Math.max(sp, MOVE.stopSpeed) * MOVE.friction * dt) / sp);
        }
      } else if (wl > 0) {
        // En l'air : trajectoire directe. On peut corriger un peu (ou prendre de la vitesse après un saut
        // sur place, jusqu'à la vitesse de course), mais jamais accélérer ni virer en tournant la caméra.
        const before = hspeed();
        accelerate(wx, wz, run, MOVE.airAccel, dt);
        const after = hspeed();
        const cap = Math.max(before, Math.min(run, after));
        if (after > cap) scaleH(cap / after);
      }
      // Pentes : en glissade, on accélère en descendant (g·sin θ) et on ralentit en montant ;
      // accroupi dans une descente, on part en glissade. En haut d'une pente qui finit dans le vide, on décolle.
      const rb = me.grounded ? rampUnder() : null;
      let rampVy = 0;
      if (rb) {
        const ax = rb[7][1] === 'x' ? 0 : 2, sg = rb[7][0] === '-' ? -1 : 1;
        const k = (rb[4] - rb[1]) / (rb[ax + 3] - rb[ax]);
        const up = me.vel[ax] * sg;
        if (me.crouch && up < -1) me.slideT = Math.max(me.slideT, 0.15);
        if (me.slideT > 0) me.vel[ax] -= sg * MOVE.gravity * (k / Math.hypot(1, k)) * 0.85 * dt;
        rampVy = Math.max(0, up) * k;
      }
      me.slideT = Math.max(0, me.slideT - dt);
      me.slideCd = Math.max(0, (me.slideCd || 0) - dt);
      const hs = hspeed();
      if (hs > MOVE.maxHoriz) scaleH(MOVE.maxHoriz / hs);
      const gy = MOVE.gravity + (!me.grounded && me.crouch ? MOVE.fastFall : 0);
      me.vel[1] = Math.max(-55, me.vel[1] - gy * dt); // vitesse de chute plafonnée (pas de traversée des dalles fines)

      moveAxis(0, me.vel[0] * dt, wasGrounded);
      moveAxis(2, me.vel[2] * dt, wasGrounded);
      const jumping = me.vel[1] > 0;
      const vyBefore = me.vel[1];
      me.grounded = false;
      moveAxis(1, (me.vel[1] + (gy * dt) / 2) * dt, false); // vitesse moyenne du pas : la courbe du saut est exacte
      // Descente des marches sans « sauter »
      if (!me.grounded && wasGrounded && !jumping) {
        const g = groundBelow(MOVE.step);
        if (rampVy > 1.2) {
          me.vel[1] = rampVy; // tremplin
        } else if (g > -Infinity) {
          if (me.pos[1] - g > 0.3) me.eyeOffset += me.pos[1] - g;
          me.pos[1] = g;
          me.vel[1] = 0;
          me.grounded = true;
        }
      }
      if (me.grounded && !wasGrounded) {
        // Atterrissage : petit tassement de la caméra et de l'arme, proportionnel à la chute.
        const fall = Math.max(0, -vyBefore);
        if (fall > 2) { me.eyeOffset -= Math.min(0.06, fall * 0.004); me.landKick = Math.max(me.landKick || 0, Math.min(1, fall / 14)); }
        // Accroupi en touchant le sol assez vite : glissade. Saut prévu : il part à cette image même.
        if (me.crouch && hspeed() > MOVE.slideMin) startSlide(true);
        if (canMove && (keys.jump || me.jumpBuf > 0)) doJump(run);
      }
      me.groundT = me.grounded ? (wasGrounded ? (me.groundT || 0) + dt : 0) : 0;
      // On reste dans l'enceinte, quelle que soit la hauteur du saut.
      const ph = PLAYER.half;
      for (const [ax, lo, hi] of BOUND_AXES) {
        const min = map.bounds[lo] + ph, max = map.bounds[hi] - ph;
        if (me.pos[ax] < min) { me.pos[ax] = min; me.vel[ax] = Math.max(0, me.vel[ax]); }
        else if (me.pos[ax] > max) { me.pos[ax] = max; me.vel[ax] = Math.min(0, me.vel[ax]); }
      }
      if (me.pos[1] < -20) { // sécurité : retour au point d'apparition le plus proche
        let best = null, bd = Infinity;
        for (const sp of map.spawns.ffa) { const d = Math.hypot(sp[0] - me.pos[0], sp[2] - me.pos[2]); if (d < bd) { bd = d; best = sp; } }
        me.pos = best ? [best[0], best[1] + 0.01, best[2]] : [0, 3, 0];
        me.vel = [0, 0, 0];
        me.prev = null;
      }
    }

    // ---------- tir ----------
    // Axe de visée (sans dispersion) : regard + recul en cours.
    function aimDir() {
      const e = new THREE.Euler(me.pitch + me.recoil, me.yaw + me.recoilYaw, 0, 'YXZ');
      return new THREE.Vector3(0, 0, -1).applyEuler(e);
    }
    // Rayon du cône de dispersion (radians) — mêmes règles que le serveur (weapons.js).
    function currentCone() {
      const w = W(), sr = w.spreadRad;
      const speed = Math.hypot(me.vel[0], me.vel[2]);
      // Lunette du sniper : précis seulement une fois la lunette en place.
      const ads = w.scope ? (me.adsK > 0.92 ? 1 : 0) : me.adsK;
      const cone = spreadCone(w, { ads, moving: Math.min(1, speed / MOVE.speed), air: !me.grounded, slide: me.slideT > 0, bloom: me.bloom });
      return me.crouch && me.slideT <= 0 ? Math.max(sr.ads, cone * 0.8) : cone;
    }
    const eyeHeight = () => PLAYER.eye + (PLAYER.crouchEye - PLAYER.eye) * me.crouchK;
    function muzzleWorld() {
      if (!view) return camera.position.clone();
      view.holder.updateMatrixWorld(true);
      const p = view.muzzle.clone();
      view.group.localToWorld(p); // repère de la caméra de l'arme (= repère caméra)
      return p.applyMatrix4(camera.matrixWorld);
    }

    const BOLT_MS = 650; // réarmement du sniper : la lunette se baisse un instant
    const PUMP_MS = 380; // coup de pompe
    function tryFire(now) {
      const w = W();
      const heavy = !!(w.melee && firing2 && !firing);
      const want = heavy || (w.auto ? firing || fireQueued : fireQueued);
      if (!want || !locked || !me.alive || (phase !== 'play' && phase !== 'warmup') || now < me.nextShot || now < me.switchEnd) return;
      fireQueued = false;
      if (me.reloadEnd) {
        // Pompe : tirer interrompt le rechargement cartouche par cartouche (s'il reste au moins une cartouche).
        if (!(w.reload?.interruptible && me.ammo[me.weapon] > 0)) return;
        me.reloadEnd = me.reloadNext = 0;
      }
      if (!w.melee && me.ammo[me.weapon] <= 0) { playKit('dry'); if (COMMON.autoReload) startReload(now); return; }
      stopInspect();
      if (!w.melee) me.ammo[me.weapon] -= 1;
      me.nextShot = now + (heavy ? w.heavyDelay : w.fireDelay);
      if (w.melee) {
        // Le coup part au moment où la lame passe (taille : hitAt 0,08 s, estoc : 0,3 s). Les tailles alternent de côté.
        const atk = heavy ? w.attacks.stab : w.attacks.slash;
        if (heavy) me.stabT = 1;
        else { me.swingT = 1; if (atk.alternate) me.slashSide = -me.slashSide; }
        me.pendingMelee = { at: now + atk.hitAt * 1000, heavy, wi: me.weapon };
        playSound(w.sound.shot, 1, heavy ? 0.8 : 1);
        return;
      }
      shootNow(w, false);
    }
    // Lance un rayon (balle, plomb ou lame) et renvoie le point d'arrivée.
    function traceLocal(o, dir, range) {
      const wall = rayMap(map, o, dir, range);
      let endT = Math.min(wall.t, range), flesh = false;
      for (const r of remotes.values()) {
        if (!r.alive) continue;
        const h = rayPlayer(o, dir, [r.root.position.x, r.root.position.y, r.root.position.z], r.crouch, r.root.rotation.y, endT);
        if (h && h.t < endT) { endT = h.t; flesh = true; }
      }
      const end = new THREE.Vector3(o[0] + dir[0] * endT, o[1] + dir[1] * endT, o[2] + dir[2] * endT);
      return { end, flesh, wall: !flesh && wall.t <= range ? wall.n : null };
    }
    function shootNow(w, heavy) {
      const now = performance.now();
      const c = aimDir();
      const d = [c.x, c.y, c.z].map((v) => +v.toFixed(4));
      const o = [me.pos[0], me.pos[1] + eyeHeight(), me.pos[2]];
      // Dispersion : graine + rayon du cône envoyés au serveur, qui recalcule exactement les mêmes balles / plombs.
      const seed = (Math.random() * 4294967296) >>> 0;
      const cone = w.melee ? 0 : netCone(currentCone());
      if (!WEAPONS[me.weapon]?.melee) stats.shots += 1; // précision (écran de fin)
      api.send({
        a: 'shot', w: me.weapon, o: o.map((v) => +v.toFixed(3)), d,
        ...(w.melee ? {} : { s: seed, c: cone }),
        ...(heavy ? { h: 1 } : {}), ...(me.slideT > 0 ? { sl: 1 } : {}), ...(!me.grounded ? { air: 1 } : {}),
      });

      // Effet local immédiat (le serveur confirme les touches).
      if (w.melee) {
        const t = traceLocal(o, d, heavy ? w.heavyRange : w.range);
        if (t.flesh) { addSparks(t.end, null, true); playSound(w.sound.hitFlesh); }
        else if (t.wall) { addSparks(t.end, t.wall, false); playSound(w.sound.hitWall); }
        return;
      }
      const dl = Math.hypot(d[0], d[1], d[2]);
      const dn = d.map((v) => v / dl);
      const scoped = w.scope && me.adsK > 0.9;
      const from = scoped ? camera.position.clone().add(new THREE.Vector3(0, -0.12, 0)) : muzzleWorld();
      const offs = pelletOffsets(w, cone, seed);
      offs.forEach((off, i) => {
        const t = traceLocal(o, offsetDir(dn, off), w.range);
        if (i < 6) addTracer(from, t.end, w.look?.tracer, offs.length > 1 ? 0.6 : 1);
        if (t.flesh) addSparks(t.end, null, true);
        else if (t.wall) { if (i % 2 === 0) addSparks(t.end, t.wall, false); addDecal(t.end, t.wall); }
      });
      playSound(w.sound.shot);

      view.kick = 1;
      view.flashT = 0.05 * (w.look?.flash ?? 1);
      // Recul « à ressort » : l'arme part en arrière et se cabre, puis revient toute seule (force tirée de recoil.kick).
      const rk = Math.max(0.6, w.recoil.kick / 0.035);
      // En visée, l'arme ne fait presque que reculer en ligne droite : l'organe de visée reste sur la cible.
      const adsCalm = 1 - 0.8 * me.adsK;
      view.spv[2] += 0.7 * rk * (1 - 0.6 * me.adsK);
      view.spv[1] += 0.08 * rk * adsCalm;
      view.srv[0] += 3 * rk * adsCalm;
      view.srv[2] += (Math.random() - 0.5) * 1.5 * rk * adsCalm;
      // Recul du viseur : motif fixe (n° du tir dans la rafale), un peu moins fort en visée.
      if (now - me.lastShot > w.fireDelay + 250) me.shotK = 0;
      me.shotK += 1;
      me.lastShot = now;
      const [up, drift] = recoilAt(w, me.shotK);
      const rm = (1 - 0.25 * me.adsK) * (0.95 + Math.random() * 0.1);
      me.recoil += up * DEG * rm;
      me.recoilYaw -= drift * DEG * rm; // dérive positive = vers la droite
      me.shake = Math.max(me.shake, w.recoil.shake || 0);
      me.bloom = Math.min(w.spreadRad.bloomMax, me.bloom + w.spreadRad.bloom);
      const mode = w.fire.mode;
      if (mode === 'bolt') {
        me.boltUntil = now + BOLT_MS;
        later(() => { if (view && W() === w) { ejectShell(); playKit('bolt'); } }, BOLT_MS * 0.45);
      } else if (mode === 'pump') {
        const at = (w.fire.pumpAt || 0.3) * 1000;
        me.pumpUntil = now + at + PUMP_MS;
        later(() => { if (view && W() === w) playKit('pump'); }, at);
        later(() => { if (view && W() === w) ejectShell(); }, at + PUMP_MS * 0.45);
      } else ejectShell();
      if (flashLight) { flashLight.intensity = 6; flashLight.position.copy(camera.position); }
      if (me.ammo[me.weapon] === 0 && COMMON.autoReload) startReload(now + (mode === 'pump' ? (w.fire.pumpAt || 0.3) * 1000 + PUMP_MS : 0));
    }
    const timers = new Set();
    function later(fn, ms) {
      const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
      timers.add(id);
    }

    // Rechargement : chargeur entier ('mag') ou cartouche par cartouche ('shell', pompe).
    function startReload(now) {
      const w = W();
      if (w.melee || !w.reload || me.reloadEnd || me.ammo[me.weapon] >= w.mag || !me.alive) return;
      if (now < me.switchEnd) { if (me.ammo[me.weapon] === 0) later(() => startReload(performance.now()), me.switchEnd - now + 10); return; } // pas pendant qu'on sort l'arme
      stopInspect();
      const r = w.reload;
      const at = Math.max(now, performance.now());
      if (r.mode === 'shell') {
        const n = w.mag - me.ammo[me.weapon];
        me.reloadDur = (r.start + n * r.time + r.end) * 1000;
        me.reloadNext = at + (r.start + r.time) * 1000;
      } else {
        me.reloadDur = w.reloadMs;
        me.reloadNext = 0;
      }
      me.reloadEnd = at + me.reloadDur;
      const token = me.reloadEnd;
      if (r.mode !== 'shell') for (const [k, f] of [['out', r.out], ['in', r.in]]) later(() => { if (me.reloadEnd === token) playKit(k); }, at - performance.now() + f * me.reloadDur);
    }
    function updateReload(now) {
      if (!me.reloadEnd) return;
      const w = W();
      if (me.reloadNext && now >= me.reloadNext) {
        me.ammo[me.weapon] = Math.min(w.mag, (me.ammo[me.weapon] ?? 0) + 1);
        playKit('shell');
        me.reloadNext = me.ammo[me.weapon] < w.mag ? me.reloadNext + w.reload.time * 1000 : 0;
      }
      if (now >= me.reloadEnd) {
        me.reloadEnd = me.reloadNext = 0;
        if (w.reload?.mode !== 'shell') me.ammo[me.weapon] = w.mag;
      }
    }

    // ---------- effets ----------
    const tracerGeo = new THREE.CylinderGeometry(0.01, 0.01, 1, 6, 1, true);
    tracerGeo.rotateX(Math.PI / 2);
    tracerGeo.translate(0, 0, 0.5);
    // Traçantes, étincelles, impacts et douilles : objets créés une seule fois puis réutilisés (aucune
    // création de matériau ni de géométrie pendant le jeu, donc ni à-coup ni travail pour le ramasse-miettes).
    const pool = { tracers: [], sparks: [], decals: [], shells: [] };
    const tmpV = new THREE.Vector3(), tmpR = new THREE.Vector3(), tmpU = new THREE.Vector3(), tmpB = new THREE.Vector3();
    function fxEntry(list, make) {
      const e = list.pop() || make();
      if (!e.m.parent) world.scene.add(e.m);
      e.m.visible = true;
      return e;
    }
    function freeFx(list, i, back) {
      const e = list[i];
      e.m.visible = false;
      list[i] = list[list.length - 1];
      list.pop();
      back.push(e);
    }
    function addTracer(from, to, color = 0xffd27a, alpha = 1) {
      const e = fxEntry(pool.tracers, () => ({ m: new THREE.Mesh(tracerGeo, new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false })), life: 0, max: 0.07, a: 1 }));
      e.m.material.color.setHex(color || 0xffd27a);
      e.a = 0.9 * alpha;
      e.m.material.opacity = e.a;
      e.m.position.copy(from);
      e.m.lookAt(to);
      e.m.scale.set(1, 1, from.distanceTo(to));
      e.life = e.max;
      perf.note('tir');
      fx.tracers.push(e);
    }
    function addSparks(at, n, blood) {
      for (let i = 0; i < (blood ? 6 : 5); i++) {
        const e = fxEntry(pool.sparks, () => ({ m: new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })), v: new THREE.Vector3(), life: 0, max: 0.28, a: 1 }));
        e.m.material.map = blood ? bloodTex : glowTex;
        e.m.position.copy(at);
        const sc = blood ? 0.22 : 0.12;
        e.m.scale.set(sc, sc, 1);
        e.v.set((Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3);
        if (n) { e.v.x += n[0] * 2.5; e.v.y += n[1] * 2.5; e.v.z += n[2] * 2.5; }
        e.life = e.max;
        e.a = 1;
        e.m.material.opacity = 1;
        fx.sparks.push(e);
      }
    }
    const decalGeo = new THREE.CircleGeometry(0.05, 10);
    const decalMat = new THREE.MeshBasicMaterial({ color: 0x15161c, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    function addDecal(at, n) {
      if (!n) return;
      // 80 impacts au plus : le plus ancien est réutilisé.
      let m;
      if (fx.decals.length >= 80) { m = fx.decals.shift(); m.visible = true; }
      else { m = pool.decals.pop() || new THREE.Mesh(decalGeo, decalMat); if (!m.parent) world.scene.add(m); m.visible = true; }
      tmpV.set(n[0], n[1], n[2]);
      m.position.copy(at).addScaledVector(tmpV, 0.01);
      tmpR.copy(m.position).add(tmpV);
      m.lookAt(tmpR);
      fx.decals.push(m);
    }
    // Douilles : éjectées à droite de l'arme, elles tombent, rebondissent et restent un peu au sol.
    const shellGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.018, 8);
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xe0b040, metalness: 0.85, roughness: 0.3, emissive: 0x3a2800 });
    function ejectShell() {
      if (!view || !view.eject || !world) return;
      view.holder.updateMatrixWorld(true);
      const p = tmpV.copy(view.eject);
      view.group.localToWorld(p);
      p.applyMatrix4(camera.matrixWorld);
      const q = camera.quaternion;
      tmpR.set(1, 0, 0).applyQuaternion(q); tmpU.set(0, 1, 0).applyQuaternion(q); tmpB.set(0, 0, 1).applyQuaternion(q);
      // 40 douilles au plus : la plus ancienne est réutilisée.
      const e = fx.shells.length >= 40 ? fx.shells.shift() : fxEntry(pool.shells, () => ({ m: new THREE.Mesh(shellGeo, shellMat), v: new THREE.Vector3(), spin: new THREE.Vector3(), floor: 0, life: 0, rest: false }));
      e.m.visible = true;
      e.m.scale.setScalar(1);
      e.v.set(me.vel[0], Math.max(0, me.vel[1]), me.vel[2])
        .addScaledVector(tmpR, 2.2 + Math.random() * 1.2).addScaledVector(tmpU, 1.8 + Math.random()).addScaledVector(tmpB, 0.4 + Math.random() * 0.6);
      e.m.position.copy(p);
      e.m.rotation.set(Math.random() * 3, Math.random() * 3, Math.PI / 2);
      const down = rayMap(map, [p.x, p.y, p.z], [0, -1, 0], 6);
      e.floor = (down.t <= 6 ? p.y - down.t : me.pos[1]) + 0.0045;
      e.spin.set((Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30, (Math.random() - 0.5) * 30);
      e.life = 3;
      e.rest = false;
      fx.shells.push(e);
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
        if (s.life <= 0) { s.m.visible = false; fx.shells.splice(i, 1); pool.shells.push(s); }
      }
    }
    function clearFx() {
      while (fx.shells.length) freeFx(fx.shells, fx.shells.length - 1, pool.shells);
      while (fx.tracers.length) freeFx(fx.tracers, fx.tracers.length - 1, pool.tracers);
      while (fx.sparks.length) freeFx(fx.sparks, fx.sparks.length - 1, pool.sparks);
      for (const m of fx.decals) { m.visible = false; pool.decals.push(m); }
      fx.decals.length = 0;
    }
    function fadeFx(list, back, dt) {
      for (let i = list.length - 1; i >= 0; i--) {
        const p = list[i];
        p.life -= dt;
        if (p.v) { p.v.y -= 9 * dt; p.m.position.addScaledVector(p.v, dt); }
        p.m.material.opacity = Math.max(0, p.life / p.max) * p.a;
        if (p.life <= 0) freeFx(list, i, back);
      }
    }
    function updateFx(dt) {
      fadeFx(fx.tracers, pool.tracers, dt);
      fadeFx(fx.sparks, pool.sparks, dt);
      if (flashLight) flashLight.intensity = Math.max(0, flashLight.intensity - dt * 120);
      updateShells(dt);
    }

    // ---------- interface ----------
    // Repère de touche : croix blanche de 12 px (120 ms), rouge et plus grande à la tête. Petit « tac » discret.
    let audio = null, audioOut = null;
    // Tous les sons du jeu passent par ce réglage de volume (général × effets du jeu).
    const gameVol = () => settings.vol * getVolume('master');
    function gameOut() {
      audio ??= new AudioContext();
      if (!audioOut) { audioOut = audio.createGain(); audioOut.connect(audio.destination); }
      audioOut.gain.value = gameVol();
      return audioOut;
    }
    function hitSound(head) {
      if (!settings.hitSound) return;
      try {
        audio ??= new AudioContext();
        const t = audio.currentTime;
        const o = audio.createOscillator(), g = audio.createGain();
        o.type = 'square';
        o.frequency.setValueAtTime(head ? 1500 : 1000, t);
        o.frequency.exponentialRampToValueAtTime(head ? 900 : 600, t + 0.04);
        g.gain.setValueAtTime(0.05, t);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
        o.connect(g).connect(gameOut());
        o.start(t);
        o.stop(t + 0.06);
      } catch { /* pas de son */ }
    }
    // Sons d'armes : synthétisés à partir de la signature de weapons.js (oscillateur qui descend + souffle filtré).
    // vol : volume (tirs des autres atténués par la distance) ; pitch : variation de hauteur.
    let noiseBuf = null;
    function playSound(spec, vol = 1, pitch = 1) {
      if (!spec) return;
      try {
        audio ??= new AudioContext();
        const out = gameOut(), t = audio.currentTime;
        const gain = (spec.gain ?? 0.5) * 0.32 * vol;
        if (gain < 0.004) return;
        const pv = pitch * (0.96 + Math.random() * 0.08);
        if (spec.osc) {
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = spec.osc;
          o.frequency.setValueAtTime(spec.f0 * pv, t);
          o.frequency.exponentialRampToValueAtTime(Math.max(20, spec.f1 * pv), t + spec.dur);
          g.gain.setValueAtTime(gain, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + spec.dur);
          o.connect(g).connect(out);
          o.start(t);
          o.stop(t + spec.dur + 0.02);
        }
        const nz = spec.noise;
        if (nz) {
          if (!noiseBuf) {
            noiseBuf = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
            const ch = noiseBuf.getChannelData(0);
            for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
          }
          const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
          src.buffer = noiseBuf;
          f.type = nz.filter;
          f.frequency.setValueAtTime(nz.freq * pv, t);
          if (nz.freqEnd) f.frequency.exponentialRampToValueAtTime(nz.freqEnd * pv, t + nz.dur);
          f.Q.value = nz.q ?? 1;
          g.gain.setValueAtTime(gain * 0.9, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + nz.dur);
          src.connect(f).connect(g).connect(out);
          src.start(t, Math.random() * 0.5);
          src.stop(t + nz.dur + 0.02);
        }
        if (spec.crack) { // claquement sec (sniper)
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = 'square';
          o.frequency.setValueAtTime(spec.crack, t);
          g.gain.setValueAtTime(gain * 0.4, t);
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.025);
          o.connect(g).connect(out);
          o.start(t);
          o.stop(t + 0.03);
        }
      } catch { /* pas de son */ }
    }
    // Petits bruits mécaniques : changement d'arme, chargeur, culasse, pompe, détente à vide.
    const KIT = {
      swap: { osc: 'triangle', f0: 700, f1: 380, dur: 0.05, noise: { filter: 'highpass', freq: 2500, q: 0.7, dur: 0.04 }, gain: 0.18 },
      dry: { osc: 'square', f0: 1600, f1: 1200, dur: 0.02, gain: 0.2 },
      out: { osc: 'triangle', f0: 520, f1: 300, dur: 0.06, noise: { filter: 'bandpass', freq: 1800, q: 1, dur: 0.05 }, gain: 0.25 },
      in: { osc: 'square', f0: 900, f1: 600, dur: 0.04, noise: { filter: 'bandpass', freq: 3000, q: 1.2, dur: 0.05 }, gain: 0.3 },
      shell: { osc: 'triangle', f0: 650, f1: 420, dur: 0.05, noise: { filter: 'bandpass', freq: 2200, q: 1, dur: 0.04 }, gain: 0.25 },
      pump: { osc: 'sawtooth', f0: 240, f1: 140, dur: 0.12, noise: { filter: 'bandpass', freq: 1400, q: 0.9, dur: 0.14 }, gain: 0.35 },
      bolt: { osc: 'square', f0: 420, f1: 260, dur: 0.08, noise: { filter: 'bandpass', freq: 2000, q: 1, dur: 0.1 }, gain: 0.3 },
    };
    const playKit = (k) => playSound(KIT[k]);

    // Sons des dangers de la carte : sirène, train, coupure de courant, bonus ramassé.
    function envSound(kind) {
      try {
        audio ??= new AudioContext();
        const out = gameOut(), t = audio.currentTime;
        const tone = (type, f0, f1, at, len, vol) => {
          const o = audio.createOscillator(), g = audio.createGain();
          o.type = type;
          o.frequency.setValueAtTime(f0, t + at);
          if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + at + len);
          g.gain.setValueAtTime(0.0001, t + at);
          g.gain.exponentialRampToValueAtTime(vol, t + at + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
          o.connect(g).connect(out);
          o.start(t + at);
          o.stop(t + at + len + 0.05);
        };
        const noise = (at, len, freq, vol, attack) => {
          const n = Math.floor(audio.sampleRate * len), buf = audio.createBuffer(1, n, audio.sampleRate), ch = buf.getChannelData(0);
          for (let i = 0; i < n; i++) ch[i] = Math.random() * 2 - 1;
          const src = audio.createBufferSource(), f = audio.createBiquadFilter(), g = audio.createGain();
          src.buffer = buf; f.type = 'lowpass'; f.frequency.value = freq;
          g.gain.setValueAtTime(0.0001, t + at);
          g.gain.exponentialRampToValueAtTime(vol, t + at + attack);
          g.gain.exponentialRampToValueAtTime(0.0001, t + at + len);
          src.connect(f).connect(g).connect(out);
          src.start(t + at);
        };
        if (kind === 'warn') for (let i = 0; i < 6; i++) tone('square', i % 2 ? 660 : 880, i % 2 ? 660 : 880, i * 0.5, 0.42, 0.035);
        if (kind === 'train') {
          tone('sawtooth', 311, 300, 0, 0.9, 0.05); tone('sawtooth', 370, 356, 0, 0.9, 0.04); // klaxon
          noise(0, 4.2, 160, 0.35, 1.4); // grondement
          noise(0.6, 2.6, 900, 0.06, 0.8); // crissement des roues
        }
        if (kind === 'dark') { tone('sine', 90, 40, 0, 0.35, 0.12); noise(0, 0.25, 2000, 0.05, 0.01); }
        if (kind === 'pick') { tone('sine', 660, 990, 0, 0.18, 0.06); tone('sine', 990, 1320, 0.09, 0.2, 0.05); }
      } catch { /* pas de son */ }
    }
    function showHit(head, kill) {
      hitm.className = 'f-hit';
      void hitm.offsetWidth;
      hitm.className = 'f-hit on' + (head ? ' head' : '') + (kill ? ' kill' : '');
      clearTimeout(hitTimer);
      hitTimer = setTimeout(() => { hitm.className = 'f-hit'; }, kill ? 220 : 120);
      hitSound(head);
    }
    // Messages au centre : la 1re ligne en grand, les bonus en dessous, avec un petit rebond.
    let streak = 0; // éliminations d'affilée sans mourir
    const stats = { shots: 0, hits: 0, heads: 0, best: 0 }; // mes stats de la partie (hors échauffement)
    const BONUS = {
      kill: ['ÉLIMINATION', 'skull'], head: ['HEADSHOT', 'headshot'], drift: ['EN GLISSADE', 'bolt'],
      air: ['EN PLEIN VOL', 'star'], streak: ['SÉRIE', 'fire'],
    };
    function showPoints(list) {
      pops.replaceChildren();
      list.forEach(([k, pts], i) => {
        const [label, ico] = BONUS[k] ?? [String(k).toUpperCase(), 'star'];
        const row = el('div', `pop ${k}${i ? '' : ' main'}`);
        const ic = el('span', 'ic');
        ic.innerHTML = icon(ico);
        row.append(ic);
        if (k === 'streak') row.append(el('span', 'lb', `${label} x${pts}`));
        else row.append(el('b', null, `+${pts}`), el('span', 'lb', label));
        row.style.animationDelay = `${i * 110}ms`;
        pops.append(row);
        setTimeout(() => row.remove(), 1900 + i * 110);
      });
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
    // Fil des éliminations : [tueur] [arme] [tête] [victime], les 4 derniers.
    function addFeed(killer, victim, head, w, cause) {
      const row = el('div', 'row' + (killer === api.me ? ' mine' : victim === api.me ? ' mine dead' : ''));
      const k = info.get(killer), v = info.get(victim);
      const kn = el('b', null, k ? k.name : '');
      const vn = el('b', null, v ? v.name : '?');
      if (k) kn.style.color = hex(playerColor(k.team, k.color));
      if (v) vn.style.color = hex(playerColor(v.team, v.color));
      if (!killer) row.append(vn, el('span', 'txt', cause === 'train' ? 'percuté par le train' : 's’est éliminé'));
      else {
        const gun = el('span', 'gun');
        gun.innerHTML = weaponArt(WEAPONS[w]?.id ?? 'ar');
        gun.title = WEAPONS[w]?.name ?? '';
        row.append(kn, gun);
        if (head) { const hs = el('span', 'hs'); hs.innerHTML = icon('headshot', '', 'Headshot'); row.append(hs); }
        row.append(vn);
      }
      feed.prepend(row);
      setTimeout(() => row.classList.add('out'), 5000);
      setTimeout(() => row.remove(), 5600);
      while (feed.children.length > 4) feed.lastChild.remove();
    }
    function setScores(scores) {
      for (const [id, k, dd, sc] of scores) { const p = info.get(id); if (p) { p.kills = k; p.deaths = dd; p.score = sc ?? 0; } }
      renderScores();
    }
    const teamLabel = (t) => (mode === 'duel' ? [...info.values()].find((p) => p.team === t)?.name ?? TEAM_NAMES[t] : TEAM_NAMES[t]);
    function renderScores() {
      const ids = [...info.keys()];
      const fill = (elx, title, value, pips, mine, color) => {
        elx.replaceChildren();
        elx.classList.remove('empty');
        elx.classList.toggle('mine', !!mine);
        elx.style.setProperty('--tc', hex(color));
        const txt = el('div', 'txt');
        txt.append(el('span', 'n', title));
        if (pips) {
          const row = el('div', 'pips');
          for (let i = 0; i < pips[1]; i++) row.append(el('i', i < pips[0] ? 'on' : ''));
          txt.append(row);
        }
        elx.append(txt, el('b', null, String(value)));
      };
      const byScore = (a, b) => info.get(b).score - info.get(a).score || info.get(b).kills - info.get(a).kills || info.get(a).deaths - info.get(b).deaths;
      top.classList.toggle('ffa', !M.teams);
      top.classList.toggle('solo', solo);
      if (!solo && M.teams) {
        // Équipes / duel : manches gagnées de chaque côté
        for (const t of [0, 1]) fill(t ? scoreR : scoreL, teamLabel(t), teamRounds[t], [teamRounds[t], M.roundsToWin], me.team === t, playerColor(t, 0));
      } else if (!solo) {
        // Chacun pour soi : ma place et mes éliminations, face au premier (ou au deuxième si je mène)
        const order = [...ids].sort((a, b) => info.get(b).kills - info.get(a).kills || byScore(a, b));
        const rank = order.indexOf(api.me);
        const mine = info.get(api.me);
        if (mine) fill(scoreL, `Toi · ${rank + 1}${rank ? 'e' : 'er'}`, mine.kills, null, true, 0xffb320);
        const rival = order[rank === 0 ? 1 : 0];
        const rp = rival != null ? info.get(rival) : null;
        if (rp) fill(scoreR, `${rank === 0 ? '2e' : '1er'} · ${rp.name}`, rp.kills, null, false, playerColor(rp.team, rp.color));
        else { scoreR.replaceChildren(el('span', 'n', 'Seul ici')); scoreR.classList.add('empty'); }
      }
      // Tableau des scores (Tab) : équipes en couleur, lignes alternées, K/D, ping, ma ligne surlignée
      const teams = M.teams && !solo;
      board.replaceChildren();
      const hd = el('div', 'hd');
      const goal = solo ? 'Entraînement' : M.teams ? `${mode === 'duel' ? 'Premier' : 'Première équipe'} à ${M.roundsToWin} manches` : `Premier à ${M.killsToWin} éliminations`;
      hd.append(el('b', null, solo ? 'Entraînement' : M.name), el('span', null, `${MAPS[mapIndex].name} · ${goal}`));
      board.append(hd);
      const cols = () => {
        const r = el('div', 'row cols');
        r.append(el('span', 'rk', teams ? '' : '#'), el('span', 'n', 'Joueur'), el('span', null, 'Score'), el('span', null, 'Élim.'), el('span', null, 'Morts'), el('span', null, 'K/D'), el('span', null, 'Ping'));
        return r;
      };
      const line = (id, i) => {
        const p = info.get(id);
        const row = el('div', 'row' + (id === api.me ? ' me' : ''));
        const n = el('span', 'n', p.name);
        n.style.setProperty('--pc', hex(playerColor(p.team, p.color)));
        const kd = p.deaths ? (p.kills / p.deaths).toFixed(2) : p.kills.toFixed(2);
        const pg = id === api.me ? ping : p.ping;
        row.append(el('span', 'rk', teams ? '' : String(i + 1)), n, el('b', null, String(p.score)), el('span', null, String(p.kills)), el('span', null, String(p.deaths)), el('span', null, kd),
          el('span', 'pg' + (pg > 150 ? ' bad' : pg > 80 ? ' mid' : ''), solo ? '—' : pg == null ? '…' : String(pg)));
        return row;
      };
      if (teams) {
        for (const t of [0, 1]) {
          const sec = el('div', 'team');
          sec.style.setProperty('--tc', hex(playerColor(t, 0)));
          const th = el('div', 'th');
          th.append(el('b', null, mode === 'duel' ? TEAM_NAMES[t] : teamLabel(t)), el('span', null, `${teamRounds[t]} manche${teamRounds[t] > 1 ? 's' : ''}`));
          sec.append(th, cols());
          const rows = el('div', 'rows');
          ids.filter((id) => info.get(id).team === t).sort(byScore).forEach((id, i) => rows.append(line(id, i)));
          sec.append(rows);
          board.append(sec);
        }
      } else {
        const sec = el('div', 'team solo');
        sec.append(cols());
        const rows = el('div', 'rows');
        [...ids].sort((a, b) => info.get(b).kills - info.get(a).kills || byScore(a, b)).forEach((id, i) => rows.append(line(id, i)));
        sec.append(rows);
        board.append(sec);
      }
    }
    // ---------- écran de mort ----------
    let boardOpen = false, boardAt = 0;
    let deathRespawn = 0, deathTotal = 1, deathNum = el('b'), deathFill = el('u');
    function showDeath(d) {
      const k = d.killer && d.killer !== api.me ? info.get(d.killer) : null;
      deathBox.replaceChildren();
      deathBox.append(el('small', 'lbl', k ? 'Éliminé par' : d.cause === 'train' ? 'Percuté par le train' : 'Tu t’es éliminé'));
      if (k) {
        const who = el('b', 'who', k.name);
        who.style.color = hex(playerColor(k.team, k.color));
        const w = WEAPONS[d.w];
        const how = el('div', 'how');
        how.innerHTML = `${weaponArt(w?.id ?? 'ar')}<span>${w?.name ?? ''}</span>${d.head ? `<em>${icon('headshot')}à la tête</em>` : ''}`;
        deathBox.append(who, how);
        if (d.khp != null) {
          const hp = el('div', 'khp');
          const bar = el('i');
          const f = el('u');
          f.style.width = `${d.khp}%`;
          f.style.setProperty('--hue', String(Math.round(130 * (d.khp / 100) ** 1.6)));
          bar.append(f);
          hp.append(el('span', null, 'Il lui reste'), el('b', null, `${d.khp} PV`), bar);
          deathBox.append(hp);
        }
      }
      deathRespawn = d.respawn ? performance.now() + d.respawn : 0;
      deathTotal = d.respawn || 1;
      if (deathRespawn) {
        const rs = el('div', 'respawn');
        deathNum = el('b', 'num', String(Math.ceil(d.respawn / 1000)));
        deathFill = el('u');
        const track = el('i');
        track.append(deathFill);
        rs.append(el('span', null, 'Retour dans'), deathNum, track);
        deathBox.append(rs);
      } else if (M.rounds && !solo) deathBox.append(el('div', 'note', 'Fin de la manche pour toi'));
      const cls = el('button', 'btn btn--ghost btn--sm f-cls');
      cls.innerHTML = '<kbd>B</kbd>Changer de classe';
      cls.onclick = () => openLoadout();
      deathBox.append(cls);
      deathBox.classList.remove('in');
      void deathBox.offsetWidth;
      deathBox.classList.add('in');
    }

    // ---------- écran de fin de partie ----------
    let endTimer = 0;
    const CONFETTI = ['#ffb320', '#ff3d9a', '#19cfff', '#36dd6e', '#a66bff', '#ffffff'];
    function showEnd(d) {
      const ids = [...info.keys()].filter((id) => info.get(id));
      const tie = M.teams ? d.team == null : d.winner == null;
      const won = !tie && (M.teams ? d.team === me.team : d.winner === api.me);
      const byScore = (a, b) => info.get(b).score - info.get(a).score || info.get(b).kills - info.get(a).kills || info.get(a).deaths - info.get(b).deaths;
      const order = M.teams ? [...ids].sort(byScore) : [...ids].sort((a, b) => info.get(b).kills - info.get(a).kills || byScore(a, b));
      const mvp = [...ids].sort(byScore)[0];
      endBox.replaceChildren();
      endBox.className = 'f-end ' + (tie ? 'tie' : won ? 'won' : 'lost');
      if (won || tie) {
        const c = el('div', 'f-confetti');
        for (let i = 0; i < 80; i++) {
          const b = el('i');
          b.style.cssText = `left:${Math.random() * 100}%;--dx:${Math.round((Math.random() - 0.5) * 220)}px;--r:${Math.round((Math.random() * 2 - 1) * 900)}deg;`
            + `animation-delay:${(Math.random() * 2.2).toFixed(2)}s;animation-duration:${(2.8 + Math.random() * 2.4).toFixed(2)}s;`
            + `background:${CONFETTI[i % CONFETTI.length]};width:${5 + Math.round(Math.random() * 6)}px;height:${7 + Math.round(Math.random() * 9)}px`;
          c.append(b);
        }
        endBox.append(c);
      }
      // titre
      const head = el('header');
      const [ra, rb] = teamRounds;
      let sub = '';
      if (M.teams) sub = tie ? `${ra} manches partout` : mode === 'duel' ? `${info.get(d.winner)?.name ?? TEAM_NAMES[d.team]} gagne ${Math.max(ra, rb)} à ${Math.min(ra, rb)}` : `Les ${TEAM_NAMES[d.team]} gagnent ${Math.max(ra, rb)} à ${Math.min(ra, rb)}`;
      else sub = tie ? 'Personne ne se détache' : `${info.get(d.winner)?.name ?? ''} gagne avec ${info.get(d.winner)?.kills ?? 0} éliminations`;
      head.append(el('h1', null, tie ? 'Égalité' : won ? 'Victoire !' : 'Défaite'), el('p', null, sub));
      endBox.append(head);
      // podium (2e, 1er, 3e) avec les vrais personnages
      const pod = el('div', 'podium');
      const top3 = order.slice(0, 3);
      const pics = [];
      for (const i of [1, 0, 2]) {
        const id = top3[i];
        if (id == null) continue;
        const p = info.get(id);
        const col = el('div', `step s${i + 1}${id === api.me ? ' me' : ''}`);
        col.style.setProperty('--tc', hex(playerColor(p.team, p.color)));
        col.style.setProperty('--d', `${[0.55, 0.3, 0.05][i]}s`);
        const pic = el('div', 'pic');
        if (id === mvp && ids.length > 1) { const m = el('span', 'mvp'); m.innerHTML = `${icon('crown')}MVP`; pic.append(m); }
        pics.push([pic, p]);
        const blk = el('div', 'blk');
        blk.append(el('em', null, String(i + 1)));
        col.append(pic, el('b', 'nm', p.name), el('span', 'sc', M.teams ? `${p.score} pts` : `${p.kills} élim. · ${p.score} pts`), blk);
        pod.append(col);
      }
      endBox.append(pod);
      import('../../ui/portraits.js').then((m) => {
        for (const [pic, p] of pics) {
          const im = el('img');
          im.alt = '';
          im.src = m.portrait(p.look, playerColor(p.team, p.color), p.name);
          pic.prepend(im);
        }
      }).catch(() => {});
      // mes stats
      const mine = info.get(api.me) ?? { score: 0, kills: 0, deaths: 0 };
      const kd = mine.deaths ? (mine.kills / mine.deaths).toFixed(2) : mine.kills.toFixed(2);
      const acc = stats.shots ? Math.round((100 * Math.min(stats.hits, stats.shots)) / stats.shots) : 0;
      const st = el('div', 'stats');
      for (const [k, v] of [['Score', mine.score], ['Élim.', mine.kills], ['Morts', mine.deaths], ['K/D', kd], ['Têtes', stats.heads], ['Précision', `${acc} %`], ['Meilleure série', stats.best]]) {
        const c = el('div');
        c.append(el('b', null, String(v)), el('span', null, k));
        st.append(c);
      }
      endBox.append(st);
      // XP et récompenses (données de démonstration, en attendant la vraie progression)
      const gain = Math.round(mine.score + (won ? 200 : tie ? 100 : 50));
      const coins = Math.max(5, Math.round(gain / 10));
      const xp = el('div', 'xp');
      const lvl = el('b', 'lvl', `Niv. ${DEMO.level}`);
      const bar = el('i');
      const fill = el('u');
      fill.style.width = `${(DEMO.xp / DEMO.xpNext) * 100}%`;
      bar.append(fill);
      const gainEl = el('span', 'gain', '+0 XP');
      const rew = el('span', 'rew');
      rew.innerHTML = `${icon('coin')}+${coins}`;
      const up = el('div', 'up');
      xp.append(lvl, bar, gainEl, rew, up);
      endBox.append(xp);
      // boutons
      const act = el('div', 'act');
      const again = el('button', 'btn btn--accent btn--lg btn--play f-again');
      again.innerHTML = `${icon('play')}Rejouer`;
      again.onclick = () => {
        sessionStorage.setItem('arena-replay', '1'); // de retour au salon, on sera « Prêt » tout seul
        again.disabled = true;
        again.innerHTML = `${icon('check')}Prêt pour la suivante`;
        sfx.play('confirm');
      };
      const back = el('button', 'btn btn--ghost btn--lg');
      back.innerHTML = `${icon('back')}Menu`;
      back.onclick = () => { sfx.play('back'); api.leave ? api.leave() : document.getElementById('btn-quit-game')?.click(); };
      const left = el('span', 'left');
      act.append(again, back, left);
      endBox.append(act);
      // retour au salon
      const endAt = performance.now() + (d.ms || 14000);
      clearInterval(endTimer);
      const tick = () => { left.textContent = `Retour au salon dans ${Math.max(0, Math.ceil((endAt - performance.now()) / 1000))} s`; };
      tick();
      endTimer = setInterval(tick, 250);
      // barre d'XP qui monte (et passage de niveau en grand)
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      (async () => {
        await wait(1500);
        const t0 = performance.now();
        const count = () => { const k = Math.min(1, (performance.now() - t0) / 1200); gainEl.textContent = `+${Math.round(gain * k)} XP`; if (k < 1 && endBox.isConnected) requestAnimationFrame(count); };
        count();
        let x = DEMO.xp + gain, L = DEMO.level;
        const next = DEMO.xpNext;
        if (x >= next) {
          fill.style.width = '100%';
          await wait(900);
          L += 1;
          x -= next;
          lvl.textContent = `Niv. ${L}`;
          up.textContent = `Niveau ${L} !`;
          up.classList.add('on');
          sfx.play('unlock');
          fill.style.transition = 'none';
          fill.style.width = '0%';
          void fill.offsetWidth;
          fill.style.transition = '';
          await wait(60);
        }
        fill.style.width = `${(Math.min(x, next) / next) * 100}%`;
      })();
      endBox.classList.remove('hidden');
      if (won) sfx.play('unlock');
    }

    function renderSlots() {
      slots.replaceChildren();
      loadout(me.cls).forEach((wi, i) => {
        const s = el('span', i === me.slot ? 'on' : '');
        s.title = WEAPONS[wi].name;
        s.innerHTML = weaponArt(WEAPONS[wi].id);
        s.append(el('kbd', null, String(i + 1)));
        slots.append(s);
      });
      wArt.innerHTML = weaponArt(WEAPONS[me.weapon]?.id ?? 'ar');
    }

    // ---------- menu (Jouer / Classe / Paramètres / Commandes) ----------
    function renderMenu() {
      if (menuTab === 'viseur') { menuTab = 'params'; setTab = 'interface'; }
      if (menuTab === 'touches') { menuTab = 'params'; setTab = 'controles'; }
      if (menuTab !== 'jouer' && menuTab !== 'params') menuTab = 'jouer';
      menu.classList.toggle('is-pause', menuTab === 'jouer');
      menu.classList.toggle('is-set', menuTab === 'params');
      menu.classList.toggle('is-over', phase === 'over');
      // Vue « pause » : presque transparente, un gros bouton JOUER et des raccourcis vers les réglages
      if (menuTab === 'jouer') {
        menuBox.replaceChildren();
        const wrap = el('div', 'f-pause');
        if (phase === 'over') return; // l'écran de fin prend la place
        wrap.append(el('h2', null, 'Pause'));
        const go = el('button', 'btn btn--accent btn--xl btn--play btn--block f-go');
        go.innerHTML = `${icon('play')}Reprendre`;
        go.onclick = () => lock();
        const opts = el('button', 'btn btn--secondary btn--block f-opt');
        opts.innerHTML = `${icon('settings')}Paramètres`;
        opts.onclick = () => { menuTab = 'params'; renderSettings(); menu.classList.remove('is-pause'); menu.classList.add('is-set'); };
        const quit = el('button', 'btn btn--secondary btn--block f-opt');
        quit.innerHTML = `${icon('back')}Quitter`;
        quit.onclick = () => document.getElementById('btn-quit-game')?.click();
        for (const b of [go, opts, quit]) b.dataset.sfx = 'tick';
        wrap.append(go, opts, quit);
        const code = document.getElementById('game-code')?.textContent;
        wrap.append(el('p', 'f-hint', `${code ? `Code ${code} · ` : ''}Échap pour reprendre`));
        if (isTouch) wrap.append(el('p', 'warn', 'Ce jeu se joue sur ordinateur, avec un clavier et une souris.'));
        menuBox.append(wrap);
        return;
      }
      if (menuTab !== 'params') { menuTab = 'params'; }
      if (!menuBox.querySelector('.f-set')) renderSettings();
    }

    // ---------- Paramètres : Contrôles · Vidéo · Audio · Interface · Compte ----------
    // Tout est réel et enregistré dans le navigateur, sauf le niveau du compte (données de démo).
    const SET_TABS = [
      ['controles', 'Contrôles', 'mouse', 'var(--accent)'],
      ['video', 'Vidéo', 'monitor', 'var(--secondary)'],
      ['audio', 'Audio', 'volume', 'var(--pink)'],
      ['interface', 'Interface', 'crosshair', 'var(--green)'],
      ['compte', 'Compte', 'user', 'var(--blue-l)'],
    ];
    const TAB_KEYS = {
      controles: ['sens', 'adsSens', 'invertY', 'rawInput', 'fov', 'binds'],
      video: ['quality', 'fullscreen', 'bob'],
      audio: ['vol', 'hitSound'],
      interface: ['hudScale', 'hudAlpha', 'hudNet', ...Object.keys(DEFAULTS).filter((k) => k.startsWith('cross'))],
    };
    let setTab = 'controles';
    let capture = null; // { act, i } pendant qu'on attend la nouvelle touche
    let setMsg = null; // { text, bad }
    let wipeArmed = false;
    const actName = (a) => ACTIONS.find(([id]) => id === a)?.[1] ?? a;
    const resetKeys = (keys) => {
      for (const k of keys) settings[k] = k === 'binds' ? structuredClone(DEFAULT_BINDS) : DEFAULTS[k];
      KEYS = buildKeyMap(settings.binds);
      saveSettings();
      applySettings(keys.includes('quality'));
    };

    function renderSettings() {
      menuBox.replaceChildren();
      const wrap = el('div', 'f-set');
      const tabInfo = SET_TABS.find(([id]) => id === setTab);
      wrap.style.setProperty('--tc', tabInfo[3]);

      // --- petits composants ---
      const row = (label, ctl, val, hint) => {
        const r = el('div', 'f-row');
        const l = el('span', 'lbl', label);
        if (hint) l.append(el('small', null, hint));
        r.append(l, ctl, val ?? el('span', 'val'));
        return r;
      };
      const slider = (label, get, set, min, max, step, fmt, hint, onDone) => {
        const v = el('span', 'val', fmt(get()));
        const r = el('input', 'slider');
        r.type = 'range'; r.min = String(min); r.max = String(max); r.step = String(step); r.value = String(get());
        const paint = () => r.style.setProperty('--v', `${((Number(r.value) - min) / (max - min)) * 100}%`);
        paint();
        r.oninput = () => { set(Number(r.value)); v.textContent = fmt(Number(r.value)); paint(); };
        r.onchange = () => { sfx.play('tick'); onDone?.(); };
        return row(label, r, v, hint);
      };
      const toggle = (label, get, set, hint) => {
        const s = el('label', 'switch');
        const c = el('input');
        c.type = 'checkbox';
        c.checked = !!get();
        c.onchange = () => { set(c.checked); sfx.play('tick'); };
        s.append(c, el('span', 'track'));
        return row(label, s, null, hint);
      };
      const choice = (label, opts, get, set, hint) => {
        const g = el('div', 'f-seg');
        for (const [v, t] of opts) {
          const b = el('button', get() === v ? 'on' : '', t);
          b.onclick = () => { set(v); sfx.play('tick'); for (const x of g.children) x.classList.toggle('on', x === b); };
          g.append(b);
        }
        return row(label, g, null, hint);
      };
      const S = (key, quality = false) => [() => settings[key], (v) => { settings[key] = v; saveSettings(); applySettings(quality); }];
      const pct = (v) => `${Math.round(v * 100)} %`;
      const grp = (t) => el('h3', 'f-grp', t);

      // --- haut : retour + titre ---
      const head = el('div', 'f-set-hd');
      const back = el('button', 'btn btn--ghost btn--sm f-set-back');
      back.innerHTML = `${icon('back')}Retour`;
      back.dataset.sfx = 'back';
      back.onclick = () => { capture = null; setMsg = null; menuTab = 'jouer'; renderMenu(); };
      head.append(back, el('h2', null, 'Paramètres'));

      // --- onglets verticaux ---
      const nav = el('nav', 'f-set-nav');
      for (const [id, label, ic, col] of SET_TABS) {
        const b = el('button', 'f-set-tab' + (id === setTab ? ' on' : ''));
        b.style.setProperty('--tc', col);
        b.innerHTML = `${icon(ic)}<span>${label}</span>`;
        b.onclick = () => { if (id === setTab) return; setTab = id; capture = null; setMsg = null; wipeArmed = false; sfx.play('tick'); renderSettings(); };
        nav.append(b);
      }

      const page = el('div', 'f-set-page');
      page.dataset.tab = setTab;

      if (setTab === 'controles') {
        page.append(
          grp('Souris'),
          slider('Sensibilité', ...S('sens'), 0.2, 3, 0.05, (v) => v.toFixed(2)),
          slider('Sensibilité en visant', ...S('adsSens'), 0.2, 1.5, 0.05, (v) => `× ${v.toFixed(2)}`, 'par rapport à la normale'),
          toggle('Inverser la souris (haut / bas)', ...S('invertY')),
          toggle('Mouvement brut (sans accélération du système)', ...S('rawInput')),
          slider('Champ de vision', ...S('fov'), 70, 110, 1, (v) => `${v}°`),
          grp('Touches'),
        );
        const msg = el('p', 'f-keymsg' + (setMsg?.bad ? ' bad' : ''), setMsg?.text ?? (capture
          ? `Appuie sur la nouvelle touche pour « ${actName(capture.act)} »… (Échap : annuler, Retour arrière : effacer)`
          : 'Clique sur une touche pour la changer. Les touches se suivent : souris pour viser et tirer, molette pour changer d’arme, Échap pour la pause.'));
        page.append(msg);
        const list = el('div', 'f-keys');
        for (const [a, label] of ACTIONS) {
          const codes = settings.binds[a];
          const none = !codes[0] && !codes[1];
          const r = el('div', 'f-krow' + (none ? ' bad' : ''));
          r.append(el('span', 'lbl', label));
          codes.forEach((c, i) => {
            const k = el('button', 'f-key' + (c ? '' : ' empty') + (capture?.act === a && capture.i === i ? ' wait' : ''));
            k.textContent = capture?.act === a && capture.i === i ? '…' : c ? keyName(c) : (none && i === 0 ? 'Aucune touche' : '—');
            k.onclick = () => {
              capture = capture?.act === a && capture.i === i ? null : { act: a, i };
              setMsg = null;
              sfx.play('tick');
              renderSettings();
            };
            r.append(k);
          });
          list.append(r);
        }
        page.append(list);
      } else if (setTab === 'video') {
        page.append(
          grp('Image'),
          choice('Qualité', [['haute', 'Haute'], ['basse', 'Basse']], ...S('quality', true), 'Basse : sans ombres, pour les PC lents'),
          toggle('Plein écran en jouant', ...S('fullscreen')),
          toggle('Balancement de la caméra', ...S('bob'), 'quand tu cours'),
        );
        const fpsNow = el('p', 'f-note');
        const tick = () => { if (!fpsNow.isConnected) return; fpsNow.textContent = `En ce moment : ${Math.round(fpsShown || 0)} images/s.`; setTimeout(tick, 500); };
        page.append(fpsNow);
        tick();
      } else if (setTab === 'audio') {
        page.append(
          grp('Volume'),
          slider('Volume général', () => getVolume('master'), (v) => { setVolume('master', v); applySettings(); }, 0, 1, 0.05, pct, null, () => hitSound(false)),
          slider('Effets du jeu', ...S('vol'), 0, 1, 0.05, pct, 'tirs, pas, impacts', () => hitSound(false)),
          toggle('Son quand tu touches', ...S('hitSound'), 'petit « tac », plus aigu à la tête'),
          grp('Menus'),
          slider('Sons de l’interface', () => getVolume('ui'), (v) => setVolume('ui', v), 0, 1, 0.05, pct),
          slider('Musique des menus', () => getVolume('music'), (v) => setVolume('music', v), 0, 1, 0.05, pct, 'sur l’accueil de l’Arène'),
        );
      } else if (setTab === 'interface') {
        page.append(
          grp('Interface'),
          slider('Taille', ...S('hudScale'), 0.7, 1.3, 0.05, pct),
          slider('Opacité', ...S('hudAlpha'), 0.4, 1, 0.05, pct),
          toggle('Images/s et ping', ...S('hudNet')),
          grp('Viseur'),
        );
        renderCross(page, slider, toggle, grp);
      } else {
        const card = el('div', 'f-acc');
        const mine = info.get(api.me);
        const pic = el('div', 'pic');
        card.append(pic);
        const txt = el('div', 'txt');
        txt.append(el('b', null, mine?.name ?? 'Toi'), el('span', 'lv', `Niveau ${DEMO.level}`));
        const bar = el('div', 'f-xpbar');
        const fill = el('i');
        fill.style.width = `${Math.round((100 * DEMO.xp) / DEMO.xpNext)}%`;
        bar.append(fill);
        txt.append(bar, el('small', null, `${DEMO.xp} / ${DEMO.xpNext} XP · démo`));
        card.append(txt);
        import('../../ui/portraits.js').then((m) => {
          const im = el('img');
          im.alt = '';
          im.src = m.portrait(mine?.look, playerColor(mine?.team ?? null, mine?.color ?? 0), mine?.name ?? '?');
          pic.append(im);
        }).catch(() => {});
        page.append(grp('Profil'), card, el('p', 'f-note', 'Ton pseudo et ton perso se changent depuis l’accueil de l’Arène.'), grp('Réglages'));
        const wipe = el('button', 'btn btn--pink btn--sm f-wipe', wipeArmed ? 'Sûr ? Clique encore' : 'Tout remettre par défaut');
        wipe.onclick = () => {
          if (!wipeArmed) { wipeArmed = true; sfx.play('error'); wipe.textContent = 'Sûr ? Clique encore'; return; }
          wipeArmed = false;
          resetKeys(Object.keys(DEFAULTS).filter((k) => k !== 'v' && k !== 'knife'));
          setVolume('master', 0.8); setVolume('ui', 0.7); setVolume('music', 0.35);
          sfx.play('confirm');
          renderSettings();
        };
        page.append(wipe, el('p', 'f-note', 'Tes réglages sont gardés dans ce navigateur.'));
      }

      // --- bas : réinitialiser l'onglet + reprendre ---
      const foot = el('div', 'f-set-ft');
      if (TAB_KEYS[setTab]) {
        const reset = el('button', 'btn btn--ghost btn--sm', 'Réinitialiser');
        reset.title = `Remet l’onglet ${tabInfo[1]} par défaut`;
        reset.onclick = () => {
          resetKeys(TAB_KEYS[setTab]);
          if (setTab === 'audio') { setVolume('master', 0.8); setVolume('ui', 0.7); setVolume('music', 0.35); }
          capture = null;
          setMsg = { text: `${tabInfo[1]} : réglages par défaut.` };
          sfx.play('whoosh');
          renderSettings();
        };
        foot.append(reset);
      }
      const go = el('button', 'btn btn--accent f-set-go');
      go.innerHTML = `${icon('play')}Reprendre`;
      go.disabled = phase === 'over';
      go.onclick = () => { capture = null; lock(); };
      foot.append(go);

      wrap.append(head, nav, page, foot);
      menuBox.append(wrap);
    }

    // Touche choisie pendant la capture (passe avant tous les autres raccourcis).
    const onCaptureKey = (e) => {
      if (!capture || !menuBox.querySelector('.f-set')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      const { act, i } = capture;
      capture = null;
      const binds = settings.binds;
      if (e.code === 'Escape') { setMsg = null; sfx.play('back'); renderSettings(); return; }
      if (e.code === 'Backspace' || e.code === 'Delete') {
        binds[act][i] = '';
        setMsg = { text: `« ${actName(act)} » : touche effacée.` };
      } else if (RESERVED.has(e.code)) {
        setMsg = { text: `${keyName(e.code) || e.code} est réservée, choisis-en une autre.`, bad: true };
        sfx.play('error');
        renderSettings();
        return;
      } else {
        // Conflit : la touche quitte l'action qui l'avait déjà.
        let took = null;
        for (const [a, codes] of Object.entries(binds)) {
          codes.forEach((c, j) => { if (c === e.code && !(a === act && j === i)) { codes[j] = ''; if (a !== act) took = a; } });
        }
        binds[act][i] = e.code;
        if (took) {
          const left = !binds[took][0] && !binds[took][1];
          setMsg = { text: `${keyName(e.code)} servait à « ${actName(took)} »${left ? ' : cette action n’a plus de touche !' : ', elle lui est retirée.'}`, bad: left };
        } else setMsg = { text: `« ${actName(act)} » : ${keyName(e.code)}.` };
      }
      sfx.play(setMsg?.bad ? 'error' : 'confirm');
      KEYS = buildKeyMap(binds);
      saveSettings();
      renderSettings();
    };
    window.addEventListener('keydown', onCaptureKey, true);

    // Viseur : aperçu en direct + forme, couleur, tailles.
    function renderCross(page, slider, toggle, grp) {
      const wrap = el('div', 'f-cross-ed');
      const prev = el('div', 'f-crossprev');
      const pc = el('canvas');
      prev.append(pc);
      const redraw = () => { drawCross(pc, settings, settings.crossGap); crossKey = ''; saveSettings(); };
      const ctl = el('div', 'ctl');
      const styles = el('div', 'f-seg wrap');
      for (const [v, t] of CROSS_STYLES) {
        const b = el('button', settings.crossStyle === v ? 'on' : '', t);
        b.onclick = () => { settings.crossStyle = v; redraw(); sfx.play('tick'); for (const x of styles.children) x.classList.toggle('on', x === b); };
        styles.append(b);
      }
      const colors = el('div', 'f-colors');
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
        b.onclick = () => { settings.crossColor = c; picker.value = c; mark(); redraw(); sfx.play('tick'); };
        colors.append(b);
      }
      picker.oninput = () => { settings.crossColor = picker.value; mark(); redraw(); };
      colors.append(picker);
      mark();
      const C = (key) => [() => settings[key], (v) => { settings[key] = v; redraw(); }];
      const shape = el('div', 'f-row');
      shape.append(el('span', 'lbl', 'Forme'), styles, el('span', 'val'));
      const col = el('div', 'f-row');
      col.append(el('span', 'lbl', 'Couleur'), colors, el('span', 'val'));
      ctl.append(
        shape, col,
        slider('Longueur', ...C('crossSize'), 2, 20, 1, (v) => `${v} px`),
        slider('Écart', ...C('crossGap'), 0, 20, 1, (v) => `${v} px`),
        slider('Épaisseur', ...C('crossThick'), 1, 6, 1, (v) => `${v} px`),
        slider('Contour noir', ...C('crossOutline'), 0, 3, 1, (v) => `${v} px`),
        slider('Opacité', ...C('crossAlpha'), 0.2, 1, 0.05, (v) => `${Math.round(v * 100)} %`),
        toggle('S’écarte quand tu bouges', ...C('crossDyn')),
      );
      wrap.append(ctl, prev);
      page.append(wrap);
      redraw();
    }

    function chooseClass(i) {
      if (!CLASSES[i]) return;
      me.nextCls = i;
      localStorage.setItem('arena-class', String(i)); // retenue pour les prochaines parties et l'écran Équipement
      api.send({ a: 'cls', c: i });
      renderMenu();
    }

    function applySettings(quality = false) {
      crossKey = '';
      hud.style.setProperty('--hud-k', String(settings.hudScale));
      hud.style.setProperty('--hud-a', String(settings.hudAlpha));
      netBox.classList.toggle('hidden', !settings.hudNet);
      if (audioOut) audioOut.gain.value = gameVol();
      if (quality) applyQuality();
    }

    function applyQuality() {
      const high = settings.quality === 'haute';
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 1.5 : 0.85));
      renderer.shadowMap.enabled = high;
      world?.setQuality?.(settings.quality);
      world?.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
      warmPending = 1;
      resize();
    }

    let rawUnsupported = false;
    function lock() {
      if (phase === 'over') return;
      if (TEST) { locked = true; menu.classList.add('hidden'); return; }
      if (isTouch) return;
      if (settings.fullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })?.catch?.(() => {});
      }
      // Mouvement brut (sans l'accélération du système) quand le navigateur le permet, sinon capture normale.
      if (!canvas.requestPointerLock) return;
      // Navigateur sans mouvement brut : on s'en souvient, pour ne pas rater le premier clic à chaque fois.
      const plain = () => { try { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch { /* refusé */ } };
      if (settings.rawInput === false || rawUnsupported) return plain();
      let p = null;
      try { p = canvas.requestPointerLock({ unadjustedMovement: true }); } catch { rawUnsupported = true; return plain(); }
      if (p && p.catch) p.catch((e) => { if (e?.name === 'NotSupportedError') rawUnsupported = true; plain(); });
    }
    function openMenu(tab) {
      if (tab === 'classe') return openLoadout();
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
      if (map.pickups) pickups = createPickups(world.scene, map.pickups);
      applyQuality();
      warmPending = 0; // le dessin de chauffe attend la compilation en tâche de fond (plus bas)
      // Quelques effets créés d'avance (cachés) et un personnage témoin : chauffés au premier dessin.
      for (let i = 0; i < 8; i++) { addTracer(camera.position, camera.position.clone().add(new THREE.Vector3(0, 0, -1))); addSparks(camera.position, null, i % 2 === 0); }
      for (let i = 0; i < 4; i++) addDecal(camera.position, [0, 1, 0]);
      clearFx();
      // Le témoin reste caché dans la scène : ses shaders ne sont jamais libérés (sinon ils seraient
      // recompilés à l'arrivée du premier vrai joueur).
      const dummy = createAvatar(playerColor(0, 0), '', null);
      dummy.root.position.set(0, -50, 0);
      dummy.root.visible = false;
      world.scene.add(dummy.root);
      const aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: powerTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
      aura.visible = false;
      world.scene.add(aura);
      // Compilation en tâche de fond, puis le vrai dessin de chauffe une fois les shaders prêts.
      if (renderer.compileAsync) renderer.compileAsync(world.scene, camera).then(() => { warmPending = 1; }, () => { warmPending = 1; });
      else warmPending = 1;
    }

    function ensureRemote(p) {
      if (p.id === api.me || remotes.has(p.id)) return;
      perf.note('avatar');
      const avatar = createAvatar(playerColor(p.team, p.color), p.name, p.look);
      world.scene.add(avatar.root);
      avatar.root.position.set(p.pos[0], p.pos[1], p.pos[2]);
      // Ses shaders sont déjà prêts : le personnage témoin caché (setupWorld) utilise les mêmes.
      remotes.set(p.id, { ...avatar, id: p.id, snaps: [], alive: p.alive, last: new THREE.Vector3(...p.pos), speed: 0, protectUntil: 0, crouch: false, pitch: 0 });
      avatar.setDead(!p.alive);
      avatar.setWeapon(loadout(p.cls ?? 0)[0]);
    }
    function dropRemote(id) {
      const r = remotes.get(id);
      if (r) { world?.scene.remove(r.root); r.dispose(); remotes.delete(id); }
      if (spect === id) spect = null;
    }

    // Règles du mode (et dangers / bonus de la carte), affichées pendant l'échauffement.
    function rulesFor() {
      const map = MAPS[mapIndex];
      const min = (ms) => Math.round(ms / 60000);
      const L = [];
      if (mode === 'duel') {
        L.push('1 contre 1 : élimine ton adversaire pour gagner la manche.');
        L.push(`Le premier à ${M.roundsToWin} manches gagne la partie.`);
        L.push(`Pas de réapparition pendant une manche. ${min(M.roundMs)} min max : sinon, celui qui a le plus de vie gagne.`);
      } else if (M.teams) {
        L.push(`Tu es chez les ${TEAM_NAMES[me.team] ?? '…'}. Élimine toute l’équipe adverse pour gagner la manche.`);
        L.push(`Première équipe à ${M.roundsToWin} manches. Pas de tir ami.`);
        L.push('Éliminé : tu regardes un coéquipier jusqu’à la manche suivante.');
      } else {
        L.push('Tout le monde contre tout le monde. On réapparaît 2 s après avoir été éliminé.');
        L.push(`Le premier à ${M.killsToWin} éliminations gagne (${min(M.timeMs)} min max, sinon le meilleur).`);
        L.push('Points : +100 élimination, +50 tête, +25 en glissade, +25 en l’air.');
      }
      const hz = map.hazards || [];
      if (hz.some((h) => h.type === 'train')) L.push('Un train passe sur la voie 1 (sirène 3 s avant) : sors des rails ou accroupis-toi dans la niche.');
      if (hz.some((h) => h.type === 'blackout')) L.push('Coupures de courant de quelques secondes : profites-en pour bouger.');
      if (map.pickups?.length) L.push('Bonus à ramasser : soin (vert), armure (bleu), puissance (violet).');
      L.push('La vie remonte après 3,5 s sans dégâts. B : changer de classe.');
      return L;
    }

    function renderWarm(now) {
      const show = phase === 'warmup' && !solo;
      warm.classList.toggle('hidden', !show);
      if (!show) { warmKey = ''; return; }
      const s = Math.max(0, Math.ceil((phaseEnd - now) / 1000));
      const key = `${s}|${me.team}`;
      if (key === warmKey) return;
      warmKey = key;
      const ul = el('ul');
      for (const line of rulesFor()) ul.append(el('li', null, line));
      warm.replaceChildren(
        el('div', 'hd', `Échauffement · ${M.name}`),
        el('div', 'sub', `La partie commence dans ${s} s · rien ne compte, entraîne-toi !`),
        ul,
      );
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
      if (pickups && Array.isArray(d.pk)) d.pk.forEach((on, i) => pickups.set(i, on));
      if (d.dark > 0) world.env?.({ ev: 'dark', dur: d.dark });
      for (const p of d.players) {
        info.set(p.id, { name: p.name, team: p.team, color: p.color, kills: p.kills, deaths: p.deaths, score: p.score ?? 0, look: p.look, ping: null });
        if (p.id === api.me) {
          me.pos = [...p.pos];
          me.prev = null;
          me.vel = [0, 0, 0];
          me.yaw = p.yaw;
          me.pitch = 0;
          me.seq = p.seq;
          me.alive = p.alive;
          me.hp = p.hp;
          me.armor = p.ar || 0;
          me.powerEnd = p.pw ? performance.now() + p.pw : 0;
          me.nextCls = p.nextCls;
          me.team = p.team;
          me.color = p.color;
          const col = playerColor(p.team, p.color);
          if (teamColor !== col) { teamColor = col; resetViews(); }
          applyLoadout(p.cls);
        } else {
          ensureRemote(p);
          const r = remotes.get(p.id);
          if (r) r.powerEnd = p.pw ? performance.now() + p.pw : 0;
        }
      }
      renderScores();
      renderSlots();
      renderMenu();
      // Classe choisie dans l'écran Équipement de l'accueil (ou à la dernière partie) : appliquée dès le début
      const pref = Number(localStorage.getItem('arena-class'));
      if (!prefSent && CLASSES[pref] && pref !== me.cls) chooseClass(pref);
      prefSent = true;
    }
    let prefSent = false;

    function onSpawn(d) {
      if (d.id === api.me) {
        me.pos = [...d.pos];
        me.prev = null;
        me.vel = [0, 0, 0];
        me.yaw = d.yaw;
        me.pitch = 0;
        me.recoil = 0;
        me.recoilYaw = 0;
        me.shotK = 0;
        me.bloom = 0;
        me.seq = d.seq;
        me.alive = true;
        me.hp = PLAYER.maxHp;
        me.armor = 0;
        me.powerEnd = 0;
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
      r.powerEnd = 0;
      r.setDead(false);
      r.snaps = [{ t: performance.now(), pos: [...d.pos], yaw: d.yaw, pitch: 0, crouch: false, w: loadout(d.cls ?? 0)[0] }];
      r.root.position.set(...d.pos);
      r.root.rotation.y = d.yaw;
      r.protectUntil = performance.now() + d.protect;
    }

    // Horloge des instantanés : on place chaque instantané à l'heure où le serveur l'a fait (et non à
    // son arrivée), décalée de la latence la plus basse observée. Les paquets qui arrivent groupés
    // (gigue réseau) ne font donc plus avancer les adversaires par à-coups.
    let snapOff = null;
    function onSnap(d) {
      let now = performance.now();
      if (Number.isFinite(d.t)) {
        const est = now - d.t;
        snapOff = snapOff == null || est < snapOff ? est : snapOff + (est - snapOff) * 0.02;
        now = d.t + snapOff;
      }
      for (const [id, x, y, z, yaw, pitch, alive, hp, crouch, w] of d.p) {
        if (id === api.me) { if (me.alive && alive) me.hp = hp; continue; }
        const r = remotes.get(id);
        if (!r || !alive) continue;
        const lastT = r.snaps.length ? r.snaps[r.snaps.length - 1].t : -Infinity;
        r.snaps.push({ t: Math.max(now, lastT + 1), pos: [x, y, z], yaw, pitch, crouch: crouch === 1, w });
        if (r.snaps.length > 30) r.snaps.shift();
      }
    }

    // Toute modification de la vue ou de la position par un message serveur est tracée (mode debug ?perf).
    // Seuls l'arrivée en jeu et la réapparition ont le droit de toucher aux angles.
    function onMsg(d) {
      const y0 = me.yaw, p0 = me.pitch, x0 = me.pos[0], h0 = me.pos[1], z0 = me.pos[2];
      onMsgInner(d);
      if (me.yaw !== y0 || me.pitch !== p0) perf.correction(d.type === 'init' || d.type === 'spawn' ? 'reset' : 'angle', { type: d.type });
      if (me.pos[0] !== x0 || me.pos[1] !== h0 || me.pos[2] !== z0) perf.correction(d.type === 'init' || d.type === 'spawn' ? 'reset' : 'pos', { type: d.type });
    }
    function onMsgInner(d) {
      switch (d.type) {
        case 'init': onInit(d); break;
        case 'spawn': if (world) onSpawn(d); break;
        case 'snap': if (world) onSnap(d); break;
        case 'ping': api.send({ a: 'pong', t: d.t }); if (Number.isFinite(d.rtt)) ping = d.rtt; if (Array.isArray(d.all)) for (const [id, r] of d.all) { const p = info.get(id); if (p) p.ping = r; } break;
        case 'phase': setPhase(d.phase, d.round, d.phaseIn); if (d.phase === 'over') lo.close('back'); else lo.refresh(); if (!locked) renderMenu(); break;
        case 'warm': {
          if (d.end) {
            Object.assign(stats, { shots: 0, hits: 0, heads: 0, best: 0 });
            streak = 0;
            setScores(d.scores);
            if (pickups && Array.isArray(d.pk)) d.pk.forEach((on, i) => pickups.set(i, on));
          }
          break;
        }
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
        case 'tp': if (d.seq === me.seq) { me.pos = [...d.pos]; me.prev = null; me.vel = [0, 0, 0]; } break;
        case 'hit': showHit(d.head, d.kill); if (phase !== 'warmup' && !WEAPONS[me.weapon]?.melee) stats.hits += 1; break;
        case 'env': {
          world?.env?.(d);
          envSound(d.ev);
          break;
        }
        case 'pk': {
          pickups?.set(d.i, d.on);
          if (d.on) break;
          if (d.id === api.me) {
            me.hp = d.hp;
            me.armor = d.ar;
            if (d.pw) me.powerEnd = performance.now() + d.pw;
            const inf = PICKUP_INFO[d.kind];
            if (inf) {
              const row = el('div', 'pop pick');
              row.style.setProperty('--c', `#${inf.color.toString(16).padStart(6, '0')}`);
              row.append(el('b', null, inf.name.toUpperCase()), el('span', null, inf.text));
              pops.append(row);
              setTimeout(() => row.remove(), 1800);
            }
            envSound('pick');
          } else if (d.pw) {
            const r = remotes.get(d.id);
            if (r) r.powerEnd = performance.now() + d.pw;
          }
          break;
        }
        case 'hurt': me.hp = d.hp; if (d.ar != null) me.armor = d.ar; showHurt(d.from); break;
        case 'shot': {
          if (!world) break;
          const r = remotes.get(d.id);
          const w = WEAPONS[d.w] ?? WEAPONS[0];
          if (r) { r.setWeapon(d.w); r.fire(w.melee); }
          const ends = (d.es ?? (d.e ? [d.e] : [])).map((e) => new THREE.Vector3(...e));
          if (!ends.length) break;
          const from = !w.melee ? (r ? r.muzzleWorld() : new THREE.Vector3(...d.o)) : null;
          ends.forEach((end, i) => {
            if (from && i < 6) addTracer(from, end, w.look?.tracer, ends.length > 1 ? 0.6 : 1);
            if (d.flesh && i === 0) addSparks(end, null, true);
            else if (d.n && i % 2 === 0) { addSparks(end, d.n, false); addDecal(end, d.n); }
          });
          // Son atténué par la distance
          const dist = camera.position.distanceTo(new THREE.Vector3(...d.o));
          const vol = 1 / (1 + dist / 14);
          playSound(w.sound?.shot, vol * 0.8);
          if (w.melee && dist < 6) playSound(d.flesh ? w.sound.hitFlesh : d.n ? w.sound.hitWall : null, vol);
          break;
        }
        case 'kill': {
          setScores(d.scores);
          addFeed(d.killer, d.victim, d.head, d.w, d.cause);
          if (d.killer === api.me && d.killer !== d.victim) {
            streak += 1;
            if (phase !== 'warmup') { stats.best = Math.max(stats.best, streak); if (d.head) stats.heads += 1; }
            if (d.bonus?.length) showPoints(streak >= 2 ? [...d.bonus, ['streak', streak]] : d.bonus);
          }
          if (d.victim === api.me) streak = 0;
          if (d.victim === api.me) {
            me.alive = false;
            me.hp = 0;
            me.armor = 0;
            me.powerEnd = 0;
            me.deathAt = performance.now();
            me.respawnAt = d.respawn ? performance.now() + d.respawn : 0;
            stopInspect();
            me.killer = d.killer && d.killer !== api.me ? info.get(d.killer)?.name ?? '' : '';
            showDeath(d);
            firing = fireQueued = false;
          } else {
            const r = remotes.get(d.victim);
            if (r) { r.alive = false; r.powerEnd = 0; r.setDead(true); }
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
          deathBox.classList.add('hidden');
          showEnd(d);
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
          let k = b === a ? 0 : Math.min(1, (t - a.t) / Math.max(1, b.t - a.t));
          // Instantané en retard : on prolonge le dernier mouvement (100 ms au plus) au lieu de figer l'adversaire.
          if (b === a && a === s[s.length - 1] && s.length > 1 && t > a.t) {
            const p0 = s[s.length - 2];
            if (a.t - p0.t < 250) { b = a; a = p0; k = 1 + Math.min(t - b.t, 100) / Math.max(1, b.t - a.t); }
          }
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

    // Animation par images clés : keys = [[t, [x, y, z, rx, ry, rz], easing], ...] de t = 0 à 1.
    const POSE0 = [0, 0, 0, 0, 0, 0];
    function keyAnim(t, keys) {
      let prev = [0, POSE0];
      for (const k of keys) {
        if (t <= k[0]) {
          const u = (k[2] || ease)(clamp01((t - prev[0]) / Math.max(1e-6, k[0] - prev[0])));
          return prev[1].map((a, i) => a + (k[1][i] - a) * u);
        }
        prev = k;
      }
      return prev[1];
    }
    // Couteau, taille (0,45 s) : on arme d'un côté, entaille horizontale sèche vers l'autre, retour.
    // Les tailles alternent : la 2e est le miroir de la 1re (revers).
    const SLASH = [
      [0.14, [0.05, 0.03, 0.02, 0.12, -0.5, -0.3], easeOut],
      [0.38, [-0.16, -0.01, -0.07, -0.08, 1.0, 0.4], easeOut],
      [1, POSE0, ease],
    ];
    const mirror = (S) => [-S[0], S[1], S[2], S[3], -S[4], -S[5]];
    // Estoc (0,8 s) : on recule le poing, puis on tourne un peu la lame vers l'avant et on pousse le bras droit devant, on la retire.
    const STAB = [
      [0.3, [0.01, -0.02, 0.07, -0.18, 0.05, 0.05], ease],
      [0.42, [0.0, 0.01, -0.16, 0.05, -0.32, 0.0], easeOut],
      [0.6, [0.0, 0.01, -0.15, 0.04, -0.3, 0.0], ease],
      [1, POSE0, ease],
    ];

    const gunPos = new THREE.Vector3(); // réutilisé à chaque image (pas d'allocation)
    function updateGun(dt, now, mouseDX, mouseDY) {
      // Changement d'arme : l'ancienne descend (90 ms), puis on montre la nouvelle.
      if (me.switchAt && now >= me.switchAt + SWITCH_DOWN && (!view || view !== views.get(me.weapon))) showView(me.weapon);
      if (!view) return;
      const v = view;
      const w = v.w;
      const speed = Math.hypot(me.vel[0], me.vel[2]);
      const bobOn = settings.bob ? 1 : 0.3;
      const moving = me.grounded && me.slideT <= 0 ? Math.min(1, speed / MOVE.speed) * bobOn : 0;
      v.bob += dt * (2.2 + Math.min(speed, 10) * 1.05);
      v.kick = Math.max(0, v.kick - dt * (w.recoil.kick >= 0.07 ? 5 : 12));
      if (w.melee) {
        me.swingT = Math.max(0, me.swingT - dt / w.attacks.slash.time);
        me.stabT = Math.max(0, (me.stabT || 0) - dt / w.attacks.stab.time);
      }
      const a = me.adsK, free = 1 - a; // en visée : l'arme ne bouge plus

      // --- Ressorts : l'arme « traîne » derrière les mouvements puis revient en place, avec un léger rebond.
      const sx = Math.sin(me.yaw), cx = Math.cos(me.yaw);
      const vRight = me.vel[0] * cx - me.vel[2] * sx; // vitesse vers la droite (repère du joueur)
      const vFwd = -me.vel[0] * sx - me.vel[2] * cx;
      const lim = (x, m) => Math.max(-m, Math.min(m, x));
      const tp = [
        lim(-vRight * 0.001, 0.012) * free, // la souris ne fait pas bouger l'arme
        (me.grounded ? 0 : lim(-me.vel[1] * 0.0035, 0.03)) * free,
        lim(vFwd > 0 ? vFwd * 0.0022 : 0, 0.03) * free,
      ];
      const tr = [
        0,
        0,
        lim(-vRight * 0.004, 0.035) * free,
      ];
      if (me.landKick) { v.spv[1] -= 0.55 * me.landKick * free; v.srv[0] -= 2.5 * me.landKick * free; me.landKick = 0; }
      if (me.jumpKick) { v.spv[1] -= 0.25 * free; v.srv[0] += 1.2 * free; me.jumpKick = 0; }
      if (me.slideKick) { v.spv[1] -= 0.3 * free; v.srv[2] += 1.5 * free; me.slideKick = 0; }
      const K = 210, C = 2 * 0.58 * Math.sqrt(K); // raideur, amortissement (un peu sous-amorti = vivant)
      for (let i = 0; i < 3; i++) {
        v.spv[i] += (K * (tp[i] - v.sp[i]) - C * v.spv[i]) * dt;
        v.sp[i] += v.spv[i] * dt;
        v.srv[i] += (K * (tr[i] - v.sr[i]) - C * v.srv[i]) * dt;
        v.sr[i] += v.srv[i] * dt;
      }

      // --- Changement d'arme : 90 ms vers le bas, 110 ms pour remonter (petit rebond à l'arrivée).
      let dk = 0, cock = 0;
      if (me.switchAt && now < me.switchEnd) {
        const t = now - me.switchAt;
        const up = (t - SWITCH_DOWN) / (me.switchDraw || SWITCH_MS);
        dk = t < SWITCH_DOWN ? ease(t / SWITCH_DOWN) : 1 - easeOutBack(up);
        // petit coup sec en fin de sortie : on arme
        if (t >= SWITCH_DOWN && up > 0.78) cock = Math.sin(((up - 0.78) / 0.22) * Math.PI);
      } else me.switchAt = 0;
      // --- Rechargement : l'arme plonge hors de l'écran en pivotant, puis remonte.
      let rk = 0;
      if (me.reloadEnd && !w.melee && me.reloadDur) {
        const t = clamp01(1 - (me.reloadEnd - now) / me.reloadDur);
        if (w.reload?.mode === 'shell') rk = 0.55 * Math.min(ease(t / 0.1), 1 - ease((t - 0.88) / 0.12)); // pompe : arme penchée, une cartouche à la fois
        else rk = t < 0.7 ? ease(t / 0.24) : 1 - easeOutBack((t - 0.7) / 0.3);
      }
      // --- Couteau : coups
      let S = POSE0;
      if (w.melee) {
        if (me.stabT > 0) S = keyAnim(1 - me.stabT, STAB);
        else if (me.swingT > 0) { S = keyAnim(1 - me.swingT, SLASH); if (me.slashSide < 0) S = mirror(S); }
      }

      // --- Inspection (F)
      let ins = 0, it = 0;
      if (me.inspectT && (me.ads || !me.alive || me.swingT > 0 || me.stabT > 0)) stopInspect();
      if (me.inspectT) {
        it = (now - me.inspectT) / me.inspectDur;
        if (it >= 1) { stopInspect(); it = 0; } else ins = ease(Math.min(it / 0.15, (1 - it) / 0.15, 1));
      }
      const p = gunPos.copy(v.hip).lerp(v.ads, a);
      if (ins) {
        if (w.melee) { p.x -= 0.04 * ins; p.y += 0.035 * ins; }
        else { p.x -= 0.05 * ins; p.y += 0.03 * ins; p.z += 0.04 * ins; }
      }
      // Balancement de marche (surtout de côté) + respiration au repos (2 mm)
      const breath = Math.sin(now * 0.0018) * 0.002 * (1 - moving) * free;
      p.x += Math.sin(v.bob) * 0.008 * moving * free + v.sp[0] + dk * 0.04 + rk * 0.03 + S[0];
      p.y += (-Math.abs(Math.sin(v.bob)) * 0.004 * moving + breath) * free + v.sp[1] - dk * 0.28 - rk * 0.3 + S[1];
      p.z += v.sp[2] + rk * 0.04 + S[2];
      p.z += v.kick * Math.min(0.025, (w.recoil.kick || 0.03) * 0.3) * (1 - 0.5 * a);
      v.holder.position.copy(p);
      // Rotation d'inspection des armes à feu : penchée d'un côté puis de l'autre.
      const side = Math.cos(Math.PI * clamp01((it - 0.2) / 0.6));
      const insX = w.melee ? -0.15 * ins : -0.12 * ins;
      const insY = w.melee ? 0.55 * ins : 0.75 * ins;
      const insZ = w.melee ? (0.25 + 0.6 * side) * ins : 0.5 * side * ins;
      const bobRoll = Math.sin(v.bob) * 0.01 * moving * free;
      v.holder.rotation.set(
        (v.cfg.rotX || 0) + v.sr[0] - rk * 0.6 - dk * 0.9 + cock * 0.12 + S[3] + insX,
        (v.cfg.rotY || 0) * (1 - a) + v.sr[1] + rk * 0.3 + dk * 0.25 + S[4] + insY,
        (v.cfg.rotZ || 0) + v.sr[2] + bobRoll + rk * 0.75 + dk * 0.35 + me.roll * 1.5 * free + S[5] + insZ,
      );
      // Petites animations : culasse du pistolet, levier du sniper.
      if (v.slide) v.slide.position.z = v.kick * 0.03;
      if (v.bolt) {
        const bk = me.boltUntil > now ? Math.sin(clamp01(1 - (me.boltUntil - now) / 650) * Math.PI) : 0;
        v.bolt.rotation.z = -bk * 1.1;
        v.bolt.position.z = -0.02 + bk * 0.05;
      }
      if (v.pump) { // pompe : le garde-main recule puis revient
        const start = me.pumpUntil - PUMP_MS;
        const pk = me.pumpUntil > now && now >= start ? Math.sin(clamp01((now - start) / PUMP_MS) * Math.PI) : 0;
        v.pump.position.z = pk * 0.085;
      }
      v.flashT = Math.max(0, v.flashT - dt);
      v.flash.visible = v.flashT > 0;
      v.flash.material.rotation = Math.random() * 6;
      const fs = 0.14 + Math.random() * 0.08;
      v.flash.scale.set(fs, fs, 1);
      if (v.dot) v.dot.material.opacity = 0.4 + a * 0.6;
    }

    // Écritures du HUD seulement quand la valeur change : pas de recalcul de style inutile à chaque image.
    const txt = (node, v) => { if (node._t !== v) { node._t = v; node.textContent = v; } };
    const prop = (node, k, v) => { const c = node._p || (node._p = {}); if (c[k] !== v) { c[k] = v; node.style.setProperty(k, v); } };
    function updateHud(now, dt) {
      const w = W();
      const scoped = w.scope && me.adsK > 0.92 && me.alive;
      scope.classList.toggle('hidden', !scoped);
      // Viseur : 4 px à l'arrêt, s'écarte jusqu'à 14 px en mouvement (ou en l'air), se referme en visant.
      const run = MOVE.speed * w.speed;
      const moveK = me.grounded ? clamp01(Math.hypot(me.vel[0], me.vel[2]) / run) : 1;
      me.crossMove = (me.crossMove || 0) + (moveK - (me.crossMove || 0)) * Math.min(1, dt * 14);
      const dyn = settings.crossDyn ? 10 * me.crossMove + me.bloom * 300 : 0;
      const gap = Math.max(0, (settings.crossGap + dyn) * (1 - me.adsK));
      const reload = me.reloadEnd && !w.melee && me.reloadDur ? clamp01(1 - (me.reloadEnd - now) / me.reloadDur) : -1;
      const key = reload >= 0 ? `r${Math.round(reload * 80)}` : `${Math.round(gap * 2)}`;
      if (key !== crossKey) { crossKey = key; drawCross(cross, settings, gap, reload); }
      cross.classList.toggle('drawing', now < me.switchEnd); // arme pas encore sortie : viseur pâle
      cross.classList.toggle('hidden', !me.alive || phase === 'over' || scoped || (!w.melee && me.adsK > 0.35)); // en visée, c'est l'organe de visée de l'arme qui sert
      txt(hpNum, String(Math.max(0, Math.round(me.hp))));
      armorTag.classList.toggle('hidden', !(me.alive && me.armor > 0));
      txt(armorTag, `ARMURE ${Math.round(me.armor)}`);
      const pwLeft = me.alive ? Math.ceil((me.powerEnd - now) / 1000) : 0;
      powerTag.classList.toggle('hidden', pwLeft <= 0);
      txt(powerTag, `PUISSANCE ${pwLeft} s`);
      const ws = world?.state?.();
      const alertText = ws?.warning || ws?.train ? 'TRAIN EN APPROCHE · QUITTE LA VOIE 1 OU ACCROUPIS-TOI DANS LA NICHE' : ws && ws.power < 0.5 ? 'COUPURE DE COURANT' : '';
      alertBox.classList.toggle('hidden', !alertText);
      alertBox.classList.toggle('train', !!(ws?.warning || ws?.train));
      txt(alertBox, alertText);
      // Vie : couleur continue vert → orange → rouge, clignote sous 25 %
      const hp = Math.max(0, Math.min(100, me.hp));
      prop(hpFill, 'width', `${hp}%`);
      prop(health, '--hue', String(Math.round(130 * (hp / 100) ** 1.6)));
      health.classList.toggle('crit', me.alive && hp < 25);
      vignette.classList.toggle('low', me.alive && hp <= 30);
      txt(wname, w.name);
      ammo.classList.toggle('melee', !!w.melee);
      const mag = me.ammo[me.weapon] ?? 0;
      const lowAmmo = !w.melee && mag <= Math.ceil(w.mag / 4);
      txt(ammoNum, w.melee ? '∞' : String(mag));
      txt(ammoMax, w.melee ? '' : `/ ${w.mag}`);
      ammo.classList.toggle('low', lowAmmo);
      ammo.classList.toggle('empty', !w.melee && mag === 0);
      // Contrôle contextuel au-dessus des munitions
      const hint = me.reloadEnd ? 'reload' : lowAmmo ? 'low' : '';
      if (ammoHint.dataset.k !== hint) {
        ammoHint.dataset.k = hint;
        ammoHint.innerHTML = hint === 'reload' ? `${icon('reload')}<span>Rechargement…</span>` : hint === 'low' ? '<kbd>R</kbd><span>Recharger</span>' : '';
      }
      const left = phaseEnd ? phaseEnd - now : 0;
      txt(roundLbl, solo ? 'Entraînement' : phase === 'warmup' ? 'Échauffement' : M.rounds ? `Manche ${round}` : `Premier à ${M.killsToWin}`);
      txt(clock, phase === 'warmup' ? fmtClock(Math.max(0, left)) : phase === 'play' ? (phaseEnd ? fmtClock(left) : '∞') : phase === 'countdown' ? (solo ? '∞' : fmtClock(M.rounds ? M.roundMs : M.timeMs)) : '00:00');
      clockBox.classList.toggle('low', phase === 'play' && phaseEnd > 0 && left < 20000);

      let msg = '', sub = '', cls = '';
      if (phase === 'over' && over) {
        const tie = M.teams ? over.team == null : over.winner == null;
        const won = M.teams ? over.team === me.team : over.winner === api.me;
        // l'écran de fin (f-end) s'en charge
        void tie; void won;
      } else if (phase === 'roundEnd' && roundMsg) {
        msg = roundMsg.text; cls = roundMsg.cls; sub = roundMsg.sub;
      } else if (phase === 'countdown') {
        const s = Math.ceil(left / 1000);
        msg = s > 0 ? String(s) : 'Combattez !';
        const what = solo ? 'Entraînement' : M.rounds ? `Manche ${round}` : `Premier à ${M.killsToWin} éliminations`;
        sub = `${what} · ${CLASSES[me.cls].name} · B pour changer de classe`;
      } else if (!me.alive) {
        // sinon c'est l'écran de mort (deathBox)
        if (spect) sub = `Tu regardes ${info.get(spect)?.name ?? ''}`;
      } else if (now < me.protectUntil) {
        sub = 'Protégé quelques instants';
      }
      renderWarm(now);
      // Le message central n'est reconstruit que s'il change (pas de nœuds DOM créés à chaque image).
      const centerKey = `${cls}|${msg}|${sub}`;
      if (center._k !== centerKey) {
        center._k = centerKey;
        center.replaceChildren();
        if (msg) center.append(el('b', cls, msg));
        if (sub) center.append(el('span', null, sub));
      }
      // tableau (Tab) : reconstruit à l'ouverture puis chaque seconde (pings, scores)
      if (keys.score && phase !== 'over' && (!boardOpen || now - boardAt > 1000)) { renderScores(); boardAt = now; }
      boardOpen = !!keys.score;
      board.classList.toggle('hidden', !keys.score || phase === 'over');
      // écran de mort : visible tant qu'on attend (pas en regardant un coéquipier)
      const dv = !me.alive && phase !== 'over' && phase !== 'countdown' && deathBox.childElementCount > 0;
      deathBox.classList.toggle('hidden', !dv);
      if (dv && deathRespawn) {
        const l = Math.max(0, deathRespawn - now);
        const n = String(Math.ceil(l / 1000));
        if (deathNum.textContent !== n) { deathNum.textContent = n; deathNum.classList.remove('tick'); void deathNum.offsetWidth; deathNum.classList.add('tick'); }
        prop(deathFill, 'width', `${((l / deathTotal) * 100).toFixed(1)}%`);
      }
    }

    // ---------- spectateur ----------
    function stopSpectate() {
      if (!spect) return;
      const r = remotes.get(spect);
      if (r) r.root.visible = true;
      spect = null;
    }
    function updateSpectate(now) {
      if (me.alive || !M.rounds || solo || phase === 'over' || phase === 'warmup' || now - me.deathAt < 1500) { if (me.alive) stopSpectate(); return; }
      if (spect && remotes.get(spect)?.alive) return;
      stopSpectate();
      const mate = [...remotes.values()].find((r) => r.alive && info.get(r.id)?.team === me.team);
      if (!mate) return;
      spect = mate.id;
      mate.root.visible = false; // on est « dans sa tête »
    }

    let mouseDX = 0, mouseDY = 0, physAcc = 0;
    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (!world) return;
      const now = performance.now();
      const dt = Math.min(0.05, (ts - (lastFrame || ts)) / 1000);
      lastFrame = ts;
      fpsCount++;
      if (now - fpsTime > 500) { fpsShown = (fpsCount * 1000) / (now - fpsTime); netBox.textContent = `${Math.round(fpsShown)} FPS · ${solo ? '—' : ping ?? '…'} ms`; fpsCount = 0; fpsTime = now; }

      applyLook(now);
      // Physique à pas fixe (1/60 s) ; l'affichage interpole entre les deux derniers pas.
      physAcc = Math.min(physAcc + dt, FIXED_DT * 4);
      while (physAcc >= FIXED_DT) {
        if (me.prev) { me.prev[0] = me.pos[0]; me.prev[1] = me.pos[1]; me.prev[2] = me.pos[2]; } else me.prev = [...me.pos];
        physics(FIXED_DT);
        physAcc -= FIXED_DT;
      }
      const al = physAcc / FIXED_DT, pv = me.prev || me.pos;
      for (let i = 0; i < 3; i++) me.rpos[i] = pv[i] + (me.pos[i] - pv[i]) * al;

      const w = W();
      updateReload(now);
      tryFire(now);
      if (me.pendingMelee && now >= me.pendingMelee.at) {
        const pm = me.pendingMelee;
        me.pendingMelee = null;
        if (me.alive && (phase === 'play' || phase === 'warmup') && me.weapon === pm.wi) shootNow(w, pm.heavy);
      }
      // Recul : après recoverDelay, le viseur revient en ligne droite à recover °/s.
      if (now - me.lastShot > COMMON.recoverDelay * 1000) {
        const rl = Math.hypot(me.recoil, me.recoilYaw);
        if (rl > 0) {
          const k = Math.max(0, rl - (w.recoil.recover || 8) * DEG * dt) / rl;
          me.recoil *= k;
          me.recoilYaw *= k;
        }
      }
      me.bloom = Math.max(0, me.bloom - dt * (w.spreadRad.bloomRecover || 0.06));
      me.shake = Math.max(0, me.shake - dt * 6);
      me.eyeOffset *= Math.exp(-14 * dt);
      me.crouchK = me.crouch ? Math.min(1, me.crouchK + dt / 0.08) : Math.max(0, me.crouchK - dt / 0.08); // 80 ms
      me.ads = firing2 && me.alive && locked && !w.melee && !me.reloadEnd && now >= me.switchEnd && now >= me.boltUntil && now >= me.pumpUntil && phase !== 'over';
      // Visée : 110 ms, départ rapide puis on se pose (ease-out).
      me.adsT = clamp01(me.adsT + (me.ads ? dt : -dt) / 0.11);
      me.adsK = easeOut(me.adsT);
      // Le champ de vision s'élargit un peu (jusqu'à +5°) quand on file en glissades enchaînées.
      const hsp = Math.hypot(me.vel[0], me.vel[2]);
      me.fovBoost = (me.fovBoost || 0) + (clamp01((hsp - MOVE.speed * 1.05) / 12) - (me.fovBoost || 0)) * Math.min(1, dt * 5);
      const baseFov = settings.fov + 5 * me.fovBoost;
      const hfov = baseFov + (adsFov(baseFov, w.zoom) - baseFov) * (w.scope ? (me.adsK > 0.92 ? 1 : me.adsK * 0.3) : me.adsK);
      const fov = vfov(hfov);
      if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
      // Légère inclinaison (1°) en glissade seulement, jamais en visant : la caméra reste calme.
      const rollT = (me.slideT > 0 ? -0.018 : 0) * (1 - me.adsK);
      me.roll = (me.roll || 0) + (rollT - (me.roll || 0)) * Math.min(1, dt * 6);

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
        camera.position.set(me.rpos[0], me.rpos[1] + eye, me.rpos[2]);
        const shk = me.shake * 0.006 * (1 - 0.6 * me.adsK);
        camera.rotation.set(me.pitch + me.recoil + (Math.random() - 0.5) * shk, me.yaw + me.recoilYaw + (Math.random() - 0.5) * shk, roll + me.roll);
      }
      // Le train fait trembler la caméra quand il passe tout près.
      const shake = world.shakeAt?.(camera.position.x, camera.position.z) || 0;
      if (shake > 0) { camera.position.x += (Math.random() - 0.5) * 0.07 * shake; camera.position.y += (Math.random() - 0.5) * 0.07 * shake; }
      camera.updateMatrixWorld();
      world.follow?.(camera.position.x, camera.position.z);
      world.update?.(dt);
      pickups?.update(dt);
      // Aura violette autour des adversaires qui ont la puissance
      for (const r of remotes.values()) {
        const on = r.alive && (r.powerEnd || 0) > now;
        if (on && !r.aura) {
          r.aura = new THREE.Sprite(new THREE.SpriteMaterial({ map: powerTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
          r.aura.scale.set(1.7, 2.6, 1);
          r.aura.position.y = 1;
          r.root.add(r.aura);
        }
        if (r.aura) r.aura.visible = on;
      }

      updateFx(dt);
      updateGun(dt, now, mouseDX, mouseDY);
      mouseDX = mouseDY = 0;
      updateHud(now, dt);

      if (warmPending || warmGun) warmDraw();
      renderer.clear();
      renderer.render(world.scene, camera);
      const scoped = w.scope && me.adsK > 0.92;
      if (me.alive && phase !== 'over' && !scoped && view) {
        renderer.clearDepth();
        renderer.render(gunScene, gunCam);
      }
      if (perf.on && prevTs) perf.frame(ts - prevTs, now);
      prevTs = ts;
    }
    let prevTs = 0;
    raf = requestAnimationFrame(frame);

    sendTimer = setInterval(() => {
      if (!world || !me.alive || phase === 'over') return;
      if (!(performance.now() < (me.holdSend || 0))) api.send({ a: 'st', s: me.seq, p: me.pos.map((v) => +v.toFixed(3)), y: +(me.yaw + me.recoilYaw).toFixed(4), pi: +(me.pitch + me.recoil).toFixed(4), c: me.crouch ? 1 : 0, w: me.weapon });
    }, SEND_MS);

    // ---------- entrées ----------
    const typing = (e) => e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA');
    const onKeyDown = (e) => {
      if (e.code === 'F8') { e.preventDefault(); perf.toggle(); return; }
      if (e.code === 'F9') { e.preventDefault(); perf.dump(); return; }
      const k = KEYS[e.code];
      if (!k || typing(e)) return;
      e.preventDefault(); // pas de défilement de la page (espace, flèches) ni de focus (Tab)
      if (e.repeat && k !== 'f' && k !== 'b' && k !== 'l' && k !== 'r') { keys[k] = true; return; }
      if (lo.isOpen) { if (k === 'class' && !e.repeat) lo.close('game'); return; } // B : retour au jeu
      if (k === 'class') { if (phase !== 'over' && !e.repeat) openLoadout(); return; }
      if (k === 'jump') me.jumpBuf = MOVE.jumpBuffer;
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
    // Souris. L'événement ne fait qu'additionner les déplacements bruts ; la boucle d'affichage les applique
    // à la vue une fois par frame (applyLook), juste avant la physique. Le serveur ne touche jamais aux angles.
    // Filtre de pics : un déplacement est suspect s'il dépasse de loin ce que la vitesse récente de la souris
    // permet sur l'intervalle écoulé. Il est mis de côté un instant : si l'événement suivant va dans le même
    // sens, c'était un vrai mouvement rapide et il est appliqué ; sinon c'était un saut parasite et il est jeté.
    let lookDX = 0, lookDY = 0, mouseRate = 0, mouseTs = 0, skipFirst = false;
    let heldDX = 0, heldDY = 0, heldAt = 0;
    const SPIKE_MIN = 600; // comptes en un seul événement
    function feedMouse(dx, dy, ts) {
      if (skipFirst) { skipFirst = false; return; } // premier événement après la capture : delta parasite connu
      const gap = Math.min(1000, Math.max(1, mouseTs ? ts - mouseTs : 16));
      mouseTs = ts;
      const mag = Math.max(Math.abs(dx), Math.abs(dy));
      if (heldAt) {
        const hm = Math.max(Math.abs(heldDX), Math.abs(heldDY));
        if (dx * heldDX + dy * heldDY > 0 && mag > hm * 0.1) { lookDX += heldDX; lookDY += heldDY; mouseRate = hm / 16; }
        else perf.stats.rejected++;
        heldAt = 0;
      }
      if (mag > Math.max(SPIKE_MIN, mouseRate * gap * 8)) { heldDX = dx; heldDY = dy; heldAt = ts || 1; return; }
      mouseRate += (mag / gap - mouseRate) * 0.3;
      lookDX += dx;
      lookDY += dy;
    }
    function applyLook(now) {
      if (heldAt && now - heldAt > 60) { heldAt = 0; perf.stats.rejected++; } // pic isolé, rien après : jeté
      if (!lookDX && !lookDY) return;
      const s = BASE_SENS * settings.sens * (1 + (settings.adsSens * (W().scope && me.adsK > 0.9 ? 0.45 : 1) - 1) * me.adsK);
      me.yaw -= lookDX * s;
      me.pitch = Math.max(-1.5, Math.min(1.5, me.pitch - lookDY * s * (settings.invertY ? -1 : 1)));
      mouseDX += lookDX;
      mouseDY += lookDY;
      lookDX = lookDY = 0;
    }
    function resetMouse() { lookDX = lookDY = mouseRate = mouseTs = heldAt = 0; }
    const onMouseMove = (e) => {
      if (!locked) return;
      const dx = e.movementX || 0, dy = e.movementY || 0;
      if (perf.on) perf.mouse(dx, dy, e.timeStamp, e.getCoalescedEvents ? e.getCoalescedEvents().length : 1, false);
      feedMouse(dx, dy, e.timeStamp);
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
      if (!locked && (menu.contains(e.target) || loHost.contains(e.target))) return; // laisser défiler les menus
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
      resetMouse();
      skipFirst = locked; // le navigateur envoie parfois un grand déplacement juste après la capture
      menu.classList.toggle('hidden', locked);
      if (!locked) { firing = firing2 = fireQueued = false; for (const k in keys) keys[k] = false; }
      renderMenu();
    };
    canvas.addEventListener('click', () => { if (!locked && phase !== 'over') lock(); });
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('keyup', onKeyUp);
    const MOVE_EVT = 'onpointermove' in window ? 'pointermove' : 'mousemove';
    document.addEventListener(MOVE_EVT, onMouseMove);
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
      perf.stats.resizes++;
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
        me, remotes, keys, lock, camera, perf, openMenu, chooseClass, selectSlot, startInspect, settings, views,
        scene: () => world.scene, rayMap: (o, d) => rayMap(map, o, d), teleport: (p) => { me.holdSend = performance.now() + (Math.hypot(p[0] - me.pos[0], p[2] - me.pos[2]) / 25) * 1000 + 300; me.pos = [...p]; me.prev = null; me.vel = [0, 0, 0]; }, // test : le serveur accepte le saut une fois le délai écoulé
        get mode() { return mode; }, get spect() { return spect; }, get teamRounds() { return teamRounds; },
        setFiring: (v) => { firing = v; if (v) fireQueued = true; }, setAds: (v) => { firing2 = v; },
        look: (dx, dy) => { mouseDX += dx; mouseDY += dy; },
        feedMouse, applyLook: () => applyLook(performance.now()),
        step: (n = 1) => { for (let i = 0; i < n; i++) physics(FIXED_DT); },
        get phase() { return phase; }, get round() { return round; }, info, renderer, get world() { return world; }, get pickups() { return pickups; },
        hud: { showPoints, addFeed, showHit, showHurt, applySettings, showDeath, showEnd, stats }, onMsg,
      };
    }

    return {
      onMessage: onMsg,
      unmount() {
        cancelAnimationFrame(raf);
        perf.destroy();
        clearInterval(endTimer);
        lo.destroy();
        warmAlive = false;
        clearInterval(sendTimer);
        clearTimeout(hitTimer);
        clearTimeout(dmgTimer);
        for (const id of timers) clearTimeout(id);
        ro.disconnect();
        document.documentElement.classList.remove('fps-on');
        document.removeEventListener('keydown', onKeyDown);
        window.removeEventListener('keydown', onCaptureKey, true);
        document.removeEventListener('keyup', onKeyUp);
        document.removeEventListener(MOVE_EVT, onMouseMove);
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

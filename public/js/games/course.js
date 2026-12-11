// Turbo : course de karts en 3D, vue de derrière (1 à 8 joueurs), 3 tours.
// Commandes : flèches ou ZQSD (Z/W = accélérer, S = freiner / reculer, Q/A et D = tourner),
// Espace = dérapage : petit saut, on choisit le côté en tournant, puis gauche/droite resserrent ou élargissent
// la courbe (jauge à 3 paliers, mini-turbo en relâchant) ; souris = regarder autour (sans changer la trajectoire) ; Maj = boost (3 charges qui se rechargent), E = objet, C = caméra, F3 = infos de conduite.
// Sur téléphone : boutons à l'écran. Physique des pneus : course/drift.js (pas fixe de 1/60 s, affichage interpolé).
// Chaque navigateur calcule la physique de sa voiture (en 2D, « unités ») et envoie sa position ;
// le serveur (server/games/course.js) relaie les positions et gère l'arrivée.
import * as THREE from '../../vendor/three.min.js';
import { S, buildCircuit, buildCar, nameTag, buildHazards } from './course/build.js';
import { placeHazards, critterAt, CRATE_R, CRITTER_R } from './course/hazards.js';
import { TUNING, createCar, stepCar, worldVel, setWorldVel } from './course/drift.js';
import { createDriftFx } from './course/fx.js';
import { TRACKS, buildTrack } from './course/tracks.js';
import { CAR_R, initRide, placeAt, probe, rideStep, respawn, onPad } from './course/ride.js';
import { JACKET_COLORS } from './fps/skins.js';
import { pickItem } from './course/items.js';

// Circuits : course/tracks.js (doit correspondre à TRACK_COUNT dans server/games/course.js) ;
// chaque circuit a son ambiance (voir THEMES dans course/build.js).
const COLORS = ['#e5484d', '#3b82f6', '#f2b705', '#a855f7', '#f97316', '#14b8a6', '#ec4899', '#f4f4f5'];

// Physique (unités par seconde ; 15 unités = 1 m). Réglée pour être facile à prendre en main.
const MAX_SPEED = 430; // ≈ 103 km/h : assez vite pour s'amuser, assez lent pour bien tourner
const GRASS_SPEED = 280; // l'herbe ralentit, sans bloquer
const STEP_DT = 1 / 60; // pas fixe de la physique (l'affichage est interpolé entre deux pas)
// Boost : 3 charges, une charge revient toutes les BOOST_RECHARGE secondes.
const BOOST_MAX = 3;
const BOOST_RECHARGE = 4;
const BOOST_TIME = 1.3;
const BOOST_SPEED = 1.25; // vitesse max × 1,25 pendant un boost
// Dérapage : plus on le tient, plus le mini-turbo à la sortie est long (2 niveaux).
const PAD_TURBO = 0.9; // plaques d'accélération sur la piste

// Cubes surprise : on passe dedans pour tirer un objet au hasard (meilleurs objets pour les derniers).
// Les objets « bad » sont des malus : ils s'appliquent tout seuls dès que la roulette s'arrête
// (sauf la bombe, qu'on garde en main et qu'il faut refiler à un autre kart en le touchant).
const ITEMS = {
  turbo: { name: 'Turbo', uses: 1, color: '#6fd4ff' },
  triple: { name: 'Triple turbo', uses: 3, color: '#6fd4ff' },
  mega: { name: 'Méga turbo', uses: 1, color: '#c8ff3d' },
  huile: { name: "Flaque d'huile", uses: 1, color: '#9b7bff' },
  eclair: { name: 'Éclair', uses: 1, color: '#ffd23f' },
  bouclier: { name: 'Bouclier', uses: 1, color: '#4ade80' },
  inverse: { name: 'Commandes inversées', uses: 0, color: '#ff5fa2', bad: true },
  crevaison: { name: 'Pneu crevé', uses: 0, color: '#ff7a45', bad: true },
  encre: { name: "Pot d'encre", uses: 0, color: '#ff5f5f', bad: true },
  bombe: { name: 'Bombe', uses: 1, color: '#ff3b3b', bad: true },
};
const INVERT_TIME = 4;
const FLAT_TIME = 3.5;
const INK_TIME = 4.5;
const BOMB_TIME = 6; // la bombe explose au bout de 6 s si on ne l'a pas refilée
const BOMB_R = 40; // distance pour la refiler (on touche l'autre kart)
// Icônes des objets (dessins vectoriels, 48 × 48)
const ICON = {
  turbo: '<path d="M24 4c3 8 12 12 12 24a12 12 0 0 1-24 0c0-6 3-9 5-12 1 4 3 6 5 6-2-6 0-13 2-18z" fill="#ff8a1f"/><path d="M24 22c2 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3-1-2-1-5 0-7z" fill="#ffe27a"/>',
  triple: ['translate(-1 14) scale(.55)', 'translate(21 14) scale(.55)', 'translate(10 -1) scale(.55)'].map((t) => `<g transform="${t}"><path d="M24 4c3 8 12 12 12 24a12 12 0 0 1-24 0c0-6 3-9 5-12 1 4 3 6 5 6-2-6 0-13 2-18z" fill="#ff8a1f"/><path d="M24 22c2 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3-1-2-1-5 0-7z" fill="#ffe27a"/></g>`).join(''),
  mega: '<path d="M24 2l5 12 13 1-10 8 4 13-12-7-12 7 4-13-10-8 13-1z" fill="#c8ff3d"/><path d="M24 30c2 4 6 6 6 10a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3-1-2-1-4 0-6z" fill="#ff8a1f"/>',
  huile: '<path d="M24 5C20 14 11 21 11 30a13 13 0 0 0 26 0c0-9-9-16-13-25z" fill="#5b3bb8"/><ellipse cx="19" cy="29" rx="4" ry="6" fill="#a98bff" opacity=".7"/>',
  eclair: '<path d="M28 3L10 27h11l-4 18 20-26H26z" fill="#ffd23f" stroke="#a87b00" stroke-width="1.5" stroke-linejoin="round"/>',
  bouclier: '<path d="M24 4l16 6v11c0 11-7 19-16 23C15 40 8 32 8 21V10z" fill="#2bb673"/><path d="M24 9l11 4v8c0 8-5 14-11 17z" fill="#7ff0b0"/>',
  inverse: '<path d="M8 16h24l-6-7M40 32H16l6 7" fill="none" stroke="#ff5fa2" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24" cy="24" r="21" fill="none" stroke="#ff5fa2" stroke-width="2" opacity=".5"/>',
  crevaison: '<circle cx="24" cy="25" r="17" fill="#2a2a33"/><circle cx="24" cy="25" r="7" fill="#9aa0ad"/><path d="M8 37q16 8 32 0v5H8z" fill="#2a2a33"/><path d="M33 6l3 7-6 1 4 8" fill="none" stroke="#ff7a45" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>',
  encre: '<path d="M24 6c4 6 3 9 8 9s4 6 9 7-2 6 0 10-6 3-7 8-6 1-10 2-6-3-10-3-5-5-7-9 3-5 1-10 5-4 6-8 6-2 10-6z" fill="#18181f"/><circle cx="18" cy="21" r="3" fill="#4a4a58"/><circle cx="41" cy="9" r="3" fill="#18181f"/><circle cx="7" cy="42" r="2.5" fill="#18181f"/>',
  bombe: '<circle cx="22" cy="28" r="15" fill="#22222b"/><circle cx="17" cy="23" r="4" fill="#5a5a6a"/><rect x="26" y="9" width="8" height="7" rx="2" transform="rotate(35 30 12)" fill="#55556a"/><path d="M33 9q4-6 9-3" fill="none" stroke="#c9a46a" stroke-width="2.5"/><path d="M42 2l1.5 3.5L47 6l-3.5 1.5L42 11l-1.5-3.5L37 6l3.5-1.5z" fill="#ffd23f"/>',
};
const iconSvg = (k) => `<svg viewBox="0 0 48 48" width="48" height="48">${ICON[k]}</svg>`;
const CUBE_R = 30; // rayon de ramassage
const CUBE_RESPAWN = 3;
const OIL_R = 26;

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
    // Plein écran au lancement, comme l'Arène (même réglage « Plein écran en jouant »).
    // Le navigateur l'exige après une action du joueur : on essaie tout de suite (clic sur Lancer),
    // sinon à la première touche ou au premier clic. Échap le quitte, et on ne le redemande pas.
    document.documentElement.classList.add('turbo-on');
    let fsWanted = true;
    try { fsWanted = JSON.parse(localStorage.getItem('fps-settings') || '{}').fullscreen !== false; } catch { /* réglage illisible */ }
    let fsAsked = false;
    const askFullscreen = () => {
      if (!fsWanted || fsAsked || TEST || document.fullscreenElement || !document.documentElement.requestFullscreen) return;
      fsAsked = true;
      const q = document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      if (q && q.catch) q.catch(() => { fsAsked = false; }); // refusé (pas encore d'action du joueur) : on réessaiera
    };
    askFullscreen();
    window.addEventListener('keydown', askFullscreen, true);
    window.addEventListener('pointerdown', askFullscreen, true);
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
    // jauge de boost (3 charges) + niveau de dérapage
    const gauge = el('div', 't-boost');
    const cells = [0, 1, 2].map(() => { const c = el('i'); c.append(el('b')); return c; });
    gauge.append(el('span', null, 'Boost'), ...cells);
    // jauge de dérapage : 3 paliers (bleu, orange, violet) = 3 tailles de mini-turbo
    const driftTag = el('div', 't-drift');
    const driftCells = [0, 1, 2].map((i) => { const c = el('i', 'c' + (i + 1)); c.append(el('b')); return c; });
    const driftLabel = el('span', null, '');
    driftTag.append(driftLabel, ...driftCells);
    speedo.append(gauge, driftTag);
    // infos de conduite (F3)
    const debugBox = el('pre', 't-debug');
    debugBox.hidden = true;
    const big = el('div', 't-big');
    // Objet en main (haut, au centre)
    const itemBox = el('div', 't-item');
    const itemName = el('b', null, '');
    const reel = el('div', 'reel');
    const strip = el('div', 'strip');
    reel.append(strip);
    itemBox.append(reel, itemName, el('small', null, 'E'));
    let shownItem = null;
    // Roulette : une bande d'icônes défile puis ralentit et s'arrête sur l'objet tiré.
    function spinReel(result) {
      const keysI = Object.keys(ITEMS);
      const seq = [];
      for (let i = 0; i < 16; i++) seq.push(keysI[Math.floor(Math.random() * keysI.length)]);
      seq.push(result);
      strip.innerHTML = seq.map((k) => `<i>${iconSvg(k)}</i>`).join('');
      strip.style.transition = 'none';
      strip.style.transform = 'translateY(0)';
      void strip.offsetHeight;
      strip.style.transition = 'transform 1.5s cubic-bezier(0.12, 0.7, 0.2, 1)';
      strip.style.transform = `translateY(-${(seq.length - 1) * 56}px)`;
      shownItem = result;
    }
    // Panneau des commandes (bien visible au départ, réduit ensuite ; H pour l'afficher / le cacher)
    const help = el('div', 't-keys');
    const KEYS_HELP = [['Z ↑', 'Accélérer'], ['S ↓', 'Freiner'], ['Q D', 'Tourner'], ['Espace', 'Dérapage (contre-braquer = redresser)'], ['Maj', 'Boost'], ['E', 'Objet'], ['R', 'Point de contrôle'], ['C', 'Caméra'], ['Souris', 'Regarder'], ['H', 'Cacher l\'aide']];
    help.append(el('div', 'ttl', 'Commandes'));
    for (const [k, t] of KEYS_HELP) { const r = el('div', 'row'); r.append(el('kbd', null, k), el('span', null, t)); help.append(r); }
    let helpOn = true, helpAuto = true; // l'aide se cache seule 8 s après le départ (H la fait revenir)
    const flash = el('div', 't-flash');
    // malus : taches d'encre sur l'écran, et rappel de l'effet en cours
    const ink = el('div', 't-ink');
    const malus = el('div', 't-malus');
    function splashInk() {
      ink.innerHTML = '';
      for (let i = 0; i < 7; i++) {
        const b = el('i');
        const sz = 18 + Math.random() * 22;
        b.style.cssText = `left:${8 + Math.random() * 76}%;top:${10 + Math.random() * 60}%;width:${sz}vmin;height:${sz}vmin;transform:translate(-50%,-50%) rotate(${Math.random() * 360}deg)`;
        b.innerHTML = '<svg viewBox="0 0 48 48"><path d="M24 6c4 6 3 9 8 9s4 6 9 7-2 6 0 10-6 3-7 8-6 1-10 2-6-3-10-3-5-5-7-9 3-5 1-10 5-4 6-8 6-2 10-6z" fill="#101016"/></svg>';
        ink.append(b);
      }
    }
    const touch = el('div', 't-touch');
    hud.append(tl, tr, speedo, ink, big, help, itemBox, malus, flash, touch, debugBox);
    root.append(canvas, hud);

    // ---------- 3D ----------
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 2600);
    let circuit = null;
    const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
    let camMode = 0; // 0 = derrière, 1 = plus loin, 2 = capot

    const keys = { up: false, down: false, left: false, right: false, drift: false, boost: false, item: false, reset: false };
    let track = null, laps = 3, grid = [], names = {}, looks = {}, colors = {};
    // couleur d'un joueur : celle de son personnage (écran Personnage), comme dans l'Arène
    const colorOf = (id) => (colors[id] != null && JACKET_COLORS[colors[id]] != null
      ? '#' + JACKET_COLORS[colors[id]].toString(16).padStart(6, '0')
      : COLORS[Math.max(0, grid.indexOf(id)) % 8]);
    let startAt = 0;
    const me = { x: 0, y: 0, a: 0, vx: 0, vy: 0, idx: 0, lap: -1, cp1: false, cp2: false, finished: false, place: 0, finishTime: 0, wrongWay: 0, steer: 0, slip: 0, accel: 0,
      gauge: 1, boostT: 0, driftDir: 0, onPad: false, rankPos: 1, boostWas: false,
      item: null, uses: 0, rollT: 0, itemWas: false, spinT: 0, slowT: 0, shieldT: 0, megaT: 0, spinA: 0, phys: createCar(0), respawnT: 0, resetWas: false,
      recent: [], invertT: 0, flatT: 0, inkT: 0, bombT: 0, bombGrace: 0, badK: null, badT: 0 };
    initRide(me); // altitude, saut, raccourci, point de contrôle (course/ride.js)
    let prevX = 0, prevY = 0, prevA = 0, prevZ = 0; // état au pas précédent (affichage interpolé)
    let lastU = 0; // vitesse avant (m/s) à la fin du pas précédent
    const view = { x: 0, y: 0, a: 0, z: 0 }; // position affichée (interpolée)
    let driftFx = null, shake = 0, camSide = 0, camYaw = 0, debugOn = false;
    const cubeT = []; // temps avant le retour de chaque cube
    const oils = new Map(); // id -> { x, y, mesh, t }
    let myCar = null;
    const others = new Map(); // id -> { x, y, a, tx, ty, ta, p, car, tag, px, py, speed }
    const finishedIds = new Map(); // id -> place
    let raf = 0, last = 0, acc = 0, sendTimer = 0, bigTimer = 0, bigText = '';
    let trackIndex = 0, hudTimer = 0;

    // ---------- commandes ----------
    const KEYMAP = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', Space: 'drift', ShiftLeft: 'boost', ShiftRight: 'boost', KeyE: 'item', Enter: 'item', KeyR: 'reset' };
    const onKey = (down) => (e) => {
      if (down && e.code === 'KeyC' && !e.repeat) { camMode = (camMode + 1) % 3; return; }
      if (down && e.code === 'KeyH' && !e.repeat) { helpOn = !helpOn; helpAuto = false; return; }
      if (down && e.code === 'F3' && !e.repeat) { debugOn = !debugOn; debugBox.hidden = !debugOn; e.preventDefault(); return; }
      if (down) driftFx?.sound.start(); // le son ne peut démarrer qu'après un geste du joueur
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

    // ---------- souris : regarder autour du kart (ne change JAMAIS la trajectoire) ----------
    // Clic sur l'écran = souris capturée (Échap pour la libérer) ; sans capture, on peut aussi
    // regarder en faisant glisser avec le bouton enfoncé. La caméra revient seule derrière le kart.
    const look = { yaw: 0, pitch: 0, idle: 9, drag: false };
    const LOOK_SENS = 0.0022; // radians par pixel (moitié moins qu'avant : c'était trop sensible)
    const onLookMove = (e) => {
      const locked = document.pointerLockElement === canvas;
      if (!locked && !look.drag) return;
      const mx = e.movementX || 0, my = e.movementY || 0;
      // rien de nouveau, ou saut aberrant (à la capture de la souris, certains navigateurs envoient un gros écart)
      if ((!mx && !my) || Math.abs(mx) > 250 || Math.abs(my) > 250) return;
      look.yaw = Math.max(-Math.PI, Math.min(Math.PI, look.yaw + mx * LOOK_SENS)); // souris à gauche = on regarde à gauche
      look.pitch = Math.max(-0.35, Math.min(0.9, look.pitch + my * LOOK_SENS));
      look.idle = 0;
    };
    const onLookDown = (e) => {
      if (e.button !== 0) return;
      look.drag = true;
      if (canvas.requestPointerLock && document.pointerLockElement !== canvas) {
        try { const q = canvas.requestPointerLock(); if (q && q.catch) q.catch(() => {}); } catch { /* refusé */ }
      }
    };
    const onLookUp = () => { look.drag = false; };
    canvas.addEventListener('mousedown', onLookDown);
    window.addEventListener('mouseup', onLookUp);
    document.addEventListener('mousemove', onLookMove);
    const onVis = () => { if (document.hidden) { blur(); driftFx?.sound.mute(); } };
    document.addEventListener('visibilitychange', onVis);

    function touchBtn(label, key, cls = '') {
      const b = el('button', cls, label);
      const set = (v) => (e) => { e.preventDefault(); keys[key] = v; b.classList.toggle('on', v); if (v) driftFx?.sound.start(); };
      b.addEventListener('pointerdown', set(true));
      for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(ev, set(false));
      b.addEventListener('pointerup', () => driftFx?.sound.start());
      return b;
    }
    const gl = el('div', 'grp'), gr = el('div', 'grp');
    gl.append(touchBtn('◀', 'left'), touchBtn('▶', 'right'));
    gr.append(touchBtn('Frein', 'down', 'small'), touchBtn('Objet', 'item', 'small item'), touchBtn('Boost', 'boost', 'small boost'), touchBtn('Drift', 'drift', 'small'), touchBtn('↺', 'reset', 'small'), touchBtn('▲', 'up', 'gas'));
    touch.append(gl, gr);

    // ---------- taille ----------
    function resize() {
      const w = root.clientWidth, h = root.clientHeight;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      driftFx?.smoke.setScale(h * Math.min(window.devicePixelRatio || 1, 1.5));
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
      placeAt(me, track, i, side * track.W * 0.45);
      me.cp = 0;
      prevX = me.x; prevY = me.y; prevA = me.a; prevZ = me.z;
      driftFx?.marks.clear();
      me.gauge = 1; me.boostT = 0; me.driftDir = 0;
      me.item = null; me.uses = 0; me.rollT = 0; me.spinT = 0; me.slowT = 0; me.shieldT = 0; me.megaT = 0;
      me.invertT = 0; me.flatT = 0; me.inkT = 0; me.bombT = 0; me.badK = null; me.badT = 0;
      me.lap = -1;
      me.cp1 = me.cp2 = false;
    }

    const vib = (ms) => { try { navigator.vibrate?.(ms); } catch { /* non pris en charge */ } };
    function showBig(text, ms = 0) {
      bigText = text;
      clearTimeout(bigTimer);
      if (ms) bigTimer = setTimeout(() => { bigText = ''; }, ms);
    }

    // Retour au dernier point de contrôle (chute dans le vide, ou touche R si l'on est coincé)
    function backToCheckpoint(why) {
      respawn(me, track);
      // Reprise avant d'avoir franchi la ligne : le point de contrôle 0 est au-delà, le tour 1 commence donc ici.
      if (me.lap === -1) { me.lap = 0; me.cp1 = me.cp2 = false; }
      prevX = me.x; prevY = me.y; prevA = me.a; prevZ = me.z;
      me.boostT = 0; me.driftDir = 0; me.spinT = 0; me.wrongWay = 0;
      lastU = 0;
      me.respawnT = 0.8; // court moment sans pouvoir être poussé ni ramasser d'objet
      showBig(why, 1100);
      driftFx?.marks.clear();
    }

    // ---------- physique de ma voiture ----------
    function step(dt) {
      const racing = Date.now() >= startAt && !me.finished;
      const P = me.phys;
      me.respawnT = Math.max(0, (me.respawnT || 0) - dt);
      if (racing && keys.reset && !me.resetWas && me.respawnT <= 0) { me.resetWas = true; backToCheckpoint('Retour au point de contrôle'); return; }
      me.resetWas = keys.reset;
      // la vitesse a pu changer hors de la physique (mur, autre kart, reprise) : on repart de vx, vy
      P.a = me.a;
      setWorldVel(P, me.vx * S, me.vy * S);
      if (P.u < 0 && lastU >= 0 && !(racing && keys.down)) P.u = 0; // un choc ne fait jamais reculer : seul le frein le fait

      // Où suis-je ? (piste ou raccourci, sol, dévers)
      const loc = probe(me, track);
      const near = loc.nr, path = loc.path;
      const onRoad = me.onRoad;
      const dirt = me.surf === 1;

      const up = racing && keys.up, down = racing && keys.down;

      // Boost : une charge revient toutes les 4 s (plus vite si on est derrière).
      const catchUp = 1 + 0.15 * Math.max(0, me.rankPos - 1);
      if (racing) me.gauge = Math.min(BOOST_MAX, me.gauge + (dt / BOOST_RECHARGE) * catchUp);
      if (racing && keys.boost && !me.boostWas && me.gauge >= 1) { me.gauge -= 1; me.boostT = Math.max(me.boostT, BOOST_TIME); }
      me.boostWas = keys.boost;
      // Plaques d'accélération (sur la piste principale, au sol)
      const wasPad = me.onPad;
      me.onPad = false;
      me.onPad = onPad(me, track);
      if (me.onPad && racing) me.boostT = Math.max(me.boostT, PAD_TURBO);
      if (me.onPad && !wasPad && racing) { driftFx?.sound.whoosh(1); shake = Math.max(shake, 0.2); }
      itemStep(dt, racing);
      const boosting = me.boostT > 0;
      me.boostT = Math.max(0, me.boostT - dt);
      me.megaT = Math.max(0, me.megaT - dt);
      me.slowT = Math.max(0, me.slowT - dt);
      me.shieldT = Math.max(0, me.shieldT - dt);
      me.invertT = Math.max(0, me.invertT - dt);
      me.flatT = Math.max(0, me.flatT - dt);
      me.inkT = Math.max(0, me.inkT - dt);

      // Petit coup de pouce pour ceux qui sont derrière (+3 % de vitesse max par place, 12 % au plus).
      const top = MAX_SPEED * (1 + Math.min(0.12, 0.03 * (me.rankPos - 1))) * (boosting ? (me.megaT > 0 ? 1.35 : BOOST_SPEED) : 1) * (me.slowT > 0 ? 0.65 : 1) * (me.flatT > 0 ? 0.72 : 1);
      const max = (onRoad || boosting ? top : GRASS_SPEED) * (dirt ? 0.92 : 1);

      // tête-à-queue (flaque d'huile, éclair) : on ne contrôle plus le kart un instant
      const spinning = me.spinT > 0;
      if (spinning) {
        me.spinT = Math.max(0, me.spinT - dt);
        me.spinA += dt * 11 * Math.min(1, me.spinT * 3);
        me.boostT = 0;
        P.state = 'grip'; P.gauge = 0; P.tier = 0; P.dir = 0; P.r *= Math.exp(-6 * dt);
      } else me.spinA = 0;
      // commandes inversées (malus) : gauche et droite échangées ; pneu crevé : le kart tire d'un côté
      const flatPull = me.flatT > 0 && P.u > 3 ? 0.22 * Math.sin(performance.now() / 260) : 0;
      const steer = racing && !spinning ? Math.max(-1, Math.min(1, ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * (me.invertT > 0 ? -1 : 1) + flatPull)) : 0;
      me.steer += (steer - me.steer) * Math.min(1, dt * 10); // volant affiché (roues, pilote)

      const u0 = P.u;
      if (!me.air) {
        // Physique des pneus (mètres, secondes) : voir course/drift.js.
        // Virage relevé : la route penchée vers l'intérieur tient mieux (jusqu'à +25 %) ;
        // la terre tient moins ; l'herbe encore moins.
        const bankGrip = 1 + Math.min(0.25, Math.abs(me.bank) * 1.6);
        const grip = (onRoad ? (dirt ? 0.85 : 1) : 0.8) * bankGrip;
        stepCar(P, {
          throttle: (up || boosting) && !spinning ? 1 : 0,
          brake: down && !boosting && !spinning ? 1 : 0,
          steer,
          handbrake: racing && keys.drift && !spinning,
        }, dt, {
          top: max * S,
          grip,
          accelMul: boosting ? 2 : 1,
          drag: spinning ? 2.6 : me.finished ? 2 : 0,
          noDrift: spinning,
        });
        for (const ev of P.events) driftEvent(ev, racing);
        if (P.boostOut) { if (racing) me.boostT = Math.max(me.boostT, P.boostOut); P.boostOut = 0; }
        me.driftDir = P.state === 'drift' && !spinning ? P.dir : 0;
        me.a = P.a;
        lastU = P.u;
      } else {
        // En l'air : la vitesse ne change presque pas ; le volant oriente un peu le kart pour l'atterrissage.
        P.r *= Math.exp(-3 * dt);
        P.a += (P.r + steer * 0.9) * dt;
        me.a = P.a;
        me.driftDir = 0;
      }

      // Aide à la conduite : hors de la route, si on ne braque pas vers elle, le kart se remet doucement dans l'axe.
      if (racing && !me.air && !onRoad && !spinning && !me.driftDir && P.u / S > 60) {
        const [tx, ty] = path.tangents[near.j];
        let da = Math.atan2(ty, tx) - me.a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        const back = (near.px - me.x) * Math.sin(me.a) * -1 + (near.py - me.y) * Math.cos(me.a); // >0 : la route est à droite
        const inward = Math.sign(back) === Math.sign(steer) && steer !== 0;
        if (!inward && Math.abs(da) < 1.4) {
          const turn = Math.sign(da + Math.sign(back) * 0.25) * Math.min(Math.abs(da) + 0.25, 1.2 * dt);
          // on tourne le kart ET sa vitesse : pas de glisse provoquée par l'aide
          const [wx, wy] = worldVel(P);
          const c = Math.cos(turn), sn = Math.sin(turn);
          P.a += turn; me.a = P.a;
          setWorldVel(P, wx * c - wy * sn, wx * sn + wy * c);
        }
      }

      if (!me.air) {
        const [wvx, wvy] = worldVel(P);
        me.vx = wvx / S;
        me.vy = wvy / S;
      } else {
        const drag = Math.exp(-0.05 * dt);
        me.vx *= drag; me.vy *= drag;
      }
      me.slip = me.air ? 0 : P.v * 0.6; // roulis de la caisse
      me.accel = (P.u - u0) / dt;

      // Déplacement, murs (piste et raccourci), relief, sauts, chutes, points de contrôle : voir course/ride.js
      const prev = me.idx;
      const evs = rideStep(me, track, dt);
      for (const [k, v] of evs) {
        if (k === 'wall') {
          me.phys.r *= Math.exp(-10 * dt); // le mur casse la rotation (pas de toupie contre la paroi)
          if (v > 60) shake = Math.max(shake, Math.min(1, v / 300));
        } else if (k === 'land') {
          if (v > 2) { shake = Math.max(shake, Math.min(0.8, v / 14)); driftFx?.sound.thud?.(Math.min(1, v / 10)); }
          me.phys.r *= 0.5;
        } else if (k === 'fall') {
          backToCheckpoint(track.sea || track.canal ? 'Plouf !' : 'Chute !');
          return;
        } else if (k === 'cp') {
          circuit?.setCheckpoint?.(v);
        }
      }
      if (me.air) { P.u = (me.vx * Math.cos(me.a) + me.vy * Math.sin(me.a)) * S; P.v = 0; }

      // Collisions avec les autres voitures (on se pousse soi-même ; pas entre un pont et la route du dessous).
      if (me.respawnT <= 0) {
        for (const o of others.values()) {
          if (Math.abs((o.z || 0) - me.z) > 2.5) continue;
          const dx = me.x - o.x, dy = me.y - o.y, d = Math.hypot(dx, dy);
          if (d > 0 && d < CAR_R * 2) {
            const nx = dx / d, ny = dy / d, push = CAR_R * 2 - d;
            me.x += nx * push;
            me.y += ny * push;
            const into = me.vx * nx + me.vy * ny;
            if (into < 0) { me.vx -= into * nx * 1.4; me.vy -= into * ny * 1.4; }
          }
        }
      }

      if (racing) hazardStep(dt);

      // Progression : tours et points de passage.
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

    // ---------- cubes surprise et objets ----------
    function rollItem() {
      const n = 1 + others.size;
      // seul en piste : tirage « du milieu » (avant, on était compté dernier et on n'avait que des turbos)
      const col = n < 2 ? 1 : (() => { const r = (me.rankPos - 1) / (n - 1); return r < 0.34 ? 0 : r < 0.67 ? 1 : 2; })();
      const k = pickItem(col, n < 2, me.recent);
      me.recent = [k, me.recent[0]];
      return k;
    }
    // Malus tiré au cube : il s'applique tout de suite (le bouclier le bloque).
    function applyBad(k) {
      me.badK = k; me.badT = 1.6;
      if (k !== 'bombe' && me.shieldT > 0) { me.shieldT = 0; showBig('Bouclier !', 900); return; }
      if (k === 'inverse') { me.invertT = INVERT_TIME; showBig('Commandes inversées !', 1400); }
      else if (k === 'crevaison') { me.flatT = FLAT_TIME; showBig('Pneu crevé !', 1400); shake = Math.max(shake, 0.4); }
      else if (k === 'encre') { me.inkT = INK_TIME; splashInk(); showBig("Pot d'encre !", 1200); }
      else if (k === 'bombe') { me.bombT = BOMB_TIME; me.bombGrace = 0.6; showBig('Bombe ! Touche un kart pour la refiler', 1800); }
      vib([60, 40, 60]);
    }
    function explodeBomb() {
      me.item = null; me.uses = 0; me.bombT = 0;
      shake = Math.max(shake, 1);
      vib([120, 60, 160]);
      if (spinOut(1.4)) { me.slowT = 2; showBig('BOUM !', 1300); }
    }
    function spinOut(t = 1.1) {
      if (me.shieldT > 0) { me.shieldT = 0; showBig('Bouclier !', 900); return false; }
      me.spinT = t;
      return true;
    }
    function useItem() {
      const k = me.item;
      if (k === 'turbo' || k === 'triple') me.boostT = Math.max(me.boostT, 1.4);
      else if (k === 'mega') { me.boostT = Math.max(me.boostT, 3); me.megaT = 3; }
      else if (k === 'bouclier') me.shieldT = 10;
      else if (k === 'huile') api.send({ a: 'oil', x: me.x - Math.cos(me.a) * 45, y: me.y - Math.sin(me.a) * 45, z: me.z });
      else if (k === 'eclair') api.send({ a: 'zap' });
      me.uses -= 1;
      if (me.uses <= 0) { me.item = null; me.uses = 0; }
    }
    function itemStep(dt, racing) {
      // cubes
      for (let c = 0; c < track.cubes.length; c++) {
        if (cubeT[c] > 0) { cubeT[c] -= dt; if (cubeT[c] <= 0) circuit?.showCube(c, true); continue; }
        const q = track.cubes[c];
        if (Math.abs(q.x - me.x) > CUBE_R || Math.abs(q.y - me.y) > CUBE_R || Math.hypot(q.x - me.x, q.y - me.y) > CUBE_R || Math.abs((q.h || 0) - me.z) > 2.2 || me.respawnT > 0) continue;
        cubeT[c] = CUBE_RESPAWN;
        circuit?.showCube(c, false);
        if (racing && !me.item && me.rollT <= 0) { me.rollT = 1.6; me.pending = rollItem(); spinReel(me.pending); }
      }
      if (me.rollT > 0) {
        me.rollT -= dt;
        if (me.rollT <= 0) {
          const k = me.pending || rollItem();
          if (ITEMS[k].bad) {
            if (k === 'bombe') { me.item = k; me.uses = 1; }
            applyBad(k);
          } else { me.item = k; me.uses = ITEMS[k].uses; }
        }
      }
      me.badT = Math.max(0, me.badT - dt);
      // bombe : compte à rebours ; on la refile en touchant un autre kart
      if (me.item === 'bombe') {
        me.bombGrace = Math.max(0, me.bombGrace - dt);
        me.bombT -= dt;
        if (me.bombT <= 0) explodeBomb();
        else if (racing && me.bombGrace <= 0) {
          for (const [id, o] of others) {
            if (finishedIds.has(id) || Math.hypot(o.x - me.x, o.y - me.y) > BOMB_R || Math.abs((o.z ?? me.z) - me.z) > 3) continue;
            api.send({ a: 'bomb', to: id, t: me.bombT });
            me.item = null; me.uses = 0; me.bombT = 0;
            showBig(`Bombe refilée à ${names[id] || '?'} !`, 1300);
            break;
          }
        }
      }
      if (racing && keys.item && !me.itemWas && me.item === 'bombe') showBig('Touche un kart pour refiler la bombe !', 1200);
      else if (racing && keys.item && !me.itemWas && me.item && me.rollT <= 0 && me.spinT <= 0) useItem();
      me.itemWas = keys.item;
      // flaques d'huile
      for (const [id, o] of oils) {
        o.t += dt;
        if (o.by === api.me && o.t < 1) continue; // la sienne : pas tout de suite
        if (Math.hypot(o.x - me.x, o.y - me.y) < OIL_R && !me.air && Math.abs((o.z ?? me.z) - me.z) < 2) {
          spinOut(1.1);
          api.send({ a: 'oilHit', id });
          removeOil(id);
        }
      }
    }
    function removeOil(id) {
      const o = oils.get(id);
      if (!o) return;
      if (o.mesh) circuit.removeOil(o.mesh);
      oils.delete(id);
    }
    function addOil(id, x, y, by, z = 0) {
      if (oils.has(id)) return;
      oils.set(id, { x, y, z, by, t: 0, mesh: circuit ? circuit.addOil(x * S, y * S, z) : null });
    }

    // palier de la jauge de dérapage : 0 (rien encore), 1 bleu, 2 orange, 3 violet
    function driftLevel() {
      return me.driftDir ? me.phys.tier : 0;
    }
    // Retour du dérapage : son, vibration (téléphone), petit flash de couleur
    function driftEvent(ev, racing) {
      if (ev === 'tier') { driftFx?.sound.chime(me.phys.tier); vib(18); }
      else if (ev === 'exit' && me.phys.boostOut && racing) { driftFx?.sound.whoosh(TUNING.tierBoost.indexOf(me.phys.boostOut) + 1 || 1); vib([25, 30, 25]); shake = Math.max(shake, 0.35); }
      else if (ev === 'spin') vib(60);
    }

    function progress() {
      if (me.finished) return laps + 0.5;
      return Math.max(0, me.lap + me.idx / track.N);
    }

    // ---------- monde 3D ----------
    // Obstacles : caisses (solides ; on les casse en méga turbo) et Bougons qui traversent la route
    // (les toucher fait partir en tête-à-queue, sauf avec le bouclier ou en méga turbo, qui les écrase).
    let hz = null, hzMesh = null, crateT = [], critT = [];
    const raceTime = () => (Date.now() - startAt) / 1000;
    function hazardStep(dt) {
      if (!hz || me.respawnT > 0 || me.air) return;
      for (let k = 0; k < hz.crates.length; k++) {
        if (crateT[k] > 0) { crateT[k] -= dt; if (crateT[k] <= 0) hzMesh.showCrate(k, true); continue; }
        const c = hz.crates[k];
        if (Math.abs(c.h - me.z) > 2.5) continue;
        const dx = me.x - c.x, dy = me.y - c.y, d = Math.hypot(dx, dy), R = CRATE_R + CAR_R;
        if (d >= R || d === 0) continue;
        if (me.megaT > 0) { crateT[k] = 10; hzMesh.showCrate(k, false); shake = Math.max(shake, 0.4); driftFx?.sound.thud?.(0.8); continue; }
        const nx = dx / d, ny = dy / d;
        me.x += nx * (R - d); me.y += ny * (R - d);
        const into = me.vx * nx + me.vy * ny;
        if (into < 0) {
          me.vx -= into * nx * 1.3; me.vy -= into * ny * 1.3; // rebond
          me.vx *= 0.7; me.vy *= 0.7;
          me.boostT = 0;
          shake = Math.max(shake, Math.min(1, -into / 250));
          driftFx?.sound.thud?.(Math.min(1, -into / 300));
          vib(50);
        }
      }
      const t = raceTime();
      for (let k = 0; k < hz.critters.length; k++) {
        if (critT[k] > 0) { critT[k] -= dt; continue; }
        const p = critterAt(track, hz.critters[k], t);
        if (Math.abs(p.h - me.z) > 2.5 || Math.hypot(me.x - p.x, me.y - p.y) > CRITTER_R + CAR_R) continue;
        critT[k] = 4; // écrasé : il se relève au bout de 4 s
        if (me.megaT > 0) { shake = Math.max(shake, 0.3); continue; }
        if (spinOut(1.0)) { showBig('Bougon !', 1000); vib([60, 40, 60]); me.vx *= 0.6; me.vy *= 0.6; }
      }
    }
    function drawHazards() {
      if (!hz) return;
      const t = raceTime();
      hz.critters.forEach((c, k) => {
        const p = critterAt(track, c, t);
        const sq = critT[k] > 0 ? Math.min(1, critT[k] * 2, (4 - critT[k]) * 8) : 0;
        hzMesh.setCritter(k, p.x * S, p.h, p.y * S, p.a, sq > 0 ? 0 : t, sq);
      });
    }

    function setupWorld() {
      circuit = buildCircuit(track, renderer, trackIndex + 1, TRACKS[trackIndex].theme);
      const myColor = colorOf(api.me);
      myCar = buildCar(myColor, Math.max(0, grid.indexOf(api.me)) + 1, { name: names[api.me] || '', look: looks[api.me] });
      circuit.scene.add(myCar.root);
      driftFx = createDriftFx(circuit.scene);
      hz = placeHazards(track);
      hzMesh = buildHazards(circuit.scene, hz);
      crateT = hz.crates.map(() => 0);
      critT = hz.critters.map(() => 0);
      view.x = prevX = me.x; view.y = prevY = me.y; view.a = prevA = me.a; view.z = prevZ = me.z;
      placeCamera(true);
      resize();
    }

    function otherCar(id) {
      let o = others.get(id);
      if (o.car || !circuit) return o;
      const color = colorOf(id);
      o.car = buildCar(color, Math.max(0, grid.indexOf(id)) + 1, { name: names[id] || '', look: looks[id] });
      o.tag = nameTag(names[id] || '?', color);
      o.tag.position.y = 2.1;
      o.car.root.add(o.tag);
      circuit.scene.add(o.car.root);
      return o;
    }

    function placeCamera(instant, dt = 0) {
      const P = me.phys;
      const speed = Math.hypot(me.vx, me.vy) * S;
      // En dérapage, la caméra suit à mi-chemin entre le nez du kart et sa trajectoire, et se décale
      // vers l'intérieur du virage : on voit où l'on va et l'angle du kart.
      const drifting = me.driftDir !== 0;
      const yawTarget = drifting ? P.beta * 0.55 : 0;
      const sideTarget = drifting ? me.driftDir * Math.min(1, Math.abs(P.beta) / 0.7) * 0.9 : 0;
      const ks = instant ? 1 : 1 - Math.exp(-dt * 4);
      camYaw += (yawTarget - camYaw) * ks;
      camSide += (sideTarget - camSide) * ks;
      // regard à la souris : après 1,2 s sans bouger, la caméra revient doucement derrière le kart
      look.idle += dt;
      if (look.idle > 1.2 && !look.drag) {
        const kr = instant ? 1 : 1 - Math.exp(-dt * 2.5);
        look.yaw -= look.yaw * kr; look.pitch -= look.pitch * kr;
      }
      const ca = view.a + camYaw + look.yaw;
      const fx = Math.cos(ca), fz = Math.sin(ca);
      const x = view.x * S, z = view.y * S;
      let back, up, ahead, lookUp;
      if (camMode === 2) { back = -0.2; up = 1.05; ahead = 10; lookUp = 0.9; }
      else if (camMode === 1) { back = 8.5 + speed * 0.05; up = 3.6; ahead = 4; lookUp = 0.9; }
      else { back = 4.6 + speed * 0.035; up = 1.9; ahead = 3; lookUp = 0.8; }
      // regarder vers le haut / le bas : la caméra tourne autour du kart (capot : on lève les yeux)
      if (camMode === 2) lookUp -= look.pitch * 6;
      else if (look.pitch) {
        const dist = Math.hypot(back, up), el = Math.max(0.08, Math.min(1.35, Math.atan2(up, back) + look.pitch));
        back = dist * Math.cos(el); up = dist * Math.sin(el);
      }
      const looking = Math.abs(look.yaw) > 0.05;
      const side = camMode === 2 || looking ? 0 : camSide;
      const tx = x - fx * back - fz * side, tz = z - fz * back + fx * side;
      const k = instant || camMode === 2 || looking ? 1 : 1 - Math.exp(-dt * 7);
      camPos.x += (tx - camPos.x) * k;
      camPos.z += (tz - camPos.z) * k;
      const cz = view.z; // altitude de la voiture (m)
      // en hauteur, la caméra suit plus vite (sauts, descentes) pour ne pas passer sous la route
      camPos.y += (cz + up - camPos.y) * (instant ? 1 : 1 - Math.exp(-dt * 10));
      if (camPos.y < cz + 0.6) camPos.y = cz + 0.6;
      if (instant) camPos.set(tx, cz + up, tz);
      // la caméra ne s'éloigne jamais trop (rattrapage dans les virages)
      const dx = camPos.x - x, dz = camPos.z - z, d = Math.hypot(dx, dz);
      if (camMode !== 2 && d > back * 1.35) { camPos.x = x + (dx / d) * back * 1.35; camPos.z = z + (dz / d) * back * 1.35; }
      // en regardant autour, on vise le kart lui-même (pas un point devant lui)
      const aim = camMode === 2 ? ahead : ahead * Math.max(0, Math.cos(look.yaw));
      camLook.set(x + fx * aim, cz + lookUp, z + fz * aim);
      camera.position.copy(camPos);
      // légère secousse : glisse, choc contre un mur, mini-turbo
      shake = Math.max(0, shake - dt * 2.5);
      const slideShake = drifting ? Math.min(1, Math.abs(P.beta)) * 0.25 : 0;
      const amp = (shake + slideShake) * 0.06 * (camMode === 2 ? 0.5 : 1);
      if (amp > 0.001) {
        const t = performance.now() / 1000;
        camera.position.x += Math.sin(t * 47.3) * amp;
        camera.position.y += Math.sin(t * 53.1 + 1.3) * amp * 0.7;
        camera.position.z += Math.sin(t * 41.7 + 2.1) * amp;
      }
      camera.lookAt(camLook);
      // champ de vision : s'élargit avec la vitesse, encore plus en turbo
      const fov = 66 + Math.min(12, speed * 0.32) + (me.boostT > 0 ? 7 : 0);
      if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
      myCar.root.visible = camMode !== 2;
    }

    // Jauge de dérapage (à chaque image : elle doit être fluide)
    function updateDriftGauge() {
      const P = me.phys, T = TUNING.tiers;
      const on = me.driftDir !== 0;
      const g = on ? P.gauge : 0;
      const lvl = driftLevel();
      driftTag.className = 't-drift' + (on ? ' on lv' + lvl : '');
      driftLabel.textContent = on ? ['Dérapage', 'Turbo', 'Super turbo', 'Ultra turbo'][lvl] : '';
      for (let i = 0; i < 3; i++) {
        const a = i ? T[i - 1] : 0;
        const f = Math.max(0, Math.min(1, (g - a) / (T[i] - a)));
        driftCells[i].firstChild.style.transform = `scaleX(${f.toFixed(3)})`;
      }
    }
    // Infos de conduite (F3) : vitesse, dérives, adhérence, état, jauge
    let dbgT = 0;
    function updateDebug(dt) {
      dbgT += dt;
      if (dbgT < 0.1) return;
      dbgT = 0;
      const P = me.phys, d = (r) => ((r * 180) / Math.PI).toFixed(1).padStart(6);
      debugBox.textContent = [
        `vitesse   ${(Math.hypot(P.u, P.v) * 3.6).toFixed(0).padStart(5)} km/h  (avant ${P.u.toFixed(1)} · côté ${P.v.toFixed(1)} m/s)`,
        `dérapage  ${d(P.beta)}°   lacet ${P.r.toFixed(2)} rad/s`,
        `dérive    avant ${d(P.slipF)}°  arrière ${d(P.slipR)}°`,
        `adhérence arrière ${(P.rearGrip * 100).toFixed(0)} %   roues ${d(P.delta)}°`,
        `état      ${P.state}${P.dir ? (P.dir > 0 ? ' (droite)' : ' (gauche)') : ''}`,
        `jauge     ${P.gauge.toFixed(2)} s   palier ${P.tier}   turbo ${me.boostT.toFixed(2)} s`,
      ].join('\n');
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
      if (track.sc) {
        // raccourci : en pointillés
        const q = track.sc.pts;
        c.beginPath();
        c.moveTo(q[0][0], q[0][1]);
        for (let i = 1; i < q.length; i++) c.lineTo(q[i][0], q[i][1]);
        c.setLineDash([10 / s * (w / 150), 8 / s * (w / 150)]);
        c.strokeStyle = 'rgba(255,214,120,0.9)';
        c.lineWidth = 4 / s * (w / 150);
        c.stroke();
        c.setLineDash([]);
      }
      c.fillStyle = '#111';
      const [sx, sy] = p[0];
      c.beginPath(); c.arc(sx, sy, 4 / s * (w / 150), 0, 7); c.fill();
      for (const [id, o] of others) {
        c.fillStyle = colorOf(id);
        c.beginPath(); c.arc(o.x, o.y, 6 / s * (w / 150), 0, 7); c.fill();
      }
      c.fillStyle = colorOf(api.me);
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
      me.rankPos = pos;
      posNum.textContent = String(pos);
      posSup.textContent = pos === 1 ? 'er' : 'e';
      posOf.textContent = `/${all.length}`;
      const t = me.finished ? me.finishTime : now - startAt;
      lapTxt.textContent = `Tour ${Math.min(laps, Math.max(1, me.lap + 1))}/${laps}`;
      timeTxt.textContent = fmtTime(t);
      spNum.textContent = String(Math.round(Math.hypot(me.vx, me.vy) * S * 3.6));
      cells.forEach((c, i) => {
        const f = Math.max(0, Math.min(1, me.gauge - i));
        c.firstChild.style.transform = `scaleX(${f})`;
        c.classList.toggle('full', f >= 1);
      });
      gauge.classList.toggle('on', me.boostT > 0);
      // objet
      if (me.rollT > 0) {
        itemName.textContent = '';
        itemBox.className = 't-item rolling';
      } else if (me.item || me.badT > 0) {
        const k = me.item || me.badK;
        if (shownItem !== k) { strip.style.transition = 'none'; strip.innerHTML = `<i>${iconSvg(k)}</i>`; strip.style.transform = 'translateY(0)'; shownItem = k; }
        itemName.textContent = k === 'bombe' && me.item === 'bombe' ? `Bombe ${Math.ceil(me.bombT)}` : ITEMS[k].name + (me.uses > 1 ? ` ×${me.uses}` : '');
        itemBox.className = 't-item has' + (ITEMS[k].bad ? ' bad' : '') + (k === 'bombe' && me.item === 'bombe' && me.bombT < 2.5 ? ' hot' : '');
        itemBox.style.setProperty('--c', ITEMS[k].color);
      } else { itemBox.className = 't-item'; if (shownItem) { strip.innerHTML = ''; shownItem = null; } }
      ink.classList.toggle('on', me.inkT > 0);
      ink.style.opacity = me.inkT > 0 ? String(Math.min(1, me.inkT / 1.2)) : '';
      malus.textContent = me.badT > 0 ? '' : me.invertT > 0 ? `⇄ Commandes inversées ${Math.ceil(me.invertT)}` : me.flatT > 0 ? `Pneu crevé ${Math.ceil(me.flatT)}` : '';
      if (helpAuto && startAt && now > startAt + 8000) { helpOn = false; helpAuto = false; }
      help.className = 't-keys' + (helpOn ? '' : ' hidden') + (now < startAt ? ' intro' : '');
      flash.className = 't-flash' + (me.slowT > 0 ? ' on' : '') + (me.shieldT > 0 ? ' shield' : '') + (me.invertT > 0 ? ' invert' : '') + (me.item === 'bombe' ? ' bomb' : '');

      rank.replaceChildren();
      all.forEach((x, i) => {
        const li = el('li', x.id === api.me ? 'me' : '');
        const dot = el('i');
        dot.style.background = colorOf(x.id);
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
      // Physique à pas fixe (1/60 s) ; au plus 6 pas par image (si l'onglet a gelé, on ne rattrape pas tout)
      let n = 0;
      while (acc >= STEP_DT && n < 6) {
        prevX = me.x; prevY = me.y; prevA = me.a; prevZ = me.z;
        step(STEP_DT);
        acc -= STEP_DT; n++;
      }
      if (n === 6) acc = 0;
      // Affichage interpolé entre les deux derniers pas : mouvement fluide à 75, 120, 144 Hz…
      const al = acc / STEP_DT;
      let dA = me.a - prevA;
      dA = Math.atan2(Math.sin(dA), Math.cos(dA));
      if (Math.hypot(me.x - prevX, me.y - prevY) > 200) { prevX = me.x; prevY = me.y; } // téléportation
      view.x = prevX + (me.x - prevX) * al;
      view.y = prevY + (me.y - prevY) * al;
      view.a = prevA + dA * al;
      view.z = prevZ + (me.z - prevZ) * al;

      // ma voiture
      const P = me.phys;
      // petit saut à l'appui sur Dérapage (affichage seulement)
      const hop = P.hopT < TUNING.hopTime && !me.air ? Math.sin(Math.PI * P.hopT / TUNING.hopTime) * 0.32 : 0;
      myCar.root.position.set(view.x * S, view.z + hop, view.y * S);
      myCar.root.rotation.order = 'YXZ';
      myCar.root.rotation.y = yawOf(view.a) + me.spinA;
      // tangage (pente, saut) et roulis (dévers) du kart
      const hs = Math.max(4, Math.hypot(me.vx, me.vy) * S);
      const pitchT = Math.max(-0.45, Math.min(0.45, Math.atan2(me.vz, hs) * (me.air ? 0.6 : 1)));
      me.pitch += (pitchT - me.pitch) * Math.min(1, dt * (me.air ? 3 : 10));
      me.roll += (Math.atan(me.air ? 0 : me.bank) - me.roll) * Math.min(1, dt * 8);
      myCar.root.rotation.x = me.pitch;
      myCar.root.rotation.z = me.roll;
      myCar.animate(P.u, me.steer, me.slip, me.accel, dt, { drift: me.driftDir ? driftLevel() + 1 : 0, boost: me.boostT > 0, shield: me.shieldT > 0 });
      // fumée, traces, crissement : selon l'angle de dérive des roues arrière
      const slide = Math.min(1, Math.max(Math.abs(P.slipR) - 0.08, me.driftDir ? Math.abs(P.beta) : 0) * 1.6);
      driftFx.update({ x: view.x * S, y: view.z, z: view.y * S, air: me.air, a: view.a, vx: me.vx * S, vz: me.vy * S, speed: Math.hypot(P.u, P.v), slide: me.spinT > 0 ? 0.6 : slide }, dt);

      // les autres (interpolées)
      const k = Math.min(1, dt * 12);
      for (const [id, o] of others) {
        const ox = o.x, oy = o.y;
        o.x += (o.tx - o.x) * k;
        o.y += (o.ty - o.y) * k;
        o.z += ((o.tz || 0) - o.z) * k;
        let da = o.ta - o.a;
        da = Math.atan2(Math.sin(da), Math.cos(da));
        o.a += da * k;
        otherCar(id);
        if (o.car) {
          o.car.root.position.set(o.x * S, o.z, o.y * S);
          o.car.root.rotation.y = yawOf(o.a);
          const sp = dt > 0 ? (Math.hypot(o.x - ox, o.y - oy) / dt) * S : 0;
          let slide = 0;
          if (sp > 8) { slide = Math.atan2(o.y - oy, o.x - ox) - o.a; slide = Math.abs(Math.atan2(Math.sin(slide), Math.cos(slide))); }
          o.slideS = (o.slideS || 0) + ((slide > 0.3 && slide < 1.4 ? 1 : 0) - (o.slideS || 0)) * Math.min(1, dt * 6);
          o.car.animate(sp, Math.max(-1, Math.min(1, -da * 8)), 0, 0, dt, { drift: o.slideS > 0.5 ? 1 : 0 });
        }
      }

      placeCamera(false, dt);
      // tests seulement (?fpstest) : caméra libre pour les captures vues du ciel
      const ov = TEST && window.__turbo?.camOverride;
      if (ov) { camera.position.set(ov[0], ov[1], ov[2]); camera.lookAt(ov[3], ov[4], ov[5]); }
      circuit.followSun(view.x * S, view.y * S, dt, view.z || 0);
      drawHazards();
      renderer.render(circuit.scene, camera);
      updateDriftGauge();
      if (debugOn) updateDebug(dt);
      hudTimer += dt;
      if (hudTimer > 0.1) { hudTimer = 0; updateHud(); }
    }
    raf = requestAnimationFrame(frame);

    sendTimer = setInterval(() => {
      if (track) api.send({ a: 'pos', x: me.x, y: me.y, ang: me.a, p: progress(), z: Math.round(me.z * 10) / 10 });
    }, 1000 / 15);

    if (TEST) window.__turbo = { me, keys, others, oils, look, camera, get hz() { return hz; }, get critT() { return critT; }, get crateT() { return crateT; }, get scene() { return circuit?.scene; }, get track() { return track; }, get camMode() { return camMode; }, setCam(m) { camMode = m; } };

    return {
      onMessage(d) {
        if (d.type === 'init') {
          const first = !track;
          // (en test seulement : ?track=N force le circuit affiché)
          const forced = TEST ? new URLSearchParams(location.search).get('track') : null;
          trackIndex = forced !== null ? Number(forced) % TRACKS.length : d.track;
          track = buildTrack(TRACKS[trackIndex]);
          laps = d.laps;
          grid = d.grid;
          names = d.names;
          looks = d.looks || {};
          colors = d.colors || {};
          startAt = Date.now() + d.startIn;
          for (const f of d.finished) finishedIds.set(f.id, finishedIds.size + 1);
          if (d.me) {
            // Retour après une déconnexion : on reprend là où on était.
            // On repart du dernier point de contrôle passé (au cas où l'on était en l'air ou sur le raccourci).
            const p = d.me[3];
            const fr = p - Math.floor(p);
            const idx = Math.min(track.N - 1, Math.floor(fr * track.N));
            me.lap = Math.floor(p);
            me.cp = 0;
            for (let k = 0; k < track.cps.length; k++) if (track.cps[k] <= idx) me.cp = k;
            respawn(me, track);
            me.cp1 = me.idx > track.N / 3;
            me.cp2 = me.idx > (2 * track.N) / 3;
            prevX = me.x; prevY = me.y; prevA = me.a; prevZ = me.z;
          } else {
            placeOnGrid();
          }
          if (finishedIds.has(api.me)) { me.finished = true; me.place = finishedIds.get(api.me); }
          if (first) setupWorld();
          for (const [id, x, y, z] of d.oils || []) addOil(id, x, y, null, z || 0);
        } else if (d.type === 'cars') {
          const seen = new Set();
          for (const [id, x, y, a, p, z = 0] of d.c) {
            if (id === api.me) continue;
            seen.add(id);
            let o = others.get(id);
            if (!o) { o = { x, y, a, z }; others.set(id, o); }
            if (Math.hypot(o.x - x, o.y - y) > 400) { o.x = x; o.y = y; o.a = a; o.z = z; }
            o.tx = x; o.ty = y; o.ta = a; o.tz = z; o.p = p;
          }
          for (const [id, o] of others) {
            if (seen.has(id)) continue;
            if (o.car) { circuit.scene.remove(o.car.root); o.car.dispose(); o.tag.material.map.dispose(); o.tag.material.dispose(); }
            others.delete(id);
          }
        } else if (d.type === 'oil') {
          addOil(d.id, d.x, d.y, d.by, d.z || 0);
        } else if (d.type === 'oilGone') {
          removeOil(d.id);
        } else if (d.type === 'bomb') {
          if (d.to === api.me && !me.finished) {
            if (me.shieldT > 0) { me.shieldT = 0; showBig('Bouclier !', 900); }
            else {
              // la bombe remplace l'objet qu'on avait ; pas de renvoi immédiat
              me.item = 'bombe'; me.uses = 1; me.rollT = 0; me.bombT = Math.max(2.5, d.t || 4); me.bombGrace = 1;
              showBig(`${d.name} t'a refilé la bombe !`, 1500);
              vib([60, 40, 60]);
            }
          } else if (d.from !== api.me) api.toast(`${d.name} a refilé la bombe à ${d.toName} !`);
        } else if (d.type === 'zap') {
          if (d.from === api.me) api.toast('Éclair lancé sur les karts devant toi !');
          else {
            const o = others.get(d.from);
            if (!me.finished && o && progress() > (o.p || 0)) {
              if (spinOut(0.8)) { me.slowT = 2.5; showBig('Éclair !', 1200); }
            }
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
        window.removeEventListener('keydown', askFullscreen, true);
        window.removeEventListener('pointerdown', askFullscreen, true);
        document.documentElement.classList.remove('turbo-on');
        if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
        clearInterval(sendTimer);
        clearTimeout(bigTimer);
        ro.disconnect();
        window.removeEventListener('keydown', kd);
        window.removeEventListener('keyup', ku);
        window.removeEventListener('blur', blur);
        canvas.removeEventListener('mousedown', onLookDown);
        window.removeEventListener('mouseup', onLookUp);
        document.removeEventListener('mousemove', onLookMove);
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        document.removeEventListener('visibilitychange', onVis);
        for (const o of others.values()) o.car?.dispose();
        myCar?.dispose();
        driftFx?.dispose();
        hzMesh?.dispose();
        circuit?.dispose();
        renderer.dispose();
        if (TEST) delete window.__turbo;
      },
    };
  },
};

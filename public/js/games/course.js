// Turbo : course de karts en 3D, vue de derrière (1 à 8 joueurs), 3 tours.
// Commandes : flèches ou ZQSD (Z/W = accélérer, S = freiner / reculer, Q/A et D = tourner),
// Espace + direction = dérapage de ce côté (sans saut), puis gauche/droite resserrent ou élargissent
// la courbe (jauge à 3 paliers, mini-turbo en relâchant) ; souris = regarder autour (sans changer la trajectoire) ; Maj = boost (3 charges qui se rechargent), E = objet (S + E : vers l'arrière), C = caméra, P / Échap = pause et réglages, F3 = infos de conduite.
// Bonus de pilotage : départ turbo (accélérer juste avant « Partez ! »), aspiration (rester derrière un kart),
// figure sur les tremplins (Espace juste après le décollage = petit turbo à l'atterrissage).
// Sur téléphone : boutons à l'écran. Physique des pneus : course/drift.js (pas fixe de 1/60 s, affichage interpolé).
// Avant la course : vote du circuit (et nombre d'adversaires ordinateur, choisi par l'hôte).
// Chaque navigateur calcule la physique de sa voiture (en 2D, « unités ») et envoie position + vitesse + état ;
// le serveur (server/games/course.js) vérifie les positions, compte les tours, fait rouler l'ordinateur et
// renvoie l'état de tous les karts ; ici, les autres karts sont affichés avec un léger retard (interpolation).
import * as THREE from '../../vendor/three.min.js';
import { S, buildCircuit, buildCar, nameTag, buildHazards } from './course/build.js';
import { placeHazards, critterAt, CRATE_R, CRITTER_R } from './course/hazards.js';
import { TUNING, createCar, PRESETS, applyPreset, TUNING_SLIDERS } from './course/drift.js';
import { kartPre, kartProbe, kartMax, kartDrive, kartPush, kartBoost, kartVisual, createInputLoop, startSpin, spinStep, remoteSpin } from './course/kart.js';
import { createDriftFx } from './course/fx.js';
import { TRACKS, buildTrack } from './course/tracks.js';
import { CAR_R, initRide, placeAt, respawn, onPad } from './course/ride.js';
import { JACKET_COLORS } from './fps/skins.js';
import { pickItem } from './course/items.js';
import { topBonus, rechargeMul } from './course/catchup.js';
import { BOOST, driftFeed } from './course/boost.js';
import { gridSlot, lapStep, BOT_LEVELS, createBot, botStep } from './course/bot.js';
import { ROCKET, SHELLS, homing, rocketAt, rocketHits } from './course/rocket.js';
import { createMusic } from './course/music.js';
import { nearest, heightAt } from './course/tracks.js';
import { createClock, pushSample, sampleOther, displayTime } from './course/net.js';
import { createDiag } from './course/diag.js';
import { createScreenFx } from './course/screenfx.js';
import { createTips, createKeyNames, TIPS } from './course/tips.js';
import { ACTIONS, DEFAULTS, loadBinds, saveBinds, keymap, assign } from './course/keys.js';
import { createRecorder, ghostAt, loadGhost, keepIfBetter } from './course/ghost.js';

// Circuits : course/tracks.js (doit correspondre à TRACK_COUNT dans server/games/course.js) ;
// chaque circuit a son ambiance (voir THEMES dans course/build.js).
const COLORS = ['#e5484d', '#3b82f6', '#f2b705', '#a855f7', '#f97316', '#14b8a6', '#ec4899', '#f4f4f5'];

// Physique (unités par seconde ; 15 unités = 1 m). Réglée pour être facile à prendre en main.
const MAX_SPEED = 430; // ≈ 103 km/h : assez vite pour s'amuser, assez lent pour bien tourner
const GRASS_SPEED = 280; // l'herbe ralentit, sans bloquer
const STEP_DT = 1 / 60; // pas fixe de la physique (l'affichage est interpolé entre deux pas)
// Boost : 3 charges, une charge revient toutes les BOOST.recharge secondes (voir course/boost.js).
const BOOST_MAX = BOOST.max;
const BOOST_SPEED = 1.25; // vitesse max × 1,25 pendant un boost
// Dérapage : plus on le tient, plus le mini-turbo à la sortie est long (2 niveaux).
const PAD_TURBO = 0.9; // plaques d'accélération sur la piste
// Aspiration : rester 1,4 s juste derrière un autre kart (cône de 12°, 3 à 21 m) donne un petit turbo.
const SLIP_TIME = 1.4;
const SLIP_ANGLE = (12 * Math.PI) / 180;
// Figure : Espace moins de 0,45 s après le décollage ; turbo de 0,9 s à l'atterrissage si l'on a volé 0,35 s.
const TRICK_WINDOW = 0.45;
const TRICK_AIR = 0.35;
const TRICK_TIME = 0.5; // durée du tonneau
const RESET_HOLD = 0.6; // s : temps à garder R enfoncée pour revenir au point de contrôle
const HOP_TIME = 0.18; // petit sautillement visuel à l'entrée du dérapage (la physique ne saute pas)
// Réseau : les autres karts sont affichés 100 ms dans le passé (entre deux états reçus), au plus 300 ms d'avance prédite.

// Cubes surprise : on passe dedans pour tirer un objet au hasard (meilleurs objets pour les derniers).
// Les objets « bad » sont des malus : ils s'appliquent tout seuls dès que la roulette s'arrête
// (sauf la bombe, qu'on garde en main et qu'il faut refiler à un autre kart en le touchant).
const ITEMS = {
  turbo: { name: 'Turbo', uses: 1, color: '#6fd4ff' },
  triple: { name: 'Triple turbo', uses: 3, color: '#6fd4ff' },
  mega: { name: 'Méga turbo', uses: 1, color: '#c8ff3d' },
  huile: { name: "Flaque d'huile", uses: 1, color: '#9b7bff' },
  banane: { name: 'Banane', uses: 1, color: '#ffd23f' }, // posée derrière ; juste avant l'impact, elle arrête une carapace
  eclair: { name: 'Éclair', uses: 1, color: '#ffd23f' },
  carapace: { name: 'Carapace', uses: 1, color: '#ff8a1f' }, // part tout droit là où l'on regarde
  chercheuse: { name: 'Carapace chercheuse', uses: 1, color: '#b26bff' }, // file sur le kart juste devant
  royale: { name: 'Carapace royale', uses: 1, color: '#ffc928' }, // file sur le premier
  bouclier: { name: 'Bouclier', uses: 1, color: '#4ade80' },
  encre: { name: "Pot d'encre", uses: 0, color: '#ff5f5f', bad: true },
  bombe: { name: 'Bombe', uses: 1, color: '#ff3b3b', bad: true },
};
const INK_TIME = 4.5;
const BOMB_TIME = 6; // la bombe explose au bout de 6 s si on ne l'a pas refilée
const BOMB_R = 40; // distance pour la refiler (on touche l'autre kart)
// Icônes des objets (dessins vectoriels, 48 × 48)
// carapace : dôme à plaques, bord clair (couleur, couleur foncée, ornement)
function shellIcon(c, d, extra = '') {
  return `<path d="M5 33a19 18 0 0 1 38 0z" fill="${c}"/><path d="M18 19l6-3 6 3v7l-6 3-6-3z" fill="${d}"/><path d="M9 29l7-3M39 29l-7-3M24 29v4" stroke="${d}" stroke-width="3"/><rect x="3" y="32" width="42" height="7" rx="3.5" fill="#fff4d6"/>${extra}`;
}
const ICON = {
  turbo: '<path d="M24 4c3 8 12 12 12 24a12 12 0 0 1-24 0c0-6 3-9 5-12 1 4 3 6 5 6-2-6 0-13 2-18z" fill="#ff8a1f"/><path d="M24 22c2 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3-1-2-1-5 0-7z" fill="#ffe27a"/>',
  triple: ['translate(-1 14) scale(.55)', 'translate(21 14) scale(.55)', 'translate(10 -1) scale(.55)'].map((t) => `<g transform="${t}"><path d="M24 4c3 8 12 12 12 24a12 12 0 0 1-24 0c0-6 3-9 5-12 1 4 3 6 5 6-2-6 0-13 2-18z" fill="#ff8a1f"/><path d="M24 22c2 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3-1-2-1-5 0-7z" fill="#ffe27a"/></g>`).join(''),
  mega: '<path d="M24 2l5 12 13 1-10 8 4 13-12-7-12 7 4-13-10-8 13-1z" fill="#c8ff3d"/><path d="M24 30c2 4 6 6 6 10a6 6 0 0 1-12 0c0-3 2-5 3-7 1 2 2 3 3 3-1-2-1-4 0-6z" fill="#ff8a1f"/>',
  huile: '<path d="M24 5C20 14 11 21 11 30a13 13 0 0 0 26 0c0-9-9-16-13-25z" fill="#5b3bb8"/><ellipse cx="19" cy="29" rx="4" ry="6" fill="#a98bff" opacity=".7"/>',
  banane: '<path d="M10 9c-3 14 3 30 21 33 6 1 10-1 11-3-14 0-24-12-25-29z" fill="#ffd23f" stroke="#a87b00" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 5l4 5" stroke="#5a3b12" stroke-width="4" stroke-linecap="round"/>',
  eclair: '<path d="M28 3L10 27h11l-4 18 20-26H26z" fill="#ffd23f" stroke="#a87b00" stroke-width="1.5" stroke-linejoin="round"/>',
  carapace: shellIcon('#ff8a1f', '#b4530a'),
  chercheuse: shellIcon('#b26bff', '#5f2bb0', '<circle cx="39" cy="10" r="6" fill="none" stroke="#fff" stroke-width="2.5"/><path d="M39 1v5M39 14v5M30 10h5M43 10h5" stroke="#fff" stroke-width="2.5"/>'),
  royale: shellIcon('#ffc928', '#a87b00', '<path d="M15 13l3-9 6 5 6-5 3 9z" fill="#fff4d6" stroke="#a87b00" stroke-width="1.5" stroke-linejoin="round"/>'),
  bouclier: '<path d="M24 4l16 6v11c0 11-7 19-16 23C15 40 8 32 8 21V10z" fill="#2bb673"/><path d="M24 9l11 4v8c0 8-5 14-11 17z" fill="#7ff0b0"/>',
  encre: '<path d="M24 6c4 6 3 9 8 9s4 6 9 7-2 6 0 10-6 3-7 8-6 1-10 2-6-3-10-3-5-5-7-9 3-5 1-10 5-4 6-8 6-2 10-6z" fill="#18181f"/><circle cx="18" cy="21" r="3" fill="#4a4a58"/><circle cx="41" cy="9" r="3" fill="#18181f"/><circle cx="7" cy="42" r="2.5" fill="#18181f"/>',
  bombe: '<circle cx="22" cy="28" r="15" fill="#22222b"/><circle cx="17" cy="23" r="4" fill="#5a5a6a"/><rect x="26" y="9" width="8" height="7" rx="2" transform="rotate(35 30 12)" fill="#55556a"/><path d="M33 9q4-6 9-3" fill="none" stroke="#c9a46a" stroke-width="2.5"/><path d="M42 2l1.5 3.5L47 6l-3.5 1.5L42 11l-1.5-3.5L37 6l3.5-1.5z" fill="#ffd23f"/>',
};
const iconSvg = (k) => `<svg viewBox="0 0 48 48" width="48" height="48">${ICON[k]}</svg>`;
const CUBE_R = 30; // rayon de ramassage
const CUBE_RESPAWN = 3.5; // comme CUBE_BACK_MS du serveur : le cube se recharge pour tout le monde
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
    // ?diag : pilote automatique + mesures + bulletin (course/diag.js)
    const DIAG = new URLSearchParams(location.search).has('diag');
    let diag = null;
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
    const bestTxt = el('div', 'best', '');
    infoBox.append(lapTxt, timeTxt, bestTxt);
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
    // jauge de dérapage : 3 paliers (vert, jaune, rouge) = 3 tailles de mini-turbo
    const driftTag = el('div', 't-drift');
    const driftCells = [0, 1, 2].map((i) => { const c = el('i', 'c' + (i + 1)); c.append(el('b')); return c; });
    const driftLabel = el('span', null, '');
    driftTag.append(driftLabel, ...driftCells);
    speedo.append(gauge, driftTag);
    // infos de conduite (F3)
    const debugBox = el('pre', 't-debug');
    debugBox.hidden = true;
    // panneau de réglage du pilotage (F4)
    const tuneBox = el('div', 't-tune');
    tuneBox.hidden = true;
    const big = el('div', 't-big');
    // Objet en main (haut, au centre)
    const itemBox = el('div', 't-item');
    const itemName = el('b', null, '');
    const reel = el('div', 'reel');
    const strip = el('div', 'strip');
    reel.append(strip);
    itemBox.append(reel, itemName, el('small', null, 'E'));
    let shownItem = null;
    // Roulette : une bande d'icônes défile vite, ralentit en douceur, dépasse un peu et revient sur l'objet tiré.
    // Animation Web (transform seul) : le navigateur la joue à part, elle reste fluide même si la 3D rame.
    let reelAnim = null;
    function spinReel(result) {
      const keysI = Object.keys(ITEMS);
      const seq = [];
      for (let i = 0; i < 26; i++) seq.push(keysI[(i * 5 + Math.floor(Math.random() * 3)) % keysI.length]); // jamais deux pareilles de suite
      seq.push(result);
      strip.innerHTML = seq.map((k) => `<i>${iconSvg(k)}</i>`).join('');
      const end = (seq.length - 1) * 56;
      reelAnim?.cancel();
      // ralentit régulièrement (les 2-3 dernières icônes passent lentement, vers 1,2 s), petit rebond, posé à 1,5 s
      reelAnim = strip.animate([
        { transform: 'translateY(0)', easing: 'cubic-bezier(0.5, 1, 0.89, 1)' },
        { transform: `translateY(-${end + 10}px)`, offset: 0.9, easing: 'ease-in-out' },
        { transform: `translateY(-${end}px)` },
      ], { duration: 1500, fill: 'forwards' });
      shownItem = result;
    }
    // Panneau des commandes (bien visible au départ, réduit ensuite ; H pour l'afficher / le cacher)
    // les lettres affichées sont celles du clavier du joueur (AZERTY, QWERTY… : tips.js, audit #14)
    // touches au choix (menu pause → Touches) : kn('KeyE') affiche la touche choisie pour l'objet
    let binds = loadBinds(), KEYMAP = keymap(binds);
    const DEF_ACTION = Object.fromEntries(Object.entries(DEFAULTS).map(([a, c]) => [c, a]));
    const keyNames = createKeyNames(), kn = (c) => keyNames.name(DEF_ACTION[c] ? binds[DEF_ACTION[c]] : c);
    const help = el('div', 't-keys');
    function renderHelp() {
      const KEYS_HELP = [[`${kn('KeyW')} ↑`, 'Accélérer'], [`${kn('KeyS')} ↓`, 'Freiner'], [`${kn('KeyA')} ${kn('KeyD')}`, 'Tourner'], [`${kn('Space')} + ${kn('KeyA')}/${kn('KeyD')}`, 'Dérapage'], [`${kn('Space')} en l'air`, 'Figure'], [kn('ShiftLeft'), 'Boost'], [kn('KeyE'), 'Objet'], [`${kn('KeyS')} + ${kn('KeyE')}`, 'Objet derrière'], [`${kn('KeyR')} (garder)`, 'Point de contrôle'], [kn('KeyC'), 'Caméra'], [kn('KeyP'), 'Pause'], ['Souris', 'Regarder'], [kn('KeyH'), 'Cacher l\'aide']];
      help.replaceChildren(el('div', 'ttl', 'Commandes'));
      for (const [k, t] of KEYS_HELP) { const r = el('div', 'row'); r.append(el('kbd', null, k), el('span', null, t)); help.append(r); }
    }
    renderHelp();
    keyNames.load().then((ok) => { if (ok) { renderHelp(); setResetLabel(); } });
    // bulles d'aide au bon moment (une fois chacune), pas sur écran tactile (les boutons sont visibles)
    const coarse = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } })();
    let tips = null;
    try { tips = coarse ? null : createTips(localStorage); } catch { tips = coarse ? null : createTips(null); }
    const tipBox = el('div', 't-tip');
    let helpOn = true, helpAuto = true; // l'aide se cache seule 8 s après le départ (H la fait revenir)
    const flash = el('div', 't-flash');
    // malus : taches d'encre sur l'écran
    const ink = el('div', 't-ink');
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
    // aspiration (traînées sur les côtés), message de tour, spectateur, bouton pause
    const slipBox = el('div', 't-slip');
    // anneau qui se remplit pendant qu'on garde R (retour au point de contrôle)
    const resetRing = el('div', 't-reset');
    const setResetLabel = () => { resetRing.innerHTML = `<i></i><span>Garde ${coarse ? '↺' : kn('KeyR')} : retour au point de contrôle</span>`; };
    setResetLabel();
    let resetShown = -1;
    const lapMsg = el('div', 't-lapmsg');
    const specBox = el('div', 't-spec');
    const pauseBtn = el('button', 't-pausebtn');
    pauseBtn.innerHTML = '<svg viewBox="0 0 20 20" width="16" height="16"><rect x="4" y="3" width="4.5" height="14" rx="1.5" fill="currentColor"/><rect x="11.5" y="3" width="4.5" height="14" rx="1.5" fill="currentColor"/></svg>';
    pauseBtn.title = 'Pause et réglages (P)';
    tl.append(pauseBtn);
    // écrans par-dessus le jeu : vote du circuit, menu pause
    const voteBox = el('div', 't-vote');
    voteBox.hidden = true;
    const pauseBox = el('div', 't-pause');
    pauseBox.hidden = true;
    hud.append(tl, tr, speedo, ink, slipBox, resetRing, big, lapMsg, specBox, help, tipBox, itemBox, flash, touch, debugBox, tuneBox, voteBox, pauseBox);
    root.append(canvas, hud);
    // effets plein écran (éclair, bombe, confettis, turbo…), sous le reste de l'interface
    const scrFx = createScreenFx(hud, canvas);
    let bombTick = -1;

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
    // Réglages (menu pause), gardés dans le navigateur
    const settings = { sens: 1, music: 0.5, sfx: 0.8, cam: 0 };
    try { Object.assign(settings, JSON.parse(localStorage.getItem('turbo-settings') || '{}')); } catch { /* réglages illisibles */ }
    const saveSettings = () => { try { localStorage.setItem('turbo-settings', JSON.stringify(settings)); } catch { /* stockage plein ou interdit */ } };
    // « Réduire les effets » : par défaut, suit le réglage du système (prefers-reduced-motion) tant que le joueur n'a rien choisi
    const prefersCalm = () => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };
    const isCalm = () => (typeof settings.calm === 'boolean' ? settings.calm : prefersCalm());
    // champ de vision de base (degrés), réglable dans la pause
    const FOV_BASE = 66;
    const fovBase = () => (Number.isFinite(settings.fov) ? Math.max(55, Math.min(85, settings.fov)) : FOV_BASE);
    scrFx.setCalm(isCalm());
    // Records par circuit : { nom: { lap, race } } (millisecondes)
    let records = {};
    try { records = JSON.parse(localStorage.getItem('turbo-records') || '{}') || {}; } catch { records = {}; }
    const saveRecords = () => { try { localStorage.setItem('turbo-records', JSON.stringify(records)); } catch { /* stockage plein ou interdit */ } };
    let camMode = [0, 1, 2].includes(settings.cam) ? settings.cam : 0; // 0 = derrière, 1 = plus loin, 2 = capot
    // Réglage du pilotage (F4) : préréglage + retouches, gardés dans le navigateur (ma voiture seulement)
    applyPreset(PRESETS[settings.preset] ? settings.preset : 'Dynamique');
    for (const [k, v] of Object.entries(settings.tune || {})) if (typeof TUNING[k] === 'number' && Number.isFinite(v)) TUNING[k] = v;

    const keys = { up: false, down: false, left: false, right: false, drift: false, boost: false, item: false, reset: false };
    let track = null, laps = 3, grid = [], names = {}, looks = {}, colors = {};
    // couleur d'un joueur : celle de son personnage (écran Personnage), comme dans l'Arène
    const colorOf = (id) => (colors[id] != null && JACKET_COLORS[colors[id]] != null
      ? '#' + JACKET_COLORS[colors[id]].toString(16).padStart(6, '0')
      : COLORS[Math.max(0, grid.indexOf(id)) % 8]);
    let startAt = 0;
    const me = { x: 0, y: 0, a: 0, vx: 0, vy: 0, idx: 0, lap: -1, cp1: false, cp2: false, finished: false, place: 0, finishTime: 0, wrongWay: 0, steer: 0, slip: 0, accel: 0,
      gauge: 1, boostT: 0, driftDir: 0, onPad: false, rankPos: 1, boostWas: false,
      item: null, uses: 0, rollT: 0, itemWas: false, spinT: 0, slowT: 0, shieldT: 0, megaT: 0, spinA: 0, phys: createCar(0), respawnT: 0, resetWas: false, resetHold: 0,
      recent: [], inkT: 0, bombT: 0, bombGrace: 0, badK: null, badT: 0,
      lapStart: 0, best: 0, started: false, startHold: 0, stallT: 0, slipT: 0, trick: false, trickT: 0, trickWin: 0, airTime: 0, driftWas: false, raceRecord: false };
    initRide(me); // altitude, saut, raccourci, point de contrôle (course/ride.js)
    let prevX = 0, prevY = 0, prevA = 0, prevZ = 0; // état au pas précédent (affichage interpolé)
    const view = { x: 0, y: 0, a: 0, z: 0 }; // position affichée (interpolée)
    let driftFx = null, shake = 0, camSide = 0, camYaw = 0, camDw = 0, camFov = 0, camAng = null, camDist = null, debugOn = false;
    const cubeT = []; // temps avant le retour de chaque cube
    const oils = new Map(); // id -> { x, y, mesh, t }
    let myCar = null;
    const others = new Map(); // id -> { x, y, a, z, buf (états reçus), f (état : dérapage, turbo…), p, car, tag }
    const finishedIds = new Map(); // id -> place
    let bots = new Set(); // karts pilotés par l'ordinateur
    // contre-la-montre (lot 3.6) : pas d'objets ; le meilleur tour est rejoué par un kart translucide
    let chrono = false, ghost = null, ghostCar = null;
    const ghostRec = createRecorder();
    // Horloge du serveur : écart estimé (ms) entre son temps et performance.now()
    const clock = createClock(); // course/net.js
    const srvNow = () => clock.now(performance.now());
    const rockets = new Map(); // id -> { i, lat, dir, by, at, mesh }
    const confetti = []; // explosions de confettis en cours
    let paused = false, pauseAt = 0, pauseSrv = 0, menuOpen = false;
    let music = null;
    let spec = null; // spectateur après l'arrivée : kart suivi (null : mon pilote qui fête, vu de face)
    let quality = 1, perfT = 0, perfN = 0, perfGood = 0; // qualité adaptative (résolution)
    let voteState = null, voteTimer = 0, testVoted = false, levelSent = false;
    let raf = 0, last = 0, sendTimer = 0, bigTimer = 0, bigText = '', bigC = '', bigFx = '', bigKey = '';
    let over = false, camCheer = 0; // partie finie (écran de fin par-dessus) ; poids de la caméra de face
    // Touches horodatées, pas de physique sur une grille fixe de 1/60 s : même suite d'appuis = même trajectoire,
    // à 30, 60 ou 144 images/s (voir course/kart.js)
    const input = createInputLoop(STEP_DT);
    let fixOff = null, fixT = 0; // correction du serveur : écart affiché qui s'estompe en 0,12 s
    const FIX_FADE = 0.12;
    let trackIndex = 0, hudTimer = 0;

    // ---------- commandes ----------
    const onKey = (down) => (e) => {
      if (over) { if (down && !e.repeat && (KEYMAP[e.code] === 'left' || KEYMAP[e.code] === 'right')) cycleSpec(KEYMAP[e.code] === 'left' ? -1 : 1); return; } // écran de fin par-dessus
      if (down && !e.repeat && track && (KEYMAP[e.code] === 'pause' || (e.code === 'Escape' && document.pointerLockElement !== canvas))) { togglePause(); e.preventDefault(); return; }
      if (menuOpen || !track) return;
      if (down && !e.repeat && me.finished && (KEYMAP[e.code] === 'left' || KEYMAP[e.code] === 'right')) { cycleSpec(KEYMAP[e.code] === 'left' ? -1 : 1); return; }
      if (down && KEYMAP[e.code] === 'cam' && !e.repeat) { camMode = (camMode + 1) % 3; camDist = null; settings.cam = camMode; saveSettings(); return; }
      if (down && KEYMAP[e.code] === 'help' && !e.repeat) { helpOn = !helpOn; helpAuto = false; return; }
      if (down && e.code === 'F3' && !e.repeat) { debugOn = !debugOn; debugBox.hidden = !debugOn; e.preventDefault(); return; }
      if (down && e.code === 'F4' && !e.repeat) { toggleTune(); e.preventDefault(); return; }
      if (down) driftFx?.sound.start(); // le son ne peut démarrer qu'après un geste du joueur
      const k = KEYMAP[e.code];
      if (!k || k === 'cam' || k === 'help' || k === 'pause') return;
      if (!e.repeat) input.key(k, down, e.timeStamp); // pris en compte au pas de physique de SON heure
      e.preventDefault();
    };
    const kd = onKey(true), ku = onKey(false);
    const blur = () => { for (const k in keys) { keys[k] = false; input.set(k, false); } };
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
      const sens = LOOK_SENS * settings.sens;
      look.yaw = Math.atan2(Math.sin(look.yaw + mx * sens), Math.cos(look.yaw + mx * sens)); // tour complet sans butée ; souris à gauche = on regarde à gauche
      look.pitch = Math.max(-0.35, Math.min(0.9, look.pitch + my * sens));
      look.idle = 0;
    };
    const onLookDown = (e) => {
      if (e.button !== 0 || menuOpen) return;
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
      const set = (v) => (e) => { e.preventDefault(); keys[key] = v; input.set(key, v); b.classList.toggle('on', v); if (v) driftFx?.sound.start(); };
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
      // qualité adaptative : la résolution baisse un peu si l'ordinateur n'arrive pas à suivre
      const pr = Math.min(window.devicePixelRatio || 1, 1.5) * quality;
      renderer.setPixelRatio(pr);
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      driftFx?.smoke.setScale(h * pr); driftFx?.sparks.setScale(h * pr);
      scrFx.resize();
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
      // même placement que l'ordinateur (course/bot.js)
      const g = gridSlot(track, Math.max(0, grid.indexOf(api.me)));
      placeAt(me, track, g.i, g.lat);
      me.cp = 0;
      prevX = me.x; prevY = me.y; prevA = me.a; prevZ = me.z;
      driftFx?.marks.clear();
      me.gauge = 1; me.boostT = 0; me.driftDir = 0;
      me.item = null; me.uses = 0; me.rollT = 0; me.spinT = 0; me.slowT = 0; me.shieldT = 0; me.megaT = 0;
      me.inkT = 0; me.bombT = 0; me.badK = null; me.badT = 0;
      me.lap = -1;
      me.cp1 = me.cp2 = false;
      me.started = false; me.startHold = 0; me.stallT = 0; me.slipT = 0; me.trick = false; me.trickT = 0;
      me.lapStart = 0; me.best = 0;
    }

    const vib = (ms) => { try { navigator.vibrate?.(ms); } catch { /* non pris en charge */ } };
    // Gros texte au centre : couleur (c) et effet (fx : 'hit' = secousse quand on se fait avoir)
    function showBig(text, ms = 0, c = '', fx = '') {
      bigText = text; bigC = c; bigFx = fx;
      clearTimeout(bigTimer);
      if (ms) bigTimer = setTimeout(() => { bigText = ''; }, ms);
    }

    // Retour au dernier point de contrôle (chute dans le vide, ou touche R si l'on est coincé)
    function backToCheckpoint(why) {
      if (why !== 'Retour au point de contrôle') diag?.on('fall');
      respawn(me, track);
      // Reprise avant d'avoir franchi la ligne : le point de contrôle 0 est au-delà, le tour 1 commence donc ici.
      if (me.lap === -1) { me.lap = 0; me.cp1 = me.cp2 = false; }
      prevX = me.x; prevY = me.y; prevA = me.a; prevZ = me.z; camAng = null;
      me.boostT = 0; me.driftDir = 0; me.spinT = 0; me.wrongWay = 0;
      me.lastU = 0;
      me.respawnT = 0.8; // court moment sans pouvoir être poussé ni ramasser d'objet
      showBig(why, 1100);
      driftFx?.marks.clear();
    }

    // ---------- après l'arrivée : le kart roule tout seul (même pilote que l'ordinateur, course/bot.js) ----------
    function startAuto() {
      if (me.auto) return;
      Object.assign(me, {
        auto: true, keys: { up: false, down: false, steer: 0 }, skill: 0.85, topMul: 0.85, rnd: Math.random, seed: Math.random() * 10,
        lane: 0, laneGoal: 0, laneT: 1, boostOK: false, straight: false, stuck: 0, wrongT: 0, useSc: false, scRoute: false,
        driftOn: true, brakeAng: 0.75, critCd: [], crateCd: [], wobT: 0, item: null, uses: 0, drift: false,
      });
      spec = null; camAng = null;
    }
    function autoStep(dt) {
      botStep(me, track, dt, { racing: true, time: (Date.now() - startAt) / 1000, others: [...others.values()] });
      const P = me.phys;
      me.steer = me.air ? me.keys.steer * 0.5 : P.sF;
      me.driftDir = me.drift ? me.driftDir : 0;
      me.slip = me.air ? 0 : P.v * 0.6;
      me.accel = 0;
    }

    // ---------- physique de ma voiture ----------
    function step(dt) {
      const now = Date.now();
      const racing = now >= startAt && !me.finished;
      const P = me.phys;
      // Départ turbo : on retient quand Z a été enfoncé pendant le compte à rebours.
      // 0,15 à 1 s avant « Partez ! » = turbo ; 1 à 1,6 s = petit turbo ; plus tôt = moteur calé.
      if (!racing && !me.finished && now < startAt) {
        if (keys.up && !me.startHold) me.startHold = now;
        else if (!keys.up) me.startHold = 0;
      }
      if (racing && !me.started) {
        me.started = true;
        me.lapStart = startAt;
        ghostRec.reset();
        const lead = me.startHold ? (startAt - me.startHold) / 1000 : -1;
        diag?.on('start', { kind: lead >= 0.15 && lead <= 1 ? 'turbo' : lead > 1 && lead <= 1.6 ? 'bon' : lead > 1.6 ? 'calé' : lead < 0 ? 'aucun' : 'trop tard', lead });
        if (lead >= 0.15 && lead <= 1) { me.boostT = 1.2; showBig('Départ turbo !', 1000, '#6fd4ff'); driftFx?.sound.whoosh(3); vib(40); }
        else if (lead > 1 && lead <= 1.6) { me.boostT = 0.5; showBig('Bon départ', 900, '#4ade80'); driftFx?.sound.whoosh(1); }
        else if (lead > 1.6) { me.stallT = 0.7; showBig('Calé !', 900, '#ff6170', 'hit'); }
      }
      me.stallT = Math.max(0, me.stallT - dt);
      const driftPress = keys.drift && !me.driftWas;
      me.driftWas = keys.drift;
      me.trickT = Math.max(0, me.trickT - dt);
      me.respawnT = Math.max(0, (me.respawnT || 0) - dt);
      // R (ou ↺) : à garder enfoncée RESET_HOLD s (un appui par erreur à côté de E ne fait plus rien) ;
      // relâcher avant annule. Un seul retour par appui.
      if (racing && keys.reset && !me.resetWas && me.respawnT <= 0) {
        me.resetHold += dt;
        if (me.resetHold >= RESET_HOLD) { me.resetWas = true; me.resetHold = 0; diag?.on('reset'); backToCheckpoint('Retour au point de contrôle'); return; }
      } else me.resetHold = 0;
      if (!keys.reset) me.resetWas = false;
      // la vitesse a pu changer hors de la physique (mur, autre kart, reprise) : on repart de vx, vy
      kartPre(me, { reverse: racing && keys.down });
      // Où suis-je ? (piste ou raccourci, sol, dévers)
      const loc = kartProbe(me, track);

      const up = racing && keys.up && me.stallT <= 0, down = racing && keys.down;

      // Boost : une charge revient toutes les 8 s (plus vite si on est derrière), et les mini-turbos en rendent.
      const catchUp = rechargeMul(me.rankPos);
      if (racing) me.gauge = Math.min(BOOST_MAX, me.gauge + (dt / BOOST.recharge) * catchUp);
      if (racing && keys.boost && !me.boostWas && me.gauge >= 1) { me.gauge -= 1; me.boostT = Math.max(me.boostT, BOOST.time); diag?.on('boost'); tips?.learned('boost'); }
      me.boostWas = keys.boost;
      // Plaques d'accélération (sur la piste principale, au sol)
      const wasPad = me.onPad;
      me.onPad = false;
      me.onPad = onPad(me, track);
      if (me.onPad && racing) me.boostT = Math.max(me.boostT, PAD_TURBO);
      if (me.onPad && !wasPad && racing) { diag?.on('pad'); driftFx?.sound.whoosh(1); shake = Math.max(shake, 0.2); }
      itemStep(dt, racing);
      const boosting = me.boostT > 0;
      me.boostT = Math.max(0, me.boostT - dt);
      me.megaT = Math.max(0, me.megaT - dt);
      me.slowT = Math.max(0, me.slowT - dt);
      me.shieldT = Math.max(0, me.shieldT - dt);
      me.inkT = Math.max(0, me.inkT - dt);

      // Petit coup de pouce pour ceux qui sont derrière (+3 % de vitesse max par place, 12 % au plus).
      // turbo progressif : la poussée monte en 0,09 s et retombe en douceur (pas d'à-coup ni de coup de frein)
      const bk = kartBoost(me.boostS || (me.boostS = {}), boosting, dt);
      const top = MAX_SPEED * (1 + topBonus(me.rankPos)) * (1 + ((me.megaT > 0 ? 1.35 : BOOST_SPEED) - 1) * bk) * (me.slowT > 0 ? 0.65 : 1);
      const max = kartMax(me, top, boosting);

      // tête-à-queue (flaque d'huile, éclair) : on ne contrôle plus le kart un instant
      // (rotation affichée : un nombre entier de tours, voir spinStep dans course/kart.js)
      const spinning = me.spinT > 0;
      if (spinStep(me, dt)) {
        me.boostT = 0;
        P.state = 'grip'; P.gauge = 0; P.tier = 0; P.dir = 0; P.r *= Math.exp(-6 * dt);
      }
      const steer = racing && !spinning ? (keys.right ? 1 : 0) - (keys.left ? 1 : 0) : 0;

      const u0 = P.u;
      const wasAir = me.air;
      const prev = me.idx;
      const out = kartDrive(me, track, {
        throttle: (up || boosting) && !spinning ? 1 : 0,
        brake: down && !boosting && !spinning ? 1 : 0,
        steer,
        drift: racing && keys.drift && !spinning,
        racing,
      }, dt, { max, boosting, boost: bk, spinning, finished: me.finished, loc });
      // volant affiché (roues, pilote) = volant filtré de la physique (même lissage)
      me.steer = me.air ? steer * 0.5 : P.sF;
      for (const ev of out.drift) driftEvent(ev, racing);
      if (out.boostOut && racing) {
        diag?.on('mini', out.boostOut);
        me.boostT = Math.max(me.boostT, out.boostOut);
        me.gauge = Math.min(BOOST_MAX, me.gauge + driftFeed(TUNING.tierBoost, out.boostOut));
      }
      me.accel = (P.u - u0) / dt;
      // à-coup (jerk, m/s³) : variation de l'accélération (avant + côté), pic qui retombe en 0,5 s (F3 / F4)
      const ay = P.u * P.r;
      if (me.jAx != null) {
        const j = Math.hypot(me.accel - me.jAx, ay - me.jAy) / dt;
        me.jerk = Math.max(j, (me.jerk || 0) * Math.exp(-dt / 0.5));
      }
      me.jAx = me.accel; me.jAy = ay;
      const evs = out.ride;
      // Figure : Espace juste après le décollage d'un tremplin
      if (!wasAir && me.air) { me.trickWin = TRICK_WINDOW; me.airTime = 0; me.trick = false; }
      if (me.air) {
        me.airTime += dt;
        me.trickWin -= dt;
        if (racing && driftPress && me.trickWin > 0 && !me.trick && me.spinT <= 0) { me.trick = true; me.trickT = TRICK_TIME; driftFx?.sound.chime(2); }
      }
      for (const [k, v] of evs) {
        if (k === 'wall') {
          if (v > 60) diag?.on('wall');
          if (v > 60) shake = Math.max(shake, Math.min(1, v / 300));
        } else if (k === 'land') {
          if (v > 2) { shake = Math.max(shake, Math.min(0.8, v / 14)); driftFx?.sound.thud(Math.min(1, v / 10)); }
          if (racing && me.airTime >= TRICK_AIR) diag?.on('air');
          if (me.trick) {
            if (racing && me.airTime >= TRICK_AIR) diag?.on('trick');
            if (racing && me.airTime >= TRICK_AIR) { me.boostT = Math.max(me.boostT, 0.9); showBig('Figure !', 800, '#ff7ad9'); driftFx?.sound.whoosh(2); }
            me.trick = false;
          }
        } else if (k === 'fall') {
          backToCheckpoint(track.sea || track.canal ? 'Plouf !' : 'Chute !');
          return;
        } else if (k === 'cp') {
          circuit?.setCheckpoint?.(v);
        }
      }
      // Collisions avec les autres voitures (on se pousse soi-même ; pas entre un pont et la route du dessous).
      if (me.respawnT <= 0 && kartPush(me, others.values(), dt)) diag?.on('bump');

      if (racing) { hazardStep(dt); if (!me.air) slipstreamStep(dt); }

      // Progression : tours et points de passage (même calcul que le serveur, course/bot.js).
      if (lapStep(me, prev, me.idx, track.N) === 1) onMyLap();

      // Mauvais sens ?
      const [tx, ty] = track.tangents[me.idx];
      const along = me.vx * tx + me.vy * ty;
      me.wrongWay = racing && along < -80 ? me.wrongWay + dt : 0;
    }

    // Tour bouclé : temps du tour, meilleur tour, record du circuit, arrivée
    function onMyLap() {
      const now = Date.now();
      const tname = TRACKS[trackIndex].name;
      const rec = records[tname] || (records[tname] = {});
      if (me.lap >= 1) {
        const ms = now - me.lapStart;
        diag?.on('lap', ms);
        me.lapStart = now;
        const isBest = !me.best || ms < me.best;
        if (isBest) me.best = ms;
        if (chrono) {
          const had = ghost;
          ghost = keepIfBetter(trackIndex, ms, ghostRec.samples(), ghost);
          if (ghost !== had && had) showBig('Fantôme battu !', 1500, '#c8ff3d');
          ghostRec.reset();
        }
        const isRec = !rec.lap || ms < rec.lap;
        if (isRec) { rec.lap = ms; saveRecords(); }
        showLapMsg(`Tour ${me.lap} : ${fmtTime(ms)}`, isRec ? 'Nouveau record du tour !' : isBest && me.lap > 1 ? 'Meilleur tour' : '', isRec);
      }
      if (me.lap >= laps && !me.finished) {
        me.finished = true;
        me.finishTime = now - startAt;
        if (!rec.race || me.finishTime < rec.race) { rec.race = me.finishTime; me.raceRecord = true; saveRecords(); }
        api.send(posMsg('finish'));
        diag?.on('finish', me.finishTime);
        showBig('Arrivé !', 3000, '#ffd23f');
        startAuto();
        driftFx?.sound.play('fanfare');
        music?.setFast(false);
      } else if (me.lap > 0) {
        showBig(me.lap === laps - 1 ? 'Dernier tour !' : `Tour ${me.lap + 1}`, 1500, me.lap === laps - 1 ? '#ff8a1f' : '');
        if (me.lap === laps - 1) music?.setFast(true);
      }
    }
    let lapMsgTimer = 0;
    function showLapMsg(text, sub, gold) {
      lapMsg.replaceChildren(el('b', null, text));
      if (sub) lapMsg.append(el('small', null, sub));
      lapMsg.className = 't-lapmsg on' + (gold ? ' gold' : '');
      clearTimeout(lapMsgTimer);
      lapMsgTimer = setTimeout(() => { lapMsg.className = 't-lapmsg'; }, 2600);
    }

    // Aspiration : juste derrière un autre kart (dans un cône étroit), à bonne vitesse
    function slipstreamStep(dt) {
      let inCone = false;
      if (Math.hypot(me.vx, me.vy) > 250 && me.spinT <= 0) {
        const c = Math.cos(me.a), sn = Math.sin(me.a), tan = Math.tan(SLIP_ANGLE);
        for (const [id, o] of others) {
          if (finishedIds.has(id) || Math.abs((o.z || 0) - me.z) > 3) continue;
          const dx = o.x - me.x, dy = o.y - me.y;
          const fwd = dx * c + dy * sn;
          if (fwd < 40 || fwd > 320) continue;
          if (Math.abs(-dx * sn + dy * c) > fwd * tan) continue;
          inCone = true;
          break;
        }
      }
      me.slipT = inCone ? me.slipT + dt : Math.max(0, me.slipT - dt * 2);
      if (me.slipT >= SLIP_TIME) {
        me.slipT = 0;
        me.boostT = Math.max(me.boostT, 1.1);
        driftFx?.sound.whoosh(2);
        showBig('Aspiration !', 800, '#6fd4ff');
        diag?.on('slip');
      }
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
      if (k !== 'bombe' && me.shieldT > 0) { shieldBlock(); return; }
      if (k === 'encre') { me.inkT = INK_TIME; splashInk(); showBig("Pot d'encre !", 1200, '#b9a8ff', 'hit'); driftFx?.sound.play('pouf'); }
      else if (k === 'bombe') { me.bombT = BOMB_TIME; me.bombGrace = 0.6; showBig('Bombe ! Touche un kart pour la refiler', 1800, '#ff3b3b', 'hit'); }
      vib([60, 40, 60]);
    }
    function explodeBomb() {
      me.item = null; me.uses = 0; me.bombT = 0;
      shake = Math.max(shake, 1.6);
      scrFx.boom();
      driftFx?.sound.play('boum');
      vib([120, 60, 160]);
      if (spinOut(1.4)) { me.slowT = 2; showBig('BOUM !', 1300, '#ff8a1f', 'hit'); }
    }
    // le bouclier bloque un malus : il éclate (éclats verts à l'écran, bruit de verre)
    function shieldBlock() {
      me.shieldT = 0;
      showBig('Bouclier !', 900, '#4ade80');
      scrFx.shieldBreak();
      driftFx?.sound.play('bouclier', 0.7);
    }
    function spinOut(t = 1.1) {
      if (me.shieldT > 0) { shieldBlock(); return false; }
      startSpin(me, Math.max(t, me.spinT));
      return true;
    }
    function useItem() {
      const k = me.item;
      diag?.on('use', k);
      tips?.learned('item');
      if (['turbo', 'triple', 'mega'].includes(k)) driftFx?.sound.whoosh(k === 'mega' ? 3 : 2);
      else if (k === 'bouclier') driftFx?.sound.play('bulle', 0.7);
      else if (k === 'huile' || k === 'banane') driftFx?.sound.play('pose');
      if (k === 'turbo' || k === 'triple') me.boostT = Math.max(me.boostT, 1.4);
      else if (k === 'mega') { me.boostT = Math.max(me.boostT, 3); me.megaT = 3; }
      else if (k === 'bouclier') me.shieldT = 10;
      else if (k === 'huile') api.send({ a: 'oil', x: me.x - Math.cos(me.a) * 45, y: me.y - Math.sin(me.a) * 45, z: me.z });
      else if (k === 'banane') api.send({ a: 'banana' });
      else if (k === 'eclair') api.send({ a: 'zap' });
      else if (SHELLS.includes(k)) { api.send({ a: 'rocket', k, yaw: me.a + look.yaw + (keys.down ? Math.PI : 0) }); driftFx?.sound.play('lancer'); } // là où l'on regarde (S/↓ : derrière)
      me.uses -= 1;
      if (me.uses <= 0) { me.item = null; me.uses = 0; }
    }
    function itemStep(dt, racing) {
      if (chrono) return; // contre-la-montre : ni cubes ni objets
      // cubes
      for (let c = 0; c < track.cubes.length; c++) {
        if (cubeT[c] > 0) { cubeT[c] -= dt; if (cubeT[c] <= 0) circuit?.showCube(c, true); continue; }
        const q = track.cubes[c];
        if (Math.abs(q.x - me.x) > CUBE_R || Math.abs(q.y - me.y) > CUBE_R || Math.hypot(q.x - me.x, q.y - me.y) > CUBE_R || Math.abs((q.h || 0) - me.z) > 2.2 || me.respawnT > 0) continue;
        cubeT[c] = CUBE_RESPAWN;
        circuit?.showCube(c, false);
        if (!chrono) api.send({ a: 'cube', k: c }); // il disparaît aussi chez les autres
        if (racing && !me.item && me.rollT <= 0) { me.rollT = 1.6; me.pending = rollItem(); spinReel(me.pending); diag?.on('roll'); }
      }
      if (me.rollT > 0) {
        const notch = (t) => Math.floor(Math.sqrt(Math.max(0, t) / 1.6) * 12); // crans de plus en plus espacés, comme les icônes
        if (notch(me.rollT) !== notch(me.rollT - dt)) driftFx?.sound.play('roulette', 0.5);
        me.rollT -= dt;
        if (me.rollT <= 0) {
          const k = me.pending || rollItem();
          diag?.on('item', k);
          if (ITEMS[k].bad) {
            if (k === 'bombe') { me.item = k; me.uses = 1; }
            applyBad(k);
          } else { me.item = k; me.uses = ITEMS[k].uses; driftFx?.sound.play('cube', 0.6); }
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
            showBig(`Bombe refilée à ${names[id] || '?'} !`, 1300, '#4ade80');
            break;
          }
        }
      }
      if (racing && keys.item && !me.itemWas && me.item === 'bombe') showBig('Touche un kart pour refiler la bombe !', 1200, '#ff3b3b');
      else if (racing && keys.item && !me.itemWas && me.item && me.rollT <= 0 && me.spinT <= 0) useItem();
      me.itemWas = keys.item;
      // flaques d'huile
      for (const [id, o] of oils) {
        o.t += dt;
        if (o.by === api.me && o.t < 1) continue; // la sienne : pas tout de suite
        if (Math.hypot(o.x - me.x, o.y - me.y) < OIL_R && !me.air && Math.abs((o.z ?? me.z) - me.z) < 2) {
          if (spinOut(1.1)) { scrFx.spin(o.k === 'banane' ? '#ffd23f' : '#9b7bff'); driftFx?.sound.play('derape'); }
          diag?.on('hit', o.k === 'banane' ? 'banane' : 'flaque');
          api.send({ a: 'oilHit', id });
          removeOil(id);
        }
      }
      rocketHitStep();
    }
    // Carapace droite : chaque navigateur vérifie si elle le touche (le serveur contrôle que c'est plausible).
    // La chercheuse et la royale : le serveur décide (message rocketGone).
    function rocketHitStep() {
      if (me.finished || me.respawnT > 0 || clock.off === null) return;
      const now = srvNow();
      for (const [id, r] of rockets) {
        const t = (now - r.at) / 1000;
        if (homing(r) || (r.by === api.me && t < ROCKET.safe)) continue;
        const p = rocketAt(track, r, t);
        if (!rocketHits(p, me.x, me.y, me.z)) continue;
        api.send({ a: 'rocketHit', id });
        burst(p.x * S, p.h, p.y * S, r.k);
        removeRocket(id);
        shellHit('carapace');
      }
    }
    function shellHit(k) {
      diag?.on('hit', k);
      if (spinOut(1.2)) { me.slowT = Math.max(me.slowT, 1.5); showBig(`${ITEMS[k].name} !`, 1000, ITEMS[k].color, 'hit'); vib([60, 40, 60]); shake = Math.max(shake, 0.6); scrFx.shell(ITEMS[k].color); driftFx?.sound.play('carapace'); }
    }
    function removeOil(id) {
      const o = oils.get(id);
      if (!o) return;
      if (o.mesh) circuit.removeOil(o.mesh);
      oils.delete(id);
    }
    function addOil(id, x, y, by, z = 0, k) {
      if (oils.has(id)) return;
      oils.set(id, { x, y, z, by, k, t: 0, mesh: circuit ? circuit.addOil(x * S, y * S, z, k) : null });
    }

    // palier de la jauge de dérapage : 0 (rien encore), 1 vert, 2 jaune, 3 rouge
    function driftLevel() {
      return me.driftDir ? me.phys.tier : 0;
    }
    // Retour du dérapage : son, vibration (téléphone), petit flash de couleur
    function driftEvent(ev, racing) {
      if (ev === 'enter') me.hopT = HOP_TIME;
      else if (ev === 'tier') { driftFx?.sound.chime(me.phys.tier); vib(18); }
      else if (ev === 'exit' && me.phys.boostOut && racing) { driftFx?.sound.whoosh(TUNING.tierBoost.indexOf(me.phys.boostOut) + 1 || 1); vib([25, 30, 25]); shake = Math.max(shake, 0.35); }
      else if (ev === 'spin') vib(60);
      if (ev === 'tier') diag?.on('tier', me.phys.tier);
    }

    function progress() {
      if (me.finished) return laps + 0.5;
      return Math.max(0, me.lap + me.idx / track.N);
    }

    // ---------- monde 3D ----------
    // Obstacles : caisses en bois (on les fait exploser : ça freine et fait faire un tour, sauf en méga turbo
    // ou avec le bouclier) et Bougons qui traversent la route
    // (les toucher fait partir en tête-à-queue, sauf avec le bouclier ou en méga turbo, qui les écrase).
    let hz = null, hzMesh = null, crateT = [], critT = [];
    const CRATE_SPIN = 0.75; // durée du tête-à-queue (≈ un tour complet)
    const raceTime = () => (Date.now() - startAt) / 1000;
    // Caisses partagées (audit #12) : le serveur dit qui casse quelle caisse et quand elle revient (10 s) ;
    // la nôtre casse tout de suite à l'écran, puis le serveur cale l'heure de retour.
    // crateBack[k] : heure du serveur (ms) où la caisse revient ; crateT[k] : secondes restantes (0 = en place)
    let crateBack = [];
    // Cube pris par quelqu'un (moi compris) : caché jusqu'à l'heure de retour donnée par le serveur
    function applyCube(k, until) {
      if (!track.cubes[k] || until <= srvNow()) return;
      cubeT[k] = (until - srvNow()) / 1000;
      circuit?.showCube(k, false);
    }
    function applyCrate(k, until, by) {
      if (!hz || !hz.crates[k]) return;
      if (crateT[k] > 0) { crateBack[k] = until; return; } // déjà cassée ici : même heure de retour que le serveur
      if (until <= srvNow()) return;
      crateBack[k] = until;
      crateT[k] = (until - srvNow()) / 1000;
      const o = by != null && by !== api.me ? others.get(by) : null;
      hzMesh.breakCrate(k, (o?.vx || 0) * S, (o?.vy || 0) * S);
    }
    function hazardStep(dt) {
      if (!hz) return;
      const sn = srvNow();
      for (let k = 0; k < hz.crates.length; k++) {
        if (!(crateT[k] > 0)) continue;
        crateT[k] = Math.max(0, (crateBack[k] - sn) / 1000);
        if (crateT[k] <= 0) hzMesh.showCrate(k, true);
      }
      if (me.respawnT > 0 || me.air) return;
      for (let k = 0; k < hz.crates.length; k++) {
        if (crateT[k] > 0) continue;
        const c = hz.crates[k];
        if (Math.abs(c.h - me.z) > 2.5) continue;
        const dx = me.x - c.x, dy = me.y - c.y, d = Math.hypot(dx, dy), R = CRATE_R + CAR_R;
        if (d >= R || d === 0) continue;
        // la caisse vole en éclats et disparaît (elle revient au bout de 10 s)
        crateT[k] = 10; crateBack[k] = sn + 10000;
        if (raceTime() >= 0) api.send({ a: 'crate', k });
        hzMesh.breakCrate(k, me.vx * S, me.vy * S);
        driftFx?.sound.play('caisse');
        diag?.on('crate');
        // méga turbo ou bouclier : on passe à travers sans rien perdre (le bouclier reste)
        if (me.megaT > 0 || me.shieldT > 0) { shake = Math.max(shake, 0.35); vib(30); continue; }
        // sinon : gros coup de frein et un tour sur soi-même
        me.vx *= 0.55; me.vy *= 0.55; me.boostT = 0;
        startSpin(me, Math.max(me.spinT, CRATE_SPIN));
        shake = Math.max(shake, 0.7);
        scrFx.spin('#c98a4b');
        vib([50, 30, 50]);
      }
      const t = raceTime();
      for (let k = 0; k < hz.critters.length; k++) {
        if (critT[k] > 0) { critT[k] -= dt; continue; }
        const p = critterAt(track, hz.critters[k], t);
        if (Math.abs(p.h - me.z) > 2.5 || Math.hypot(me.x - p.x, me.y - p.y) > CRITTER_R + CAR_R) continue;
        critT[k] = 4; // écrasé : il se relève au bout de 4 s
        if (me.megaT > 0) { shake = Math.max(shake, 0.3); continue; }
        diag?.on('critter');
        if (spinOut(1.0)) { showBig('Bougon !', 1000, '#ffb347', 'hit'); vib([60, 40, 60]); me.vx *= 0.6; me.vy *= 0.6; scrFx.spin('#ffb347'); shake = Math.max(shake, 0.6); driftFx?.sound.thud(0.8); }
      }
    }
    function drawHazards(dt) {
      if (!hz) return;
      hzMesh.update(dt);
      const t = raceTime();
      hz.critters.forEach((c, k) => {
        const p = critterAt(track, c, t);
        const sq = critT[k] > 0 ? Math.min(1, critT[k] * 2, (4 - critT[k]) * 8) : 0;
        hzMesh.setCritter(k, p.x * S, p.h, p.y * S, p.a, sq > 0 ? 0 : t, sq);
      });
    }

    function setupWorld() {
      circuit = buildCircuit(track, renderer, trackIndex + 1, TRACKS[trackIndex].theme);
      occluders = findOccluders(circuit.scene); // avant d'ajouter les karts et les obstacles mobiles
      const myColor = colorOf(api.me);
      myCar = buildCar(myColor, Math.max(0, grid.indexOf(api.me)) + 1, { name: names[api.me] || '', look: looks[api.me] });
      circuit.scene.add(myCar.root);
      driftFx = createDriftFx(circuit.scene);
      driftFx.sound.setVolume(settings.sfx);
      // la musique utilise le contexte audio des effets (créé au premier geste du joueur)
      driftFx.sound.onReady = (ctx) => {
        if (music) return;
        music = createMusic(ctx, ctx.destination);
        music.setVolume(settings.music);
        if (!paused) music.start(trackIndex);
      };
      hz = placeHazards(track);
      hzMesh = buildHazards(circuit.scene, hz);
      if (chrono) {
        for (let c = 0; c < track.cubes.length; c++) circuit.showCube(c, false);
        // kart fantôme : matériaux copiés (ceux des karts sont partagés), translucides
        ghostCar = buildCar(0xdfe6ee, '', { name: 'Fantôme' }).root;
        ghostCar.traverse((o) => {
          if (!o.material) return;
          o.material = o.material.clone();
          Object.assign(o.material, { transparent: true, opacity: 0.32, depthWrite: false });
          o.castShadow = false;
        });
        ghostCar.visible = false;
        circuit.scene.add(ghostCar);
      }
      crateT = hz.crates.map(() => 0);
      crateBack = hz.crates.map(() => 0);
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

    // ---------- carapaces (course/rocket.js) ----------
    let rocketParts = null;
    function rocketMesh(k) {
      if (!rocketParts) {
        const dome = new THREE.SphereGeometry(0.45, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.75, 1);
        const rim = new THREE.TorusGeometry(0.45, 0.09, 6, 18); rim.rotateX(Math.PI / 2);
        const plate = new THREE.CylinderGeometry(0.17, 0.2, 0.08, 6); plate.translate(0, 0.33, 0);
        const crown = new THREE.ConeGeometry(0.06, 0.2, 5); crown.translate(0.16, 0.42, 0);
        const mat = (c, e = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, emissive: e, flatShading: true });
        rocketParts = {
          geos: [dome, rim, plate, crown], dome, rim, plate, crown,
          mats: { carapace: [mat(0xff8a1f), mat(0xb4530a)], chercheuse: [mat(0xb26bff, 0x2a0d55), mat(0x5f2bb0)], royale: [mat(0xffc928, 0x4a3500), mat(0xa87b00)] },
          rimMat: mat(0xfff4d6),
        };
      }
      const q = rocketParts, [c, d] = q.mats[k] || q.mats.carapace, g = new THREE.Group();
      g.add(new THREE.Mesh(q.dome, c), new THREE.Mesh(q.rim, q.rimMat), new THREE.Mesh(q.plate, d));
      if (k === 'royale') for (let n = 0; n < 5; n++) { const m = new THREE.Mesh(q.crown, q.rimMat); m.rotation.y = (n * Math.PI * 2) / 5; g.add(m); }
      g.scale.setScalar(2.2); // bien visible de loin
      return g;
    }
    // live : lancée à l'instant (pas une carapace déjà en route quand on arrive) → on la voit sortir du kart
    function addRocket(id, r, live = false) {
      if (rockets.has(id) || !circuit) return;
      const mesh = rocketMesh(r.k);
      mesh.visible = false;
      circuit.scene.add(mesh);
      rockets.set(id, { ...r, mesh, t0: live ? performance.now() : -1e9 });
    }
    const LAUNCH_S = 0.45; // durée de la sortie du kart (s)
    function removeRocket(id) {
      const r = rockets.get(id);
      if (!r) return;
      circuit?.scene.remove(r.mesh);
      rockets.delete(id);
    }
    function drawRockets() {
      const now = paused ? pauseSrv : srvNow();
      for (const [id, r] of rockets) {
        const t = (now - r.at) / 1000;
        const p = rocketAt(track, r, t);
        if (t > 0 && !p.alive) { burst(p.x * S, p.h, p.y * S, r.k); removeRocket(id); continue; }
        // chercheuse et royale : les derniers mètres, elles fondent sur leur cible
        const tg = homing(r) ? (r.to === api.me ? view : others.get(r.to)) : null;
        const d = tg ? Math.hypot(tg.x - p.x, tg.y - p.y) : Infinity;
        if (d < 220) { const w = 1 - d / 220; p.x += (tg.x - p.x) * w; p.y += (tg.y - p.y) * w; p.h += ((tg.z || 0) + 0.55 - p.h) * w; }
        // sortie : elle part du kart qui la lance (là où on le voit), fait un petit bond, puis rejoint sa trajectoire
        const lk = (performance.now() - r.t0) / 1000 / LAUNCH_S, from = r.by === api.me ? view : others.get(r.by);
        if (lk < 1 && from) {
          const e = lk * lk * (3 - 2 * lk);
          p.x = from.x + (p.x - from.x) * e; p.y = from.y + (p.y - from.y) * e;
          p.h = (from.z || 0) + 0.9 + (p.h - (from.z || 0) - 0.9) * e + Math.sin(Math.PI * lk) * 1.4;
        }
        r.mesh.visible = t >= 0 || lk < 1;
        r.mesh.position.set(p.x * S, p.h - 0.3 + Math.abs(Math.sin(t * 9)) * 0.12, p.y * S);
        r.mesh.rotation.set(0, t * 14, 0);
      }
    }
    // Explosion de confettis (petits carrés colorés qui retombent)
    const CONF_COLORS = [0xff6bd6, 0xffd23f, 0x4ade80, 0x6fd4ff, 0xff8a1f, 0xb26bff].map((c) => new THREE.Color(c));
    const SHELL_BITS = { carapace: [0xff8a1f, 0xfff4d6], chercheuse: [0xb26bff, 0xfff4d6], royale: [0xffc928, 0xfff4d6] };
    function burst(x, y, z, k) {
      if (!circuit) return;
      const cols = SHELL_BITS[k] ? SHELL_BITS[k].map((c) => new THREE.Color(c)) : CONF_COLORS; // carapace : ses éclats
      const n = 110, pos = new Float32Array(n * 3), col = new Float32Array(n * 3), vel = new Float32Array(n * 3);
      for (let k = 0; k < n; k++) {
        pos[k * 3] = x; pos[k * 3 + 1] = y + 0.4; pos[k * 3 + 2] = z;
        const a = Math.random() * Math.PI * 2, up = 3 + Math.random() * 6, out = 2 + Math.random() * 5;
        vel[k * 3] = Math.cos(a) * out; vel[k * 3 + 1] = up; vel[k * 3 + 2] = Math.sin(a) * out;
        const c = cols[k % cols.length];
        col[k * 3] = c.r; col[k * 3 + 1] = c.g; col[k * 3 + 2] = c.b;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const mat = new THREE.PointsMaterial({ size: 0.3, vertexColors: true, transparent: true, depthWrite: false });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      circuit.scene.add(pts);
      confetti.push({ pts, vel, t: 0 });
      if (Math.hypot(x - view.x * S, z - view.y * S) < 60) driftFx?.sound.play('pouf', 0.6);
    }
    function drawConfetti(dt) {
      for (let k = confetti.length - 1; k >= 0; k--) {
        const c = confetti[k];
        c.t += dt;
        const pos = c.pts.geometry.attributes.position.array, v = c.vel, drag = Math.exp(-1.8 * dt);
        for (let i = 0; i < v.length; i += 3) {
          v[i] *= drag; v[i + 2] *= drag; v[i + 1] = v[i + 1] * drag - 9 * dt;
          pos[i] += v[i] * dt; pos[i + 1] += v[i + 1] * dt; pos[i + 2] += v[i + 2] * dt;
        }
        c.pts.geometry.attributes.position.needsUpdate = true;
        c.pts.material.opacity = Math.max(0, 1 - c.t / 1.8);
        if (c.t > 1.8) { circuit.scene.remove(c.pts); c.pts.geometry.dispose(); c.pts.material.dispose(); confetti.splice(k, 1); }
      }
    }

    // ---------- autres karts : interpolation entre les états reçus (course/net.js) ----------
    const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    function drawOthers(dt) {
      const now = srvNow();
      for (const [id, o] of others) {
        const a0 = o.a;
        if (o.bot) { // partie finie : plus d'état du serveur, chaque kart roule tout seul ici (course/bot.js)
          for (o.botT = (o.botT || 0) + dt; o.botT >= STEP_DT; o.botT -= STEP_DT) botStep(o.bot, track, STEP_DT, { racing: true, time: now / 1000, others: [me] });
          const b = o.bot;
          Object.assign(o, { x: b.x, y: b.y, z: b.z, a: b.a, vx: b.vx, vy: b.vy, f: (b.drift ? 1 : 0) | (b.boostT > 0 ? 8 : 0) });
        } else o.mode = sampleOther(o, displayTime(o, now, dt)); // délai propre à chaque kart (net.js)
        otherCar(id);
        if (!o.car) continue;
        const f = o.f || 0;
        // tête-à-queue et figure (tonneau) visibles chez les autres
        o.spinA = remoteSpin(o.spinA || 0, !!(f & 32), dt); // finit le tour en cours (pas de saut)
        if (f & 64) o.trickA = ((o.trickA || 0) + (dt * Math.PI * 2) / TRICK_TIME) % (Math.PI * 2);
        else if (o.trickA) { o.trickA += (dt * Math.PI * 2) / TRICK_TIME; if (o.trickA >= Math.PI * 2) o.trickA = 0; }
        o.car.root.visible = true;
        o.car.root.position.set(o.x * S, o.z, o.y * S);
        o.car.root.rotation.order = 'YXZ';
        o.car.root.rotation.y = yawOf(o.a) + o.spinA;
        o.car.root.rotation.z = o.trickA || 0;
        const sp = Math.hypot(o.vx || 0, o.vy || 0) * S;
        const turn = dt > 0 ? wrapA(o.a - a0) / dt : 0;
        o.steerS = (o.steerS || 0) + (Math.max(-1, Math.min(1, -turn * 0.6)) - (o.steerS || 0)) * Math.min(1, dt * 10);
        const dl = f & 1 ? ((f >> 1) & 3) + 1 : 0;
        o.car.animate(sp, o.steerS, 0, 0, dt, { drift: dl, boost: !!(f & 8), shield: !!(f & 16) });
        driftFx?.spray(o.x * S, o.z || 0, o.y * S, o.a, (o.vx || 0) * S, (o.vy || 0) * S, sp > 3 ? dl : 0, dt, o.sparkSt ||= {});
      }
    }

    // ---------- spectateur (après l'arrivée) ----------
    // ← → : mon pilote (null), puis chacun des autres karts
    function cycleSpec(dir) {
      const ids = [null, ...others.keys()];
      const i = Math.max(0, ids.indexOf(spec));
      spec = ids[(i + dir + ids.length) % ids.length];
      camAng = null; // autre kart suivi : la caméra se place directement derrière lui
    }

    // Caméra anti-décor : le décor fixe (bâtiments, rochers, arbres, murs) qui peut se mettre entre le kart
    // et la caméra. Pas le sol, la route ni l'eau (grands et plats), ni le ciel, ni ce qui est transparent.
    let occluders = [], camPull = Infinity, occAcc = 0;
    const occRay = new THREE.Raycaster(), occFrom = new THREE.Vector3(), occDir = new THREE.Vector3(), occBox = new THREE.Box3(), occSize = new THREE.Vector3();
    function findOccluders(scene) {
      const out = [];
      scene.updateMatrixWorld(true);
      scene.traverse((o) => {
        if (!o.isMesh || o.userData.y0 !== undefined) return; // cubes surprise : ils tournent, petits
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        if (ms.some((m) => !m || m.transparent || m.depthWrite === false || m.side === THREE.BackSide)) return;
        const g = o.geometry;
        if (!g.boundingBox) g.computeBoundingBox();
        // arbres, lampadaires… instanciés : gardés tels quels (le rayon teste chaque exemplaire)
        if (o.isInstancedMesh) { g.boundingBox.getSize(occSize); if (Math.max(occSize.x, occSize.y, occSize.z) >= 0.6) out.push(...chunkInstances(o, 40)); return; }
        occBox.copy(g.boundingBox).applyMatrix4(o.matrixWorld).getSize(occSize);
        if (Math.max(occSize.x, occSize.y, occSize.z) < 0.6) return; // détails minuscules
        // orientation moyenne des faces (normales échantillonnées, en repère monde) : surfaces tournées vers
        // le haut = sol, route, eau, rubans, toits plats d'une seule pièce → jamais entre le kart et la caméra
        const ny = Math.min(faceUp(o), faceUpVerts(o));
        if (ny > 0.6) return;
        // très grand et ni plat ni vertical (montagnes du fond, ciel) : loin de la caméra, et coûteux à tester ;
        // les murs de bord de piste (un seul long maillage par tronçon, faces verticales) restent
        if (Math.max(occSize.x, occSize.z) > 400 && ny > 0.3) return;
        // long maillage (murs d'un tronçon entier) : sa boîte englobe tout le circuit, donc chaque rayon
        // parcourrait tous ses triangles. On le découpe en morceaux de 40 m, testés seulement près du rayon.
        if (Math.max(occSize.x, occSize.z) > 60) out.push(...chunkMesh(o, 40));
        else out.push(o);
      });
      return out;
    }
    const occA = new THREE.Vector3(), occB = new THREE.Vector3(), occC = new THREE.Vector3();
    // exemplaires regroupés par case de « cell » mètres : le rayon ne parcourt que ceux des cases proches
    function chunkInstances(o, cell) {
      const cells = new Map(), mat = new THREE.Matrix4();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, mat); mat.premultiply(o.matrixWorld); occA.setFromMatrixPosition(mat);
        const key = Math.floor(occA.x / cell) + ',' + Math.floor(occA.z / cell);
        let a = cells.get(key); if (!a) cells.set(key, (a = []));
        a.push(mat.clone());
      }
      const parts = [];
      for (const a of cells.values()) {
        const m = new THREE.InstancedMesh(o.geometry, o.material, a.length);
        a.forEach((mm, i) => m.setMatrixAt(i, mm));
        m.matrixAutoUpdate = false; m.updateMatrixWorld(true); m.computeBoundingSphere();
        parts.push(m);
      }
      return parts;
    }
    // copie du maillage en repère monde, triangles rangés par case de « cell » unités (raycast seulement)
    function chunkMesh(o, cell) {
      const pos = o.geometry.attributes.position, idx = o.geometry.index;
      const nTri = (idx ? idx.count : pos.count) / 3, cells = new Map();
      const v = (k, out) => out.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(o.matrixWorld);
      for (let t = 0; t < nTri; t++) {
        v(3 * t, occA); v(3 * t + 1, occB); v(3 * t + 2, occC);
        const key = Math.floor((occA.x + occB.x + occC.x) / 3 / cell) + ',' + Math.floor((occA.z + occB.z + occC.z) / 3 / cell);
        let a = cells.get(key); if (!a) cells.set(key, (a = []));
        a.push(occA.x, occA.y, occA.z, occB.x, occB.y, occB.z, occC.x, occC.y, occC.z);
      }
      const parts = [];
      for (const a of cells.values()) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(a, 3));
        g.computeBoundingSphere(); g.computeBoundingBox();
        const m = new THREE.Mesh(g, o.material);
        m.matrixAutoUpdate = false; m.updateMatrixWorld(true);
        parts.push(m);
      }
      return parts;
    }
    const occN = new THREE.Vector3(), occM = new THREE.Matrix3();
    // même mesure par sommet : un passage couvert (grand toit plat sur des piliers) a beaucoup de sommets sur
    // ses faces verticales. Un objet est gardé si l'une des deux mesures le voit surtout vertical.
    function faceUpVerts(o) {
      const n = o.geometry.attributes.normal;
      if (!n) return 0;
      occM.getNormalMatrix(o.matrixWorld);
      const step = Math.max(1, Math.floor(n.count / 600));
      let sum = 0, k = 0;
      for (let i = 0; i < n.count; i += step, k++) sum += Math.abs(occN.fromBufferAttribute(n, i).applyMatrix3(occM).normalize().y);
      return k ? sum / k : 0;
    }
    // moyenne de |normale y| pondérée par l'aire des triangles (un cylindre a beaucoup de sommets sur ses
    // couvercles mais l'essentiel de sa surface sur les côtés : il ne doit pas passer pour « plat »)
    function faceUp(o) {
      const pos = o.geometry.attributes.position, idx = o.geometry.index;
      if (!pos) return 0;
      const nTri = Math.floor((idx ? idx.count : pos.count) / 3), step = Math.max(1, Math.floor(nTri / 2000));
      const v = (k, out) => out.fromBufferAttribute(pos, idx ? idx.getX(k) : k).applyMatrix4(o.matrixWorld);
      let up = 0, all = 0;
      for (let t = 0; t < nTri; t += step) {
        v(3 * t, occA); v(3 * t + 1, occB); v(3 * t + 2, occC);
        occN.crossVectors(occB.sub(occA), occC.sub(occA)); // longueur = 2 × aire
        const area = occN.length(); if (!area) continue;
        up += Math.abs(occN.y); all += area;
      }
      return all ? up / all : 0;
    }
    // distance max de la caméra pour que rien ne cache le kart (Infinity : rien ne gêne). Lancé ~20 fois/s.
    function occlusionLimit(hx, hy, hz, cx, cy, cz) {
      occFrom.set(hx, hy, hz);
      occDir.set(cx - hx, cy - hy, cz - hz);
      const d = occDir.length();
      if (d < 1 || !occluders.length) return Infinity;
      occDir.multiplyScalar(1 / d);
      occRay.set(occFrom, occDir);
      occRay.near = 0.5; occRay.far = d + 0.3;
      const hit = occRay.intersectObjects(occluders, false)[0];
      return hit ? hit.distance : Infinity;
    }

    function placeCamera(instant, dt = 0) {
      const P = me.phys;
      const speed = Math.hypot(me.vx, me.vy) * S;
      // En dérapage, la caméra suit surtout la trajectoire (pas le nez du kart) et se décale vers l'intérieur
      // du virage : on voit où l'on va, et le kart apparaît bien de travers.
      const target = spec !== null ? others.get(spec) : null;
      const src = target || view;
      const drifting = !target && me.driftDir !== 0;
      // poids du dérapage : monte en 0,25 s, redescend en 0,35 s (pas de saut de caméra à l'entrée / la sortie)
      camDw = instant ? (drifting ? 1 : 0) : Math.max(0, Math.min(1, camDw + (drifting ? dt / 0.25 : -dt / 0.35)));
      const dw = camDw * camDw * (3 - 2 * camDw);
      // hors dérapage, léger décalage vers l'intérieur du virage, selon la vitesse de lacet
      const turn = target ? 0 : Math.max(-1, Math.min(1, P.r / 1.4)) * Math.min(1, speed / 15);
      const yawTarget = target ? 0 : P.beta * 0.78 * dw;
      const sideTarget = target ? 0 : (me.driftDir || Math.sign(P.beta) || 0) * Math.min(1, Math.abs(P.beta) / 0.7) * 0.9 * dw + turn * 0.35 * (1 - dw);
      const ks = instant ? 1 : 1 - Math.exp(-dt * 4);
      camYaw += (yawTarget - camYaw) * ks;
      camSide += (sideTarget - camSide) * ks;
      // regard à la souris : après 1,2 s sans bouger, la caméra revient doucement derrière le kart
      look.idle += dt;
      if (look.idle > 1.2 && !look.drag) {
        const kr = instant ? 1 : 1 - Math.exp(-dt * 2.5);
        look.yaw -= look.yaw * kr; look.pitch -= look.pitch * kr;
      }
      // Caméra « en laisse » : elle suit le kart à une distance et sous un angle lissés à part.
      // (Avant, elle suivait une position en retard et butait contre une distance maximale :
      // au moindre coup de souris, choc ou correction, elle sautait d'un coup de 2 m en avant puis en arrière.)
      const head = src.a + camYaw;
      if (instant || camAng === null || camMode === 2) camAng = head;
      else camAng += Math.atan2(Math.sin(head - camAng), Math.cos(head - camAng)) * (1 - Math.exp(-dt * 6));
      // arrivé, sans kart suivi : la caméra tourne doucement devant mon pilote qui fête (en 1,5 s)
      const cheer = me.finished && !target && camMode !== 2;
      camCheer = instant ? +cheer : Math.max(0, Math.min(1, camCheer + (cheer ? dt / 1.5 : -dt / 0.5)));
      const cw = camCheer * camCheer * (3 - 2 * camCheer);
      const ca = camAng + look.yaw + cw * (Math.PI * 0.8 + Math.sin(performance.now() / 1000 * 0.35) * 0.45);
      const fx = Math.cos(ca), fz = Math.sin(ca);
      const x = src.x * S, z = src.y * S;
      // distance voulue selon la vitesse (en ville : près ; lancé : plus loin), puis lissée
      let backT, up, ahead, lookUp;
      if (camMode === 2) { backT = -0.2; up = 1.05; ahead = 10; lookUp = 0.9; }
      else if (camMode === 1) { backT = Math.min(8.5 + speed * 0.2, 11.5 + speed * 0.07); up = 3.6; ahead = 4; lookUp = 0.9; }
      else if (target) { backT = Math.min(7.5 + speed * 0.14, 9 + speed * 0.04); up = 3; ahead = 4; lookUp = 0.9; } // spectateur : un peu plus haut et plus loin
      else { backT = Math.min(4.8 + speed * 0.143, 6.4 + speed * 0.047); up = 3; ahead = 5; lookUp = 0.9; } // un peu en hauteur : on voit la route plonger devant le kart
      if (cw) { backT += (5 - backT) * cw; up += (1.5 - up) * cw; ahead *= 1 - cw; } // de face, à 5 m, on regarde le pilote
      if (instant || camDist === null || camMode === 2) camDist = backT;
      else camDist += (backT - camDist) * (1 - Math.exp(-dt * 2.5));
      let back = camDist;
      // regarder vers le haut / le bas : la caméra tourne autour du kart (capot : on lève les yeux)
      if (camMode === 2) lookUp -= look.pitch * 6;
      else if (look.pitch) {
        const dist = Math.hypot(back, up), el = Math.max(0.08, Math.min(1.35, Math.atan2(up, back) + look.pitch));
        back = dist * Math.cos(el); up = dist * Math.sin(el);
      }
      // en regardant de côté, le décalage de virage s'efface progressivement (pas de saut latéral)
      const side = camMode === 2 ? 0 : camSide * Math.max(0, 1 - Math.abs(look.yaw) / 0.3);
      camPos.x = x - fx * back - fz * side;
      camPos.z = z - fz * back + fx * side;
      const cz = src.z || 0; // altitude de la voiture (m)
      // en hauteur, la caméra suit plus vite (sauts, descentes) pour ne pas passer sous la route
      camPos.y += (cz + up - camPos.y) * (instant ? 1 : 1 - Math.exp(-dt * 10));
      if (camPos.y < cz + 0.6) camPos.y = cz + 0.6;
      if (instant) camPos.y = cz + up;
      // relief : quand la piste remonte derrière le kart (côte, virage relevé), la caméra reste au-dessus
      // du bitume (recherche autour du kart, pour ne pas prendre l'étage du dessous aux croisements)
      if (camMode !== 2 && track) {
        const nr = nearest(track, camPos.x / S, camPos.z / S, target ? null : (me.idx ?? null), 24);
        if (Math.abs(nr.lat) < track.W + track.band) {
          const gy = heightAt(track, nr.j, nr.t, Math.max(-track.W, Math.min(track.W, nr.lat))) + 0.7;
          if (camPos.y < gy) camPos.y = gy;
        }
      }
      // décor entre le kart et la caméra : elle se rapproche vite (le long de la même ligne), puis
      // revient en douceur quand la vue est dégagée (pas de saut). Pas en vue capot.
      if (camMode !== 2) {
        const hy = cz + 0.9;
        occAcc += dt;
        if (instant || occAcc >= 0.05) {
          const step = occAcc; occAcc = 0; // temps écoulé depuis le dernier rayon (le retour ne dépend pas des images/s)
          const lim = occlusionLimit(x, hy, z, camPos.x, camPos.y, camPos.z);
          const want = lim === Infinity ? Infinity : Math.max(1.2, lim - 0.45);
          if (instant || want < camPull) camPull = want;
          else if (camPull !== Infinity) {
            camPull += Math.max(2, camPull) * step * 1.6; // rouvre doucement
            if (want !== Infinity && camPull > want) camPull = want;
          }
        }
        const dist = Math.hypot(camPos.x - x, camPos.y - hy, camPos.z - z);
        if (camPull !== Infinity && camPull > dist + 1) camPull = Infinity;
      } else camPull = Infinity;
      // en regardant autour, on vise le kart lui-même (pas un point devant lui)
      const aim = camMode === 2 ? ahead : ahead * Math.max(0, Math.cos(look.yaw));
      camLook.set(x + fx * aim, cz + lookUp, z + fz * aim);
      camera.position.copy(camPos);
      if (camPull !== Infinity) { // rapprochée le long de la ligne tête du kart → caméra (camPos garde la place voulue)
        const hy = cz + 0.9, dist = Math.hypot(camPos.x - x, camPos.y - hy, camPos.z - z);
        if (camPull < dist) camera.position.set(x, hy, z).lerp(camPos, camPull / dist);
      }
      // légère secousse : glisse, choc contre un mur, mini-turbo
      shake = Math.max(0, shake - dt * 2.5);
      const slideShake = target ? 0 : Math.min(1, Math.abs(P.beta)) * 0.25 * dw;
      const amp = isCalm() ? 0 : (shake + slideShake) * 0.06 * (camMode === 2 ? 0.5 : 1); // effets réduits : pas de secousse
      if (amp > 0.001) {
        const t = performance.now() / 1000;
        camera.position.x += Math.sin(t * 47.3) * amp;
        camera.position.y += Math.sin(t * 53.1 + 1.3) * amp * 0.7;
        camera.position.z += Math.sin(t * 41.7 + 2.1) * amp;
      }
      camera.lookAt(camLook);
      // champ de vision : s'élargit avec la vitesse, encore plus en turbo
      // champ de vision : vitesse + turbo (progressif, suit la poussée lissée) + glisse
      const bk = me.boostS?.b || 0;
      const calmK = isCalm() ? 0.5 : 1; // effets réduits : le champ de vision s'ouvre deux fois moins
      const fov = fovBase() + (Math.min(12, speed * 0.32) + 7 * bk + (me.slipT > 0.3 ? 2 : 0)) * calmK + 1.5 * dw;
      camFov = instant || !camFov ? fov : camFov + (fov - camFov) * (1 - Math.exp(-dt * 3));
      if (Math.abs(camera.fov - camFov) > 0.02) { camera.fov = camFov; camera.updateProjectionMatrix(); }
      myCar.root.visible = camMode !== 2 || !!target;
      if (target?.car) target.car.root.visible = camMode !== 2;
    }

    // Effets plein écran qui durent (turbo, méga turbo, bombe) + tic-tac de la bombe
    const speed3d = () => Math.hypot(me.vx, me.vy) * S;
    function screenStep(dt, speed) {
      const bomb = me.item === 'bombe' && me.bombT > 0 ? me.bombT : 0;
      if (bomb && !paused) {
        const per = bomb < 2 ? 0.25 : bomb < 4 ? 0.5 : 1;
        const tk = Math.floor(bomb / per);
        if (tk !== bombTick) { bombTick = tk; driftFx?.sound.tick(bomb < 2); }
      } else bombTick = -1;
      scrFx.frame(dt, { boost: me.boostS?.b || 0, mega: me.megaT > 0, bomb, speed });
    }

    // Jauge de dérapage (à chaque image : elle doit être fluide)
    // n'écrit dans la page que ce qui a changé (audit #18 : avant, 5 écritures par image, même à l'arrêt)
    const driftWas = { cls: null, label: null, cells: [null, null, null] };
    function updateDriftGauge() {
      const P = me.phys, T = TUNING.tiers;
      const on = me.driftDir !== 0;
      const g = on ? P.gauge : 0;
      const lvl = driftLevel();
      const cls = 't-drift' + (on ? ' on lv' + lvl : '');
      if (cls !== driftWas.cls) driftTag.className = driftWas.cls = cls;
      const label = on ? ['Dérapage', 'Turbo', 'Super turbo', 'Ultra turbo'][lvl] : '';
      if (label !== driftWas.label) driftLabel.textContent = driftWas.label = label;
      for (let i = 0; i < 3; i++) {
        const a = i ? T[i - 1] : 0;
        const f = Math.max(0, Math.min(1, (g - a) / (T[i] - a)));
        const tr = `scaleX(${f.toFixed(2)})`;
        if (tr !== driftWas.cells[i]) driftCells[i].firstChild.style.transform = driftWas.cells[i] = tr;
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
        `à-coup    ${(me.jerk || 0).toFixed(0).padStart(5)} m/s³ (pic 0,5 s)`,
      ].join('\n');
    }

    // ---------- réglage du pilotage (F4) ----------
    // Préréglages + curseurs ; tout est gardé dans le navigateur (settings.preset / settings.tune) et ne touche
    // que MA voiture (les bots et le serveur gardent leurs réglages).
    let tuneLive = null, tuneT = 0;
    const tuneInputs = [];
    function buildTune() {
      tuneBox.textContent = '';
      tuneInputs.length = 0;
      const head = el('div', 'hd');
      head.append(el('b', null, 'Pilotage'), el('small', null, 'F4 pour fermer'));
      const pres = el('div', 'pres');
      for (const name of Object.keys(PRESETS)) {
        const b = el('button', (settings.preset || 'Dynamique') === name && !Object.keys(settings.tune || {}).length ? 'on' : '', name);
        b.type = 'button';
        b.onclick = () => { settings.preset = name; settings.tune = {}; applyPreset(name); saveSettings(); buildTune(); };
        pres.append(b);
      }
      const list = el('div', 'list');
      for (const [k, label, min, max, stepV] of TUNING_SLIDERS) {
        const row = el('label', 'row');
        const val = el('span', 'v', '');
        const inp = el('input');
        Object.assign(inp, { type: 'range', min, max, step: stepV, value: TUNING[k], tabIndex: -1 });
        const show = () => { val.textContent = (+TUNING[k]).toFixed(stepV < 0.1 ? 2 : stepV < 1 ? 1 : 0); };
        inp.oninput = () => {
          TUNING[k] = +inp.value;
          settings.tune = { ...(settings.tune || {}), [k]: TUNING[k] };
          show();
          pres.querySelectorAll('button').forEach((x) => x.classList.remove('on'));
        };
        // le curseur ne garde pas le clavier : les flèches pilotent le kart, pas le réglage
        inp.onchange = () => { saveSettings(); inp.blur(); };
        inp.onpointerup = () => inp.blur();
        show();
        row.append(el('span', 'k', label), inp, val);
        list.append(row);
        tuneInputs.push(inp);
      }
      const reset = el('button', 'reset', 'Revenir au préréglage');
      reset.type = 'button';
      reset.onclick = () => { settings.tune = {}; applyPreset(settings.preset || 'Dynamique'); saveSettings(); buildTune(); };
      tuneLive = el('pre', 'live', '');
      tuneBox.append(head, pres, tuneLive, list, reset);
    }
    function toggleTune() {
      tuneBox.hidden = !tuneBox.hidden;
      if (!tuneBox.hidden) { buildTune(); if (document.pointerLockElement) document.exitPointerLock?.(); }
    }
    function updateTune(dt) {
      tuneT += dt;
      if (tuneBox.hidden || !tuneLive || tuneT < 0.1) return;
      tuneT = 0;
      const P = me.phys, deg = (r) => ((r * 180) / Math.PI).toFixed(1).padStart(6);
      const st = { grip: 'adhérence', drift: 'dérapage', recover: 'sortie', spin: 'tête-à-queue' }[P.state] || P.state;
      tuneLive.textContent = [
        `vitesse ${(Math.hypot(P.u, P.v) * 3.6).toFixed(0).padStart(4)} km/h   dérive ${deg(P.beta)}°`,
        `lacet   ${P.r.toFixed(2).padStart(6)} rad/s   à-coup ${(me.jerk || 0).toFixed(0).padStart(5)} m/s³`,
        `état    ${st}${P.dir ? (P.dir > 0 ? ' →' : ' ←') : ''}`,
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

    // Bulles d'aide (audit #14) : premier objet, premier virage serré (« garde Espace »), jauge de boost pleine.
    // Rien pendant que le panneau des commandes est ouvert ; le geste déjà fait efface la bulle à venir.
    let tipShown = null, tipLast = 0;
    function updateTips(now) {
      if (!tips) return;
      const dt = tipLast ? Math.min(0.5, (now - tipLast) / 1000) : 0;
      tipLast = now;
      const racing = startAt && now > startAt && !me.finished && !paused;
      if (racing) {
        if (me.driftDir) tips.learned('drift');
        if (me.item && me.rollT <= 0) tips.want('item');
        const sp = Math.hypot(me.vx, me.vy) * S;
        if (track && me.onRoad && !me.air && sp > 12) {
          const N = track.N, t0 = track.tangents[(me.idx + 8) % N], t1 = track.tangents[(me.idx + 30) % N];
          const bend = Math.abs(wrapA(Math.atan2(t1[1], t1[0]) - Math.atan2(t0[1], t0[0])));
          if (bend > 1.15) tips.want('drift');
        }
        if (me.gauge >= 1 && now > startAt + 5000) tips.want('boost');
      }
      const cur = racing && !helpOn ? tips.step(dt) : null;
      if (cur !== tipShown) {
        tipShown = cur;
        tipBox.textContent = cur ? TIPS[cur](kn) : '';
        tipBox.className = 't-tip' + (cur ? ' on' : '');
      }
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
      const t = me.finished ? me.finishTime : (paused ? pauseAt : now) - startAt;
      lapTxt.textContent = `Tour ${Math.min(laps, Math.max(1, me.lap + 1))}/${laps}`;
      timeTxt.textContent = fmtTime(t);
      const rec = records[TRACKS[trackIndex].name];
      bestTxt.textContent = chrono && ghost ? `Fantôme ${fmtTime(ghost.time)}` : me.best ? `Meilleur tour ${fmtTime(me.best)}` : rec?.lap ? `Record ${fmtTime(rec.lap)}` : '';
      slipBox.style.opacity = me.slipT > 0 ? String(Math.min(1, 0.25 + me.slipT / SLIP_TIME)) : '0';
      slipBox.classList.toggle('full', me.slipT > SLIP_TIME * 0.7);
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
        if (shownItem !== k) { reelAnim?.cancel(); strip.innerHTML = `<i>${iconSvg(k)}</i>`; shownItem = k; }
        itemName.textContent = k === 'bombe' && me.item === 'bombe' ? `Bombe ${Math.ceil(me.bombT)}` : ITEMS[k].name + (me.uses > 1 ? ` ×${me.uses}` : '');
        itemBox.className = 't-item has' + (ITEMS[k].bad ? ' bad' : '') + (k === 'bombe' && me.item === 'bombe' && me.bombT < 2.5 ? ' hot' : '');
        itemBox.style.setProperty('--c', ITEMS[k].color);
      } else { itemBox.className = 't-item'; itemName.textContent = ''; if (shownItem) { reelAnim?.cancel(); strip.innerHTML = ''; shownItem = null; } }
      ink.classList.toggle('on', me.inkT > 0);
      ink.style.opacity = me.inkT > 0 ? String(Math.min(1, me.inkT / 1.2)) : '';
      if (helpAuto && startAt && now > startAt + 8000) { helpOn = false; helpAuto = false; }
      updateTips(now);
      help.className = 't-keys' + (helpOn ? '' : ' hidden') + (now < startAt ? ' intro' : '');
      flash.className = 't-flash' + (me.slowT > 0 ? ' on' : '') + (me.shieldT > 0 ? ' shield' : '');

      rank.replaceChildren();
      all.forEach((x, i) => {
        const li = el('li', x.id === api.me ? 'me' : '');
        const dot = el('i');
        dot.style.background = colorOf(x.id);
        li.append(el('span', 'n', String(i + 1)), dot, el('span', 'nm', (names[x.id] || '?') + (finishedIds.has(x.id) ? ' ✓' : '')));
        if (bots.has(x.id)) li.append(el('span', 'bot', 'ordi'));
        rank.append(li);
      });

      let text = bigText;
      let sub = '';
      let cls = '';
      if (now < startAt) {
        const s = Math.ceil((startAt - now) / 1000);
        text = s > 3 ? TRACKS[trackIndex].name : String(s);
        if (s > 3) { sub = `${laps} tours`; cls = 'title'; } else { cls = 'count'; sub = 'Accélère juste avant « Partez ! » : départ turbo'; }
      } else if (now - startAt < 900 && !me.finished) {
        text = bigText || 'Partez !';
        cls = 'go';
      } else if (me.finished && bigText) {
        text = bigText;
        sub = (me.place ? `${place(me.place)} en ${fmtTime(me.finishTime)}` : fmtTime(me.finishTime)) + (me.raceRecord ? ' · Nouveau record !' : '');
        cls = 'title';
      } else if (me.wrongWay > 0.8) {
        text = 'Mauvais sens !';
        cls = 'warn';
      }
      // spectateur : qui l'on regarde
      if (me.finished && !bigText) {
        specBox.replaceChildren(el('b', null, `Arrivé ${me.place ? place(me.place) : ''} en ${fmtTime(me.finishTime)}${me.raceRecord ? ' · record !' : ''}`), el('span', null, spec === null ? 'Ton pilote fête ça' : `Tu regardes ${names[spec] || '?'}`), el('small', null, '← → pour regarder les autres'));
        specBox.className = 't-spec on';
      } else specBox.className = 't-spec';
      // reconstruit seulement quand le message change (sinon l'animation d'entrée repartirait à chaque image)
      const fx = cls ? cls : text === bigText ? bigFx : '';
      const key = `${fx}|${text}|${sub}`;
      if (key !== bigKey) {
        bigKey = key;
        big.className = `t-big ${fx}${text.length > 16 ? ' long' : ''}`;
        big.style.setProperty('--c', text === bigText && bigC ? bigC : '');
        big.replaceChildren();
        if (text) {
          big.append(el('b', null, text));
          if (sub) big.append(el('small', null, sub));
        }
      }
      drawMini();
    }

    function frame(ts) {
      raf = requestAnimationFrame(frame);
      if (!track || !circuit) return;
      const dt = Math.min(0.1, (ts - (last || ts)) / 1000);
      last = ts;
      // Physique à pas fixe (1/60 s) ; au plus 6 pas par image (si l'onglet a gelé, on ne rattrape pas tout).
      // Chaque pas lit les touches telles qu'elles étaient à son heure.
      let n = 0;
      if (paused) input.reset();
      else {
        n = input.frame(ts, (ks) => {
          Object.assign(keys, ks);
          prevX = me.x; prevY = me.y; prevA = me.a; prevZ = me.z;
          diag?.drive(STEP_DT);
          if (me.auto) autoStep(STEP_DT); else step(STEP_DT);
        });
      }
      // qualité adaptative (pas en test : les captures gardent la même résolution)
      if (!TEST && dt > 0) {
        perfT += dt; perfN++;
        if (perfT >= 2) {
          const fps = perfN / perfT;
          perfT = 0; perfN = 0;
          if (fps < 45 && quality > 0.6) { quality = Math.max(0.6, quality - 0.15); perfGood = 0; resize(); }
          else if (fps > 57 && quality < 1 && ++perfGood >= 3) { quality = Math.min(1, quality + 0.1); perfGood = 0; resize(); }
        }
      }
      if (spec !== null && !others.has(spec)) spec = null; // kart suivi parti
      // Affichage interpolé entre les deux derniers pas : mouvement fluide à 75, 120, 144 Hz…
      const al = paused ? 1 : input.alpha(ts);
      let dA = me.a - prevA;
      dA = Math.atan2(Math.sin(dA), Math.cos(dA));
      if (Math.hypot(me.x - prevX, me.y - prevY) > 200) { prevX = me.x; prevY = me.y; camAng = null; } // téléportation : la caméra se replace d'un coup
      view.x = prevX + (me.x - prevX) * al;
      view.y = prevY + (me.y - prevY) * al;
      view.a = prevA + dA * al;
      view.z = prevZ + (me.z - prevZ) * al;
      // correction du serveur : on part de là où l'on se voyait et l'écart s'efface en douceur
      if (fixT > 0 && fixOff) {
        const w = fixT / FIX_FADE, k = w * w * (3 - 2 * w);
        view.x += fixOff[0] * k; view.y += fixOff[1] * k; view.a += fixOff[2] * k; view.z += fixOff[3] * k;
        fixT = Math.max(0, fixT - dt);
      }

      // contre-la-montre : on enregistre ce tour et l'on rejoue le meilleur au même temps du tour
      if (chrono && me.started && !me.finished && !paused) {
        const lt = Date.now() - me.lapStart;
        ghostRec.add(lt, me.x, me.y, me.z, me.a);
        const g = ghostAt(ghost, lt);
        ghostCar.visible = !!g;
        if (g) { ghostCar.position.set(g.x * S, g.z, g.y * S); ghostCar.rotation.y = yawOf(g.a); }
      } else if (ghostCar) ghostCar.visible = false;

      // ma voiture
      const P = me.phys;
      myCar.root.position.set(view.x * S, view.z, view.y * S);
      myCar.root.rotation.order = 'YXZ';
      myCar.root.rotation.y = yawOf(view.a) + me.spinA;
      // tangage (pente, saut) et roulis (dévers) du kart : ressort amorti (suspension), sans à-coup
      const vis = me.vis || (me.vis = { pitch: me.pitch || 0, roll: me.roll || 0, pv: 0, rv: 0 });
      kartVisual(me, vis, dt);
      me.pitch = vis.pitch; me.roll = vis.roll;
      // petit saut visuel à l'entrée du dérapage (la physique, elle, reste au sol)
      if (me.hopT > 0) { me.hopT = Math.max(0, me.hopT - dt); myCar.root.position.y += Math.sin(Math.PI * (1 - me.hopT / HOP_TIME)) * 0.16; }
      myCar.root.rotation.x = me.pitch;
      myCar.root.rotation.z = me.roll + (me.trickT > 0 ? (1 - me.trickT / TRICK_TIME) * Math.PI * 2 : 0);
      // inclinaison de la caisse : accélérations filtrées (ressort amorti) pour ne pas trembler
      const lean = me.lean || (me.lean = { s: 0, sv: 0, a: 0, av: 0 });
      lean.sv += (120 * (me.slip - lean.s) - 2 * 0.85 * 11 * lean.sv) * Math.min(dt, 1 / 30); lean.s += lean.sv * Math.min(dt, 1 / 30);
      lean.av += (120 * (me.accel - lean.a) - 2 * 0.85 * 11 * lean.av) * Math.min(dt, 1 / 30); lean.a += lean.av * Math.min(dt, 1 / 30);
      myCar.animate(P.u, me.steer, lean.s, lean.a, dt, { drift: me.driftDir ? driftLevel() + 1 : 0, boost: me.boostT > 0, shield: me.shieldT > 0, cheer: me.finished });
      // fumée, traces, crissement : selon l'angle de dérive des roues arrière
      const slide = Math.min(1, Math.max(Math.abs(P.slipR) - 0.08, me.driftDir ? Math.abs(P.beta) : 0) * 1.6);
      driftFx.update({ x: view.x * S, y: view.z, z: view.y * S, air: me.air, a: view.a, vx: me.vx * S, vz: me.vy * S, speed: Math.hypot(P.u, P.v), slide: me.spinT > 0 ? 0.6 : slide, lvl: me.driftDir && Math.hypot(P.u, P.v) > 3 ? driftLevel() + 1 : 0 }, dt);

      // les autres karts (interpolés), carapaces, confettis
      drawOthers(dt);
      drawRockets();
      drawConfetti(dt);

      placeCamera(false, dt);
      // tests seulement (?fpstest) : caméra libre pour les captures vues du ciel
      const ov = TEST && window.__turbo?.camOverride;
      if (ov) { camera.position.set(ov[0], ov[1], ov[2]); camera.lookAt(ov[3], ov[4], ov[5]); }
      circuit.followSun(view.x * S, view.y * S, dt, view.z || 0);
      drawHazards(dt);
      renderer.render(circuit.scene, camera);
      screenStep(dt, speed3d());
      updateDriftGauge();
      // anneau de la touche R (écrit seulement quand il change)
      const rk = me.resetHold > 0 ? Math.min(1, me.resetHold / RESET_HOLD) : 0, rq = Math.round(rk * 50);
      if (rq !== resetShown) { resetShown = rq; resetRing.classList.toggle('on', rq > 0); resetRing.style.setProperty('--k', String(rq / 50)); }
      if (debugOn) updateDebug(dt);
      updateTune(dt);
      diag?.frame(dt, n);
      hudTimer += dt;
      if (hudTimer > 0.1) { hudTimer = 0; updateHud(); }
    }
    raf = requestAnimationFrame(frame);

    // État envoyé 20 fois par seconde : position, vitesse (pour l'interpolation chez les autres) et
    // drapeaux d'état : 1 dérapage, 2-4 palier, 8 turbo, 16 bouclier, 32 tête-à-queue, 64 figure, 128 méga, 256 aspiration.
    function myFlags() {
      return (me.driftDir ? 1 | (Math.min(3, me.phys.tier) << 1) : 0) | (me.boostT > 0 ? 8 : 0) | (me.shieldT > 0 ? 16 : 0)
        | (me.spinT > 0 ? 32 : 0) | (me.trickT > 0 ? 64 : 0) | (me.megaT > 0 ? 128 : 0) | (me.slipT > 0.3 ? 256 : 0);
    }
    function posMsg(a = 'pos') {
      return { a, x: Math.round(me.x * 10) / 10, y: Math.round(me.y * 10) / 10, ang: Math.round(me.a * 1000) / 1000, p: Math.round(progress() * 1000) / 1000, z: Math.round(me.z * 10) / 10, vx: Math.round(me.vx), vy: Math.round(me.vy), f: myFlags(), ct: Math.round(performance.now()) };
    }
    sendTimer = setInterval(() => {
      if (track && !paused) api.send(posMsg());
    }, 50);

    // ---------- pause et réglages ----------
    const solo = () => grid.filter((id) => !bots.has(id)).length <= 1;
    function slider(label, min, max, stepV, value, fmt, onInput) {
      const row = el('label', 'row');
      const out = el('output', null, fmt(value));
      const inp = el('input');
      Object.assign(inp, { type: 'range', min, max, step: stepV, value });
      inp.addEventListener('input', () => { const v = Number(inp.value); out.textContent = fmt(v); onInput(v); });
      row.append(el('span', null, label), inp, out);
      return row;
    }
    const pct = (v) => `${Math.round(v * 100)} %`;
    function buildPauseMenu() {
      const card = el('div', 'card');
      const note = el('p', 'note');
      const resume = el('button', 't-btn primary', 'Reprendre');
      resume.addEventListener('click', () => closeMenu());
      const camSel = el('select');
      ['Derrière', 'Plus loin', 'Capot'].forEach((t, i) => { const o = el('option', null, t); o.value = String(i); camSel.append(o); });
      camSel.value = String(camMode);
      camSel.addEventListener('change', () => { camMode = Number(camSel.value); camDist = null; settings.cam = camMode; saveSettings(); });
      const camRow = el('label', 'row');
      camRow.append(el('span', null, 'Caméra'), camSel);
      // Réduire les effets : flashs, pulsations, secousses, lignes de vitesse (suit prefers-reduced-motion par défaut)
      const calmBox = el('input');
      calmBox.type = 'checkbox';
      calmBox.checked = isCalm();
      calmBox.addEventListener('change', () => { settings.calm = calmBox.checked; scrFx.setCalm(settings.calm); saveSettings(); });
      const calmRow = el('label', 'row check');
      calmRow.append(el('span', null, 'Réduire les effets (flashs, secousses)'), calmBox);
      // touches : clic sur une action, puis appui sur la nouvelle touche (Échap annule)
      const keysBtn = el('button', 't-btn', 'Touches');
      const keysBox = el('div', 't-binds');
      keysBox.hidden = true;
      const keysMsg = el('p', 'note');
      let waiting = null;
      const renderBinds = () => {
        keysBox.replaceChildren(el('p', 'note', 'Clique sur une action puis appuie sur sa nouvelle touche. Les flèches marchent toujours.'));
        for (const [a, label] of ACTIONS) {
          const b = el('button', 'bind' + (waiting === a ? ' is-wait' : ''));
          b.append(el('span', null, label), el('kbd', null, waiting === a ? '…' : keyNames.name(binds[a])));
          b.addEventListener('click', () => { waiting = waiting === a ? null : a; keysMsg.textContent = waiting ? 'Appuie sur une touche (Échap : annuler).' : ''; renderBinds(); });
          keysBox.append(b);
        }
        const reset = el('button', 't-btn', 'Par défaut');
        reset.addEventListener('click', () => { applyBinds({ ...DEFAULTS }); keysMsg.textContent = 'Touches d’origine remises.'; });
        keysBox.append(keysMsg, reset);
      };
      const applyBinds = (b) => { binds = b; KEYMAP = keymap(b); saveBinds(b); waiting = null; renderBinds(); renderHelp(); setResetLabel(); };
      bindKey = (e) => {
        if (!waiting || pauseBox.hidden) return;
        e.preventDefault(); e.stopImmediatePropagation();
        if (e.code === 'Escape') { waiting = null; keysMsg.textContent = ''; renderBinds(); return; }
        const r = assign(binds, waiting, e.code);
        if (r.ok) { applyBinds(r.binds); keysMsg.textContent = 'C’est noté.'; } else keysMsg.textContent = r.why;
      };
      keysBtn.addEventListener('click', () => { keysBox.hidden = !keysBox.hidden; waiting = null; keysMsg.textContent = ''; renderBinds(); });
      renderBinds();
      const quit = el('button', 't-btn ghost', 'Quitter la partie');
      quit.addEventListener('click', () => api.leave());
      card.append(
        el('h2', null, 'Pause'), note, resume,
        slider('Sensibilité souris', 0.3, 2, 0.05, settings.sens, (v) => `× ${v.toFixed(2)}`, (v) => { settings.sens = v; saveSettings(); }),
        slider('Musique', 0, 1, 0.05, settings.music, pct, (v) => { settings.music = v; music?.setVolume(v); saveSettings(); }),
        slider('Effets sonores', 0, 1, 0.05, settings.sfx, pct, (v) => { settings.sfx = v; driftFx?.sound.setVolume(v); saveSettings(); }),
        slider('Champ de vision', 55, 85, 1, fovBase(), (v) => `${Math.round(v)}°`, (v) => { settings.fov = v; saveSettings(); }),
        camRow, calmRow, keysBtn, keysBox, quit,
      );
      pauseBox.append(card);
      pauseBox.addEventListener('pointerdown', (e) => { if (e.target === pauseBox) closeMenu(); });
      return { note, camSel };
    }
    let bindKey = null;
    const pauseUi = buildPauseMenu();
    window.addEventListener('keydown', bindKey, true); // avant les touches du jeu (capture)
    function openMenu() {
      if (menuOpen) return;
      menuOpen = true;
      blur();
      look.drag = false;
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      pauseUi.camSel.value = String(camMode);
      const stop = solo() && !me.finished;
      pauseUi.note.textContent = stop ? 'La course est arrêtée.' : 'La course continue pendant que tu règles !';
      pauseBox.hidden = false;
      if (stop) {
        paused = true;
        pauseAt = Date.now();
        pauseSrv = srvNow();
        api.send({ a: 'pause', on: true });
        music?.stop();
        driftFx?.sound.mute();
      }
    }
    function closeMenu() {
      if (!menuOpen) return;
      menuOpen = false;
      pauseBox.hidden = true;
      if (paused) {
        // le chronomètre reprend où il était (le serveur confirme avec « resume »)
        const delta = Date.now() - pauseAt;
        startAt += delta;
        me.lapStart += delta;
        const dS = srvNow() - pauseSrv;
        for (const r of rockets.values()) r.at += dS;
        paused = false;
        api.send({ a: 'pause', on: false });
        music?.start(trackIndex);
      }
    }
    const togglePause = () => (menuOpen ? closeMenu() : openMenu());
    pauseBtn.addEventListener('click', () => togglePause());

    // ---------- vote du circuit ----------
    const thumbs = new Map();
    function trackThumb(k) {
      if (thumbs.has(k)) return thumbs.get(k);
      const t = buildTrack(TRACKS[k]);
      const c = document.createElement('canvas');
      c.width = 200; c.height = 130;
      const g = c.getContext('2d'), b = t.box, pad = 14;
      const sc = Math.min((c.width - pad * 2) / (b.maxX - b.minX), (c.height - pad * 2) / (b.maxY - b.minY));
      const ox = (c.width - (b.maxX - b.minX) * sc) / 2 - b.minX * sc, oy = (c.height - (b.maxY - b.minY) * sc) / 2 - b.minY * sc;
      g.setTransform(sc, 0, 0, sc, ox, oy);
      g.lineJoin = 'round';
      g.beginPath();
      t.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.closePath();
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 16 / sc; g.stroke();
      g.strokeStyle = '#fff'; g.lineWidth = 9 / sc; g.stroke();
      if (t.sc) {
        g.beginPath();
        t.sc.pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
        g.setLineDash([10 / sc, 8 / sc]); g.strokeStyle = '#ffd678'; g.lineWidth = 5 / sc; g.stroke(); g.setLineDash([]);
      }
      g.fillStyle = '#c8ff3d';
      g.beginPath(); g.arc(t.pts[0][0], t.pts[0][1], 7 / sc, 0, 7); g.fill();
      const url = c.toDataURL();
      thumbs.set(k, url);
      return url;
    }
    function renderVote() {
      const v = voteState;
      if (!v) return;
      const mine = v.votes?.[api.me];
      const card = el('div', 'card');
      const timer = el('p', 'timer');
      card.append(el('h2', null, 'Choisis le circuit'), timer);
      const list = el('div', 'tracks');
      const who = (k) => Object.entries(v.votes || {}).filter(([, kk]) => kk === k).map(([id]) => v.names?.[id] || '?');
      const addCard = (k, title, art, recTxt) => {
        const b = el('button', 'tv' + (mine === k ? ' on' : ''));
        b.append(art, el('b', null, title));
        if (recTxt) b.append(el('small', null, recTxt));
        const w = who(k);
        if (w.length) b.append(el('span', 'who', w.join(', ')));
        b.addEventListener('click', () => api.send({ a: 'vote', k }));
        list.append(b);
      };
      TRACKS.forEach((T, k) => {
        const img = el('img');
        img.src = trackThumb(k);
        img.alt = '';
        const rec = records[T.name];
        addCard(k, T.name, img, rec?.lap ? `Record : ${fmtTime(rec.lap)}` : '');
      });
      addCard(-1, 'Au hasard', el('div', 'rnd', '?'), '');
      card.append(list);
      // adversaires ordinateur (l'hôte choisit)
      const botRow = el('div', 'bots');
      if (v.host === api.me && v.maxBots > 0) {
        const out = el('output', null, String(v.bots));
        const inp = el('input');
        Object.assign(inp, { type: 'range', min: 0, max: v.maxBots, step: 1, value: v.bots });
        inp.addEventListener('input', () => { out.textContent = inp.value; });
        inp.addEventListener('change', () => api.send({ a: 'bots', n: Number(inp.value) }));
        botRow.append(el('span', null, 'Adversaires ordinateur'), inp, out);
      } else botRow.append(el('span', null, v.bots ? `Adversaires ordinateur : ${v.bots}` : "Pas d'adversaire ordinateur"));
      card.append(botRow);
      // niveau de l'ordinateur : l'hôte choisit (mémorisé pour ses prochaines parties), les autres le voient
      if (v.bots > 0 || (v.host === api.me && v.maxBots > 0)) {
        const lvRow = el('div', 'bots levels');
        const cur = BOT_LEVELS[v.level] ? v.level : 'normal';
        lvRow.append(el('span', null, 'Niveau'));
        if (v.host === api.me) {
          const seg = el('div', 'seg');
          seg.setAttribute('role', 'radiogroup');
          seg.setAttribute('aria-label', "Niveau de l'ordinateur");
          for (const [k, L] of Object.entries(BOT_LEVELS)) {
            const b = el('button', k === cur ? 'on' : '', L.label);
            b.type = 'button';
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(k === cur));
            b.addEventListener('click', () => { localStorage.setItem('turbo-bot-level', k); api.send({ a: 'level', v: k }); });
            seg.append(b);
          }
          lvRow.append(seg);
        } else lvRow.append(el('b', null, BOT_LEVELS[cur].label));
        card.append(lvRow);
      }
      voteBox.replaceChildren(card);
      const tick = () => {
        const left = Math.max(0, Math.ceil((v.endsIn - (Date.now() - v.recvAt)) / 1000));
        timer.textContent = mine === undefined ? `Vote : ${left} s` : `Vote enregistré · départ dans ${left} s au plus`;
      };
      tick();
      clearInterval(voteTimer);
      voteTimer = setInterval(tick, 250);
    }

    if (TEST) window.__turbo = { scrFx, get view() { return view; }, me, keys, others, oils, rockets, look, camera, burst, get spec() { return spec; }, get paused() { return paused; }, get quality() { return quality; }, get startAt() { return startAt; }, get pauseSrv() { return pauseSrv; }, srvNow, togglePause, showLapMsg, finishNow() { me.lap = laps; onMyLap(); }, get hz() { return hz; }, get critT() { return critT; }, get crateT() { return crateT; }, applyCrate, get scene() { return circuit?.scene; }, get track() { return track; }, get camMode() { return camMode; }, setCam(m) { camMode = m; camDist = null; }, get occluders() { return occluders; }, get camPull() { return camPull; }, occlusionLimit };

    return {
      keepOnEnd: true, // app.js laisse la course tourner derrière l'écran de fin
      ended() {
        if (over || !track) return;
        over = true;
        clearInterval(sendTimer); // la partie n'existe plus côté serveur
        paused = false; menuOpen = false; pauseBox.hidden = true;
        hud.classList.add('over');
        if (document.pointerLockElement === canvas) document.exitPointerLock();
        startAuto();
        for (const o of others.values()) {
          const nr = nearest(track, o.x, o.y), b = createBot(track, 0, { skill: 0.85 });
          placeAt(b, track, nr.i, Math.max(-track.W * 0.8, Math.min(track.W * 0.8, nr.lat)));
          Object.assign(b, { a: o.a, vx: o.vx || 0, vy: o.vy || 0, phys: createCar(o.a) });
          o.bot = b;
        }
      },
      onMessage(d) {
        if (d.type === 'vote') {
          voteState = { ...d, recvAt: Date.now() };
          voteBox.hidden = false;
          // en test seulement : ?track=N vote tout seul, ?bots=N règle l'ordinateur
          // (et en mode diagnostic : vote « Au hasard » si aucun circuit n'est donné)
          // l'hôte retrouve le niveau d'ordinateur qu'il avait choisi la dernière fois
          if (d.host === api.me && !levelSent) {
            levelSent = true;
            const q = new URLSearchParams(location.search);
            const want = (TEST || DIAG) && q.has('level') ? q.get('level') : localStorage.getItem('turbo-bot-level');
            if (want && BOT_LEVELS[want] && want !== d.level) api.send({ a: 'level', v: want });
          }
          if ((TEST || DIAG) && !testVoted) {
            testVoted = true;
            const q = new URLSearchParams(location.search);
            if (q.has('bots') && d.host === api.me) api.send({ a: 'bots', n: Number(q.get('bots')) });
            if (q.has('track')) api.send({ a: 'vote', k: Number(q.get('track')) % TRACKS.length });
            else if (DIAG) api.send({ a: 'vote', k: -1 });
          }
          renderVote();
        } else if (d.type === 'init') {
          const first = !track;
          voteBox.hidden = true;
          clearInterval(voteTimer);
          trackIndex = d.track;
          track = buildTrack(TRACKS[trackIndex]);
          chrono = !!d.chrono;
          if (chrono && !ghost) ghost = loadGhost(trackIndex);
          bots = new Set(d.bots || []);
          if (d.srvT != null) clock.set(d.srvT, performance.now());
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
            me.started = true;
            me.lapStart = Date.now();
            prevX = me.x; prevY = me.y; prevA = me.a; prevZ = me.z;
          } else {
            placeOnGrid();
          }
          if (finishedIds.has(api.me)) { me.finished = true; me.place = finishedIds.get(api.me); startAuto(); }
          if (first) setupWorld();
          if (DIAG && !diag) {
            diag = createDiag({
              me, keys, others, camera,
              track: () => track, startAt: () => startAt, hz: () => hz, paused: () => paused, solo, togglePause,
              spec: () => spec, cycleSpec, quality: () => quality, view: () => view, clockOff: () => clock.off ?? 0,
              trackName: () => TRACKS[trackIndex].name, isFinished: (o) => [...finishedIds.keys()].some((id) => others.get(id) === o),
            });
          }
          else if (music && !paused) music.start(trackIndex);
          for (const [id, x, y, z, k] of d.oils || []) addOil(id, x, y, null, z || 0, k);
          for (const [k, until] of d.crates || []) applyCrate(k, until, null);
          for (const [k, until] of d.cubes || []) applyCube(k, until);
          for (const r of d.rockets || []) addRocket(r.id, r);
        } else if (d.type === 'cars') {
          // horloge du serveur : on garde l'écart le plus favorable (le paquet le moins retardé),
          // on suit lentement les dérives, et l'on repart de zéro après un gros saut
          clock.update(d.t, performance.now());
          diag?.net(d.t);
          const seen = new Set(), arrive = srvNow();
          for (const [id, x, y, a, p, z = 0, vx = 0, vy = 0, f = 0, ts = d.t] of d.c) {
            if (id === api.me) continue;
            seen.add(id);
            let o = others.get(id);
            if (!o) { o = { x, y, a, z, vx, vy, f, buf: [] }; others.set(id, o); }
            o.p = p;
            pushSample(o, ts, x, y, a, z, vx, vy, f, arrive);
          }
          for (const [id, o] of others) {
            if (seen.has(id)) continue;
            if (o.car) { circuit.scene.remove(o.car.root); o.car.dispose(); o.tag.material.map.dispose(); o.tag.material.dispose(); }
            others.delete(id);
          }
        } else if (d.type === 'fix') {
          diag?.on('fix');
          // le serveur a refusé un déplacement impossible : retour à la dernière position acceptée.
          // À l'écran, le kart glisse vers sa nouvelle place en 0,12 s au lieu de sauter.
          const da = Math.atan2(Math.sin(view.a - d.a), Math.cos(view.a - d.a));
          if (Math.hypot(view.x - d.x, view.y - d.y) < 400) { fixOff = [view.x - d.x, view.y - d.y, da, view.z - (d.z || 0)]; fixT = FIX_FADE; }
          me.x = d.x; me.y = d.y; me.a = d.a; me.z = d.z || 0;
          me.vx = me.vy = 0; me.vz = 0; me.air = false; me.gPrev = me.z; me.sc = false;
          me.phys.u = 0; me.phys.v = 0; me.phys.r = 0; me.phys.a = me.a; me.phys.Ff = me.phys.Fr = 0; me.lastU = 0;
          me.idx = nearest(track, me.x, me.y).i;
          prevX = me.x; prevY = me.y; prevA = me.a; prevZ = me.z;
        } else if (d.type === 'resume') {
          const ns = Date.now() + d.startIn;
          me.lapStart += ns - startAt;
          startAt = ns;
        } else if (d.type === 'rocket') {
          if (d.by === api.me) diag?.on('rocketBack');
          if (d.to === api.me && !me.finished) showBig(`${ITEMS[d.k].name} sur toi !`, 1400, ITEMS[d.k].color, 'hit');
          addRocket(d.id, d, true);
        } else if (d.type === 'rocketGone') {
          const r = rockets.get(d.id);
          if (r) {
            const p = rocketAt(track, r, (srvNow() - r.at) / 1000);
            burst(p.x * S, p.h, p.y * S, r.k);
            removeRocket(d.id);
          }
          if (d.dodged === api.me) { showBig('Esquivé !', 1100, '#4ade80'); driftFx?.sound.chime(3); }
          if (d.hit === api.me && homing(d) && !me.finished) shellHit(d.k); // chercheuse, royale : le serveur l'a décidé
        } else if (d.type === 'oil') {
          addOil(d.id, d.x, d.y, d.by, d.z || 0, d.k);
        } else if (d.type === 'cube') {
          applyCube(d.k, d.until);
        } else if (d.type === 'crate') {
          applyCrate(d.k, d.until, d.by);
        } else if (d.type === 'oilGone') {
          removeOil(d.id);
        } else if (d.type === 'bomb') {
          if (d.to === api.me && !me.finished) {
            if (me.shieldT > 0) shieldBlock();
            else {
              // la bombe remplace l'objet qu'on avait ; pas de renvoi immédiat
              me.item = 'bombe'; me.uses = 1; me.rollT = 0; me.bombT = Math.max(2.5, d.t || 4); me.bombGrace = 1;
              showBig(`${d.name} t'a refilé la bombe !`, 1500, '#ff3b3b', 'hit');
              vib([60, 40, 60]);
            }
          } else if (d.from !== api.me) api.toast(`${d.name} a refilé la bombe à ${d.toName} !`);
        } else if (d.type === 'zap') {
          if (d.from === api.me) { api.toast('Éclair lancé sur les karts devant toi !'); scrFx.zapOut(); driftFx?.sound.play('eclair', 0.5, 1.2); }
          else {
            const o = others.get(d.from);
            if (!me.finished && o && progress() > (o.p || 0)) {
              diag?.on('hit', 'éclair');
              if (spinOut(0.8)) { me.slowT = 2.5; showBig('Éclair !', 1200, '#ffd23f', 'hit'); scrFx.zap(); driftFx?.sound.play('eclair', 0.7); shake = Math.max(shake, 0.8); vib([40, 30, 40, 30, 80]); }
            }
          }
        } else if (d.type === 'finish') {
          finishedIds.set(d.id, d.place);
          if (d.id === api.me) {
            diag?.on('srvFinish', { place: d.place, time: d.time });
            me.place = d.place;
            me.finishTime = d.time;
          } else if (!d.bot || d.place === 1) {
            api.toast(`${d.name}${d.bot ? ' (ordi)' : ''} a fini ${place(d.place)} !`);
          }
        }
      },
      unmount() {
        cancelAnimationFrame(raf);
        diag?.dispose();
        window.removeEventListener('keydown', askFullscreen, true);
        window.removeEventListener('pointerdown', askFullscreen, true);
        document.documentElement.classList.remove('turbo-on');
        if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {});
        clearInterval(sendTimer);
        clearInterval(voteTimer);
        clearTimeout(bigTimer);
        clearTimeout(lapMsgTimer);
        music?.dispose();
        for (const id of [...rockets.keys()]) removeRocket(id);
        for (const c of confetti) { c.pts.geometry.dispose(); c.pts.material.dispose(); }
        if (rocketParts) { for (const g of rocketParts.geos) g.dispose(); for (const m of [rocketParts.rimMat, ...Object.values(rocketParts.mats).flat()]) m.dispose(); }
        ro.disconnect();
        window.removeEventListener('keydown', kd);
        window.removeEventListener('keydown', bindKey, true);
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

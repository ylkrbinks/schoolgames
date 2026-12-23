// Interface principale : accueil, salon d'attente, lancement des jeux.
import * as net from './net.js';
import { loadLook } from './games/fps/skins.js';
import { DEMO } from '../ui/demo-data.js';
import { mountSalon } from '../ui/salon.js';
import { MAPS, MODES, mapsForMode } from './games/fps/shared.js';
import { SEAT_COLORS } from './colors.js';
import cartes from './games/cartes.js';
import bombe from './games/bombe.js';
import { applyPrefs, setPref, getPref, mountBackground, bindSounds, bindTabs, hydrateIcons } from '../ui/ui-kit.js';
import { sfx, setVolume, getVolume } from '../ui/ui-sfx.js';
import { mountTour } from '../ui/tour.js';

applyPrefs();
mountBackground(document.getElementById('bg'), { shapes: 10, seed: 5 });
hydrateIcons();
for (const id of ['home', 'lobby', 'modal']) bindSounds(document.getElementById(id));
bindSounds(document.querySelector('.game-bar'));

const GAMES = {
  // partie rapide : 2 à 8 (pas d'ordinateurs) ; partie privée : 1 à 8, contre l'ordinateur si on veut (priv)
  cartes: { name: 'Chromo', color: 'r', desc: 'Pose la bonne couleur ou le bon symbole, vide ta main en premier.', players: '2 à 8', min: 2, max: 8, module: cartes,
    priv: { desc: 'Pose la bonne couleur ou le bon symbole, vide ta main en premier. Seul : contre l’ordinateur.', players: '1 à 8' } },
  bombe: { name: 'Bombe à mots', color: 'b', desc: 'Écris un mot qui contient les lettres de la bombe avant la fin du temps.', players: '1 à 8', min: 1, max: 8, module: bombe },
  course: { name: 'Turbo', color: 'v', desc: 'Course de karts en 3D : boost, dérapages, objets, 6 circuits.', players: '1 à 8', min: 1, max: 8, module: lazy(() => import('./games/course.js')) },
  fps: { name: 'Arène', color: 'j', desc: 'FPS sur ordinateur : duel, équipes ou chacun pour soi. 9 cartes, 3 classes. Seul : entraînement.', players: '1 à 8', min: 1, max: 8, module: lazy(() => import('./games/fps.js')) },
};

// Jeu chargé seulement quand on le lance (les jeux en 3D pèsent lourd).
function lazy(loader) {
  return {
    mount(root, api) {
      let inst = null;
      let queue = [];
      let dead = false;
      const wait = document.createElement('div');
      wait.className = 'loading';
      wait.textContent = 'Chargement…';
      root.append(wait);
      loader().then((m) => {
        if (dead) return;
        wait.remove();
        inst = m.default.mount(root, api);
        for (const d of queue) inst.onMessage(d);
        queue = null;
      }).catch((e) => {
        console.error(e);
        wait.textContent = 'Erreur de chargement du jeu. Recharge la page.';
      });
      return {
        onMessage(d) { if (inst) inst.onMessage(d); else queue?.push(d); },
        unmount() { dead = true; inst?.unmount(); },
        get keepOnEnd() { return !!inst?.keepOnEnd; },
        ended() { inst?.ended?.(); },
      };
    },
  };
}

const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
};

// Le jeton identifie ce joueur dans cet onglet (pour revenir dans la partie après un rechargement).
let token = sessionStorage.getItem('token');
if (!token) {
  token = Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  sessionStorage.setItem('token', token);
}

const state = { me: null, room: null, code: sessionStorage.getItem('code'), game: null, gameId: null };

// ---------- petits utilitaires d'affichage ----------
let toastTimer;
export function toast(msg, ms = 2500) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), ms);
}

let lobbySeen = null; // joueurs vus au dernier affichage du salon (pour les sons d'arrivée et de départ)
function show(screen) {
  // l'accueil et le salon arrivent avec une petite animation, seulement quand on change d'écran
  if (screen !== 'game' && $(screen).classList.contains('hidden')) {
    const sc = $(screen);
    sc.classList.remove('screen-in'); void sc.offsetWidth; sc.classList.add('screen-in');
    const end = (e) => { if (e.target !== sc) return; sc.classList.remove('screen-in'); sc.removeEventListener('animationend', end); };
    sc.addEventListener('animationend', end);
  }
  if (screen === 'home') { lobbySeen = null; document.body.dataset.game = picked; } // de retour à l'accueil : le prochain salon repart de zéro
  // partie finie d'un jeu qui continue (Turbo) : le jeu reste visible derrière l'écran de fin
  for (const id of ['home', 'lobby', 'game']) $(id).classList.toggle('hidden', id !== screen && !(id === 'game' && state.gameOver));
  document.body.classList.toggle('game-over', !!state.gameOver && screen === 'lobby');
  document.body.classList.toggle('in-game', screen === 'game');
  $('btn-home').classList.toggle('hidden', screen !== 'lobby'); // l'accueil a son propre en-tête
}

// Petite fenêtre de choix : actions = [{ label, cls, fn, disabled, note }]
function ask(title, text, actions) {
  $('modal-title').textContent = title;
  $('modal-text').textContent = text;
  const box = $('modal-actions');
  box.replaceChildren();
  const close = () => $('modal').classList.add('hidden');
  for (const a of actions) {
    const b = el('button', 'btn ' + (a.cls || ''), a.label);
    b.disabled = !!a.disabled;
    if (a.note) b.title = a.note;
    b.onclick = () => { close(); a.fn?.(); };
    box.append(b);
  }
  $('modal').classList.remove('hidden');
  document.exitPointerLock?.();
}
$('modal').addEventListener('click', (e) => { if (e.target === $('modal')) $('modal').classList.add('hidden'); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('modal').classList.add('hidden'); });

// ---------- venue de l'accueil de l'Arène (arene.html) ----------
// #arene-jouer : partie rapide · #arene-mode : partie privée réglée sur l'Arène (mode + carte) · #arene-code-12345 : rejoindre
// #arene-quick-ffa-x : partie rapide (mode, carte ou x = au hasard) · #arene-prive-duel-1 : partie privée réglée
function parseIntent(h) {
  let m = h.match(/^#arene-(quick|prive)-(duel|equipes|ffa)-(x|\d{1,2})$/);
  if (m) return { t: m[1], mode: m[2], map: m[3] };
  m = h.match(/^#arene-(jouer|mode|code-(\d{5}))$/);
  if (!m) return null;
  return m[2] ? { t: 'code', code: m[2] } : m[1] === 'jouer' ? { t: 'quick', mode: 'ffa', map: 'x' } : { t: 'prive', mode: null, map: 'x' };
}
let intent = localStorage.getItem('pseudo') ? parseIntent(location.hash) : null;
let setup = null; // partie privée à régler une fois créée : { gameId, opts: [[clé, valeur]] }
const fromArena = () => sessionStorage.getItem('arena') === '1';
function backToArena() { location.href = 'arene.html'; }

// ---------- accueil : d'abord le prénom, ensuite les onglets Jouer / Amis / Paramètres ----------
$('pseudo').value = localStorage.getItem('pseudo') || '';
const hashCode = location.hash.replace('#', '');
if (/^\d{5}$/.test(hashCode)) $('code').value = hashCode;

let openTab = () => {};
function step(name) {
  $('step-name').classList.toggle('hidden', name !== 'name');
  $('step-play').classList.toggle('hidden', name !== 'play');
  for (const id of ['me-chip', 'home-tabs']) $(id).classList.toggle('hidden', name !== 'play');
  if (name === 'play') {
    const p = localStorage.getItem('pseudo') || '';
    $('hello-name').textContent = p;
    $('me-av').textContent = p.slice(0, 1).toUpperCase();
    $('rename').value = p;
  } else $('pseudo').focus();
}
$('btn-next').onclick = () => {
  const p = $('pseudo').value.trim();
  if (!p) { toast('Écris ton prénom !'); $('pseudo').focus(); return; }
  localStorage.setItem('pseudo', p);
  step('play');
  if (/^\d{5}$/.test($('code').value)) $('btn-join').focus();
};
$('pseudo').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btn-next').click(); });
$('me-chip').onclick = () => { openTab('params'); $('rename').focus(); $('rename').select(); };
function rename() {
  const p = $('rename').value.trim();
  if (!p) { toast('Écris ton prénom !'); $('rename').focus(); return; }
  localStorage.setItem('pseudo', p);
  $('pseudo').value = p;
  step('play');
  toast('C’est noté, ' + p + ' !');
}
$('btn-rename').onclick = rename;
$('rename').addEventListener('keydown', (e) => { if (e.key === 'Enter') rename(); });
step(localStorage.getItem('pseudo') ? 'play' : 'name');

// Prénom à utiliser pour jouer : celui déjà donné, sinon celui tapé à l'accueil
function pseudo() {
  const p = (localStorage.getItem('pseudo') || $('pseudo').value).trim();
  if (!p) { step('name'); toast('Écris d’abord ton prénom.'); return null; }
  if (!localStorage.getItem('pseudo')) { localStorage.setItem('pseudo', p); step('play'); }
  return p;
}

// Onglets : « Jouer » ferme les panneaux de droite (Amis, Paramètres, cartes de l'Arène), un seul ouvert à la fois
const tabList = $('home-tabs');
const showPage = (id) => { for (const pg of document.querySelectorAll('.tab-page')) pg.classList.toggle('hidden', pg.dataset.page !== id); };
bindTabs(tabList, showPage);
openTab = (id) => tabList.querySelector(`[data-tab="${id}"]`).click();
if (/^\d{5}$/.test(hashCode) && localStorage.getItem('pseudo')) $('btn-join').focus();
mountTour($('home'));

// Jeux qui demandent un clavier et une souris : sur un écran tactile sans souris, on les grise.
const PC_ONLY = new Set(['fps']);
const TOUCH_ONLY = matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
const offHere = (id) => TOUCH_ONLY && PC_ONLY.has(id);
const PC_ONLY_MSG = (id) => `${id === 'fps' ? 'L’Arène' : GAMES[id].name} se joue au clavier et à la souris\u00a0: ouvre le site sur un ordinateur.`;

// Jouer : carrousel en arc, le jeu du milieu est le jeu choisi ; sa couleur teinte toute la scène
let picked = GAMES[localStorage.getItem('site-game')] && !offHere(localStorage.getItem('site-game')) ? localStorage.getItem('site-game') : 'cartes';
const picks = {};
const ORDER = Object.keys(GAMES);
const PLAY_LABEL = { cartes: 'Jouer à Chromo', bombe: 'Jouer à Bombe à mots', course: 'Jouer à Turbo', fps: 'Jouer à l’Arène' };
const names = {}; // le nom de chaque jeu, au-dessus du bouton Jouer
// Autres façons de jouer, à côté du bouton Jouer.
// quick : partie rapide avec ces options · room : partie privée déjà réglée (seul ou contre l'ordinateur)
const MODES_OF = {
  cartes: [{ label: 'Contre l’ordinateur', room: [['bots', '2']] }],
  bombe: [{ label: 'Classique', quick: { mode: 'classique' } }, { label: 'Ambiance', tip: 'Personne n’est éliminé, 5 minutes', quick: { mode: 'ambiance' } }],
  course: [{ label: 'Contre-la-montre', tip: 'Seul, contre ton fantôme', room: [['chrono', '1']] }],
  fps: [{ label: 'Duel', quick: { mode: 'duel' } }, { label: 'Équipes', quick: { mode: 'equipes' } }, { label: 'Cartes', drawer: 'cartes' }],
};
let swapTimer = 0;
let objs = null; // objets 3D de l'accueil (chargés plus bas)
function placeCards() {
  const n = ORDER.length, w = picks[picked].offsetWidth || 440, cur = ORDER.indexOf(picked);
  ORDER.forEach((id, i) => {
    let o = i - cur;
    if (o > n / 2) o -= n;
    if (o < -n / 2 + 1) o += n; // 4 jeux : un à gauche, deux à droite (le dernier passe derrière)
    const a = Math.abs(o), b = picks[id];
    b.style.transform = `translate3d(${o * w * 0.92}px, ${-a * 10}px, ${-a * w * 0.8}px) rotateY(${-o * 28}deg) rotateZ(${o === 0 ? -3 : o * 3}deg) rotateX(6deg)`;
    b.style.zIndex = 10 - a;
    b.classList.toggle('is-side', o !== 0);
    b.classList.toggle('is-far', a > 1);
  });
}
function pick(id) {
  picked = id;
  localStorage.setItem('site-game', id);
  document.body.dataset.game = id;
  for (const [k, b] of Object.entries(picks)) { b.setAttribute('aria-checked', k === id); b.tabIndex = k === id ? 0 : -1; }
  placeCards();
  objs?.show(id);
  for (const [k, b] of Object.entries(names)) b.setAttribute('aria-current', k === id);
  $('game-track').style.setProperty('--pos', (ORDER.indexOf(id) + 0.5) / ORDER.length); // sous le milieu du nom
  $('play-label').textContent = PLAY_LABEL[id];
  $('modes').replaceChildren(...MODES_OF[id].map((m) => {
    const b = el('button', 'mode-btn', m.label);
    b.type = 'button';
    if (m.tip) b.dataset.tip = m.tip;
    b.onclick = () => (m.drawer ? openMaps() : m.room ? createRoom({ gameId: id, opts: m.room }) : quick(id, { map: 'x', ...m.quick }));
    return b;
  }));
  const h = $('game-name');
  clearTimeout(swapTimer);
  h.classList.add('is-out');
  swapTimer = setTimeout(() => { h.textContent = GAMES[id].name; $('game-desc').textContent = GAMES[id].desc; h.classList.remove('is-out'); }, h.textContent ? 220 : 0);
}
function stepGame(d) {
  const ids = ORDER.filter((id) => !offHere(id));
  pick(ids[(ids.indexOf(picked) + d + ids.length) % ids.length]);
}
for (const id of ORDER) {
  const b = el('button', 'ring-card');
  b.setAttribute('role', 'radio');
  b.setAttribute('aria-label', GAMES[id].name + (offHere(id) ? ', sur ordinateur' : ''));
  b.innerHTML = `<span class="ring-face" style="background-image:url(img/home/${id}.jpg)"></span>`;
  if (offHere(id)) {
    b.classList.add('is-off');
    b.setAttribute('aria-disabled', 'true');
    b.onclick = () => toast(PC_ONLY_MSG(id), 4000);
  } else {
    b.onclick = () => { if (!dragged && id !== picked) pick(id); };
  }
  picks[id] = b;
  const n = el('button', '', GAMES[id].name);
  n.type = 'button';
  n.disabled = offHere(id);
  n.onclick = () => pick(id);
  names[id] = n;
  $('game-track').before(n);
  $('quick-list').append(b);
}
$('game-prev').onclick = () => stepGame(-1);
$('game-next').onclick = () => stepGame(1);
// flèches gauche/droite n'importe où sur l'accueil (sauf dans un champ ou un panneau ouvert)
addEventListener('keydown', (e) => {
  const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
  if (!d || $('home').classList.contains('hidden') || e.target.closest('input, [role="tab"], .studio-drawer')) return;
  e.preventDefault();
  stepGame(d);
  if (e.target.closest('#quick-list')) picks[picked].focus();
});
// glisser à la souris sur la scène
let dragX = null, dragged = false;
$('quick-list').addEventListener('pointerdown', (e) => { dragX = e.clientX; dragged = false; });
addEventListener('pointerup', (e) => {
  if (dragX !== null && Math.abs(e.clientX - dragX) > 40) { dragged = true; stepGame(e.clientX < dragX ? 1 : -1); } // le clic qui suit est ignoré
  dragX = null;
});
function quick(id, options) {
  if (offHere(id)) { toast(PC_ONLY_MSG(id), 4000); return; }
  const name = pseudo();
  if (!name) return;
  whenOnline(() => net.send({ t: 'quick', gameId: id, name, token, ...who(), options }), `partie rapide de ${GAMES[id].name}`);
}
function createRoom(want = null) {
  const name = pseudo();
  if (!name) return;
  setup = want;
  whenOnline(() => net.send({ t: 'create', name, token, ...who() }), 'création de la partie privée');
}
function openMaps() { showPage('cartes'); document.querySelector('[data-page="cartes"] [data-close]').focus(); }
// Arène : une ligne par carte, un bouton par mode qui la propose
const MODE_SHORT = { duel: 'Duel', equipes: 'Équipes', ffa: 'Chacun pour soi' };
$('map-list').append(...MAPS.map((m, i) => {
  const li = el('li');
  li.append(el('b', '', m.name), ...Object.keys(MODES).filter((k) => mapsForMode(k).includes(i)).map((k) => {
    const b = el('button', 'mode-btn', MODE_SHORT[k]);
    b.type = 'button';
    b.setAttribute('aria-label', `${m.name}, ${MODES[k].name}`);
    b.onclick = () => { openTab('jouer'); quick('fps', { mode: k, map: String(i) }); };
    return b;
  }));
  return li;
}));
addEventListener('resize', placeCards);
pick(picked);

// objet 3D du jeu sur le socle (chargé après l'accueil ; sinon, la capture du jeu reste affichée)
if (!getPref('eco') && document.createElement('canvas').getContext('webgl2')) {
  import('./home-objects.js').then(({ mountObjects }) => {
    objs = mountObjects($('home-obj'), { still: getPref('reduce') || matchMedia('(prefers-reduced-motion: reduce)').matches });
    objs.show(picked);
    $('home').classList.add('has-3d');
  }).catch((e) => console.warn('objets 3D indisponibles', e));
}

// préchargement, une fois par visite : le logo se remplit pendant que les images arrivent ET que le serveur répond
// (hébergement gratuit : il peut dormir 30 à 60 s ; c'est ce même écran qui fait patienter, pas la carte d'attente)
let loadBusy = false;
(function studioLoad() {
  const L = $('studio-load');
  if (sessionStorage.getItem('seen-load') || getPref('reduce') || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  sessionStorage.setItem('seen-load', '1');
  L.classList.remove('hidden');
  loadBusy = true;
  let p = 0, assets = false;
  const t0 = Date.now();
  const imgs = ORDER.map((id) => { const i = new Image(); i.src = `img/home/${id}.jpg`; return i.decode().catch(() => {}); });
  Promise.all([document.fonts.ready, ...imgs]).then(() => { assets = true; });
  const t = setInterval(() => {
    const s = (Date.now() - t0) / 1000;
    const online = net.isConnected() || s > 75; // au-delà, on laisse la carte d'attente prendre le relais
    const cap = !assets ? 60 : online ? 100 : 60 + 35 * (1 - Math.exp(-s / 25)); // serveur endormi : avance lentement
    p = Math.min(cap, p + 2 + Math.random() * 4);
    $('load-pct').textContent = Math.round(p) + ' %';
    $('load-mark').style.setProperty('--p', p * 1.3 - 25 + '%');
    $('load-sub').textContent = assets && !online && s > 2 ? `Le serveur se réveille… ${Math.floor(s)} s` : '';
    if (p >= 100) {
      clearInterval(t);
      setTimeout(() => { L.classList.add('is-done'); loadBusy = false; if (!net.isConnected() && wake.since) showWake(); }, 200);
    }
  }, 50);
})();
$('btn-play').onclick = () => quick(picked, picked === 'fps' ? { mode: 'ffa', map: 'x' } : undefined);

// Paramètres (mêmes réglages que l'Arène)
const vol = $('o-ui');
vol.value = Math.round(getVolume('ui') * 100);
vol.style.setProperty('--v', vol.value + '%');
vol.oninput = () => { vol.style.setProperty('--v', vol.value + '%'); setVolume('ui', vol.value / 100); };
vol.onchange = () => sfx.play('click');
for (const [id, k] of [['o-reduce', 'reduce'], ['o-eco', 'eco'], ['o-cb', 'cb']]) {
  $(id).checked = getPref(k);
  $(id).onchange = () => setPref(k, $(id).checked);
}

for (const x of document.querySelectorAll('#home [data-close]')) x.onclick = () => openTab('jouer');
$('home').addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.querySelector('.tab-page:not(.hidden)')) openTab('jouer'); });
function showSound() {
  const on = vol.value > 0;
  $('btn-sound').setAttribute('aria-pressed', on);
  $('snd-label').textContent = on ? 'Son' : 'Muet';
}
let volBefore = vol.value > 0 ? vol.value : 60;
$('btn-sound').onclick = () => {
  if (vol.value > 0) volBefore = vol.value;
  vol.value = vol.value > 0 ? 0 : volBefore;
  vol.dispatchEvent(new Event('input'));
};
vol.addEventListener('input', showSound);
showSound();

$('btn-create').onclick = () => createRoom();

function join() {
  const name = pseudo();
  if (!name) return;
  const code = $('code').value.trim();
  if (!/^\d{5}$/.test(code)) { toast('Le code fait 5 chiffres.'); $('code').focus(); return; }
  whenOnline(() => net.send({ t: 'join', code, name, token, ...who() }), `partie ${code}`);
}
$('btn-join').onclick = join;
$('code').addEventListener('input', () => { $('code').value = $('code').value.replace(/\D/g, '').slice(0, 5); });
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });

// ---------- salon ----------
$('btn-copy').onclick = async () => {
  const link = `${location.origin}${location.pathname}#${state.room.code}`;
  try { await navigator.clipboard.writeText(link); toast('Lien copié !'); } catch { toast(link, 5000); }
};
$('btn-leave').onclick = () => net.send({ t: 'leave' });
// Maison : dans le salon on le quitte ; sur l'accueil on revient à l'onglet Jouer, en haut
$('btn-home').onclick = () => {
  if (state.room) { $('btn-leave').click(); return; }
  if (localStorage.getItem('pseudo')) openTab('jouer');
  window.scrollTo({ top: 0, behavior: 'smooth' });
};
$('btn-start').onclick = () => net.send({ t: 'start' });
// Quitter une partie en cours : seul (on rentre à l'accueil, les autres continuent)
// ou avec le groupe (la partie s'arrête et tout le monde revient au salon).
$('btn-quit-game').onclick = () => {
  const r = state.room;
  const host = r && r.hostId === state.me;
  const groupOk = r && (host || !r.public);
  // seul humain dans la partie (les ordis ne comptent pas) : pas de « groupe », deux sorties claires
  const alone = r && r.players.filter((p) => p.connected).length <= 1;
  if (alone) {
    ask('Quitter la partie ?', (r.public ? 'Retour au salon : la partie s’arrête et tu attends d’autres joueurs.' : 'Retour au salon : tu peux changer de jeu ou inviter des potes.') + ' Retour à l’accueil : tu quittes la partie.', [
      { label: 'Retour au salon', cls: 'btn--accent', fn: () => net.send({ t: 'stop' }) },
      { label: 'Retour à l’accueil', fn: () => net.send({ t: 'leave' }) },
      { label: 'Annuler', cls: 'btn--ghost' },
    ]);
    return;
  }
  ask('Quitter la partie ?', 'Seul : tu reviens à l’accueil et les autres continuent. Avec le groupe : la partie s’arrête et tout le monde revient au salon.', [
    { label: 'Quitter seul', fn: () => net.send({ t: 'leave' }) },
    { label: 'Avec le groupe', cls: 'btn--accent', disabled: !groupOk, note: groupOk ? '' : 'Partie rapide : seul l’hôte peut ramener tout le monde.', fn: () => net.send({ t: 'stop' }) },
    { label: 'Annuler', cls: 'btn--ghost' },
  ]);
};

// Ce qu'on envoie de soi en entrant dans une partie : apparence (écran Personnage) et niveau (démo pour l'instant)
function who() { return { look: loadLook(), level: DEMO.level }; }

// Salon de l'Arène : écran à part (ui/salon.js) ; les autres jeux gardent le salon simple ci-dessous.
const salon = mountSalon($('salon'), {
  send: (m) => net.send(m),
  onLeave: () => net.send({ t: 'leave' }),
  onCopy: () => $('btn-copy').onclick(),
  deviceNote: () => (offHere('fps') ? PC_ONLY_MSG('fps') : null),
  onOtherGame: fromArena() ? null : () => net.send({ t: 'select', gameId: 'cartes' }),
});
net.on('chat', (m) => { salon.chat(m); lobbyChat(m); });

// ---------- chat et « Prêt » du salon (Chromo, Bombe, Turbo ; l'Arène a son propre salon) ----------
const LOBBY_QUICK = ['Salut !', 'Prêt ?', 'On y va !', 'GG'];
$('lobby-quick').replaceChildren(...LOBBY_QUICK.map((q) => { const b = el('button', 'chip sal-q', q); b.type = 'button'; b.dataset.q = q; return b; }));
function lobbyLine(l) {
  const li = el('li');
  if (l.sys) { li.className = 'is-sys'; li.textContent = l.text; }
  else {
    const players = state.room?.players ?? [];
    const i = players.findIndex((p) => p.id === l.id);
    const b = el('b', null, l.name);
    if (i >= 0) b.style.color = SEAT_COLORS[i % SEAT_COLORS.length];
    if (l.id === state.me) li.className = 'is-me';
    li.append(b, document.createTextNode(' ' + l.text));
  }
  const box = $('lobby-msgs');
  box.append(li);
  while (box.children.length > 40) box.firstChild.remove();
  box.scrollTop = box.scrollHeight;
  $('lobby-quick').classList.toggle('is-quiet', box.querySelector('li:not(.is-sys)') != null);
}
function lobbyChat(m) {
  if (m.lines) { $('lobby-msgs').replaceChildren(); m.lines.forEach(lobbyLine); }
  if (m.line) {
    lobbyLine(m.line);
    if (!m.line.sys && m.line.id !== state.me && state.room?.gameId !== 'fps' && !$('lobby').classList.contains('hidden')) sfx.play('tick');
  }
}
const lobbySay = (text) => { text = text.trim(); if (text) net.send({ t: 'chat', text }); };
$('lobby-say').onsubmit = (e) => { e.preventDefault(); lobbySay($('lobby-input').value); $('lobby-input').value = ''; };
$('lobby-quick').onclick = (e) => { const q = e.target.closest('.sal-q'); if (q) { sfx.play('tick'); lobbySay(q.dataset.q); } };
$('btn-ready').onclick = () => {
  const mine = state.room?.players.find((p) => p.id === state.me);
  if (!mine || state.room.playing) return;
  sfx.play(mine.ready ? 'back' : 'confirm');
  net.send({ t: 'ready', on: !mine.ready });
};
// compte à rebours affiché dans l'indication du salon (lancement auto ou tout le monde prêt)
let lobbyDeadline = 0, lobbyLeft = 0;
setInterval(() => {
  if (!lobbyDeadline || $('lobby').classList.contains('hidden')) { lobbyLeft = 0; $('lobby-hint').classList.remove('is-count'); return; }
  const left = Math.max(0, Math.ceil((lobbyDeadline - Date.now()) / 1000));
  const hint = $('lobby-hint');
  hint.textContent = `Lancement dans ${left} s`;
  // les 5 dernières secondes : un bip et le texte qui bat, chaque seconde ; à 0, un bip de départ
  if (left !== lobbyLeft && left <= 5) {
    sfx.play(left === 0 ? 'go' : 'count');
    hint.classList.remove('is-count'); void hint.offsetWidth; hint.classList.add('is-count');
  }
  lobbyLeft = left;
}, 250);

// arrivées et départs dans le salon : un son (sauf pour soi), et la ligne du nouveau venu apparaît en douceur
function lobbyArrivals(r) {
  const ids = new Set(r.players.map((p) => p.id));
  const fresh = new Set();
  if (lobbySeen && lobbySeen.code === r.code) {
    for (const id of ids) if (!lobbySeen.ids.has(id) && id !== state.me) fresh.add(id);
    const gone = [...lobbySeen.ids].some((id) => !ids.has(id));
    if (fresh.size) sfx.play('join'); else if (gone) sfx.play('leave');
  }
  lobbySeen = { code: r.code, ids };
  return fresh;
}

function renderLobby() {
  const r = state.room;
  const fresh = lobbyArrivals(r);
  const isHost = r.hostId === state.me;
  const arena = r.gameId === 'fps';
  document.body.dataset.game = r.gameId; // la scène prend la couleur du jeu choisi dans le salon
  // Écran de fin : seulement les résultats et deux boutons ; le salon complet est derrière « Aller au salon ».
  const end = !arena && !!(state.endView && !r.playing && r.results?.lines.length);
  $('lobby').classList.toggle('is-end', end);
  $('lobby').classList.toggle('is-arena', arena);
  $('btn-home').classList.toggle('hidden', arena); // le salon de l'Arène a son propre bouton retour
  $('salon').classList.toggle('hidden', !arena);
  if (arena) {
    // un hôte sur ordinateur a choisi l'Arène alors que je suis sur téléphone : je suis prévenu une fois
    if (offHere('fps') && !renderLobby.warned) { renderLobby.warned = true; toast(PC_ONLY_MSG('fps'), 5000); }
    // « Rejouer » cliqué à la fin de la partie : on revient au salon déjà prêt
    if (!r.playing && sessionStorage.getItem('arena-replay')) {
      sessionStorage.removeItem('arena-replay');
      const mine = r.players.find((p) => p.id === state.me);
      if (mine && !mine.ready) net.send({ t: 'ready', on: true });
    }
    lobbyDeadline = 0; // le salon de l'Arène affiche son propre compte à rebours : pas de bips ici
    salon.render(r, state.me);
    return;
  }
  $('lobby-code').replaceChildren(...[...r.code].map((d) => el('kbd', null, d)));
  const cur = (!r.public && GAMES[r.gameId].priv) || GAMES[r.gameId];
  $('lobby-shot').style.backgroundImage = `url(img/home/${r.gameId}.jpg)`;
  $('lobby-game-name').textContent = GAMES[r.gameId].name;
  $('lobby-game-desc').textContent = `${cur.desc} ${cur.players} joueurs.`;
  $('lobby-kind').textContent = r.public ? 'Partie rapide · ouverte à tous' : 'Partie privée · donne le code à tes potes';
  $('player-count').textContent = `(${r.players.length}/8)`;

  const list = $('player-list');
  list.replaceChildren();
  r.players.forEach((p, i) => {
    const li = el('li', (p.connected ? '' : 'away') + (fresh.has(p.id) ? ' is-new' : ''));
    const av = el('span', 'avatar', p.name.slice(0, 1).toUpperCase());
    av.style.background = SEAT_COLORS[i % SEAT_COLORS.length];
    li.append(av);
    li.append(el('span', 'pname', p.name));
    if (p.ready && !r.playing) li.append(el('span', 'tag ok', 'prêt'));
    if (p.id === r.hostId) li.append(el('span', 'tag', 'hôte'));
    if (p.id === state.me) li.append(el('span', 'tag me', 'toi'));
    if (!p.connected) li.append(el('span', 'tag', 'déconnecté'));
    list.append(li);
  });

  const gl = $('game-list');
  gl.replaceChildren();
  gl.classList.toggle('hidden', r.public); // partie rapide : le jeu est fixé, la scène suffit
  for (const [id, g] of Object.entries(GAMES)) {
    if (r.public && r.gameId !== id) continue; // partie rapide : le jeu est fixé
    const card = el('button', 'game-card' + (r.gameId === id ? ' selected' : '') + (offHere(id) ? ' is-off' : ''));
    card.disabled = !isHost || r.public;
    const t = (!r.public && g.priv) || g; // textes du salon privé (ordinateurs possibles) ou de la partie rapide
    const shot = el('span', 'gc-shot');
    shot.style.backgroundImage = `url(img/home/${id}.jpg)`;
    card.append(shot, el('b', null, g.name), el('span', 'players', offHere(id) ? 'sur ordinateur' : t.players + ' joueurs'));
    card.title = t.desc;
    card.onclick = () => net.send({ t: 'select', gameId: id });
    if (offHere(id)) { // grisée mais appuyable : un appui explique pourquoi
      card.setAttribute('aria-disabled', 'true');
      card.onclick = () => toast(PC_ONLY_MSG(id), 4000);
    }
    gl.append(card);
  }

  // Options du jeu choisi (ex. Arène : mode et carte), modifiables par l'hôte
  const opts = $('game-options');
  opts.replaceChildren();
  opts.classList.toggle('hidden', !r.optionDefs?.length);
  for (const d of r.optionDefs ?? []) {
    const row = el('label', 'opt');
    const sel = el('select');
    sel.disabled = !isHost || r.playing;
    for (const [v, t] of d.choices) {
      const o = el('option', null, t);
      o.value = v;
      if (r.options?.[d.key] === v) o.selected = true;
      sel.append(o);
    }
    sel.onchange = () => net.send({ t: 'opt', key: d.key, value: sel.value });
    row.append(el('span', null, d.label), sel);
    opts.append(row);
  }

  const g = { ...GAMES[r.gameId], ...(r.limits || {}) };
  const n = r.players.filter((p) => p.connected).length;
  $('btn-start').classList.toggle('hidden', !isHost || r.playing);
  const mine = r.players.find((p) => p.id === state.me);
  const nReady = r.players.filter((p) => p.connected && p.ready).length;
  const rb = $('btn-ready');
  rb.classList.toggle('hidden', r.playing || !mine);
  rb.classList.toggle('btn--green', !!mine?.ready);
  rb.classList.toggle('btn--secondary', !mine?.ready);
  rb.classList.toggle('is-ready', !!mine?.ready);
  rb.innerHTML = mine?.ready
    ? `<svg class="ico" data-i="check"></svg><span class="btn-stack">Prêt !<span class="btn-sub">appuie pour annuler</span></span>`
    : `<svg class="ico" data-i="check"></svg><span class="btn-stack">Prêt<span class="btn-sub">${nReady}/${n} prêts</span></span>`;
  hydrateIcons(rb);
  lobbyDeadline = !r.playing && r.autoAt > 0 ? Date.now() + r.autoAt : 0;
  let hint = '';
  if (r.playing) hint = 'Une partie est en cours… tu joueras à la prochaine !';
  else if (lobbyDeadline) hint = `Lancement dans ${Math.ceil(r.autoAt / 1000)} s`;
  else if (nReady > 0 && nReady < n) hint = `${nReady}/${n} prêts : la partie démarre quand tout le monde est prêt${isHost ? ' (ou lance-la)' : ''}.`;
  else if (r.public && n < 2) hint = 'En attente d’autres joueurs…' + (g.min <= 1 ? ' (l’hôte peut lancer seul pour s’entraîner)' : '');
  else if (!isHost) hint = "En attente de l'hôte pour lancer la partie.";
  else if (n < g.min) hint = `Il faut au moins ${g.min} joueurs pour ${g.name}. Partage le code${r.optionDefs?.some((d) => d.key === 'bots') ? ' ou ajoute un ordinateur' : ''} !`;
  else if (n > g.max) hint = `${g.name} se joue à ${g.max} maximum${r.optionDefs?.length ? ' dans ce mode' : ''}.`;
  $('lobby-hint').textContent = hint;
  $('btn-start').disabled = n < g.min || n > g.max;

  const res = $('results');
  if (end) {
    res.replaceChildren(el('h2', null, `Résultats : ${GAMES[r.results.gameId].name}`));
    // podium des 3 premiers au milieu (2e, 1er, 3e), les suivants en liste dessous
    const pod = el('div', 'end-podium');
    [1, 0, 2].forEach((i) => {
      const l = r.results.lines[i];
      if (!l) return;
      const step = el('div', `pod pod-${i + 1}`);
      step.append(el('span', 'pod-name', l.name), el('span', 'pod-info', l.info), el('span', 'pod-step', String(i + 1)));
      pod.append(step);
    });
    res.append(pod);
    const ol = el('ol', 'results');
    ol.style.counterReset = 'r 3';
    r.results.lines.slice(3).forEach((l) => {
      const li = el('li');
      li.append(el('span', 'pname', l.name), el('span', 'muted', l.info));
      ol.append(li);
    });
    if (ol.children.length) res.append(ol);
    // Rejouer en un clic : l'hôte relance tout de suite le même jeu ; les autres se mettent prêts
    if (mine) {
      const canStart = isHost && n >= g.min && n <= g.max;
      const again = el('button', 'btn btn--accent btn--lg btn--play');
      again.id = 'btn-again';
      again.innerHTML = canStart
        ? '<svg class="ico" data-i="play"></svg>Rejouer'
        : mine.ready
          ? '<svg class="ico" data-i="check"></svg><span class="btn-stack">Prêt !<span class="btn-sub">l’hôte va relancer</span></span>'
          : `<svg class="ico" data-i="play"></svg><span class="btn-stack">Rejouer<span class="btn-sub">${isHost ? 'je suis prêt' : 'l’hôte voit que tu es prêt'}</span></span>`;
      if (!canStart && mine.ready) again.disabled = true;
      again.onclick = () => {
        sfx.play('confirm');
        if (canStart) net.send({ t: 'start' });
        else if (!mine.ready) net.send({ t: 'ready', on: true });
      };
      const salonBtn = el('button', 'btn btn--secondary btn--lg');
      salonBtn.id = 'btn-to-salon';
      salonBtn.innerHTML = '<svg class="ico" data-i="users"></svg>Aller au salon';
      salonBtn.onclick = () => { sfx.play('click'); state.endView = false; if (state.gameOver) { unmountGame(); show('lobby'); } renderLobby(); };
      const act = el('div', 'end-act');
      act.append(again, salonBtn);
      hydrateIcons(act);
      res.append(act);
    }
    res.classList.remove('hidden');
  } else {
    res.classList.add('hidden');
  }
}

// ---------- jeux ----------
function mountGame(gameId) {
  unmountGame();
  const g = GAMES[gameId];
  state.gameId = gameId;
  $('game-title').textContent = g.name;
  $('game-code').textContent = state.room?.code ?? '';
  show('game');
  const root = $('game-root');
  root.replaceChildren();
  root.className = 'game-' + gameId;
  state.game = g.module.mount(root, {
    me: state.me,
    send: (d) => net.send({ t: 'g', d }),
    room: () => state.room,
    toast,
    leave: () => net.send({ t: 'leave' }),
  });
}

function unmountGame() {
  if (state.game) { try { state.game.unmount(); } catch (e) { console.error(e); } }
  state.game = null;
  state.gameId = null;
  state.gameOver = false;
  $('game-root').replaceChildren();
}

// ---------- messages du serveur ----------
net.on('joined', (m) => {
  state.me = m.you;
  state.code = m.code;
  sessionStorage.setItem('code', m.code);
  history.replaceState(null, '', '#' + m.code);
});

net.on('room', (m) => {
  state.room = m;
  if (setup && m.hostId === state.me) {
    if (m.gameId !== setup.gameId) net.send({ t: 'select', gameId: setup.gameId }); // le salon revient ensuite avec ce jeu choisi
    else {
      const { opts } = setup;
      setup = null;
      for (const [key, value] of opts) net.send({ t: 'opt', key, value });
    }
  }
  if (m.playing && m.gameId === 'fps' && m.gamePlayers.includes(state.me)) rememberArena(m);
  const inGame = m.playing && m.gamePlayers.includes(state.me);
  if (inGame) {
    if (!state.game || state.gameOver) mountGame(m.gameId);
    return;
  }
  // retour d'une partie : on arrive sur l'écran de fin (résultats + Rejouer / Aller au salon) ;
  // le Turbo continue de tourner derrière (keepOnEnd)
  if (state.game && !state.gameOver) {
    state.endView = true;
    if (state.game.keepOnEnd) { state.gameOver = true; state.game.ended(); }
    else unmountGame();
  }
  show('lobby');
  renderLobby();
});

net.on('g', (m) => state.game?.onMessage(m.d));

// Dernier mode d'Arène joué (affiché sur l'accueil de l'Arène)
function rememberArena(r) {
  const label = (key) => {
    const d = r.optionDefs?.find((o) => o.key === key);
    return d?.choices.find(([v]) => v === r.options?.[key])?.[1] ?? '';
  };
  localStorage.setItem('arena-last', JSON.stringify({ mode: label('mode'), map: label('map'), at: Date.now() }));
}

net.on('left', () => {
  salon.reset();
  state.endView = false;
  if (fromArena()) { backToArena(); return; }
  unmountGame();
  state.room = null;
  state.me = null;
  state.code = null;
  sessionStorage.removeItem('code');
  history.replaceState(null, '', location.pathname + location.search);
  $('code').value = '';
  show('home');
});

net.on('error', (m) => {
  toast(m.msg, 3500);
  if (intent || (!state.room && fromArena())) { intent = null; sessionStorage.removeItem('arena'); setTimeout(backToArena, 1800); return; }
  // Code invalide après une reconnexion : la partie n'existe plus.
  if (!state.room && state.code) {
    state.code = null;
    sessionStorage.removeItem('code');
    history.replaceState(null, '', location.pathname + location.search);
    show('home');
  }
});

// Après (re)connexion, on revient automatiquement dans la partie.
net.onOpen(() => {
  if (intent) {
    const name = localStorage.getItem('pseudo');
    const it = intent;
    intent = null;
    history.replaceState(null, '', location.pathname + location.search);
    if (it.t === 'quick') net.send({ t: 'quick', gameId: 'fps', name, token, ...who(), options: { mode: it.mode, map: it.map } });
    else if (it.t === 'prive') { setup = { gameId: 'fps', opts: [['mode', it.mode], ['map', it.map]].filter(([, v]) => v && v !== 'x') }; net.send({ t: 'create', name, token, ...who() }); }
    else net.send({ t: 'join', code: it.code, name, token, ...who() });
    return;
  }
  if (state.code) {
    const name = localStorage.getItem('pseudo') || $('pseudo').value.trim();
    if (name) net.send({ t: 'join', code: state.code, name, token, ...who() });
  }
});

// ---------- réveil du serveur ----------
// Hébergement gratuit : le serveur s'endort sans joueurs et met 30 à 60 s à se réveiller.
// Une carte d'attente s'affiche si la connexion tarde ; l'action demandée (jouer, créer, rejoindre) part dès qu'il répond.
const wake = { since: 0, shown: false, everOk: false, pending: null, timer: 0, tick: 0 };
function whenOnline(fn, label) {
  if (net.isConnected()) return fn();
  wake.pending = { fn, label };
  showWake();
}
function showWake() {
  wake.shown = true;
  $('wake').classList.remove('hidden');
  $('wake-title').textContent = wake.everOk ? 'Connexion perdue, on se reconnecte…' : 'Le serveur se réveille…';
  $('wake-text').textContent = wake.everOk
    ? 'Vérifie ta connexion internet. Si le serveur vient de redémarrer, il revient en quelques secondes.'
    : 'Le site est hébergé gratuitement : quand personne ne joue, le serveur s’endort. Il se réveille en 30 à 60 secondes.';
  $('wake-next').classList.toggle('hidden', !wake.pending);
  $('wake-cancel').classList.toggle('hidden', !wake.pending);
  if (wake.pending) $('wake-next').textContent = `Ensuite : ${wake.pending.label}`;
  updateWake();
  clearInterval(wake.tick);
  wake.tick = setInterval(updateWake, 250);
}
function updateWake() {
  const s = (Date.now() - wake.since) / 1000;
  $('wake-time').textContent = `${Math.floor(s)} s`;
  // barre qui avance vite puis ralentit (on ne sait pas exactement quand il répondra)
  $('wake-fill').style.width = `${Math.round(100 * (1 - Math.exp(-s / 25)))}%`;
}
function hideWake() {
  wake.shown = false;
  clearInterval(wake.tick);
  $('wake').classList.add('hidden');
}
$('wake-cancel').onclick = () => { wake.pending = null; sfx.play('back'); showWake(); };
net.onStatus((s) => {
  const st = $('status');
  if (s !== 'connecting') { clearTimeout(wake.timer); wake.timer = 0; }
  if (s === 'ok') {
    wake.everOk = true;
    wake.since = 0;
    st.classList.add('hidden');
    hideWake();
    const p = wake.pending;
    wake.pending = null;
    p?.fn();
    return;
  }
  if (s === 'replaced') {
    hideWake();
    st.textContent = 'Tu as ouvert le jeu dans un autre onglet.';
    st.classList.remove('hidden');
    return;
  }
  // connexion en cours : la carte n'apparaît que si ça tarde (ou tout de suite si une action attend)
  if (!wake.since) wake.since = Date.now();
  if (loadBusy && !wake.pending) return; // l'écran de chargement fait déjà patienter
  if (wake.shown || wake.pending) showWake();
  else if (!wake.timer) wake.timer = setTimeout(() => { wake.timer = 0; showWake(); }, 1500); // chaque nouvel essai ne relance pas l'attente
});

if (intent) {
  // pas d'accueil du site pendant qu'on rejoint la partie demandée depuis l'Arène
  for (const id of ['home', 'lobby', 'game']) $(id).classList.add('hidden');
} else {
  if (!location.hash.startsWith('#arene') && !state.code) sessionStorage.removeItem('arena'); // arrivé directement sur le site
  show('home');
}
net.connect();

// Appli installable : service worker minimal (voir sw.js ; il ne garde pas le jeu en cache)
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

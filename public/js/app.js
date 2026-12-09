// Interface principale : accueil, salon d'attente, lancement des jeux.
import * as net from './net.js';
import { SEAT_COLORS } from './colors.js';
import cartes from './games/cartes.js';
import bombe from './games/bombe.js';

const GAMES = {
  cartes: { name: 'Chromo', color: 'r', ico: '🃏', desc: 'Pose la bonne couleur ou le bon symbole, vide ta main en premier.', players: '2 à 8', min: 2, max: 8, module: cartes },
  bombe: { name: 'Bombe à mots', color: 'b', ico: '💣', desc: 'Écris un mot qui contient les lettres de la bombe avant la fin du temps.', players: '1 à 8', min: 1, max: 8, module: bombe },
  course: { name: 'Turbo', color: 'v', ico: '🏎️', desc: 'Course de voitures en 3D, vue de derrière la voiture. 3 tours.', players: '1 à 8', min: 1, max: 8, module: lazy(() => import('./games/course.js')) },
  fps: { name: 'Arène', color: 'j', ico: '🎯', desc: 'FPS sur ordinateur : duel, équipes ou chacun pour soi. 3 cartes, 3 classes, 3 couteaux. Seul : entraînement.', players: '1 à 8', min: 1, max: 8, module: lazy(() => import('./games/fps.js')) },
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

function show(screen) {
  for (const id of ['home', 'lobby', 'game']) $(id).classList.toggle('hidden', id !== screen);
}

// ---------- accueil ----------
$('pseudo').value = localStorage.getItem('pseudo') || '';
const hashCode = location.hash.replace('#', '');
if (/^\d{5}$/.test(hashCode)) $('code').value = hashCode;

function pseudo() {
  const p = $('pseudo').value.trim();
  if (!p) { toast('Choisis un pseudo !'); $('pseudo').focus(); return null; }
  localStorage.setItem('pseudo', p);
  return p;
}

$('btn-create').onclick = () => {
  const name = pseudo();
  if (!name) return;
  if (!net.isConnected()) return toast('Connexion au serveur en cours, réessaie dans un instant.');
  net.send({ t: 'create', name, token });
};

function join() {
  const name = pseudo();
  if (!name) return;
  const code = $('code').value.trim();
  if (!/^\d{5}$/.test(code)) { toast('Le code fait 5 chiffres.'); $('code').focus(); return; }
  if (!net.isConnected()) return toast('Connexion au serveur en cours, réessaie dans un instant.');
  net.send({ t: 'join', code, name, token });
}
$('btn-join').onclick = join;
$('code').addEventListener('input', () => { $('code').value = $('code').value.replace(/\D/g, '').slice(0, 5); });
$('code').addEventListener('keydown', (e) => { if (e.key === 'Enter') join(); });
$('pseudo').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter') return;
  if (/^\d{5}$/.test($('code').value)) join(); else $('btn-create').click();
});

// ---------- salon ----------
$('btn-copy').onclick = async () => {
  const link = `${location.origin}${location.pathname}#${state.room.code}`;
  try { await navigator.clipboard.writeText(link); toast('Lien copié !'); } catch { toast(link, 5000); }
};
$('btn-leave').onclick = () => net.send({ t: 'leave' });
$('btn-start').onclick = () => net.send({ t: 'start' });
$('btn-quit-game').onclick = () => {
  const host = state.room && state.room.hostId === state.me;
  if (host) {
    if (confirm('Arrêter la partie pour tout le monde ?')) net.send({ t: 'stop' });
  } else if (confirm('Quitter la partie ?')) {
    net.send({ t: 'leave' });
  }
};

function renderLobby() {
  const r = state.room;
  const isHost = r.hostId === state.me;
  $('lobby-code').replaceChildren(...[...r.code].map((d) => el('span', null, d)));
  $('player-count').textContent = `(${r.players.length}/8)`;

  const list = $('player-list');
  list.replaceChildren();
  r.players.forEach((p, i) => {
    const li = el('li', p.connected ? '' : 'away');
    const av = el('span', 'avatar', p.name.slice(0, 1).toUpperCase());
    av.style.background = SEAT_COLORS[i % SEAT_COLORS.length];
    li.append(av);
    li.append(el('span', 'pname', p.name));
    if (p.id === r.hostId) li.append(el('span', 'tag', 'hôte'));
    if (p.id === state.me) li.append(el('span', 'tag me', 'toi'));
    if (!p.connected) li.append(el('span', 'tag', 'déconnecté'));
    list.append(li);
  });

  const gl = $('game-list');
  gl.replaceChildren();
  for (const [id, g] of Object.entries(GAMES)) {
    const card = el('button', 'game-card' + (r.gameId === id ? ' selected' : ''));
    card.disabled = !isHost;
    const ico = el('span', 'ico c-' + g.color);
    ico.append(el('i', null, g.ico));
    card.append(ico, el('b', null, g.name), el('span', 'players', g.players + ' joueurs'), el('span', 'desc', g.desc));
    card.onclick = () => net.send({ t: 'select', gameId: id });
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
  let hint = '';
  if (r.playing) hint = 'Une partie est en cours… tu joueras à la prochaine !';
  else if (!isHost) hint = "En attente de l'hôte pour lancer la partie.";
  else if (n < g.min) hint = `Il faut au moins ${g.min} joueurs pour ${g.name}. Partage le code !`;
  else if (n > g.max) hint = `${g.name} se joue à ${g.max} maximum${r.optionDefs?.length ? ' dans ce mode' : ''}.`;
  $('lobby-hint').textContent = hint;
  $('btn-start').disabled = n < g.min || n > g.max;

  const res = $('results');
  if (r.results && r.results.lines.length) {
    res.replaceChildren(el('h2', null, `Résultats : ${GAMES[r.results.gameId].name}`));
    const ol = el('ol', 'results');
    r.results.lines.forEach((l) => {
      const li = el('li');
      li.append(el('span', 'pname', l.name), el('span', 'muted', l.info));
      ol.append(li);
    });
    res.append(ol);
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
  });
}

function unmountGame() {
  if (state.game) { try { state.game.unmount(); } catch (e) { console.error(e); } }
  state.game = null;
  state.gameId = null;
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
  const inGame = m.playing && m.gamePlayers.includes(state.me);
  if (inGame) {
    if (!state.game) mountGame(m.gameId);
    return;
  }
  if (state.game) unmountGame();
  show('lobby');
  renderLobby();
});

net.on('g', (m) => state.game?.onMessage(m.d));

net.on('left', () => {
  unmountGame();
  state.room = null;
  state.me = null;
  state.code = null;
  sessionStorage.removeItem('code');
  history.replaceState(null, '', location.pathname);
  $('code').value = '';
  show('home');
});

net.on('error', (m) => {
  toast(m.msg, 3500);
  // Code invalide après une reconnexion : la partie n'existe plus.
  if (!state.room && state.code) {
    state.code = null;
    sessionStorage.removeItem('code');
    history.replaceState(null, '', location.pathname);
    show('home');
  }
});

// Après (re)connexion, on revient automatiquement dans la partie.
net.onOpen(() => {
  if (state.code) {
    const name = localStorage.getItem('pseudo') || $('pseudo').value.trim();
    if (name) net.send({ t: 'join', code: state.code, name, token });
  }
});

let slowTimer;
net.onStatus((s) => {
  const st = $('status');
  clearTimeout(slowTimer);
  if (s === 'ok') { st.classList.add('hidden'); return; }
  if (s === 'replaced') {
    st.textContent = 'Tu as ouvert le jeu dans un autre onglet.';
    st.classList.remove('hidden');
    return;
  }
  st.textContent = 'Connexion au serveur…';
  st.classList.remove('hidden');
  slowTimer = setTimeout(() => {
    st.textContent = 'Le serveur se réveille, ça peut prendre jusqu’à une minute…';
  }, 4000);
});

show('home');
net.connect();

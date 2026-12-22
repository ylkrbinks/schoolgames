// Arène — écran « Choix du mode » (étape 3 de l'interface).
// BRANCHÉ SUR LE JEU : modes réels (Duel, Équipes, Chacun pour soi) avec leurs règles (shared.js),
// cartes conseillées pour chaque mode, partie rapide dans ce mode, partie privée avec code.
// DONNÉES DE DÉMONSTRATION : étiquette « Populaire », modes Domination et Capture de drapeau (bientôt).
import { MODES, MAPS, mapsForMode } from '../js/games/fps/shared.js';
import { icon, modeArt } from './icons.js';
import { bindTilt, stagger, hydrateIcons } from './ui-kit.js';
import { sfx } from './ui-sfx.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const min = (ms) => Math.round(ms / 60000);

export const MODE_CARDS = [
  { id: 'duel', art: 'duel', title: 'Duel', desc: '1 contre 1, en manches. Le plus précis gagne.', players: '1 contre 1', goal: `Premier à ${MODES.duel.roundsToWin} manches` },
  { id: 'equipes', art: 'team', title: 'Équipes', desc: 'Rouges contre bleus. Élimine toute l’équipe adverse pour gagner la manche.', players: '2 c. 2 à 4 c. 4', goal: `Premier à ${MODES.equipes.roundsToWin} manches` },
  { id: 'ffa', art: 'ffa', title: 'Chacun pour soi', desc: 'Tout le monde contre tout le monde. On réapparaît tout de suite.', players: 'Jusqu’à 8', goal: `${MODES.ffa.killsToWin} éliminations · ${min(MODES.ffa.timeMs)} min`, badge: ['hot', 'fire', 'Populaire'] },
  { id: 'dom', art: 'dom', title: 'Domination', desc: 'Tiens les zones le plus longtemps possible.', players: '6 à 8', goal: 'Zones à capturer', soon: true },
  { id: 'ctf', art: 'ctf', title: 'Capture de drapeau', desc: 'Vole le drapeau adverse et ramène-le chez toi.', players: '6 à 8', goal: '3 captures', soon: true },
];
// Couleurs des vignettes de cartes, d'après leur décor
export const THEME = {
  metro: ['#3b4cc0', '#19cfff'], park: ['#ff5fae', '#ffb320'], desert: ['#ffb320', '#d4572a'], island: ['#19cfff', '#14b86a'],
  snow: ['#bfe6ff', '#6f8cff'], jungle: ['#36dd6e', '#0b7a44'], city: ['#7b2ff7', '#ff3d9a'],
  japon: ['#ff7fa8', '#8f1f3a'], venise: ['#2fb5b0', '#c4604a'], foire: ['#ffc53d', '#c42f6a'],
};
export const modeName = (id) => MODES[id]?.name ?? '';
export const mapName = (i) => MAPS[+i]?.name ?? 'Au hasard';
// Cartes prévues pour un mode (taille adaptée : voir MODE_SIZES dans shared.js)
const mapsFor = (mode) => mapsForMode(mode).map((i) => ({ m: MAPS[i], i }));

const card = (c, tag = 'button') => `
  <${tag} class="card card--${c.art} mode-card anim-host${c.soon ? ' is-soon' : ''}" data-mode="${c.id}" ${c.soon ? 'aria-disabled="true"' : ''} ${tag === 'button' ? 'data-sfx="confirm"' : ''}>
    ${c.soon ? `<span class="badge badge--soon">${icon('lock')}Bientôt</span>` : c.badge ? `<span class="badge badge--${c.badge[0]}">${icon(c.badge[1])}${c.badge[2]}</span>` : ''}
    ${modeArt(c.art, 'card-ico')}
    <span class="card-title">${c.title}</span>
    <span class="card-desc">${c.desc}</span>
    <span class="card-meta"><span>${icon('users')}${c.players}</span><span>${icon('trophy')}${c.goal}</span></span>
    ${c.soon ? `<span class="soon-veil">${icon('lock')}<span>En développement</span></span>` : ''}
  </${tag}>`;

// onGo(kind, mode, map) : kind = 'quick' | 'private' ; map = index en texte ou 'x' (au hasard)
export function mountModes(root, { onGo, onToggle, pick }) {
  root.innerHTML = `
    <header class="modes-top">
      <button class="btn-icon btn-icon--round back" id="modes-back" data-sfx="back" aria-label="Retour"><svg class="ico" data-i="back"></svg></button>
      <h2 class="modes-title" id="modes-title">Choisis un mode</h2>
      <span class="chip chip--dim kbd-hints"><span class="kbd">Échap</span> retour</span>
    </header>
    <div class="modes-grid" id="modes-grid">${MODE_CARDS.map((c) => card(c)).join('')}</div>
    <div class="modes-detail hidden" id="modes-detail">
      <div class="detail-card" id="detail-card"></div>
      <div class="panel panel--glass detail-opts">
        <div class="ribbon"><svg class="ico" data-i="map"></svg>Carte</div>
        <div class="map-list" id="map-list" role="radiogroup" aria-label="Carte"></div>
        <p class="detail-note label" id="detail-note"></p>
        <button class="btn btn--accent btn--xl btn--play btn--block" id="m-quick" data-sfx="confirm">
          <svg class="ico" data-i="play"></svg><span class="btn-stack">Partie rapide<span class="btn-sub">avec les joueurs en ligne</span></span>
        </button>
        <button class="btn btn--secondary btn--block" id="m-private" data-sfx="confirm">
          <svg class="ico" data-i="key"></svg><span class="btn-stack">Partie privée<span class="btn-sub">un code à donner à tes potes</span></span>
        </button>
      </div>
    </div>`;
  hydrateIcons(root);
  const $ = (s) => root.querySelector(s);
  root.querySelectorAll('.mode-card').forEach((c) => bindTilt(c));

  let mode = null, map = 'x', isOpen = false;

  function showGrid() {
    mode = null;
    $('#modes-detail').classList.add('hidden');
    $('#modes-grid').classList.remove('hidden');
    $('#modes-title').textContent = 'Choisis un mode';
    stagger(root, '#modes-grid > .card', 'pop-in', 60);
  }
  function showDetail(id) {
    const c = MODE_CARDS.find((x) => x.id === id);
    mode = id;
    $('#modes-title').textContent = c.title;
    $('#detail-card').innerHTML = card(c, 'div');
    hydrateIcons($('#detail-card'));
    bindTilt($('#detail-card .card'), 5);
    const list = mapsFor(id);
    if (pick?.mode !== id || !(pick.map === 'x' || list.some(({ i }) => String(i) === pick.map))) map = 'x';
    else map = pick.map;
    $('#map-list').innerHTML = [{ i: 'x' }, ...list].map(({ m, i }) => {
      const [a, b] = m ? THEME[m.theme] ?? THEME.city : ['#4a2fa0', '#2b1866'];
      return `<button class="map-tile" role="radio" data-map="${i}" style="--m1:${a};--m2:${b}">
        <span class="map-art">${icon(m ? 'map' : 'refresh')}</span>
        <b>${m ? esc(m.name) : 'Au hasard'}</b><span>${m ? esc(m.size) : 'parmi les ' + list.length}</span></button>`;
    }).join('');
    selectMap(map, false);
    $('#modes-grid').classList.add('hidden');
    $('#modes-detail').classList.remove('hidden');
    stagger(root, '#detail-card, .detail-opts > *', 'pop-in', 50);
    $('#m-quick').focus({ preventScroll: true });
  }
  function selectMap(i, sound = true) {
    map = String(i);
    root.querySelectorAll('.map-tile').forEach((t) => t.setAttribute('aria-checked', t.dataset.map === map));
    const c = MODE_CARDS.find((x) => x.id === mode);
    $('#detail-note').innerHTML = `${icon('trophy')}${esc(c.goal)} <span class="sep">·</span> ${icon('map')}${esc(mapName(map))}`;
    if (sound) sfx.play('tick');
  }

  $('#modes-grid').addEventListener('click', (e) => {
    const c = e.target.closest('.mode-card');
    if (!c) return;
    if (c.classList.contains('is-soon')) { c.classList.remove('is-shake'); void c.offsetWidth; c.classList.add('is-shake'); return; }
    showDetail(c.dataset.mode);
  });
  $('#map-list').addEventListener('click', (e) => { const t = e.target.closest('.map-tile'); if (t) selectMap(t.dataset.map); });
  $('#map-list').addEventListener('keydown', (e) => {
    const tiles = [...root.querySelectorAll('.map-tile')];
    const i = tiles.findIndex((t) => t.dataset.map === map);
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    const t = tiles[(i + d + tiles.length) % tiles.length];
    selectMap(t.dataset.map); t.focus();
  });
  $('#m-quick').onclick = () => onGo('quick', mode, map);
  $('#m-private').onclick = () => onGo('private', mode, map);
  $('#modes-back').onclick = () => back();

  function open() {
    if (isOpen) return;
    isOpen = true;
    root.classList.remove('hidden');
    onToggle?.(true);
    showGrid();
    root.querySelector('.mode-card').focus({ preventScroll: true });
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    root.classList.add('hidden');
    onToggle?.(false);
  }
  // Retour : du détail vers la grille, de la grille vers l'accueil
  function back() { if (mode) showGrid(); else close(); }
  return { open, close, back, get isOpen() { return isOpen; } };
}

// Arène — écran Personnage (étape 5 de l'interface), ouvert par le bouton PERSONNAGE de l'accueil.
// À gauche : ton personnage en 3D (on le fait tourner, trois poses). À droite : onglets Peau, Coiffe, Tenue,
// Gants, Motif, Couleur, avec des vignettes par rareté. Survol = essayage instantané, clic = choisir,
// ÉQUIPER = enregistrer.
// BRANCHÉ SUR LE JEU : l'apparence est enregistrée dans le navigateur, envoyée au serveur en rejoignant une partie,
// et les autres joueurs la voient en jeu (couleur de veste choisie en Chacun pour soi si elle est libre).
// DONNÉES DE DÉMONSTRATION : le niveau du joueur (qui débloque les objets) vient de demo-data.js.
import { PARTS, PART, RARITY, loadLook, saveLook, sanitizeLook } from '../js/games/fps/skins.js';
import { icon } from './icons.js';
import { bindTabs, confetti, hydrateIcons, stagger, motionOff, getPref } from './ui-kit.js';
import { sfx } from './ui-sfx.js';

if (!document.querySelector('link[data-chr]')) {
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = new URL('./character.css', import.meta.url).href;
  l.dataset.chr = '';
  document.head.append(l);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hex = (c) => '#' + c.toString(16).padStart(6, '0');
const O = '#1a0940'; // contour (comme les icônes)
const ol = `stroke="${O}" stroke-width="2.6" stroke-linejoin="round"`;
const JACKET = '#b46bff', JACKET_D = '#6e3aa8', SKIN = '#f6d0b0';

// ---------- vignettes dessinées (48 × 48) ----------
const face = (y) => `<rect x="17.5" y="${y}" width="3.6" height="5.4" rx="1" fill="${O}"/><rect x="26.9" y="${y}" width="3.6" height="5.4" rx="1" fill="${O}"/><rect x="20.5" y="${y + 9}" width="7" height="2.4" rx="1" fill="${O}"/>`;
const shine = '<path d="M14 12l6-4" stroke="#fff" stroke-opacity=".7" stroke-width="2.4" stroke-linecap="round"/>';
const head = (fill = SKIN) => `<rect x="11" y="15" width="26" height="26" rx="4" fill="${fill}" ${ol}/>${face(23)}`;
const HATS = {
  auto: `${head()}<rect x="8" y="7" width="32" height="12" rx="6" fill="#5b6a3e" ${ol}/><rect x="6" y="16" width="36" height="4" rx="2" fill="#4f5a3a" ${ol}/>
    <circle cx="39" cy="38" r="7.5" fill="#19cfff" ${ol}/><path d="M35.6 38a3.4 3.4 0 1 1 1.4 2.8" fill="none" stroke="${O}" stroke-width="2" stroke-linecap="round"/><path d="m35 40.5 2 .6.5-2" fill="none" stroke="${O}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  none: head(),
  helmet: `${head()}<rect x="8" y="6" width="32" height="13" rx="6" fill="#5b6a3e" ${ol}/><rect x="6" y="16" width="36" height="4" rx="2" fill="#4f5a3a" ${ol}/><rect x="20" y="11" width="8" height="4" rx="1" fill="${O}"/>`,
  bandana: `${head()}<rect x="10" y="15" width="28" height="6" rx="2" fill="${JACKET}" ${ol}/><path d="M37 18l7 4-3 4M37 19l5 8" fill="${JACKET}" ${ol}/>`,
  bush: `${head()}<rect x="11" y="4" width="26" height="11" rx="3" fill="#c7a878" ${ol}/><rect x="11" y="11" width="26" height="3.5" fill="#4f5a3a"/><rect x="2" y="14" width="44" height="4.5" rx="2" fill="#b39468" ${ol}/>`,
  cap: `${head()}<rect x="10" y="6" width="28" height="12" rx="6" fill="${JACKET}" ${ol}/><rect x="3" y="15" width="24" height="4.5" rx="2" fill="${JACKET_D}" ${ol}/><circle cx="24" cy="6" r="2" fill="#fff" ${ol}/>`,
  beanie: `${head()}<rect x="10" y="4" width="28" height="14" rx="7" fill="${JACKET}" ${ol}/><rect x="9" y="14" width="30" height="6" rx="2" fill="${JACKET_D}" ${ol}/><circle cx="24" cy="4" r="3.6" fill="#fff" ${ol}/>`,
  mask: `<rect x="11" y="15" width="26" height="26" rx="4" fill="${SKIN}" ${ol}/><rect x="17.5" y="23" width="3.6" height="5.4" rx="1" fill="${O}"/><rect x="26.9" y="23" width="3.6" height="5.4" rx="1" fill="${O}"/>
    <rect x="10" y="14" width="28" height="7" rx="2" fill="#22252d" ${ol}/><rect x="10" y="30" width="28" height="12" rx="3" fill="#22252d" ${ol}/><path d="M37 16l7 3-2 5" fill="#22252d" ${ol}/>`,
  pilot: `${head()}<rect x="7" y="5" width="34" height="22" rx="9" fill="#f2f3f6" ${ol}/><rect x="10" y="17" width="28" height="9" rx="3" fill="#19cfff" ${ol}/><path d="M13 20h8" stroke="#fff" stroke-width="2" stroke-linecap="round"/><rect x="21" y="5" width="6" height="9" fill="${JACKET}"/>`,
  crown: `${head()}<path d="M10 17V5l6 5 8-7 8 7 6-5v12Z" fill="#ffc23d" ${ol}/><circle cx="24" cy="13" r="2.6" fill="#19cfff" ${ol}/>`,
};
const torso = (fill, inner = '') => `<rect x="8" y="7" width="32" height="35" rx="5" fill="${fill}" ${ol}/><rect x="8" y="7" width="32" height="6" rx="3" fill="#000" fill-opacity=".25"/>${inner}<rect x="8" y="7" width="32" height="35" rx="5" fill="none" ${ol}/>`;
const MOTIFS = {
  badge: `<rect x="12.5" y="16" width="8" height="8" rx="1.5" fill="#fff" ${ol}/><rect x="15" y="18.5" width="3" height="3" fill="${JACKET_D}"/>`,
  plain: '',
  stripes: `<rect x="16.5" y="14" width="4" height="26" fill="#fff"/><rect x="27.5" y="14" width="4" height="26" fill="#fff"/>`,
  sash: `<path d="M34 10 12 40h7l21-27Z" fill="#22252d"/>${[0, 1, 2, 3].map((i) => `<rect x="${31 - i * 5.2}" y="${15 + i * 6.6}" width="4" height="3.2" rx="1" fill="#ffc23d" transform="rotate(-54 ${33 - i * 5.2} ${16.6 + i * 6.6})"/>`).join('')}`,
  chevron: [16, 23, 30].map((y) => `<path d="M13 ${y}l11 6 11-6" fill="none" stroke="#fff" stroke-width="3.2" stroke-linejoin="round"/>`).join(''),
  camo: `<rect x="11" y="16" width="9" height="6" rx="2" fill="#22252d"/><rect x="25" y="20" width="11" height="5" rx="2" fill="#4f5a3a"/><rect x="15" y="27" width="8" height="7" rx="2" fill="#4f5a3a"/><rect x="27" y="31" width="8" height="6" rx="2" fill="#22252d"/><rect x="10" y="36" width="7" height="4" rx="1" fill="#22252d"/>`,
  bolt: `<path d="M27 13 17 28h7l-3 11 10-15h-7Z" fill="#ffc23d" ${ol}/>`,
};
function art(part, it) {
  let body = '';
  if (part === 'peau') body = `<rect x="9" y="9" width="30" height="30" rx="5" fill="${hex(it.color)}" ${ol}/>${face(19)}${it.metal ? shine : ''}`;
  else if (part === 'cheveux') {
    // Tête avec cheveux (dessus, frange, tempes) ; « selon le pseudo » : trois mèches de couleurs possibles
    const hair = (c) => `<rect x="9" y="8" width="30" height="11" rx="5" fill="${c}" ${ol}/><rect x="9" y="14" width="5" height="14" rx="2" fill="${c}" ${ol}/><rect x="34" y="14" width="5" height="14" rx="2" fill="${c}" ${ol}/>`;
    body = it.hair === 'auto'
      ? `${head()}<rect x="9" y="8" width="10" height="11" rx="4" fill="#4a2f1f" ${ol}/><rect x="19" y="8" width="10" height="11" rx="2" fill="#f0c75e" ${ol}/><rect x="29" y="8" width="10" height="11" rx="4" fill="#c4582a" ${ol}/>`
      : `${head()}${hair(hex(it.color))}`;
  } else if (part === 'yeux') {
    const eye = (x) => `<rect x="${x}" y="17" width="7" height="10" rx="1.5" fill="${hex(it.color)}" ${ol}/>`;
    body = `<rect x="7" y="7" width="34" height="34" rx="5" fill="${SKIN}" ${ol}/>${eye(14)}${eye(27)}<rect x="19" y="32" width="10" height="3" rx="1" fill="${O}"/>${it.glow ? shine : ''}`;
  } else if (part === 'coiffe') body = HATS[it.hat];
  else if (part === 'tenue') {
    const leg = (x) => `<rect x="${x}" y="5" width="11" height="31" rx="2.5" fill="${hex(it.pants)}" ${ol}/>`;
    const st = it.stripe ? `<rect x="11.5" y="8" width="2.6" height="26" fill="${hex(it.stripe)}"/><rect x="34" y="8" width="2.6" height="26" fill="${hex(it.stripe)}"/>` : '';
    const shoe = (x) => `<rect x="${x}" y="35" width="15" height="8" rx="3" fill="${hex(it.shoes)}" ${ol}/>`;
    body = `${leg(11)}${leg(26)}${st}${shoe(5)}${shoe(26)}`;
  } else if (part === 'gants') {
    const c = it.glove == null ? SKIN : it.glove === 'team' ? JACKET : hex(it.glove);
    body = `<rect x="14" y="36" width="20" height="8" rx="2" fill="${it.glove == null ? SKIN : '#22252d'}" ${ol}/>
      <rect x="14" y="10" width="20" height="28" rx="7" fill="${c}" ${ol}/>
      <rect x="5" y="22" width="11" height="8" rx="4" fill="${c}" ${ol} transform="rotate(-35 10 26)"/>
      <path d="M20.5 12v10M27.5 12v10" stroke="${O}" stroke-width="2" stroke-linecap="round"/>${it.metal ? shine : ''}`;
  } else if (part === 'motif') body = torso(JACKET, MOTIFS[it.motif]);
  else if (part === 'couleur') body = torso(hex(it.color), MOTIFS.badge.replace(JACKET_D, O));
  return `<svg class="chr-art" viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
}

export function mountCharacter(host, { name, level, onSaved, onToggle }) {
  host.innerHTML = `
    <header class="chr-top">
      <button class="btn-icon btn-icon--round back" data-c="back" data-sfx="back" aria-label="Retour"><svg class="ico" data-i="back"></svg></button>
      <h2 class="chr-title">Personnage</h2>
      <span class="chip chip--dim kbd-hints"><span class="kbd">Échap</span> retour</span>
    </header>
    <div class="chr">
      <section class="chr-stage">
        <canvas class="chr-canvas" data-c="canvas" aria-label="Ton personnage en 3D, glisse pour le faire tourner"></canvas>
        <div class="chr-poses tabs" role="tablist" aria-label="Pose" data-c="poses">
          <button class="tab" role="tab" data-tab="idle" aria-selected="true">${icon('user')}Repos</button>
          <button class="tab" role="tab" data-tab="victory">${icon('trophy')}Victoire</button>
          <button class="tab" role="tab" data-tab="wave">${icon('friends')}Salut</button>
        </div>
        <p class="chr-hint label">${icon('rotate')}Glisse pour tourner</p>
      </section>
      <section class="panel panel--glass chr-side">
        <div class="tabs chr-tabs" role="tablist" aria-label="Partie du personnage" data-c="tabs">
          ${PARTS.map((p, i) => `<button class="tab" role="tab" data-tab="${p.key}" aria-selected="${i === 0}">${icon(p.icon)}<span>${p.label}</span></button>`).join('')}
        </div>
        <div class="chr-grid" data-c="grid" role="listbox"></div>
        <div class="chr-info">
          <div class="chr-name"><b data-c="iname"></b><span data-c="irar"></span></div>
          <p class="chr-note" data-c="inote"></p>
          <button class="btn btn--accent btn--block chr-equip" data-c="equip" data-sfx="confirm">${icon('check')}<span>Équiper</span></button>
        </div>
      </section>
    </div>`;
  host.classList.add('chr-screen', 'hidden');
  hydrateIcons(host);
  const $ = (k) => host.querySelector(`[data-c="${k}"]`);
  const grid = $('grid'), equipBtn = $('equip');

  let saved = loadLook(), draft = { ...saved }, part = PARTS[0].key, preview = null, isOpen = false, hoverI = null;
  const locked = (it) => it.lvl > level;
  const same = (a, b) => PARTS.every((p) => a[p.key] === b[p.key]);
  // Objet affiché pour une partie : -1 (automatique) correspond à la première vignette... sauf peau et tenue
  // qui restent « au hasard du pseudo » tant qu'on n'a rien choisi : aucune vignette n'est alors cochée.
  const cur = (look, key) => look[key];

  function renderGrid() {
    const P = PART[part];
    grid.innerHTML = P.items.map((it, i) => `
      <button class="item item--${it.rarity} chr-item${locked(it) ? ' is-locked' : ''}${cur(draft, part) === i ? ' is-selected' : ''}" role="option"
        aria-selected="${cur(draft, part) === i}" data-i="${i}" title="${esc(it.name)}">
        ${art(part, it)}
        <b>${esc(it.name)}</b>
        ${locked(it) ? `${icon('lock', 'lock')}<span class="chr-lvl">Niv. ${it.lvl}</span>` : ''}
        ${cur(saved, part) === i ? `<span class="chr-tag">${icon('check')}</span>` : ''}
      </button>`).join('');
    stagger(grid, ':scope > *');
    renderInfo();
  }

  // Ligne d'infos sous la grille : objet survolé (ou choisi), rareté, condition de déblocage.
  function renderInfo() {
    const P = PART[part];
    const i = hoverI ?? cur(draft, part);
    const it = P.items[i];
    $('iname').textContent = it ? it.name : 'Au hasard (selon ton pseudo)';
    $('irar').innerHTML = it ? `<span class="badge badge--straight badge--${it.rarity}">${RARITY[it.rarity]}</span>` : '';
    $('inote').textContent = it && locked(it) ? `Débloqué au niveau ${it.lvl} (tu es niveau ${level}).` : it?.note || P.note || '';
    // Bouton : rien de nouveau / objet verrouillé dans la sélection / équiper
    const lockedPick = PARTS.find((p) => draft[p.key] >= 0 && locked(p.items[draft[p.key]]));
    const changed = !same(draft, saved);
    equipBtn.classList.toggle('is-locked', !!lockedPick);
    equipBtn.disabled = !changed && !lockedPick;
    equipBtn.querySelector('span').textContent = lockedPick
      ? `Niveau ${lockedPick.items[draft[lockedPick.key]].lvl} requis`
      : changed ? 'Équiper' : 'Équipé';
    equipBtn.classList.toggle('is-done', !changed && !lockedPick);
  }

  function show(look) { preview?.setLook(look); }

  grid.addEventListener('pointerover', (e) => {
    const b = e.target.closest('.chr-item');
    if (!b) return;
    const i = +b.dataset.i;
    if (hoverI === i) return;
    hoverI = i;
    show({ ...draft, [part]: i });
    renderInfo();
  });
  grid.addEventListener('pointerleave', () => { hoverI = null; show(draft); renderInfo(); });
  grid.addEventListener('focusin', (e) => {
    const b = e.target.closest('.chr-item');
    if (b) { hoverI = +b.dataset.i; show({ ...draft, [part]: hoverI }); renderInfo(); }
  });
  grid.addEventListener('click', (e) => {
    const b = e.target.closest('.chr-item');
    if (!b) return;
    const i = +b.dataset.i;
    draft = { ...draft, [part]: i };
    sfx.play(locked(PART[part].items[i]) ? 'error' : 'tick');
    for (const x of grid.children) { const on = +x.dataset.i === i; x.classList.toggle('is-selected', on); x.setAttribute('aria-selected', on); }
    show(draft);
    renderInfo();
  });

  equipBtn.onclick = () => {
    if (equipBtn.classList.contains('is-locked')) { sfx.play('error'); equipBtn.classList.remove('is-shake'); void equipBtn.offsetWidth; equipBtn.classList.add('is-shake'); return; }
    saved = sanitizeLook(draft);
    saveLook(saved);
    sfx.play('unlock');
    if (!motionOff()) confetti(host, 60);
    renderGrid();
    onSaved?.(saved);
  };

  bindTabs($('tabs'), (key) => { if (!isOpen) return; part = key; hoverI = null; renderGrid(); });
  bindTabs($('poses'), (p) => preview?.setPose(p));
  $('back').onclick = () => close();

  const onKey = (e) => {
    if (!isOpen) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); sfx.play('back'); close(); }
  };
  document.addEventListener('keydown', onKey, true);

  async function open() {
    if (isOpen) return;
    isOpen = true;
    saved = loadLook();
    draft = { ...saved };
    hoverI = null;
    host.classList.remove('hidden');
    onToggle?.(true);
    renderGrid();
    stagger(host.querySelector('.chr'), ':scope > *', 'x');
    try {
      const m = await import('./character3d.js');
      if (!isOpen) return;
      const eco = getPref('eco');
      const old = $('canvas'), canvas = old.cloneNode(); // un canvas neuf à chaque ouverture (nouveau contexte WebGL)
      old.replaceWith(canvas);
      preview = m.mountCharacter(canvas, { name, look: draft, still: eco || motionOff(), lowPower: eco });
      preview.setPose(host.querySelector('[data-c="poses"] [aria-selected="true"]')?.dataset.tab || 'idle');
    } catch (err) {
      console.warn('Aperçu 3D indisponible', err);
      $('canvas').classList.add('hidden');
    }
    host.querySelector('.chr-tabs [aria-selected="true"]')?.focus();
  }
  function close() {
    if (!isOpen) return;
    isOpen = false;
    preview?.dispose();
    preview = null;
    host.classList.add('hidden');
    onToggle?.(false);
  }
  return { open, close, get isOpen() { return isOpen; } };
}

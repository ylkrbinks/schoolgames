// Arène — écran Équipement, ouvert EN JEU avec la touche B (ou l'onglet « Équipement » du menu).
// BRANCHÉ SUR LE JEU : vraies armes et vraies valeurs (weapons.js) ; ÉQUIPER envoie la classe au serveur
// (via onEquip, qui appelle chooseClass dans fps.js) et la garde pour les prochaines parties (« arena-class »).
// Seulement l'arme principale : le pistolet et le couteau sont les mêmes pour tout le monde.
import { COMPILED, WEAPON_ORDER, CLASS_DEFS } from '../js/games/fps/weapons.js';
import { icon, weaponArt } from './icons.js';
import { stagger, hydrateIcons, confetti, motionOff, getPref } from './ui-kit.js';
import { sfx } from './ui-sfx.js';

// la feuille de style de l'écran se charge avec lui (le jeu tourne dans index.html, pas dans arene.html)
if (!document.querySelector('link[data-lo]')) {
  const l = document.createElement('link');
  l.rel = 'stylesheet'; l.href = new URL('./loadout.css', import.meta.url).href; l.dataset.lo = '';
  document.head.append(l);
}

const ROLE = {
  ar: 'Polyvalent', smg: 'Rapide et mobile', sniper: 'Longue distance', shotgun: 'Mortel de près',
  pistol: 'Arme de secours', knife: 'Silencieux, coup de dos mortel',
};
// Barres de stats : valeurs du jeu ramenées entre 0 et 1 (mêmes formules que le guide de style)
const STATS = [
  ['Dégâts', (w) => (w.kind === 'melee' ? w.attacks.stab.damage : w.damage.body * (w.fire.pellets || 1)) / 104],
  ['Cadence', (w) => Math.min(1, w.fire.rate / 15)],
  ['Précision', (w) => (w.kind === 'melee' ? 1 : 1 - Math.min(1, w.spread.hip / 7.5))],
  ['Portée', (w) => (w.kind === 'melee' ? 0.05 : w.damage.falloff ? w.damage.falloff.end / 100 : 1)],
  ['Mobilité', (w) => Math.min(1, Math.max(0.05, (w.move - 0.85) / 0.3))],
  ['Chargeur', (w) => (w.kind === 'melee' ? 1 : Math.min(1, w.mag / 40))],
];
const statOf = (id) => STATS.map(([, f]) => Math.max(0.03, Math.min(1, f(COMPILED[id]))));
// Chiffres réels affichés sous les barres
function facts(id) {
  const w = COMPILED[id];
  if (w.kind === 'melee') return [`Taille ${w.attacks.slash.damage}`, `Estoc ${w.attacks.stab.damage}`, 'Dos : élimine'];
  const dmg = w.fire.pellets > 1 ? `${w.fire.pellets} × ${w.damage.body}` : w.damage.body;
  const t = String(w.reload.time).replace('.', ',');
  return [`${dmg} dégâts`, `${w.mag} balles`, w.reload.mode === 'shell' ? `${t} s par cartouche` : `${t} s recharge`];
}

const PRIMARY = CLASS_DEFS.map((c) => c.weapon); // ar, smg, sniper, shotgun
const weaponIndex = (id) => WEAPON_ORDER.indexOf(id);

/**
 * host : élément où dessiner l'écran (masqué tant qu'il est fermé).
 * equipped() : index de la classe équipée (CLASS_DEFS) ; onEquip(c) : équiper la classe c ;
 * note() : petite phrase sous le bouton (quand l'arme arrive) ; onClose(how) : 'back' (Échap, flèche) ou 'equip'.
 */
export function mountLoadout(host, { equipped, onEquip, onClose, note }) {
  host.classList.add('lo-screen', 'hidden');
  host.setAttribute('aria-label', 'Équipement');
  host.innerHTML = `
    <header class="lo-top">
      <button class="btn-icon btn-icon--round back" data-lo="back" data-sfx="back" aria-label="Retour"><svg class="ico" data-i="back"></svg></button>
      <h2 class="lo-title">Équipement</h2>
      <span class="chip chip--dim kbd-hints"><span class="kbd">1</span><span class="kbd">2</span><span class="kbd">3</span><span class="kbd">4</span> armes <span class="kbd">Entrée</span> équiper <span class="kbd">B</span> retour au jeu</span>
    </header>
    <div class="lo">
      <div class="lo-list" data-lo="list">
        <h3 class="lo-head">Arme principale</h3>
        <div class="lo-items">${PRIMARY.map((id, i) => `
          <button class="item lo-item anim-host" data-w="${id}">
            <span class="kbd lo-key">${i + 1}</span>
            ${weaponArt(id)}<b>${esc(COMPILED[id].short ?? COMPILED[id].name)}</b>
            <span class="lo-tag hidden">${icon('check')}Équipé</span>
          </button>`).join('')}</div>
      </div>
      <div class="lo-stage">
        <canvas class="lo-canvas" data-lo="canvas" aria-label="Aperçu 3D de l'arme : fais-la tourner à la souris"></canvas>
        <div class="lo-name"><span class="badge badge--accent badge--straight" data-lo="role"></span><h3 data-lo="title"></h3></div>
        <button class="btn btn--ghost btn--sm lo-inspect" data-lo="inspect"><svg class="ico" data-i="inspect"></svg>Inspecter</button>
        <p class="lo-hint label"><svg class="ico" data-i="rotate"></svg>Glisse pour tourner l'arme</p>
      </div>
      <div class="panel panel--glass lo-stats">
        <div class="ribbon"><svg class="ico" data-i="stats"></svg>Stats</div>
        <div class="lo-bars">${STATS.map(([n], i) => `<div class="stat-line"><span>${n}</span><div class="stat-bar" data-k="${i}" style="--v:0;--d:0"><span class="base"></span><span class="diff"></span></div><span class="num" data-n="${i}"></span></div>`).join('')}</div>
        <p class="lo-facts" data-lo="facts"></p>
        <p class="lo-cmp label" data-lo="cmp"></p>
        <button class="btn btn--accent btn--xl btn--block" data-lo="equip"><svg class="ico" data-i="check"></svg><span data-lo="equip-txt">Équiper</span></button>
        <p class="lo-note" data-lo="note"></p>
      </div>
    </div>`;
  hydrateIcons(host);
  const $ = (k) => host.querySelector(`[data-lo="${k}"]`);
  const items = [...host.querySelectorAll('.lo-item')];
  const eqId = () => PRIMARY[equipped()] ?? PRIMARY[0];

  let cur = null, isOpen = false, preview = null, closeTimer = 0; // arme regardée (fixée à l'ouverture)

  function showStats(id, cmp) {
    const a = statOf(id), b = cmp ? statOf(cmp) : a;
    a.forEach((v, i) => {
      const bar = host.querySelector(`.stat-bar[data-k="${i}"]`), num = host.querySelector(`[data-n="${i}"]`);
      const d = b[i] - v, diff = cmp && Math.abs(d) > 0.01;
      bar.classList.toggle('is-up', d > 0.01);
      bar.classList.toggle('is-down', d < -0.01);
      bar.style.setProperty('--v', v);
      bar.style.setProperty('--d', Math.abs(d));
      num.textContent = diff ? `${d > 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}` : i === 5 && COMPILED[id].kind === 'melee' ? '∞' : Math.round(v * 100);
      num.className = 'num' + (d > 0.01 ? ' up' : d < -0.01 ? ' down' : '');
    });
    $('cmp').innerHTML = cmp && cmp !== id ? `Comparaison avec <b>${esc(COMPILED[cmp].name)}</b>` : '';
  }
  function refresh() {
    const eq = eqId();
    items.forEach((it) => {
      it.classList.toggle('is-selected', it.dataset.w === cur);
      const on = it.dataset.w === eq;
      it.querySelector('.lo-tag').classList.toggle('hidden', !on);
      it.classList.toggle('is-equipped', on);
    });
    const w = COMPILED[cur];
    $('title').textContent = w.name;
    $('role').textContent = ROLE[cur] ?? '';
    $('facts').innerHTML = facts(cur).map((t) => `<span>${esc(t)}</span>`).join('');
    const done = cur === eq;
    $('equip').disabled = done;
    $('equip').classList.toggle('btn--play', !done);
    $('equip-txt').textContent = done ? 'Équipé' : 'Équiper';
    $('note').textContent = note?.() ?? '';
    showStats(cur);
  }
  function select(id) {
    if (id === cur) return;
    cur = id;
    refresh();
    preview?.setWeapon(weaponIndex(id));
  }
  function equip() {
    const c = PRIMARY.indexOf(cur);
    if (c < 0 || c === equipped()) return;
    onEquip(c);
    refresh();
    sfx.play('unlock');
    confetti(host, 60);
    const btn = $('equip'); btn.classList.remove('is-done'); void btn.offsetWidth; btn.classList.add('is-done');
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => close('equip'), motionOff() ? 150 : 650); // retour au jeu tout seul
  }

  $('list').addEventListener('click', (e) => { const it = e.target.closest('.lo-item'); if (it) select(it.dataset.w); });
  // survol d'une autre arme : les barres montrent la différence
  $('list').addEventListener('pointerover', (e) => { const it = e.target.closest('.lo-item'); if (it && it.dataset.w !== cur) showStats(cur, it.dataset.w); });
  $('list').addEventListener('pointerleave', () => showStats(cur));
  $('equip').onclick = equip;
  $('inspect').onclick = () => preview?.inspect();
  $('back').onclick = () => close('back');

  // Clavier (capté avant le jeu, qui ignore alors les touches) : 1 à 4, Entrée, F, Échap. B est géré par le jeu.
  const onKey = (e) => {
    if (!isOpen) return;
    if (e.key >= '1' && e.key <= String(PRIMARY.length)) {
      e.preventDefault(); e.stopPropagation();
      const id = PRIMARY[+e.key - 1];
      select(id); sfx.play('tick');
      host.querySelector(`.lo-item[data-w="${id}"]`).focus({ preventScroll: true });
    } else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); equip(); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); sfx.play('back'); close('back'); }
    else if (e.key === 'f' || e.key === 'F') { e.stopPropagation(); preview?.inspect(); }
  };
  document.addEventListener('keydown', onKey, true);

  async function open() {
    if (isOpen) return;
    isOpen = true;
    cur = eqId();
    host.classList.remove('hidden');
    refresh();
    stagger(host, '.lo-item, .lo-stage, .lo-stats', 'pop-in');
    host.querySelector('.lo-item.is-selected').focus({ preventScroll: true });
    try {
      const { mountPreview } = await import('./loadout3d.js');
      if (!isOpen || preview) return;
      preview = mountPreview($('canvas'), { still: motionOff() || getPref('eco'), lowPower: getPref('eco') });
      preview.setWeapon(weaponIndex(cur));
    } catch (err) { console.error(err); }
  }
  function close(how = 'back') {
    clearTimeout(closeTimer);
    if (!isOpen) return;
    isOpen = false;
    preview?.dispose(); preview = null;
    host.classList.add('hidden');
    onClose?.(how);
  }
  function destroy() {
    isOpen = false;
    clearTimeout(closeTimer);
    preview?.dispose(); preview = null;
    document.removeEventListener('keydown', onKey, true);
    host.remove();
  }
  return { open, close, destroy, refresh: () => isOpen && refresh(), get isOpen() { return isOpen; } };
}

function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

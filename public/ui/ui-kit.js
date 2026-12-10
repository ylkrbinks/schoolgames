// Arène — petits outils d'interface réutilisés par tous les écrans.
import { sfx } from './ui-sfx.js';
import { icon } from './icons.js';

// ---------- préférences d'affichage (classes sur <html>) ----------
// reduce : réduire les animations · eco : mode économie · cb : couleurs pour daltoniens
const PREF_CLASS = { reduce: 'reduce-motion', eco: 'eco', cb: 'cb' };
let prefs = { reduce: false, eco: false, cb: false };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('ui-prefs') || '{}')); } catch { /* défaut */ }
export function applyPrefs() {
  for (const [k, c] of Object.entries(PREF_CLASS)) document.documentElement.classList.toggle(c, !!prefs[k]);
}
export function setPref(k, v) {
  prefs[k] = !!v;
  localStorage.setItem('ui-prefs', JSON.stringify(prefs));
  applyPrefs();
}
export const getPref = (k) => !!prefs[k];
export const motionOff = () => prefs.reduce || matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- fond vivant : dégradé, rayons, points, formes qui flottent ----------
const SHAPES = [
  '<svg viewBox="0 0 40 40"><path d="M20 4 36 34H4Z" fill="none" stroke="currentColor" stroke-width="5" stroke-linejoin="round"/></svg>',
  '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="14" fill="none" stroke="currentColor" stroke-width="5"/></svg>',
  '<svg viewBox="0 0 40 40"><path d="M20 6v28M6 20h28" stroke="currentColor" stroke-width="7" stroke-linecap="round"/></svg>',
  '<svg viewBox="0 0 40 40"><rect x="8" y="8" width="24" height="24" rx="5" fill="currentColor"/></svg>',
  '<svg viewBox="0 0 40 40"><path d="M4 26l8-10 8 10 8-10 8 10" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="9" fill="currentColor"/></svg>',
];
const SHAPE_COLORS = ['var(--secondary-l)', 'var(--accent-l)', 'var(--pink-l)', 'var(--green-l)', 'var(--primary-l)', '#fff'];
export function mountBackground(el, { variant = '', shapes = 14, seed = 7 } = {}) {
  let s = seed;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647); // même disposition à chaque chargement
  el.className = 'bg-arcade' + (variant ? ' bg-arcade--' + variant : '');
  const items = [];
  for (let i = 0; i < shapes; i++) {
    const style = [
      `--x:${(rnd() * 96).toFixed(1)}%`, `--y:${(rnd() * 92).toFixed(1)}%`, `--s:${(22 + rnd() * 54).toFixed(0)}px`,
      `--o:${(0.18 + rnd() * 0.35).toFixed(2)}`, `--d:${(6 + rnd() * 8).toFixed(1)}s`, `--dl:${(-rnd() * 8).toFixed(1)}s`,
      `--rs:${(18 + rnd() * 40).toFixed(0)}s`, `--c:${SHAPE_COLORS[i % SHAPE_COLORS.length]}`,
    ].join(';');
    items.push(`<span class="bg-shape" style="${style}">${SHAPES[i % SHAPES.length]}</span>`);
  }
  el.innerHTML = `<div class="bg-rays"></div><div class="bg-shapes">${items.join('')}</div>`;
  return el;
}

// ---------- cascade d'entrée : numérote les enfants (--i) puis relance l'animation ----------
export function stagger(container, selector = ':scope > *', cls = 'pop-in') {
  const els = [...container.querySelectorAll(selector)];
  els.forEach((e, i) => {
    e.style.setProperty('--i', i);
    e.classList.remove(cls);
    void e.offsetWidth; // relance l'animation
    e.classList.add(cls);
  });
  return els;
}

// ---------- cartes qui s'inclinent en 3D selon la souris ----------
export function bindTilt(el, max = 9) {
  const move = (e) => {
    if (motionOff()) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    el.style.setProperty('--ry', `${((x - 0.5) * max * 2).toFixed(2)}deg`);
    el.style.setProperty('--rx', `${((0.5 - y) * max * 1.4).toFixed(2)}deg`);
    el.style.setProperty('--mx', `${(x * 100).toFixed(1)}%`);
    el.style.setProperty('--my', `${(y * 100).toFixed(1)}%`);
  };
  const leave = () => { el.style.setProperty('--rx', '0deg'); el.style.setProperty('--ry', '0deg'); };
  el.addEventListener('pointermove', move);
  el.addEventListener('pointerleave', leave);
}

// ---------- compteur qui monte ----------
export function countUp(el, to, { from = 0, dur = 1000, fmt = (v) => Math.round(v).toLocaleString('fr-FR') } = {}) {
  if (motionOff()) { el.textContent = fmt(to); return; }
  const t0 = performance.now();
  const step = (now) => {
    const k = Math.min(1, (now - t0) / dur);
    el.textContent = fmt(from + (to - from) * (1 - (1 - k) ** 3));
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

// ---------- confettis ----------
const CONF_COLORS = ['var(--accent)', 'var(--pink)', 'var(--secondary)', 'var(--green)', 'var(--primary-l)', '#fff'];
export function confetti(container, n = 90) {
  if (motionOff() || document.documentElement.classList.contains('eco')) return;
  const box = document.createElement('div');
  box.className = 'confetti';
  let html = '';
  for (let i = 0; i < n; i++) {
    html += `<i style="--x:${(Math.random() * 100).toFixed(1)}%;--w:${(7 + Math.random() * 8).toFixed(0)}px;--c:${CONF_COLORS[i % CONF_COLORS.length]};--d:${(1.8 + Math.random() * 1.6).toFixed(2)}s;--dl:${(Math.random() * 0.5).toFixed(2)}s;--dx:${((Math.random() - 0.5) * 300).toFixed(0)}px;--r:${(360 + Math.random() * 720).toFixed(0)}deg"></i>`;
  }
  box.innerHTML = html;
  container.append(box);
  setTimeout(() => box.remove(), 4200);
}

// ---------- transition entre deux écrans : balayage coloré, le changement se fait à mi-course ----------
export function wipe(swap) {
  if (motionOff()) { swap?.(); return Promise.resolve(); }
  sfx.play('whoosh');
  const w = document.createElement('div');
  w.className = 'wipe is-run';
  w.innerHTML = '<i></i><i></i><i></i>';
  document.body.append(w);
  return new Promise((res) => {
    setTimeout(() => swap?.(), 280);
    setTimeout(() => { w.remove(); res(); }, 680);
  });
}

// ---------- sons d'interface automatiques ----------
// Survol des éléments cliquables = « pop », clic = « bump » (ou data-sfx="confirm|back|error|unlock").
const CLICKABLE = '.btn, .btn-icon, .card, .tab, .item, .switch, [data-sfx]';
export function bindSounds(root = document) {
  let last = null;
  root.addEventListener('pointerover', (e) => {
    const t = e.target.closest(CLICKABLE);
    if (t && t !== last) { last = t; if (!t.disabled) sfx.play('hover'); }
    if (!t) last = null;
  });
  root.addEventListener('click', (e) => {
    const t = e.target.closest(CLICKABLE);
    if (!t) return;
    const locked = t.disabled || t.classList.contains('is-locked') || t.classList.contains('is-soon');
    sfx.play(locked ? 'error' : t.dataset.sfx || 'click');
  });
}

// ---------- onglets au clavier (flèches gauche/droite, Début/Fin) ----------
export function bindTabs(list, onChange) {
  const tabs = [...list.querySelectorAll('[role="tab"]')];
  const select = (t, focus = true) => {
    for (const x of tabs) { const on = x === t; x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1; }
    if (focus) t.focus();
    onChange?.(t.dataset.tab, t);
  };
  list.addEventListener('click', (e) => { const t = e.target.closest('[role="tab"]'); if (t) select(t, false); });
  list.addEventListener('keydown', (e) => {
    const i = tabs.indexOf(document.activeElement);
    if (i < 0) return;
    const j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (j == null) return;
    e.preventDefault();
    select(tabs[(j + tabs.length) % tabs.length]);
  });
  select(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0], false);
}

// ---------- bouton : état « chargement » puis validation ----------
export function pressLoading(btn, ms = 1200) {
  btn.classList.add('is-loading');
  btn.insertAdjacentHTML('beforeend', '<span class="spin-inline"></span>');
  return new Promise((res) => setTimeout(() => {
    btn.classList.remove('is-loading');
    btn.querySelector('.spin-inline')?.remove();
    sfx.play('confirm');
    res();
  }, ms));
}

// ---------- icônes : remplace les <svg data-i="nom"> par le dessin (en gardant style et classes) ----------
export function hydrateIcons(root = document) {
  for (const el of root.querySelectorAll('svg[data-i]')) {
    const tmp = document.createElement('div');
    tmp.innerHTML = icon(el.dataset.i, el.getAttribute('class')?.replace(/\bico\b/, '').trim());
    const svg = tmp.firstElementChild;
    if (!svg) continue;
    if (el.getAttribute('style')) svg.setAttribute('style', el.getAttribute('style'));
    el.replaceWith(svg);
  }
}

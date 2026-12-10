// Page du guide de style : remplit les démonstrations et branche les interactions.
import { icon, ICONS, modeArt, weaponArt } from './icons.js';
import { sfx, music } from './ui-sfx.js';
import { applyPrefs, setPref, getPref, mountBackground, stagger, bindTilt, countUp, confetti, wipe, bindSounds, bindTabs, pressLoading } from './ui-kit.js';
import { COMPILED } from '../js/games/fps/weapons.js';

applyPrefs();
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

// Remplace les <svg data-i="nom"> par l'icône (en gardant style et classes)
function hydrateIcons(root = document) {
  for (const el of $$('svg[data-i]', root)) {
    const tmp = document.createElement('div');
    tmp.innerHTML = icon(el.dataset.i, el.getAttribute('class')?.replace(/\bico\b/, '').trim());
    const svg = tmp.firstElementChild;
    if (!svg) continue;
    if (el.getAttribute('style')) svg.setAttribute('style', el.getAttribute('style'));
    el.replaceWith(svg);
  }
}

mountBackground($('#bg'));

// ---------- couleurs ----------
const COLORS = [['primary', 'Violet électrique'], ['secondary', 'Cyan'], ['accent', 'Jaune / orange (actions)'], ['pink', 'Magenta'], ['green', 'Validation'], ['red', 'Équipe rouge'], ['blue', 'Équipe bleue']];
const css = getComputedStyle(document.documentElement);
$('#swatches').innerHTML = COLORS.map(([k, n]) => `<div class="sw"><div><span style="background:var(--${k}-l)"></span><span style="background:var(--${k})"></span><span style="background:var(--${k}-d)"></span></div><p>${n}<br><code>--${k} ${css.getPropertyValue('--' + k).trim()}</code></p></div>`).join('');
$('#inks').innerHTML = ['950', '900', '800', '700', '600', '500', '400', '300', '200', '100'].map((n, i) => `<div style="background:var(--ink-${n});color:${i < 6 ? 'var(--ink-200)' : 'var(--ink-900)'}">${n}</div>`).join('');

// ---------- boutons de navigation ----------
const NAV = [['play', 'Jouer', 'var(--accent-l)'], ['loadout', 'Équipement', 'var(--secondary-l)'], ['character', 'Perso', 'var(--pink-l)'], ['shop', 'Boutique', 'var(--accent-l)', 'New'], ['quests', 'Quêtes', 'var(--green-l)', '2'], ['stats', 'Stats', 'var(--secondary-l)'], ['settings', 'Réglages', 'var(--ink-200)']];
$('#nav-demo').innerHTML = NAV.map(([i, n, c, pip], k) => `<span style="position:relative;display:inline-flex"><button class="btn-icon anim-host${k === 0 ? ' is-active' : ''}" style="--tint:${c}">${icon(i)}${n}</button>${pip ? `<span class="pip${pip === 'New' ? ' pip--new' : ''}">${pip}</span>` : ''}</span>`).join('');

// ---------- niveau + XP ----------
const star = [];
for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2, r = i % 2 ? 5.2 : 11.6; star.push(`${(12 + Math.cos(a) * r).toFixed(2)} ${(12.6 + Math.sin(a) * r).toFixed(2)}`); }
$('#lvl-star').setAttribute('d', 'M' + star.join('L') + 'Z');
let xp = 875, lvl = 12;
$('#xp-go').onclick = () => {
  const from = xp;
  xp += 900;
  const bar = $('#xp-bar');
  if (xp >= 2500) { // passage de niveau
    bar.style.setProperty('--v', 1);
    countUp($('#xp-num'), 2500, { from, dur: 700 });
    setTimeout(() => {
      xp -= 2500; lvl++;
      sfx.play('unlock');
      $('#lvl-num').textContent = lvl;
      $('.lvl').animate([{ scale: 1 }, { scale: 1.5 }, { scale: 0.9 }, { scale: 1 }], { duration: 600, easing: 'ease-out' });
      bar.style.transition = 'none'; bar.style.setProperty('--v', 0); void bar.offsetWidth; bar.style.transition = '';
      $('#xp-bar > i').style.transition = 'none'; void bar.offsetWidth; $('#xp-bar > i').style.transition = '';
      bar.style.setProperty('--v', xp / 2500);
      countUp($('#xp-num'), xp, { from: 0, dur: 700 });
    }, 800);
  } else {
    bar.style.setProperty('--v', xp / 2500);
    countUp($('#xp-num'), xp, { from, dur: 900 });
  }
};

// ---------- stats comparées (vraies données des armes du jeu) ----------
const W_IDS = ['ar', 'smg', 'sniper', 'shotgun', 'pistol', 'knife'];
const STAT_DEFS = [
  ['Dégâts', (w) => (w.kind === 'melee' ? w.attacks.stab.damage : w.damage.body * (w.fire.pellets || 1)) / 104],
  ['Cadence', (w) => Math.min(1, w.fire.rate / 15)],
  ['Précision', (w) => (w.kind === 'melee' ? 1 : 1 - Math.min(1, w.spread.hip / 7.5))],
  ['Portée', (w) => (w.kind === 'melee' ? 0.05 : w.damage.falloff ? w.damage.falloff.end / 100 : 1)],
  ['Mobilité', (w) => Math.min(1, Math.max(0.05, (w.move - 0.85) / 0.3))],
  ['Chargeur', (w) => (w.kind === 'melee' ? 1 : Math.min(1, w.mag / 40))],
];
const statOf = (id) => STAT_DEFS.map(([, f]) => Math.max(0.03, Math.min(1, f(COMPILED[id]))));
const base = 'ar';
$('#stats').innerHTML = STAT_DEFS.map(([n], i) => `<div class="stat-line"><span>${n}</span><div class="stat-bar" data-k="${i}"><span class="base"></span><span class="diff"></span></div><span class="num" data-n="${i}"></span></div>`).join('');
function showStats(id, cmp) {
  const a = statOf(id), b = cmp ? statOf(cmp) : a;
  a.forEach((v, i) => {
    const bar = $(`.stat-bar[data-k="${i}"]`), num = $(`[data-n="${i}"]`);
    const d = b[i] - v;
    bar.classList.toggle('is-up', d > 0.01);
    bar.classList.toggle('is-down', d < -0.01);
    bar.style.setProperty('--v', d < 0 ? v : v);
    bar.style.setProperty('--d', Math.abs(d));
    num.textContent = cmp && Math.abs(d) > 0.01 ? `${d > 0 ? '+' : '−'}${Math.round(Math.abs(d) * 100)}` : Math.round(v * 100);
    num.className = 'num' + (d > 0.01 ? ' up' : d < -0.01 ? ' down' : '');
  });
}
$('#cmp-tabs').innerHTML = W_IDS.map((id) => `<button class="tab" role="tab" data-tab="${id}" aria-selected="${id === base}">${COMPILED[id].short}</button>`).join('');
let cur = base;
bindTabs($('#cmp-tabs'), (id) => { cur = id; showStats(cur); });
$('#cmp-tabs').addEventListener('pointerover', (e) => { const t = e.target.closest('.tab'); if (t && t.dataset.tab !== cur) showStats(cur, t.dataset.tab); });
$('#cmp-tabs').addEventListener('pointerleave', () => showStats(cur));
showStats(base);

// ---------- onglets ----------
bindTabs($('#tabs-demo'), (id, t) => { $('#tab-out').textContent = t.textContent.trim(); });

// ---------- cartes de modes (données de démonstration pour Domination / Drapeau) ----------
const MODES = [
  { id: 'duel', title: 'Duel', desc: '1 contre 1. Premier à 10 manches.', players: '2', time: '5 min', icon: 'swords', badge: ['hot', 'fire', 'Populaire'] },
  { id: 'team', title: 'Équipes', desc: 'Rouges contre bleus. Élimine toute l’équipe adverse.', players: '4 à 8', time: '8 min', icon: 'users' },
  { id: 'ffa', title: 'Chacun pour soi', desc: 'Tout le monde contre tout le monde. Premier à 25.', players: '2 à 8', time: '4 min', icon: 'crown', badge: ['new', 'sparkle', 'Nouveau'] },
  { id: 'dom', title: 'Domination', desc: 'Tiens les zones le plus longtemps possible.', players: '6 à 8', time: '10 min', icon: 'zone', soon: true },
  { id: 'ctf', title: 'Capture de drapeau', desc: 'Vole le drapeau adverse et ramène-le.', players: '6 à 8', time: '12 min', icon: 'flag', soon: true },
];
$('#modes').innerHTML = MODES.map((m) => `
  <button class="card card--${m.id} anim-host${m.soon ? ' is-soon' : ''}" ${m.soon ? 'aria-disabled="true"' : ''} data-sfx="confirm">
    ${m.soon ? `<span class="badge badge--soon">${icon('lock')}Bientôt</span>` : m.badge ? `<span class="badge badge--${m.badge[0]}">${icon(m.badge[1])}${m.badge[2]}</span>` : ''}
    ${modeArt(m.id, 'card-ico')}
    <span class="card-title">${m.title}</span>
    <span class="card-desc">${m.desc}</span>
    <span class="card-meta"><span>${icon('users')}${m.players}</span><span>${icon('clock')}${m.time}</span></span>
    ${m.soon ? `<span class="soon-veil">${icon('lock')}<span>En développement</span><span class="label" style="color:#fff">Ouverture dans <span class="num" data-countdown></span></span></span>` : ''}
  </button>`).join('');
$$('#modes .card').forEach((c) => bindTilt(c));
const soonAt = Date.now() + 9 * 86400e3 + 5 * 3600e3;
const tickCountdown = () => {
  const s = Math.max(0, Math.floor((soonAt - Date.now()) / 1000));
  const txt = `${Math.floor(s / 86400)} j ${String(Math.floor((s % 86400) / 3600)).padStart(2, '0')} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} min`;
  $$('[data-countdown]').forEach((e) => { e.textContent = txt; });
};
tickCountdown();
setInterval(tickCountdown, 30000);

// ---------- objets ----------
const ITEMS = [['ar', 'common'], ['smg', 'rare'], ['sniper', 'epic'], ['shotgun', 'rare'], ['pistol', 'common'], ['knife', 'legend', true], ['knife', 'epic', false, true]];
$('#items').innerHTML = ITEMS.map(([id, r, sel, lock], i) => `
  <button class="item item--${r}${sel ? ' is-selected' : ''}${lock ? ' is-locked' : ''}" data-tip="${lock ? 'Débloqué au niveau 20' : COMPILED[id].role}">
    ${lock ? icon('lock', 'lock') : ''}${weaponArt(id)}<b>${lock ? 'Karambit' : COMPILED[id].short}</b>
    <span class="badge badge--${r} badge--straight">${{ common: 'Commun', rare: 'Rare', epic: 'Épique', legend: 'Légendaire' }[r]}</span>
  </button>`).join('');
$('#items').addEventListener('click', (e) => {
  const it = e.target.closest('.item');
  if (!it || it.classList.contains('is-locked')) { it?.animate([{ translate: '0' }, { translate: '-5px' }, { translate: '5px' }, { translate: '0' }], { duration: 300 }); return; }
  $$('#items .item').forEach((x) => x.classList.toggle('is-selected', x === it));
});

// ---------- formulaires ----------
$$('.slider').forEach((s) => {
  const upd = () => { s.style.setProperty('--v', ((s.value - s.min) / (s.max - s.min)) * 100 + '%'); $('#' + s.dataset.out).textContent = s.value; };
  s.addEventListener('input', upd);
  upd();
});
$('#code-go').onclick = () => {
  const f = $('#code-field');
  const ok = /^\d{4}$/.test(f.value) && f.value === '1234';
  f.classList.remove('is-error'); void f.offsetWidth;
  if (!ok) { f.classList.add('is-error'); sfx.play('error'); $('#code-msg').textContent = 'Aucune partie avec ce code (essaie 1234).'; return; }
  sfx.play('confirm');
  $('#code-msg').textContent = 'Partie trouvée !';
};
$('#btn-load').onclick = (e) => pressLoading(e.currentTarget);

// ---------- animations ----------
$('#a-cascade').onclick = () => stagger($('#cascade'), ':scope > span', 'drop-in');
$('#a-wipe').onclick = () => wipe(() => { document.body.dataset.flip = document.body.dataset.flip === '1' ? '0' : '1'; $('#bg').className = 'bg-arcade' + (document.body.dataset.flip === '1' ? ' bg-arcade--cool' : ''); });
const CALLOUTS = [['+100 Élimination', 'skull', ''], ['Headshot !', 'headshot', 'callout--gold'], ['Série x3', 'fire', 'callout--pink']];
let ci = 0;
$('#a-callout').onclick = () => {
  const [t, i, c] = CALLOUTS[ci++ % CALLOUTS.length];
  const st = $('#stage');
  st.querySelector('.callout')?.remove();
  st.insertAdjacentHTML('beforeend', `<span class="callout ${c}" style="position:absolute">${icon(i)}${t}</span>`);
};
$('#a-confetti').onclick = () => confetti($('#stage'));
$('#a-count').onclick = () => {
  const st = $('#stage');
  st.querySelector('.count-big')?.remove();
  st.insertAdjacentHTML('beforeend', '<span class="num count-big" style="position:absolute">0</span>');
  countUp(st.querySelector('.count-big'), 12450, { dur: 1400 });
};
$('#a-shake').onclick = () => $('#stage').animate([{ translate: '0' }, { translate: '-8px' }, { translate: '8px' }, { translate: '-5px' }, { translate: '0' }], { duration: 360 });

// ---------- icônes ----------
$('#icons').innerHTML = Object.keys(ICONS).map((n) => `<div class="icon-cell anim-host" title="${n}">${icon(n)}<span>${n}</span></div>`).join('');
$('#arts').innerHTML = [['duel', 'Duel'], ['team', 'Équipes'], ['ffa', 'Chacun pour soi'], ['dom', 'Domination'], ['ctf', 'Capture de drapeau']].map(([id, n]) => `<div class="art-cell anim-host">${modeArt(id)}${n}</div>`).join('');
$('#weapons').innerHTML = W_IDS.map((id) => `<div class="weapon-cell">${weaponArt(id)}${COMPILED[id].name}</div>`).join('');

hydrateIcons();

// ---------- options ----------
const opt = (id, get, set) => { const el = $(id); el.checked = get(); el.onchange = () => set(el.checked); };
opt('#opt-sfx', () => sfx.enabled, (v) => sfx.setEnabled(v));
opt('#opt-music', () => music.enabled && music.playing, (v) => music.setEnabled(v));
opt('#opt-reduce', () => getPref('reduce'), (v) => setPref('reduce', v));
opt('#opt-eco', () => getPref('eco'), (v) => setPref('eco', v));
opt('#opt-cb', () => getPref('cb'), (v) => setPref('cb', v));
bindSounds();
// la musique ne peut démarrer qu'après une action de l'utilisateur
addEventListener('pointerdown', () => { if (music.enabled) { music.start(); $('#opt-music').checked = true; } }, { once: true });

// ---------- entrée de la page en cascade ----------
const intro = () => {
  stagger(document, '.sg-top > *, .sg-nav, main > section', 'slide-up');
  stagger(document, '#nav-demo > span, #modes > .card', 'pop-in');
};
$('#replay').onclick = intro;
intro();

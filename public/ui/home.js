// Arène — écran d'accueil.
// BRANCHÉ SUR LE JEU : pseudo, bouton JOUER (partie rapide dans le mode choisi), « Choisir un mode » (écran des modes :
// partie rapide ou privée avec mode et carte),
// rejoindre avec un code, dernier mode joué, ping réel avec le serveur, réglages d'interface (sons, musique,
// animations, économie, daltoniens), compte à rebours du défi (minuit).
// DONNÉES DE DÉMONSTRATION (demo-data.js) : niveau, XP, monnaie, actualités, contenu du défi, amis.
import * as net from '../js/net.js';
import { icon } from './icons.js';
import { sfx, music, setVolume, getVolume } from './ui-sfx.js';
import { applyPrefs, setPref, getPref, motionOff, mountBackground, stagger, countUp, wipe, bindSounds, hydrateIcons } from './ui-kit.js';
import { DEMO } from './demo-data.js';
import { mountModes, modeName, mapName as mapLabel } from './modes.js';
import { mountCharacter } from './character.js';

const VERSION = 'v0.1.0';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

applyPrefs();
const pseudo = (localStorage.getItem('pseudo') || '').trim();
// Pas encore de prénom : le site le demande d'abord.
if (!pseudo) location.replace('index.html');

mountBackground($('#bg'), { shapes: 12, seed: 11 });
hydrateIcons();
bindSounds();

// ---------- profil (pseudo réel, progression de démo) ----------
const AV_COLORS = ['#7b2ff7', '#ff3d9a', '#19cfff', '#36dd6e', '#ff8a1f', '#2e8bff'];
const hash = [...pseudo].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
$('#p-avatar').textContent = pseudo.slice(0, 1).toUpperCase();
$('#p-avatar').style.setProperty('--av', AV_COLORS[hash % AV_COLORS.length]);
$('#p-name').textContent = pseudo;
$('#p-level').textContent = DEMO.level;
$('#p-xp-text').textContent = `${DEMO.xp.toLocaleString('fr-FR')} / ${DEMO.xpNext.toLocaleString('fr-FR')} XP`;
setTimeout(() => $('#p-xp').style.setProperty('--v', (DEMO.xp / DEMO.xpNext).toFixed(3)), 700);
setTimeout(() => { countUp($('#p-coins'), DEMO.coins); countUp($('#p-gems'), DEMO.gems); }, 500);
$('#pip-quests').textContent = DEMO.quests;
$('#pip-quests').classList.toggle('hidden', !DEMO.quests);
$('#pip-shop').classList.toggle('hidden', !DEMO.shopNew);

// ---------- colonne de droite : JOUER et « Choisir un mode » ne passent jamais sous la barre du bas ----------
// Fenêtre basse (barre de favoris, zoom…) : on retire l'actualité, puis le défi, tant que la colonne déborde.
{
  const side = $('.home-side'), play = $('#play'), drop = [$('#news'), $('#daily')];
  // offsetTop/offsetHeight : position de mise en page, sans les animations d'entrée (scrollHeight les compte)
  const over = () => play.offsetTop + play.offsetHeight > side.offsetTop + side.clientHeight + 1;
  const fit = () => {
    drop.forEach((el) => el.classList.remove('hidden'));
    for (const el of drop) { if (!over()) break; el.classList.add('hidden'); }
  };
  new ResizeObserver(fit).observe(side);
  document.fonts?.ready.then(fit);
}

// ---------- dernier mode joué (enregistré par le site quand une partie d'Arène démarre) ----------
let last = null;
try { last = JSON.parse(localStorage.getItem('arena-last') || 'null'); } catch { /* rien */ }
// sous le mot JOUER : le dernier mode joué ; au-dessus : ce que lance le bouton
const mapName = (last?.map || '').replace(/\s*\(.*\)$/, ''); // « Station Fantôme (petite) » -> « Station Fantôme »
$('#play-sub').textContent = last?.mode ? `Dernier mode : ${last.mode}${mapName ? ' · ' + mapName : ''}` : 'Première partie ? Lance-toi !';
$('#play-sub').title = $('#play-sub').textContent;
// Mode choisi pour le bouton JOUER (écran des modes) : chacun pour soi par défaut
let pick = { mode: 'ffa', map: 'x' };
try { pick = { ...pick, ...JSON.parse(localStorage.getItem('arena-pick') || '{}') }; } catch { /* rien */ }
if (!modeName(pick.mode)) pick = { mode: 'ffa', map: 'x' };
function showPick() {
  $('#last-mode').innerHTML = `Partie rapide · <b>${esc(modeName(pick.mode))}</b>${pick.map !== 'x' ? ' · ' + esc(mapLabel(pick.map)) : ''}`;
}
showPick();

// ---------- aller jouer : le site s'occupe de la connexion à la partie ----------
function go(intent) {
  sessionStorage.setItem('arena', '1'); // en quittant la partie, on revient ici
  music.stop();
  wipe(() => { location.href = 'index.html#' + intent; });
}
$('#btn-play').onclick = () => go(`arene-quick-${pick.mode}-${pick.map}`);

// ---------- choix du mode ----------
const modes = mountModes($('#modes'), {
  pick,
  onToggle: (open) => document.body.classList.toggle('modes-open', open),
  onGo(kind, mode, map) {
    pick = { mode, map };
    localStorage.setItem('arena-pick', JSON.stringify(pick));
    showPick();
    go(`arene-${kind === 'quick' ? 'quick' : 'prive'}-${mode}-${map}`);
  },
});
$('#btn-modes').onclick = () => wipe(() => modes.open());

// ---------- personnage (apparence réelle, envoyée au serveur en rejoignant une partie) ----------
const chr = mountCharacter($('#chr'), {
  name: pseudo,
  level: DEMO.level,
  onToggle: (open) => { document.body.classList.toggle('chr-open', open); hero?.setStill(open || motionOff() || getPref('eco')); },
  onSaved: (look) => hero?.setLook(look),
});

// ---------- navigation ----------
const SOON = {
  shop: ['Boutique', 'shop', 'Tenues, peintures d’armes et traînées de balles.'],
  quests: ['Quêtes', 'quests', 'Des missions chaque jour et chaque semaine pour gagner de l’XP.'],
  stats: ['Stats', 'stats', 'Tes éliminations, ta précision et tes meilleures séries.'],
};
$('#nav').addEventListener('click', (e) => {
  const b = e.target.closest('[data-go]');
  if (!b) return;
  const id = b.dataset.go;
  if (id === 'play') { $('#btn-play').focus(); $('#btn-play').classList.remove('is-pressed'); void $('#btn-play').offsetWidth; $('#btn-play').classList.add('is-pressed'); return; }
  if (id === 'settings') return openSettings();
  if (id === 'character') return wipe(() => chr.open());
  const [title, ico, text] = SOON[id];
  openSheet(title, ico, `
    <div class="soon-art">${icon(ico)}</div>
    <p>${esc(text)}</p>
    <p><span class="badge badge--soon badge--straight">Bientôt disponible</span></p>`);
});

// ---------- petite fenêtre ----------
let sheetBack = null;
function openSheet(title, ico, html) {
  $('#sheet-title').innerHTML = icon(ico) + esc(title);
  $('#sheet-body').innerHTML = html;
  hydrateIcons($('#sheet-body'));
  sheetBack = document.activeElement;
  $('#sheet').classList.remove('hidden');
  const sh = $('#sheet .sheet');
  sh.classList.remove('pop-in'); void sh.offsetWidth; sh.classList.add('pop-in');
  ($('#sheet-body input') || $('#sheet-close')).focus();
}
function closeSheet() {
  if ($('#sheet').classList.contains('hidden')) return;
  $('#sheet').classList.add('hidden');
  sheetBack?.focus?.();
}
$('#sheet-close').onclick = closeSheet;
$('#sheet').addEventListener('pointerdown', (e) => { if (e.target === $('#sheet')) { sfx.play('back'); closeSheet(); } });

// Paramètres rapides (réels : enregistrés dans le navigateur). Les réglages complets du jeu restent dans la partie (Échap).
function openSettings() {
  const sw = (id, label, on) => `<label class="opt"><span>${label}</span><span class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span class="track"></span></span></label>`;
  const sl = (id, label, v) => `<label class="opt"><span>${label}</span><input class="slider" type="range" id="${id}" min="0" max="100" value="${Math.round(v * 100)}" style="--v:${Math.round(v * 100)}%"></label>`;
  openSheet('Paramètres', 'settings', `
    ${sl('o-master', 'Volume général', getVolume('master'))}
    ${sl('o-ui', 'Sons de l’interface', getVolume('ui'))}
    ${sw('o-music', 'Musique du menu', music.enabled)}
    ${sw('o-reduce', 'Réduire les animations', getPref('reduce'))}
    ${sw('o-eco', 'Mode économie (PC peu puissant)', getPref('eco'))}
    ${sw('o-cb', 'Couleurs pour daltoniens', getPref('cb'))}
    <p class="demo-note">Les réglages de la partie (souris, viseur, graphismes) sont dans le jeu, touche Échap.</p>`);
  const body = $('#sheet-body');
  for (const [id, k] of [['o-master', 'master'], ['o-ui', 'ui']]) {
    const r = $('#' + id, body);
    r.oninput = () => { r.style.setProperty('--v', r.value + '%'); setVolume(k, r.value / 100); };
    r.onchange = () => sfx.play('tick');
  }
  $('#o-music', body).onchange = (e) => { music.setEnabled(e.target.checked); syncMusicBtn(); };
  $('#o-reduce', body).onchange = (e) => { setPref('reduce', e.target.checked); hero?.setStill(motionOff() || getPref('eco')); };
  $('#o-eco', body).onchange = (e) => { setPref('eco', e.target.checked); setupHero(); };
  $('#o-cb', body).onchange = (e) => setPref('cb', e.target.checked);
}

// ---------- rejoindre avec un code (réel) ----------
$('#btn-code').onclick = () => {
  openSheet('Rejoindre avec un code', 'key', `
    <p>Entre le code à 5 chiffres que ton pote t’a donné.</p>
    <form class="row" id="code-form">
      <input class="field code-field" id="code" inputmode="numeric" maxlength="5" autocomplete="off" placeholder="12345" aria-label="Code de la partie">
      <button class="btn btn--accent" data-sfx="confirm">Go</button>
    </form>`);
  const f = $('#code');
  f.oninput = () => { f.value = f.value.replace(/\D/g, '').slice(0, 5); f.classList.remove('is-error'); };
  $('#code-form').onsubmit = (e) => {
    e.preventDefault();
    if (!/^\d{5}$/.test(f.value)) { f.classList.remove('is-error'); void f.offsetWidth; f.classList.add('is-error'); sfx.play('error'); return; }
    go('arene-code-' + f.value);
  };
};

// ---------- amis (démo) ----------
$('#friend-heads').innerHTML = DEMO.friends.slice(0, 3).map((f) => `<i style="--fc:${f.color}">${esc(f.name[0])}</i>`).join('');
$('#friends-count').textContent = `${DEMO.friends.length} en ligne`;
$('#btn-friends').onclick = () => openSheet('Amis en ligne', 'friends', `
  ${DEMO.friends.map((f) => `<div class="friend-row"><i style="--fc:${f.color}">${esc(f.name[0])}</i><div><b>${esc(f.name)}</b><span>${esc(f.status)}</span></div></div>`).join('')}
  <p class="demo-note">Pour jouer avec un ami : crée une partie (Choisir un mode) et donne-lui le code.</p>`);

// ---------- carrousel d'actualités (contenu de démo) ----------
const TONE = { pink: 'var(--pink)', cyan: 'var(--secondary)', accent: 'var(--accent)' };
const BADGE = { pink: 'badge--hot', cyan: 'badge--cyan', accent: 'badge--accent' };
$('#news-track').innerHTML = DEMO.news.map((n, i) => `
  <article class="news-card" style="--tone:${TONE[n.tone]}" id="news-${i}" role="tabpanel" aria-roledescription="diapositive" aria-label="${i + 1} sur ${DEMO.news.length}">
    <span class="badge ${BADGE[n.tone]}">${esc(n.tag)}</span>
    ${icon(n.icon, 'news-ico')}
    <h3>${esc(n.title)}</h3>
    <p>${esc(n.text)}</p>
  </article>`).join('');
$('#news-dots').innerHTML = DEMO.news.map((n, i) => `<button role="tab" aria-label="${esc(n.title)}" aria-controls="news-${i}"></button>`).join('');
let slide = -1, slideTimer = 0;
function showSlide(i) {
  const cards = [...document.querySelectorAll('.news-card')];
  i = (i + cards.length) % cards.length;
  cards.forEach((c, j) => { c.classList.toggle('is-on', j === i); c.classList.toggle('is-out', j === slide && j !== i); });
  [...$('#news-dots').children].forEach((d, j) => d.setAttribute('aria-selected', j === i));
  slide = i;
}
function autoSlide() { clearInterval(slideTimer); slideTimer = setInterval(() => showSlide(slide + 1), 6000); }
$('#news-dots').addEventListener('click', (e) => { const d = e.target.closest('button'); if (!d) return; showSlide([...$('#news-dots').children].indexOf(d)); autoSlide(); });
$('#news').addEventListener('pointerenter', () => clearInterval(slideTimer));
$('#news').addEventListener('pointerleave', autoSlide);
showSlide(0);
autoSlide();

// ---------- défi du jour (contenu de démo, compte à rebours réel jusqu'à minuit) ----------
const d = DEMO.daily;
$('#daily-ico').innerHTML = icon(d.icon);
$('#daily-text').textContent = d.text;
$('#daily-count').textContent = `${d.done} / ${d.goal}`;
$('#daily-reward').textContent = d.reward;
setTimeout(() => $('#daily-bar').style.setProperty('--v', (d.done / d.goal).toFixed(3)), 900);
function tickDaily() {
  const now = new Date(), end = new Date(now);
  end.setHours(24, 0, 0, 0);
  const s = Math.max(0, Math.floor((end - now) / 1000));
  const p = (n) => String(n).padStart(2, '0');
  $('#daily-left').textContent = `${p(Math.floor(s / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}`;
}
tickDaily();
setInterval(tickDaily, 1000);

// ---------- barre du bas : ping réel, version ----------
$('#version').textContent = VERSION;
let pingAt = 0;
net.on('pong', () => {
  const ms = Math.round(performance.now() - pingAt);
  $('#ping-val').textContent = ms + ' ms';
  $('#ping').className = 'chip ' + (ms < 80 ? '' : ms < 160 ? 'is-mid' : 'is-bad');
});
net.onStatus((s) => {
  if (s === 'ok') return;
  $('#ping-val').textContent = s === 'replaced' ? 'autre onglet' : 'connexion…';
  $('#ping').className = 'chip is-off';
});
net.onOpen(() => sendPing());
function sendPing() { if (!net.isConnected()) return; pingAt = performance.now(); net.send({ t: 'ping' }); }
setInterval(sendPing, 3000);
net.connect();

// ---------- musique (réelle, coupable) ----------
function syncMusicBtn() {
  $('#btn-music').classList.toggle('is-off', !music.enabled);
  $('#btn-music').setAttribute('aria-pressed', music.enabled);
}
syncMusicBtn();
$('#btn-music').onclick = () => { music.setEnabled(!music.enabled); syncMusicBtn(); };
// Les navigateurs n'autorisent le son qu'après une action : la musique démarre au premier clic ou touche.
const startMusic = () => { music.start(); window.removeEventListener('pointerdown', startMusic); window.removeEventListener('keydown', startMusic); };
window.addEventListener('pointerdown', startMusic);
window.addEventListener('keydown', startMusic);

// ---------- clavier ----------
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (!$('#sheet').classList.contains('hidden')) { sfx.play('back'); closeSheet(); } else if (modes.isOpen) { sfx.play('back'); modes.back(); }
    return;
  }
  if (e.key === 'Enter' && !modes.isOpen && !chr.isOpen && $('#sheet').classList.contains('hidden') && !e.target.closest('button, a, input')) { sfx.play('confirm'); $('#btn-play').click(); }
});

// ---------- scène 3D du personnage ----------
// Mode économie : une seule image du personnage (pas d'animation, pas de particules, basse définition).
let hero = null, heroEco = null;
async function setupHero() {
  const canvas = $('#hero3d');
  const eco = getPref('eco');
  if (hero && heroEco === eco) return;
  hero?.dispose(); hero = null;
  heroEco = eco;
  canvas.classList.toggle('bg-3d--still', eco);
  canvas.classList.add('is-loading');
  try {
    const { mountHero } = await import('./home3d.js');
    hero = mountHero(canvas, { name: pseudo, still: eco || motionOff(), lowPower: eco });
    requestAnimationFrame(() => canvas.classList.remove('is-loading'));
  } catch (e) {
    console.warn('Scène 3D indisponible', e); // pas de WebGL : l'accueil reste utilisable sans le personnage
    canvas.classList.add('hidden');
  }
}
setupHero();
// clic sur le personnage (la souris traverse l'interface vers le canvas)
window.addEventListener('pointerdown', (e) => {
  if (!hero || e.target.closest('.home-top, .home-nav, .home-feed, .home-play, .home-bottom, .sheet-veil')) return;
  if (hero.tryPoke(e.clientX, e.clientY)) sfx.play('whoosh');
});

// ---------- entrée animée ----------
stagger($('.home-top'), ':scope > *', 'x');
stagger($('#nav'), ':scope > *', 'x');
stagger($('.home-feed'), ':scope > *', 'x');
stagger($('.home-play'), ':scope > *', 'x');
stagger($('.home-bottom'), ':scope > *', 'x');
document.body.classList.add('enter');

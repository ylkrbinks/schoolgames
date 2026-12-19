// Arène — le salon d'avant-partie (étape 5 de l'interface, 2e partie).
// BRANCHÉ SUR LE JEU : joueurs de la partie avec leur vrai personnage (écran Personnage), hôte, statut PRÊT,
// choix rouges / bleus (respecté au lancement), chat du salon, mode et carte (modifiables par l'hôte),
// code à copier, compte à rebours quand tout le monde est prêt (ou lancement automatique en partie rapide).
// DONNÉES DE DÉMONSTRATION : le niveau affiché sur les cartes (celui de l'accueil, fictif pour l'instant).
import { MODES, MAPS, assignTeams } from '../js/games/fps/shared.js';
import { JACKET_COLORS } from '../js/games/fps/skins.js';
import { MODE_CARDS, THEME } from './modes.js';
import { icon, modeArt } from './icons.js';
import { hydrateIcons, motionOff } from './ui-kit.js';
import { sfx } from './ui-sfx.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const TEAM_JACKET = [0xff4d5e, 0x4c8bff]; // comme en jeu (avatar.js)
const TEAM_NAME = ['Rouges', 'Bleus'];
const QUICK = ['Salut !', 'Prêt ?', 'On y va !', 'GG'];
const COUNT_FROM = 5; // le grand compte à rebours couvre les 5 dernières secondes

let portraitsMod = null; // chargé à la demande (moteur 3D)

// send(msg) : envoie au serveur ; onLeave() : quitter ; onCopy() : copier le lien ; onOtherGame() : choisir un autre jeu (sinon absent)
// deviceNote() : texte si cet appareil ne peut pas jouer à l'Arène (téléphone sans souris), sinon null.
export function mountSalon(root, { send, onLeave, onCopy, onOtherGame, deviceNote = () => null }) {
  root.innerHTML = `
    <header class="sal-top">
      <button class="btn-icon btn-icon--round back" id="sal-back" data-sfx="back" aria-label="Quitter le salon"><svg class="ico" data-i="back"></svg></button>
      <h2 class="sal-title">Salon</h2>
      <span class="chip chip--dim" id="sal-kind"></span>
      <div class="sal-code" id="sal-code-box">
        <span class="label">Code</span>
        <span class="sal-digits" id="sal-code"></span>
        <button class="btn btn--secondary btn--sm" id="sal-copy" data-sfx="confirm"><svg class="ico" data-i="copy"></svg>Copier</button>
      </div>
    </header>
    <div class="sal-main">
      <section class="sal-left">
        <div class="panel panel--glass sal-info" id="sal-info"></div>
        <div class="sal-players" id="sal-players" aria-label="Joueurs"></div>
      </section>
      <aside class="panel panel--glass sal-chat" aria-label="Chat du salon">
        <div class="ribbon"><svg class="ico" data-i="chat"></svg>Chat</div>
        <ol class="sal-msgs" id="sal-msgs" aria-live="polite"></ol>
        <div class="sal-quick" id="sal-quick">${QUICK.map((q) => `<button class="chip sal-q" data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div>
        <form class="sal-say" id="sal-say" autocomplete="off">
          <input class="field" id="sal-input" maxlength="120" placeholder="Écris un message…" aria-label="Message">
          <button class="btn btn--sm" aria-label="Envoyer"><svg class="ico" data-i="next"></svg></button>
        </form>
      </aside>
    </div>
    <footer class="sal-bottom">
      <p class="sal-hint" id="sal-hint"></p>
      <button class="btn btn--accent btn--xl btn--play sal-ready" id="sal-ready"></button>
      <div class="sal-side">
        <button class="btn btn--ghost btn--sm hidden" id="sal-force" data-sfx="confirm"><svg class="ico" data-i="play"></svg>Lancer sans attendre</button>
        <span class="chip chip--dim kbd-hints"><span class="kbd">Espace</span> prêt <span class="kbd">T</span> chat</span>
      </div>
    </footer>
    <div class="sal-count hidden" id="sal-count" aria-live="assertive">
      <span class="sal-count-mode" id="sal-count-mode"></span>
      <b class="sal-count-n" id="sal-count-n"></b>
      <span class="sal-count-sub"><span class="kbd">Espace</span> je ne suis plus prêt</span>
    </div>`;
  hydrateIcons(root);
  const $ = (s) => root.querySelector(s);

  let room = null, me = null, editing = false, deadline = 0, shownN = -1, seen = new Set(), wasReady = new Map();
  const isHost = () => room && room.hostId === me;
  const mine = () => room?.players.find((p) => p.id === me);
  const teamsShown = () => room?.options?.mode === 'equipes';

  // ---------- en-tête ----------
  $('#sal-back').onclick = () => onLeave();
  $('#sal-copy').onclick = () => onCopy();

  // ---------- bandeau mode + carte (l'hôte peut changer) ----------
  function renderInfo() {
    const mode = room.options?.mode;
    const c = MODE_CARDS.find((x) => x.id === mode) ?? MODE_CARDS[0];
    const map = MAPS[+room.options?.map];
    const [a, b] = THEME[map?.theme] ?? THEME.city;
    const canEdit = isHost() && !room.public && !counting();
    if (!canEdit) editing = false;
    const bots = Number(room.options?.bots) || 0;
    const optLabel = (key) => room.optionDefs?.find((d) => d.key === key)?.choices.find(([v]) => v === room.options?.[key])?.[1] ?? '';
    const res = room.results?.lines?.length ? `<div class="sal-last">${icon('trophy')}<span>Dernière partie :</span> ${room.results.lines.slice(0, 3).map((l, i) => `<b>${i + 1}. ${esc(l.name)}</b>`).join(' ')}</div>` : '';
    if (editing) {
      const defs = room.optionDefs ?? [];
      const chips = (key) => (defs.find((d) => d.key === key)?.choices ?? []).map(([v, t]) =>
        `<button class="chip sal-opt${room.options?.[key] === v ? ' is-on' : ''}" data-key="${key}" data-v="${esc(v)}" aria-pressed="${room.options?.[key] === v}">${esc(t)}</button>`).join('');
      $('#sal-info').innerHTML = `
        <div class="sal-edit">
          <div class="sal-edit-row"><span class="label">${icon('swords')}Mode</span><div>${chips('mode')}</div></div>
          <div class="sal-edit-row"><span class="label">${icon('map')}Carte</span><div>${chips('map')}</div></div>
          ${defs.some((d) => d.key === 'bots') ? `<div class="sal-edit-row"><span class="label">${icon('monitor')}Ordinateurs</span><div>${chips('bots')}</div></div>
          <div class="sal-edit-row"><span class="label">${icon('target')}Niveau</span><div>${chips('niveau')}</div></div>` : ''}
        </div>
        <div class="sal-info-act">
          <button class="btn btn--accent btn--sm" id="sal-edit-ok" data-sfx="confirm"><svg class="ico" data-i="check"></svg>OK</button>
          ${onOtherGame ? '<button class="btn btn--ghost btn--sm" id="sal-other">Autre jeu</button>' : ''}
        </div>`;
    } else {
      $('#sal-info').innerHTML = `
        ${modeArt(c.art, 'sal-mode-art')}
        <div class="sal-mode">
          <span class="label">Mode</span>
          <b>${esc(c.title)}</b>
          <span class="sal-goal">${icon('trophy')}${esc(c.goal)}</span>
        </div>
        <div class="sal-map" style="--m1:${a};--m2:${b}">
          <span class="sal-map-art">${icon('map')}</span>
          <span><span class="label">Carte</span><b>${esc(map?.name ?? '?')}</b><span class="sal-goal">${esc(map?.size ?? '')}</span></span>
        </div>
        ${bots ? `<div class="sal-bots">${icon('monitor')}<span>${bots} ordinateur${bots > 1 ? 's' : ''} · ${esc(optLabel('niveau'))}</span></div>` : ''}
        ${res}
        ${canEdit ? '<button class="btn btn--ghost btn--sm sal-info-btn" id="sal-edit"><svg class="ico" data-i="settings"></svg>Changer</button>' : ''}`;
    }
    hydrateIcons($('#sal-info'));
  }
  $('#sal-info').addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'sal-edit') { editing = true; renderInfo(); $('#sal-info .sal-opt.is-on')?.focus(); }
    else if (t.id === 'sal-edit-ok') { editing = false; renderInfo(); $('#sal-edit')?.focus(); }
    else if (t.id === 'sal-other') onOtherGame?.();
    else if (t.classList.contains('sal-opt') && !t.classList.contains('is-on')) { sfx.play('tick'); send({ t: 'opt', key: t.dataset.key, value: t.dataset.v }); }
  });

  // ---------- cartes des joueurs ----------
  function card(p, team) {
    if (!p) return `<div class="sal-card is-empty"${team != null ? ` style="--pc:var(--team-${team ? 'b' : 'a'})"` : ''}><span class="sal-plus">${icon('plus')}</span><span>Place libre</span></div>`;
    const color = team != null ? TEAM_JACKET[team] : JACKET_COLORS[p.look?.couleur ?? 4] ?? JACKET_COLORS[4];
    const pc = team != null ? `var(--team-${team ? 'b' : 'a'})` : hex(color);
    const isNew = !seen.has(p.id);
    const justReady = p.ready && wasReady.get(p.id) === false;
    const url = portraitsMod?.portrait(p.look, color, p.name);
    return `
      <div class="sal-card${p.id === me ? ' is-me' : ''}${p.ready ? ' is-ready' : ''}${p.connected ? '' : ' is-away'}${isNew ? ' pop-in' : ''}" style="--pc:${pc}" data-id="${p.id}">
        <span class="sal-por">${url ? `<img src="${url}" alt="">` : `<i>${esc(p.name.slice(0, 1).toUpperCase())}</i>`}</span>
        <span class="sal-lvl" title="Niveau">${icon('star')}${p.level ?? 1}</span>
        ${p.id === room.hostId ? `<span class="sal-host" title="Hôte du salon">${icon('crown')}</span>` : ''}
        <b class="sal-name">${esc(p.name)}</b>
        ${p.id === me ? '<span class="sal-me">toi</span>' : ''}
        <span class="sal-state">${!p.connected ? 'Déconnecté' : p.ready ? `<span class="sal-check${justReady ? ' is-new' : ''}">${icon('check')}</span>Prêt` : 'En attente<i class="dots"><i></i><i></i><i></i></i>'}</span>
      </div>`;
  }
  function renderPlayers() {
    const max = room.limits?.max ?? 8;
    const ps = room.players;
    let html;
    if (teamsShown()) {
      const t = assignTeams(ps.map((p) => p.id), (id) => ps.find((p) => p.id === id).team);
      const cap = Math.ceil(max / 2);
      const my = mine();
      html = [0, 1].map((k) => {
        const list = ps.filter((p) => t.get(p.id) === k);
        const full = ps.filter((p) => p !== my && p.team === k).length >= cap;
        // dans l'équipe choisie : on peut revenir « au hasard » ; placé ici au hasard : rien à faire ; l'autre : la rejoindre
        const btn = my?.team === k
          ? `<button class="btn btn--ghost btn--sm sal-join" data-team="-1">Au hasard</button>`
          : my && t.get(me) === k ? '<span class="sal-auto">placé au hasard</span>'
          : `<button class="btn btn--sm sal-join" data-team="${k}" ${full || counting() ? 'disabled' : ''} data-sfx="confirm">${full ? 'Complet' : 'Rejoindre'}</button>`;
        return `<div class="sal-team sal-team--${k ? 'b' : 'a'}">
          <div class="sal-team-head"><span class="sal-team-name">${icon(k ? 'shield' : 'swords')}${TEAM_NAME[k]} <small>${list.length}/${cap}</small></span>${btn}</div>
          <div class="sal-grid sal-grid--team">${Array.from({ length: cap }, (_, i) => card(list[i], k)).join('')}</div>
        </div>`;
      }).join('');
      $('#sal-players').className = 'sal-players is-teams';
    } else if (room.options?.mode === 'duel') {
      html = `<div class="sal-grid sal-grid--duel">${card(ps[0], 0)}<span class="sal-vs">VS</span>${card(ps[1], 1)}</div>`;
      $('#sal-players').className = 'sal-players is-duel';
    } else {
      html = `<div class="sal-grid">${Array.from({ length: Math.max(max, ps.length) }, (_, i) => card(ps[i])).join('')}</div>`;
      $('#sal-players').className = 'sal-players';
    }
    $('#sal-players').innerHTML = html;
    hydrateIcons($('#sal-players'));
    for (const p of ps) { seen.add(p.id); wasReady.set(p.id, p.ready); }
    if (!portraitsMod) import('./portraits.js').then((m) => { portraitsMod = m; if (room) renderPlayers(); }).catch(() => {});
  }
  $('#sal-players').addEventListener('click', (e) => {
    const b = e.target.closest('.sal-join');
    if (b && !b.disabled) send({ t: 'team', team: +b.dataset.team });
  });

  // ---------- PRÊT + compte à rebours ----------
  const counting = () => deadline > 0 && deadline - Date.now() <= COUNT_FROM * 1000 + 200;
  function toggleReady() {
    const m = mine();
    if (!m || room.playing) return;
    if (deviceNote() && !m.ready) return; // appareil qui ne peut pas jouer : on peut seulement annuler
    sfx.play(m.ready ? 'back' : 'confirm');
    send({ t: 'ready', on: !m.ready });
  }
  $('#sal-ready').onclick = toggleReady;
  $('#sal-force').onclick = () => send({ t: 'start' });

  function renderBottom() {
    const m = mine();
    const here = room.players.filter((p) => p.connected);
    const ready = here.filter((p) => p.ready).length;
    const n = here.length;
    const { min = 1, max = 8 } = room.limits ?? {};
    const b = $('#sal-ready');
    b.classList.toggle('is-ready', !!m?.ready);
    b.classList.toggle('btn--green', !!m?.ready);
    b.classList.toggle('btn--accent', !m?.ready);
    b.classList.toggle('btn--play', !m?.ready);
    b.innerHTML = m?.ready
      ? `${icon('check')}<span class="btn-stack">Prêt !<span class="btn-sub">appuie pour annuler</span></span>`
      : `${icon('play')}<span class="btn-stack">Prêt<span class="btn-sub">${ready}/${n} joueurs prêts</span></span>`;
    const note = deviceNote();
    b.disabled = room.playing || (!!note && !m?.ready);
    $('#sal-force').classList.toggle('hidden', !isHost() || room.playing || n < min || n > max);
    let hint;
    if (note) hint = note;
    else if (room.playing) hint = 'Une partie est en cours… tu joueras à la prochaine !';
    else if (n > max) hint = `${MODES[room.options?.mode]?.name ?? 'Ce mode'} se joue à ${max} maximum : changez de mode.`;
    else if (deadline && !counting()) hint = `Lancement automatique dans ${Math.ceil((deadline - Date.now()) / 1000)} s`;
    else if (room.public && n < 2) hint = 'En attente d’autres joueurs…';
    else if (ready < n) hint = 'La partie démarre quand tout le monde est prêt.';
    else hint = 'Tout le monde est prêt !';
    $('#sal-hint').textContent = hint;
  }

  // Grand compte à rebours (5 dernières secondes) : un chiffre qui claque chaque seconde, puis « C'est parti ! »
  function tickCount() {
    if (!room) return;
    const left = deadline ? Math.ceil((deadline - Date.now()) / 1000) : 0;
    const on = counting() && !room.playing;
    $('#sal-count').classList.toggle('hidden', !on);
    root.classList.toggle('is-counting', on);
    if (!on) { shownN = -1; if (deadline && !room.playing) renderBottom(); return; }
    const n = Math.max(0, left);
    if (n === shownN) return;
    shownN = n;
    const el = $('#sal-count-n');
    el.textContent = n > 0 ? n : 'C’est parti !';
    el.classList.toggle('is-go', n === 0);
    if (!motionOff()) { el.classList.remove('is-hit'); void el.offsetWidth; el.classList.add('is-hit'); }
    sfx.play(n > 0 ? 'tick' : 'whoosh');
  }
  const timer = setInterval(tickCount, 100);

  // ---------- chat ----------
  function addLine(l) {
    const li = document.createElement('li');
    if (l.sys) { li.className = 'is-sys'; li.textContent = l.text; }
    else {
      const p = room?.players.find((x) => x.id === l.id);
      const b = document.createElement('b');
      b.textContent = l.name;
      if (p) b.style.color = hex(JACKET_COLORS[p.look?.couleur ?? 4] ?? JACKET_COLORS[4]);
      if (l.id === me) li.className = 'is-me';
      li.append(b, document.createTextNode(' ' + l.text));
    }
    const box = $('#sal-msgs');
    box.append(li);
    while (box.children.length > 40) box.firstChild.remove();
    box.scrollTop = box.scrollHeight;
    $('#sal-quick').classList.toggle('is-quiet', box.querySelector('li:not(.is-sys)') != null);
  }
  function say(text) {
    text = text.trim();
    if (!text) return;
    send({ t: 'chat', text });
  }
  $('#sal-say').onsubmit = (e) => { e.preventDefault(); say($('#sal-input').value); $('#sal-input').value = ''; $('#sal-input').blur(); };
  $('#sal-quick').onclick = (e) => { const q = e.target.closest('.sal-q'); if (q) { sfx.play('tick'); say(q.dataset.q); } };

  // ---------- clavier : Espace = prêt, T = écrire, Échap = sortir du chat ----------
  function onKey(e) {
    if (root.closest('.hidden') || !room) return;
    const typing = e.target.matches?.('input, textarea, select');
    if (typing) {
      if (e.key === 'Escape') { e.target.blur(); e.preventDefault(); }
      return;
    }
    if (e.key === ' ') { e.preventDefault(); if (!e.repeat) toggleReady(); }
    else if (e.key === 't' || e.key === 'T') { e.preventDefault(); $('#sal-input').focus(); }
  }
  document.addEventListener('keydown', onKey);
  // un bouton qui a le focus ne doit pas aussi réagir à Espace (le clic part au relâchement)
  const onKeyUp = (e) => { if (e.key === ' ' && !root.closest('.hidden') && e.target.matches?.('button')) e.preventDefault(); };
  document.addEventListener('keyup', onKeyUp);
  root.addEventListener('click', (e) => { if (e.detail > 0) e.target.closest('button')?.blur(); });

  return {
    render(r, you) {
      room = r;
      me = you;
      deadline = r.autoAt > 0 ? Date.now() + r.autoAt : 0;
      $('#sal-kind').innerHTML = r.public ? `${icon('globe')}Partie rapide` : `${icon('key')}Partie privée`;
      $('#sal-code').replaceChildren(...[...r.code].map((d) => Object.assign(document.createElement('span'), { textContent: d })));
      $('#sal-count-mode').textContent = `${MODES[r.options?.mode]?.name ?? ''} · ${MAPS[+r.options?.map]?.name ?? ''}`;
      renderInfo();
      renderPlayers();
      renderBottom();
      tickCount();
    },
    // m = { line } (nouveau message) ou { lines } (historique à l'arrivée)
    chat(m) {
      if (m.lines) { $('#sal-msgs').replaceChildren(); m.lines.forEach(addLine); }
      if (m.line) { addLine(m.line); if (!m.line.sys && m.line.id !== me) sfx.play('tick'); }
    },
    reset() { room = null; editing = false; seen = new Set(); wasReady = new Map(); $('#sal-msgs').replaceChildren(); },
    destroy() { clearInterval(timer); document.removeEventListener('keydown', onKey); document.removeEventListener('keyup', onKeyUp); },
  };
}

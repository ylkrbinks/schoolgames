// Chromo : la table de jeu (affichage).
import { SEAT_COLORS } from '../colors.js';

const COLOR_NAME = { r: 'Rouge', b: 'Bleu', v: 'Vert', j: 'Jaune' };
const COLOR_ORDER = { r: 0, b: 1, v: 2, j: 3 };
const VALUE_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'd2', 's', 'i', 'w', 'w4'];
const isWild = (c) => c.v === 'w' || c.v === 'w4';

const ICON = {
  s: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"><circle cx="12" cy="12" r="8.4"/><path d="M6.4 17.6 17.6 6.4"/></svg>',
  i: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8.5h14.5L15 5"/><path d="M20 15.5H5.5L9 19"/></svg>',
};

// HTML d'une carte (contenu fixe, aucune donnée de joueur dedans).
function cardHTML(card) {
  let mid = '', corner = '';
  const v = card.v;
  if (/^\d$/.test(v)) {
    mid = `<span class="pc-sym${v === '6' || v === '9' ? ' u' : ''}">${v}</span>`;
    corner = v;
  } else if (v === 'd2' || v === 'w4') {
    const t = v === 'd2' ? '+2' : '+4';
    mid = `<span class="pc-sym small">${t}</span>`;
    corner = t;
  } else if (v === 's' || v === 'i') {
    mid = `<span class="pc-sym">${ICON[v]}</span>`;
    corner = ICON[v];
  } else if (v === 'w') {
    mid = '';
    corner = '✦';
  }
  const cls = isWild(card) ? `w${card.c ? ' chosen-' + card.c : ''}` : card.c;
  return `<div class="pc ${cls}"><div class="pc-face">
    <span class="pc-corner tl">${corner}</span>
    <div class="pc-gem">${mid}</div>
    <span class="pc-corner br">${corner}</span>
  </div></div>`;
}
const BACK_HTML = '<div class="pc back"><div class="pc-face"><div class="pc-gem"><span class="pc-sym">C</span></div><div class="pc-brand">CHROMO</div></div></div>';

const DIR_SVG = `<svg viewBox="0 0 200 120" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round">
  <path d="M30 60a70 45 0 0 1 120-32" /><path d="M150 28l2-14M150 28l-14-1" />
  <path d="M170 60a70 45 0 0 1-120 32" /><path d="M50 92l-2 14M50 92l14 1" /></svg>`;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
function html(str) {
  const t = document.createElement('template');
  t.innerHTML = str.trim();
  return t.content.firstElementChild;
}
const rotOf = (id) => ((id * 47) % 26) - 13; // petite rotation « naturelle » des cartes posées

export default {
  mount(root, api) {
    // ---------- structure ----------
    const seats = el('div', 'ch-seats');
    const center = el('div', 'ch-center');
    const dir = el('div', 'ch-dir');
    dir.innerHTML = DIR_SVG;
    const deck = el('div', 'ch-deck');
    deck.append(html(BACK_HTML), html(BACK_HTML), html(BACK_HTML));
    const deckLabel = el('div', 'ch-deck-label');
    deck.append(deckLabel);
    const discard = el('div', 'ch-discard');
    const glow = el('div', 'glow');
    const under = el('div', 'slot');
    const slot = el('div', 'slot');
    const colorLabel = el('div', 'ch-color-label');
    discard.append(glow, under, slot, colorLabel);
    center.append(dir, deck, discard);

    const log = el('div', 'ch-log');
    const me = el('div', 'ch-me');
    const status = el('div', 'ch-status');
    const timer = el('div', 'ch-timer');
    const timerBar = el('div');
    timer.append(timerBar);
    const actions = el('div', 'ch-actions');
    const passBtn = el('button', 'btn pass', 'Garder et passer');
    const callBtn = el('button', 'btn call', 'CHROMO !');
    const counterBtn = el('button', 'btn counter', 'Contre !');
    actions.append(passBtn, callBtn, counterBtn);
    const hand = el('div', 'ch-hand');
    me.append(status, timer, actions, hand);
    root.append(seats, center, log, me);

    let s = null;
    let prevTop = null;
    let prevHand = null;
    let prevCounts = new Map();
    let prevFlash = null;
    let endsAt = 0, total = 30000;
    let raf = 0;
    let winShown = false;

    const seatColor = (id) => {
      const ps = api.room()?.players || [];
      let i = ps.findIndex((p) => p.id === id);
      if (i < 0) i = ps.length + Math.max(0, (s?.players || []).filter((p) => p.bot).findIndex((p) => p.id === id)); // ordinateur : couleurs suivantes
      return SEAT_COLORS[i % SEAT_COLORS.length];
    };
    const nameOf = (id) => s.players.find((p) => p.id === id)?.name ?? '';

    // ---------- actions ----------
    deck.onclick = () => {
      if (s && s.current === api.me && s.drawn === null && !s.winner) api.send({ a: 'draw' });
    };
    passBtn.onclick = () => api.send({ a: 'pass' });
    callBtn.onclick = () => api.send({ a: 'call' });
    counterBtn.onclick = () => api.send({ a: 'counter' });

    function canPlay(card) {
      if (!s || s.current !== api.me || s.winner) return false;
      return isWild(card) || card.c === s.color || card.v === s.top.v;
    }

    function pickColor() {
      return new Promise((resolve) => {
        const ov = el('div', 'picker');
        const box = el('div', 'box');
        box.append(el('b', null, 'Choisis une couleur'));
        const grid = el('div', 'colors');
        for (const c of ['r', 'b', 'v', 'j']) {
          const b = el('button');
          b.style.background = `linear-gradient(155deg, var(--${c}1), var(--${c}2))`;
          b.append(el('span', null, COLOR_NAME[c]));
          b.onclick = () => { ov.remove(); resolve(c); };
          grid.append(b);
        }
        const cancel = el('button', 'btn ghost', 'Annuler');
        cancel.onclick = () => { ov.remove(); resolve(null); };
        ov.onclick = (e) => { if (e.target === ov) { ov.remove(); resolve(null); } };
        box.append(grid, cancel);
        ov.append(box);
        document.body.append(ov);
      });
    }

    async function play(card) {
      if (!canPlay(card)) return;
      if (isWild(card)) {
        const color = await pickColor();
        if (color) api.send({ a: 'play', card: card.id, color });
      } else {
        api.send({ a: 'play', card: card.id });
      }
    }

    // ---------- rendu ----------
    function renderSeats() {
      const order = s.players;
      const myIdx = order.findIndex((p) => p.id === api.me);
      const others = [...order.slice(myIdx + 1), ...order.slice(0, Math.max(0, myIdx))];
      seats.replaceChildren();
      for (const p of others) {
        const seat = el('div', 'ch-seat' + (p.id === s.current && !s.winner ? ' turn' : '') + (p.connected ? '' : ' away'));
        seat.dataset.id = p.id;
        const ava = el('div', 'ch-ava');
        const inner = el('div', null, p.name.slice(0, 1).toUpperCase());
        inner.style.background = seatColor(p.id);
        ava.append(inner);
        const info = el('div', 'ch-seat-info');
        info.append(el('div', 'ch-seat-name', p.connected ? p.name : `${p.name} (déco)`));
        const fan = el('div', 'ch-fan');
        for (let k = 0; k < Math.min(p.count, 9); k++) fan.append(el('span', 'mini'));
        info.append(fan);
        const count = el('span', 'ch-count' + (p.count === 1 ? ' one' : ''), String(p.count));
        if (prevCounts.has(p.id) && prevCounts.get(p.id) !== p.count) count.classList.add('bump');
        seat.append(ava, info, count);
        seats.append(seat);
      }
      prevCounts = new Map(order.map((p) => [p.id, p.count]));
    }

    function renderPiles(animate) {
      deckLabel.textContent = `${s.deckCount} cartes`;
      under.replaceChildren();
      for (const c of s.under || []) {
        const w = el('div', 'slot');
        w.style.transform = `rotate(${rotOf(c.id)}deg)`;
        w.append(html(cardHTML(c)));
        under.append(w);
      }
      const rot = rotOf(s.top.id);
      slot.replaceChildren(html(cardHTML(s.top)));
      slot.style.transform = `rotate(${rot}deg)`;
      glow.style.setProperty('--glow', `var(--${s.color}1)`);
      colorLabel.replaceChildren();
      const dot = el('i');
      dot.style.background = `var(--${s.color}1)`;
      colorLabel.append(dot, document.createTextNode(COLOR_NAME[s.color]));
      dir.classList.toggle('rev', s.dir === -1);

      if (animate && prevTop !== null && prevTop !== s.top.id) {
        // La carte arrive depuis la main de celui qui l'a posée.
        const from = s.lastBy === api.me ? hand : seats.querySelector(`[data-id="${s.lastBy}"]`);
        if (from && slot.animate) {
          const a = from.getBoundingClientRect(), b = discard.getBoundingClientRect();
          const dx = a.left + a.width / 2 - (b.left + b.width / 2);
          const dy = a.top + a.height / 2 - (b.top + b.height / 2);
          slot.animate(
            [{ transform: `translate(${dx}px, ${dy}px) rotate(${rot - 120}deg) scale(0.5)`, opacity: 0.4 }, { transform: `rotate(${rot}deg)`, opacity: 1 }],
            { duration: 420, easing: 'cubic-bezier(.2,.8,.2,1)' });
        }
      }
      prevTop = s.top.id;
    }

    function layoutHand() {
      const cards = [...hand.children];
      const n = cards.length;
      if (!n) return;
      const cw = parseFloat(getComputedStyle(root).getPropertyValue('--cw')) || 90;
      const avail = hand.clientWidth - 40;
      const natural = n * cw + (n - 1) * 8;
      const ov = natural > avail && n > 1 ? (n * cw - avail) / (n - 1) : -8;
      hand.style.setProperty('--ov', `${Math.min(ov, cw * 0.72)}px`);
      const mid = (n - 1) / 2;
      const step = Math.min(4, 36 / n);
      cards.forEach((c, i) => {
        c.style.setProperty('--r', `${(i - mid) * step}deg`);
        c.style.setProperty('--y', `${Math.min(16, Math.abs(i - mid) ** 2 * step * 0.3)}px`);
        c.style.zIndex = String(i + 1);
      });
    }

    function renderHand(isFirst) {
      const mine = s.current === api.me && !s.winner;
      hand.classList.toggle('mine', mine);
      const sorted = [...s.hand].sort((a, b) =>
        (isWild(a) ? 9 : COLOR_ORDER[a.c]) - (isWild(b) ? 9 : COLOR_ORDER[b.c]) ||
        VALUE_ORDER.indexOf(a.v) - VALUE_ORDER.indexOf(b.v));
      hand.replaceChildren();
      let k = 0;
      for (const card of sorted) {
        const w = el('div', 'hc');
        w.append(html(cardHTML({ ...card, c: isWild(card) ? null : card.c })));
        if (mine) w.classList.add(canPlay(card) ? 'ok' : 'no');
        if (card.id === s.drawn) w.classList.add('drawn');
        if (!isFirst && prevHand && !prevHand.has(card.id)) {
          w.classList.add('new');
          w.style.animationDelay = `${k++ * 90}ms`;
        }
        w.onclick = () => play(card);
        hand.append(w);
      }
      prevHand = new Set(s.hand.map((c) => c.id));
      layoutHand();
    }

    function renderStatus() {
      const mine = s.current === api.me && !s.winner;
      if (s.winner) status.textContent = 'Partie terminée';
      else if (mine) status.textContent = s.drawn !== null ? 'Joue la carte piochée, ou garde-la' : 'À toi de jouer !';
      else status.textContent = `Au tour de ${nameOf(s.current)}`;
      status.classList.toggle('mine', mine);
      timer.classList.toggle('hidden', !!s.winner);
      log.textContent = s.log || '';

      passBtn.classList.toggle('hidden', !(mine && s.drawn !== null));
      callBtn.classList.toggle('hidden', s.call !== api.me || !!s.winner);
      counterBtn.classList.toggle('hidden', !s.call || s.call === api.me || !!s.winner);
      counterBtn.textContent = s.call ? `Contre ! ${nameOf(s.call)} n'a pas crié` : 'Contre !';

      const playable = s.hand.some((c) => canPlay(c));
      deck.classList.toggle('can', mine && s.drawn === null);
      deck.classList.toggle('hint', mine && s.drawn === null && !playable);

      if (s.flash && s.flash !== prevFlash && !s.winner) {
        root.querySelector('.ch-banner')?.remove();
        const b = el('div', 'ch-banner', s.flash);
        root.append(b);
        setTimeout(() => b.remove(), 2700);
      }
      prevFlash = s.flash;
    }

    function showWin() {
      if (winShown) return;
      winShown = true;
      const ov = el('div', 'ch-win');
      const box = el('div', 'box');
      box.append(el('div', 'crown', '👑'));
      box.append(el('h3', null, s.winner === api.me ? 'Tu as gagné !' : `${nameOf(s.winner)} a gagné !`));
      box.append(el('p', null, 'Retour au salon dans un instant…'));
      ov.append(box);
      const colors = ['var(--r1)', 'var(--b1)', 'var(--v1)', 'var(--j1)', '#fff'];
      for (let i = 0; i < 70; i++) {
        const c = el('i', 'confetti');
        c.style.left = `${Math.random() * 100}%`;
        c.style.background = colors[i % colors.length];
        c.style.animationDuration = `${2 + Math.random() * 2}s`;
        c.style.animationDelay = `${Math.random() * 0.8}s`;
        ov.append(c);
      }
      root.append(ov);
    }

    function render(isFirst) {
      renderSeats();
      renderPiles(!isFirst);
      renderStatus();
      renderHand(isFirst);
      if (s.winner) showWin();
    }

    // ---------- minuteur ----------
    function tick() {
      raf = requestAnimationFrame(tick);
      if (!s || s.winner) return;
      const left = Math.max(0, endsAt - Date.now());
      const pct = Math.min(100, (left / total) * 100);
      if (s.current === api.me) {
        timerBar.style.width = `${pct}%`;
        timer.classList.toggle('low', left < 8000);
      } else {
        timerBar.style.width = '0%';
        const ava = seats.querySelector(`[data-id="${s.current}"] .ch-ava`);
        if (ava) {
          ava.style.setProperty('--p', pct.toFixed(1));
          ava.style.setProperty('--ring', left < 8000 ? 'var(--danger)' : 'var(--gold)');
        }
      }
    }
    raf = requestAnimationFrame(tick);

    const ro = new ResizeObserver(() => layoutHand());
    ro.observe(root);

    return {
      onMessage(d) {
        if (d.type === 'state') {
          const first = !s;
          s = d;
          endsAt = Date.now() + d.turnLeft;
          total = d.turnLeft > 5500 ? 30000 : 5000;
          render(first);
        } else if (d.type === 'oops') {
          api.toast(d.msg);
        }
      },
      unmount() {
        cancelAnimationFrame(raf);
        ro.disconnect();
        document.querySelector('.picker')?.remove();
      },
    };
  },
};

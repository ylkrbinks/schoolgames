// Chromo : affichage du jeu de cartes.
const COLOR_NAME = { r: 'Rouge', b: 'Bleu', v: 'Vert', j: 'Jaune' };
const COLOR_ORDER = { r: 0, b: 1, v: 2, j: 3 };
const VALUE_ORDER = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'd2', 's', 'i', 'w', 'w4'];
const isWild = (c) => c.v === 'w' || c.v === 'w4';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function cardEl(card, big = false) {
  const e = el('div', 'card' + (big ? ' big' : ''));
  if (isWild(card) && !card.c) e.classList.add('wild');
  else e.classList.add(card.c);
  const labels = { d2: '+2', s: '⊘', i: '⇄', w4: '+4' };
  if (card.v === 'w') {
    e.append(el('small', null, 'Caméléon'));
  } else {
    e.append(el('span', null, labels[card.v] ?? card.v));
  }
  const titles = { d2: '+2 : le suivant pioche 2', s: 'Saute : le suivant passe son tour', i: 'Demi-tour : change le sens', w: 'Caméléon : choisis la couleur', w4: 'Caméléon +4 : choisis la couleur, le suivant pioche 4' };
  e.title = titles[card.v] || '';
  return e;
}

export default {
  mount(root, api) {
    const players = el('div', 'c-players');
    const table = el('div', 'c-table');
    const pile = el('div', 'c-pile');
    const back = el('div', 'card back big');
    back.append(el('small', null, 'Piocher'));
    const pileCount = el('div');
    pile.append(back, pileCount);
    const discard = el('div', 'c-pile');
    const dir = el('div', 'c-dir');
    table.append(pile, dir, discard);

    const turn = el('div', 'c-turn');
    const timer = el('div', 'c-timer');
    const timerBar = el('div');
    timer.append(timerBar);
    const flash = el('div', 'c-flash');
    const info = el('div', 'c-info muted');
    const actions = el('div', 'c-actions');
    const passBtn = el('button', 'btn', 'Garder et passer');
    actions.append(passBtn);
    const hand = el('div', 'c-hand');
    root.append(players, table, turn, timer, flash, info, actions, hand);

    let s = null;
    let endsAt = 0;
    let raf = 0;

    back.onclick = () => {
      if (s && s.current === api.me && s.drawn === null && !s.winner) api.send({ a: 'draw' });
    };
    passBtn.onclick = () => api.send({ a: 'pass' });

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
          b.style.background = `var(--c-${c})`;
          b.title = COLOR_NAME[c];
          b.onclick = () => { ov.remove(); resolve(c); };
          grid.append(b);
        }
        const cancel = el('button', 'btn ghost', 'Annuler');
        cancel.onclick = () => { ov.remove(); resolve(null); };
        box.append(grid, cancel);
        ov.append(box);
        root.append(ov);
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

    function render() {
      players.replaceChildren();
      for (const p of s.players) {
        const box = el('div', 'c-player' + (p.id === s.current && !s.winner ? ' turn' : '') + (p.connected ? '' : ' away'));
        box.append(el('span', null, p.id === api.me ? `${p.name} (toi)` : p.name));
        box.append(el('span', 'count' + (p.count === 1 ? ' one' : ''), String(p.count)));
        players.append(box);
      }

      pileCount.textContent = `${s.deckCount} cartes`;
      discard.replaceChildren(cardEl(s.top, true));
      const col = el('div');
      const dot = el('span', 'c-color-dot');
      dot.style.background = `var(--c-${s.color})`;
      col.append(dot, document.createTextNode(' ' + COLOR_NAME[s.color]));
      discard.append(col);
      dir.textContent = s.dir === 1 ? '↻' : '↺';
      dir.title = 'Sens du jeu';

      const mine = s.current === api.me;
      const curName = s.players.find((p) => p.id === s.current)?.name ?? '';
      if (s.winner) {
        turn.textContent = s.winner === api.me ? 'Tu as gagné !' : `${s.players.find((p) => p.id === s.winner)?.name} a gagné !`;
        turn.className = 'c-turn mine';
      } else {
        turn.textContent = mine ? (s.drawn !== null ? 'Tu peux jouer la carte piochée, ou passer.' : 'À toi de jouer !') : `C'est au tour de ${curName}`;
        turn.className = 'c-turn' + (mine ? ' mine' : '');
      }
      timer.classList.toggle('hidden', !!s.winner);
      flash.textContent = s.flash || '';
      info.textContent = s.log || '';
      passBtn.classList.toggle('hidden', !(mine && s.drawn !== null && !s.winner));
      back.style.opacity = mine && s.drawn === null && !s.winner ? '1' : '0.6';

      hand.replaceChildren();
      const sorted = [...s.hand].sort((a, b) =>
        (isWild(a) ? 9 : COLOR_ORDER[a.c]) - (isWild(b) ? 9 : COLOR_ORDER[b.c]) ||
        VALUE_ORDER.indexOf(a.v) - VALUE_ORDER.indexOf(b.v));
      for (const card of sorted) {
        const c = cardEl({ ...card, c: isWild(card) ? null : card.c });
        const ok = canPlay(card);
        if (mine) c.classList.add(ok ? 'playable' : 'dim');
        if (card.id === s.drawn) c.classList.add('drawn');
        c.onclick = () => play(card);
        hand.append(c);
      }
    }

    function tick() {
      const total = 30000;
      const left = Math.max(0, endsAt - Date.now());
      timerBar.style.width = `${Math.min(100, (left / total) * 100)}%`;
      timerBar.style.background = left < 8000 ? 'var(--danger)' : 'var(--accent)';
      raf = requestAnimationFrame(tick);
    }
    raf = requestAnimationFrame(tick);

    return {
      onMessage(d) {
        if (d.type === 'state') {
          s = d;
          endsAt = Date.now() + d.turnLeft;
          render();
        } else if (d.type === 'oops') {
          api.toast(d.msg);
        }
      },
      unmount() { cancelAnimationFrame(raf); },
    };
  },
};

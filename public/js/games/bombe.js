// Bombe à mots : affichage.
function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Même normalisation que le serveur, pour surligner la syllabe.
const norm = (w) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae');

export default {
  mount(root, api) {
    const players = el('div', 'b-players');
    const bomb = el('div', 'b-bomb paused');
    const syl = el('div', 'b-syllable', '…');
    bomb.append(syl);
    const turn = el('div', 'b-turn');
    const typed = el('div', 'b-typed');
    const input = el('input', 'b-input');
    input.maxLength = 30;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.placeholder = 'Tape ton mot puis Entrée';
    const msg = el('div', 'b-msg');
    const flash = el('div', 'b-flash');
    const help = el('div', 'b-help',
      'Trouve un mot qui contient la syllabe. Les accents ne comptent pas. La mèche est cachée : sois rapide ! Un mot de 12 lettres ou plus redonne une vie.');
    root.append(players, bomb, turn, typed, input, msg, flash, help);

    let s = null;
    let lastSent = '';
    let typeTimer = null;
    const typingByHolder = { text: '' };

    function highlight(word, syllable) {
      typed.replaceChildren();
      if (!word) return;
      const n = norm(word);
      const i = syllable ? n.indexOf(syllable) : -1;
      if (i < 0 || n.length !== word.length) { typed.textContent = word; return; }
      typed.append(document.createTextNode(word.slice(0, i)));
      typed.append(el('mark', null, word.slice(i, i + syllable.length)));
      typed.append(document.createTextNode(word.slice(i + syllable.length)));
    }

    function render() {
      players.replaceChildren();
      for (const p of s.players) {
        const dead = p.lives <= 0;
        const box = el('div', 'b-player' + (p.id === s.holder && s.phase === 'play' ? ' turn' : '') + (dead ? ' dead' : ''));
        box.append(el('div', null, p.id === api.me ? `${p.name} (toi)` : p.name));
        box.append(el('div', 'lives', dead ? '—' : '♥'.repeat(p.lives)));
        box.append(el('div', 'typing', p.id === s.holder && s.phase === 'play' ? typingByHolder.text : `${p.words} mot${p.words > 1 ? 's' : ''}`));
        players.append(box);
      }

      const mine = s.holder === api.me && s.phase === 'play';
      bomb.classList.toggle('paused', s.phase !== 'play');
      syl.textContent = s.phase === 'countdown' ? 'Prêts ?' : (s.syllable || '…').toUpperCase();
      syl.style.fontSize = s.phase === 'countdown' ? '1.6rem' : '';

      const holderName = s.players.find((p) => p.id === s.holder)?.name ?? '';
      if (s.phase === 'over') {
        turn.textContent = s.winner ? (s.winner === api.me ? 'Tu as gagné !' : `${s.players.find((p) => p.id === s.winner)?.name} a gagné !`) : 'Partie terminée';
        turn.className = 'b-turn';
      } else if (s.phase === 'play') {
        turn.textContent = mine ? 'À toi ! Trouve un mot…' : `${holderName} cherche un mot…`;
        turn.className = 'b-turn' + (mine ? ' mine' : '');
      } else if (s.phase === 'countdown') {
        turn.textContent = 'La partie commence dans 3 secondes';
        turn.className = 'b-turn';
      } else {
        turn.textContent = '';
      }

      input.classList.toggle('hidden', !mine);
      typed.classList.toggle('hidden', mine);
      if (mine) {
        if (document.activeElement !== input) input.focus();
      } else {
        input.value = '';
        highlight(typingByHolder.text, s.syllable);
      }
      flash.textContent = s.flash || '';
      if (s.lastWord && !msg.classList.contains('bad')) {
        msg.textContent = `Dernier mot : ${s.lastWord.word.toUpperCase()} (${s.lastWord.by})`;
      }
    }

    input.addEventListener('input', () => {
      clearTimeout(typeTimer);
      typeTimer = setTimeout(() => {
        if (input.value !== lastSent) { lastSent = input.value; api.send({ a: 'type', text: input.value }); }
      }, 80);
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        const w = input.value.trim();
        if (w) api.send({ a: 'submit', word: w });
      }
    });

    return {
      onMessage(d) {
        if (d.type === 'state') {
          const holderChanged = !s || s.holder !== d.holder || s.syllable !== d.syllable;
          s = d;
          if (holderChanged) {
            typingByHolder.text = d.typed || '';
            input.value = '';
            lastSent = '';
            msg.classList.remove('bad');
          }
          render();
        } else if (d.type === 'typing') {
          typingByHolder.text = d.text;
          if (s && s.holder !== api.me) {
            highlight(d.text, s.syllable);
            const box = players.querySelector('.b-player.turn .typing');
            if (box) box.textContent = d.text;
          }
        } else if (d.type === 'bad') {
          msg.textContent = `${d.word.toUpperCase()} : ${d.reason}`;
          msg.classList.add('bad');
          const target = s && s.holder === api.me ? input : typed;
          target.classList.remove('shake');
          void target.offsetWidth;
          target.classList.add('shake');
          if (s && s.holder === api.me) input.select();
          clearTimeout(this.badTimer);
          this.badTimer = setTimeout(() => msg.classList.remove('bad'), 1500);
        } else if (d.type === 'boom') {
          bomb.classList.remove('boom');
          void bomb.offsetWidth;
          bomb.classList.add('boom');
          root.classList.remove('shake');
          void root.offsetWidth;
          root.classList.add('shake');
        }
      },
      unmount() { clearTimeout(typeTimer); },
    };
  },
};

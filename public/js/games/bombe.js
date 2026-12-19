// Bombe à mots : affichage (même style que Chromo : tapis, places des joueurs, anneau de temps).
import { SEAT_COLORS } from '../colors.js';

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// Même normalisation que le serveur, pour surligner les lettres.
const norm = (w) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae');

export default {
  mount(root, api) {
    const seats = el('div', 'ch-seats b-seats');
    const center = el('div', 'b-center');
    const ring = el('div', 'b-ring');
    const bomb = el('div', 'b-bomb paused');
    const fuse = el('i', 'b-fuse');
    const syl = el('div', 'b-syllable', '…');
    bomb.append(fuse, syl);
    ring.append(bomb);
    const secs = el('div', 'b-secs');
    const clock = el('div', 'b-clock'); // mode Ambiance : temps restant de la partie
    clock.hidden = true;
    center.append(ring, secs);
    const turn = el('div', 'b-turn');
    const typed = el('div', 'b-typed');
    const form = el('div', 'b-form');
    const input = el('input', 'b-input');
    input.maxLength = 30;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('enterkeyhint', 'send');
    input.placeholder = 'Ton mot…';
    const send = el('button', 'btn primary b-send', 'Valider');
    form.append(input, send);
    const msg = el('div', 'b-msg');
    const flash = el('div', 'b-flash');
    const help = el('div', 'b-help');
    help.append(
      el('b', null, 'Comment jouer ?'),
      el('span', 'b-rule', ' Écris un mot qui contient les lettres de la bombe avant la fin du temps. Les accents ne comptent pas. Si le temps est écoulé, la bombe explose : tu perds un cœur ❤️.'),
    );
    root.append(clock, seats, center, turn, typed, form, msg, flash, help);

    let s = null;
    let lastSent = '';
    let typeTimer = null;
    let badTimer = null;
    let raf = 0;
    let turnEnds = 0, gameEnds = 0;
    const typingByHolder = { text: '' };

    const seatColor = (id) => {
      const i = api.room()?.players.findIndex((p) => p.id === id) ?? 0;
      return SEAT_COLORS[Math.max(0, i) % SEAT_COLORS.length];
    };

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
      seats.replaceChildren();
      for (const p of s.players) {
        const dead = p.lives <= 0;
        const isTurn = p.id === s.holder && s.phase === 'play';
        const seat = el('div', 'ch-seat b-seat' + (isTurn ? ' turn' : '') + (dead ? ' dead' : '') + (p.connected === false ? ' away' : ''));
        seat.dataset.id = p.id;
        const ava = el('div', 'ch-ava');
        const inner = el('div', null, (p.name[0] || '?').toUpperCase());
        inner.style.background = seatColor(p.id);
        ava.append(inner);
        const info = el('div', 'ch-seat-info');
        info.append(el('div', 'ch-seat-name', p.id === api.me ? `${p.name} (toi)` : p.name));
        if (s.ambiance) info.append(el('div', 'b-booms', `${p.booms} explosion${p.booms > 1 ? 's' : ''}`)); // personne n'est éliminé
        else {
          const hearts = el('div', 'b-hearts');
          for (let i = 0; i < s.maxLives; i++) hearts.append(el('i', i < p.lives ? 'on' : ''));
          info.append(hearts);
        }
        const sub = el('div', 'b-sub', isTurn ? (typingByHolder.text || '…') : `${p.words} mot${p.words > 1 ? 's' : ''}`);
        info.append(sub);
        seat.append(ava, info);
        seats.append(seat);
      }

      const mine = s.holder === api.me && s.phase === 'play';
      bomb.classList.toggle('paused', s.phase !== 'play');
      syl.textContent = s.phase === 'countdown' ? 'Prêts ?' : (s.syllable || '…').toUpperCase();
      syl.classList.toggle('small', s.phase === 'countdown');
      turnEnds = s.phase === 'play' ? Date.now() + s.timeLeft : 0;
      gameEnds = s.ambiance && s.phase !== 'over' ? Date.now() + s.timeLeftGame : 0;
      if (s.ambiance) help.querySelector('.b-rule').textContent = ' Écris un mot qui contient les lettres de la bombe avant la fin du temps. Les accents ne comptent pas. Mode Ambiance : personne n’est éliminé, chaque explosion compte ; le moins explosé en 5 minutes gagne.';

      const holderName = s.players.find((p) => p.id === s.holder)?.name ?? '';
      if (s.phase === 'over') {
        turn.textContent = s.winner ? (s.winner === api.me ? 'Tu as gagné ! 🎉' : `${s.players.find((p) => p.id === s.winner)?.name} a gagné !`) : 'Partie terminée';
        turn.className = 'b-turn';
      } else if (s.phase === 'play') {
        turn.textContent = mine ? 'À toi ! Trouve un mot' : `${holderName} cherche un mot…`;
        turn.className = 'b-turn' + (mine ? ' mine' : '');
      } else if (s.phase === 'countdown') {
        turn.textContent = 'La partie commence…';
        turn.className = 'b-turn';
      } else {
        turn.textContent = '';
        turn.className = 'b-turn';
      }

      form.classList.toggle('hidden', !mine);
      typed.classList.toggle('hidden', mine);
      if (mine) {
        if (document.activeElement !== input) input.focus();
      } else {
        input.value = '';
        highlight(typingByHolder.text, s.syllable);
      }
      flash.replaceChildren();
      if (s.flash) flash.append(el('div', null, s.flash));
      if (s.examples?.length) {
        const ex = el('div', 'b-examples');
        ex.append(el('span', null, 'Ça marchait avec : '));
        for (const w of s.examples) ex.append(el('b', null, w.toUpperCase()));
        flash.append(ex);
      }
      if (s.lastWord && !msg.classList.contains('bad')) {
        msg.replaceChildren(document.createTextNode(`${s.lastWord.by} a trouvé `), el('b', null, s.lastWord.word.toUpperCase()));
      }
    }

    // anneau de temps autour de la bombe + secondes restantes
    function tick() {
      raf = requestAnimationFrame(tick);
      if (!s) return;
      const left = turnEnds ? Math.max(0, turnEnds - Date.now()) : 0;
      const p = s.phase === 'play' ? left / s.turnMs : 0;
      ring.style.setProperty('--p', String(p * 100));
      ring.classList.toggle('low', s.phase === 'play' && left < 5000);
      secs.textContent = s.phase === 'play' ? `${Math.ceil(left / 1000)} s` : '';
      if (gameEnds) { const g = Math.max(0, Math.ceil((gameEnds - Date.now()) / 1000)); clock.textContent = `Ambiance : encore ${Math.floor(g / 60)} min ${String(g % 60).padStart(2, '0')}`; }
      clock.hidden = !gameEnds;
      const ava = seats.querySelector('.b-seat.turn .ch-ava');
      if (ava) ava.style.setProperty('--p', String(p * 100));
    }
    raf = requestAnimationFrame(tick);

    function submit() {
      const w = input.value.trim();
      if (w) api.send({ a: 'submit', word: w });
      input.focus();
    }
    input.addEventListener('input', () => {
      clearTimeout(typeTimer);
      typeTimer = setTimeout(() => {
        if (input.value !== lastSent) { lastSent = input.value; api.send({ a: 'type', text: input.value }); }
      }, 80);
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    send.addEventListener('click', submit);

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
            const box = seats.querySelector('.b-seat.turn .b-sub');
            if (box) box.textContent = d.text || '…';
          }
        } else if (d.type === 'bad') {
          msg.replaceChildren(el('b', null, d.word.toUpperCase()), document.createTextNode(` : ${d.reason}`));
          msg.classList.add('bad');
          const target = s && s.holder === api.me ? input : typed;
          target.classList.remove('shake');
          void target.offsetWidth;
          target.classList.add('shake');
          if (s && s.holder === api.me) input.select();
          clearTimeout(badTimer);
          badTimer = setTimeout(() => msg.classList.remove('bad'), 1800);
        } else if (d.type === 'boom') {
          bomb.classList.remove('boom');
          void bomb.offsetWidth;
          bomb.classList.add('boom');
          root.classList.remove('shake');
          void root.offsetWidth;
          root.classList.add('shake');
        }
      },
      unmount() { clearTimeout(typeTimer); clearTimeout(badTimer); cancelAnimationFrame(raf); },
    };
  },
};

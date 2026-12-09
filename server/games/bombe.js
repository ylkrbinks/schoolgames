// Bombe à mots (1 à 8 joueurs).
// Règle simple : quand c'est ton tour, tape un mot qui contient les lettres affichées
// avant la fin du temps (visible). Sinon, la bombe explose : tu perds un cœur.
// Le dernier joueur qui a encore des cœurs gagne. Seul : on compte les mots trouvés.
import { WORDS, SYLLABLES, EXAMPLES, norm } from '../words.js';

const START_LIVES = 3;
const TURN_MS = 15000; // temps pour trouver un mot
const PAUSE_MS = 3000; // pause après une explosion (le temps de lire l'exemple)

const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

export class BombeGame {
  constructor(room, ids) {
    this.room = room;
    this.playerIds = [...ids];
    this.order = shuffle([...ids]);
    this.solo = ids.length === 1;
    this.lives = new Map(ids.map((id) => [id, START_LIVES]));
    this.words = new Map(ids.map((id) => [id, 0]));
    this.out = []; // ordre d'élimination
    this.used = new Set();
    this.cur = 0;
    this.syllable = '';
    this.typed = '';
    this.lastWord = null;
    this.phase = 'countdown';
    this.turnEnds = 0;
    this.timer = null;
    this.flash = null;
  }

  start() {
    this.sendState();
    this.timer = setTimeout(() => this.newRound(), 3000);
  }

  holder() { return this.order[this.cur]; }
  alive(id) { return this.lives.get(id) > 0; }
  aliveCount() { return this.order.filter((id) => this.alive(id)).length; }

  pickSyllable() {
    let s;
    do { s = SYLLABLES[Math.floor(Math.random() * SYLLABLES.length)]; } while (s === this.syllable && SYLLABLES.length > 1);
    this.syllable = s;
  }

  advance() {
    for (let k = 1; k <= this.order.length; k++) {
      const i = (this.cur + k) % this.order.length;
      if (this.alive(this.order[i])) { this.cur = i; return; }
    }
  }

  newRound() {
    if (this.phase === 'over') return;
    this.phase = 'play';
    if (!this.alive(this.holder())) this.advance();
    this.pickSyllable();
    this.typed = '';
    this.flash = null;
    this.setTimer();
    this.sendState();
  }

  setTimer() {
    clearTimeout(this.timer);
    this.turnEnds = Date.now() + TURN_MS;
    this.timer = setTimeout(() => this.explode(), TURN_MS);
  }

  onMessage(id, d) {
    if (this.phase !== 'play' || id !== this.holder()) return;

    if (d.a === 'type') {
      this.typed = String(d.text ?? '').slice(0, 30);
      this.room.gbroadcast({ type: 'typing', text: this.typed });
      return;
    }

    if (d.a === 'submit') {
      const w = norm(d.word ?? '').slice(0, 40);
      let reason = null;
      if (!w) return;
      if (!w.includes(this.syllable)) reason = `il n'y a pas « ${this.syllable.toUpperCase()} » dedans`;
      else if (!WORDS.has(w)) reason = "ce mot n'est pas dans le dictionnaire";
      else if (this.used.has(w)) reason = 'déjà utilisé dans cette partie';
      if (reason) {
        this.room.gbroadcast({ type: 'bad', word: w, reason });
        return;
      }
      this.used.add(w);
      this.words.set(id, this.words.get(id) + 1);
      this.lastWord = { by: this.room.nameOf(id), word: String(d.word).trim().toLowerCase().slice(0, 40), syllable: this.syllable }; // affiché avec ses accents
      this.flash = null;
      if (!this.solo) this.advance();
      this.pickSyllable();
      this.typed = '';
      this.setTimer();
      this.sendState();
    }
  }

  explode() {
    if (this.phase !== 'play') return;
    const id = this.holder();
    this.lives.set(id, this.lives.get(id) - 1);
    this.flash = `BOUM ! ${this.room.nameOf(id)} perd un cœur.`;
    if (!this.alive(id)) {
      this.out.push(id);
      this.flash = `BOUM ! ${this.room.nameOf(id)} est éliminé.`;
    }
    // Exemples de mots qui marchaient (pris dans les mots courants, pas encore utilisés)
    const ex = (EXAMPLES.get(this.syllable) || []).filter((w) => !this.used.has(norm(w)));
    this.examples = shuffle([...ex]).slice(0, 3);
    this.room.gbroadcast({ type: 'boom', id });
    if (this.checkEnd()) return;
    this.phase = 'pause';
    if (!this.solo) this.advance(); // la bombe passe au joueur suivant
    this.sendState();
    this.examples = null;
    this.timer = setTimeout(() => this.newRound(), PAUSE_MS);
  }

  checkEnd() {
    const alive = this.aliveCount();
    if (this.solo ? alive === 0 : alive <= 1) {
      this.finish();
      return true;
    }
    return false;
  }

  finish() {
    this.phase = 'over';
    clearTimeout(this.timer);
    const survivors = this.order.filter((id) => this.alive(id));
    const ranking = [...survivors, ...[...this.out].reverse()].filter((id) => this.order.includes(id));
    const winner = this.solo ? null : survivors[0] ?? null;
    if (winner) this.flash = `${this.room.nameOf(winner)} a gagné !`;
    else if (this.solo) this.flash = `Partie terminée : ${this.words.get(this.order[0])} mots trouvés.`;
    this.sendState(winner);
    const results = ranking.map((id, i) => {
      const n = this.words.get(id);
      const mots = `${n} mot${n > 1 ? 's' : ''}`;
      return { name: this.room.nameOf(id), info: i === 0 && !this.solo ? `a gagné ! (${mots})` : mots };
    });
    this.endTimer = setTimeout(() => this.room.endGame(results), 4000);
  }

  sendState(winner = null) {
    this.room.gbroadcast({
      type: 'state',
      phase: this.phase,
      players: this.order.map((id) => ({
        id,
        name: this.room.nameOf(id),
        lives: this.lives.get(id),
        words: this.words.get(id),
        connected: this.room.isConnected(id),
      })),
      holder: this.holder(),
      syllable: this.syllable,
      typed: this.typed,
      lastWord: this.lastWord,
      flash: this.flash,
      examples: this.examples || null,
      timeLeft: this.phase === 'play' ? Math.max(0, this.turnEnds - Date.now()) : 0,
      turnMs: TURN_MS,
      winner,
      maxLives: START_LIVES,
    });
  }

  onRejoin() { this.sendState(); }
  onDisconnect() { this.sendState(); }

  onLeave(id) {
    const idx = this.order.indexOf(id);
    if (idx < 0 || this.phase === 'over') return;
    const wasHolder = this.holder() === id;
    this.order.splice(idx, 1);
    this.out = this.out.filter((x) => x !== id);
    if (this.order.length === 0) return this.room.endGame(null);
    if (idx < this.cur) this.cur -= 1;
    this.cur %= this.order.length;
    if (this.checkEnd()) return;
    if (wasHolder && this.phase === 'play') {
      // La bombe passe au joueur suivant avec une nouvelle syllabe.
      this.cur = (this.cur - 1 + this.order.length) % this.order.length;
      this.advance();
      this.pickSyllable();
      this.typed = '';
      this.setTimer();
    }
    this.sendState();
  }

  destroy() {
    this.phase = 'over';
    clearTimeout(this.timer);
    clearTimeout(this.endTimer);
  }
}

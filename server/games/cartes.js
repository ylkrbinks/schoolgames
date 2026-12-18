// Chromo : jeu de cartes de couleurs (2 à 8 joueurs).
// But : être le premier à poser toutes ses cartes.
// On pose une carte de la même couleur ou du même symbole que la carte du dessus.
// Spéciales : +2, Saute, Demi-tour, Caméléon (choisit la couleur), Caméléon +4.
// Quand il te reste une carte, crie « CHROMO ! » avant qu'un autre clique sur « Contre ! »
// (sinon tu pioches 2 cartes). Le bouton reste actif jusqu'à l'action du joueur suivant.

import { BOT_NAMES, chooseCard } from './cartes-bot.js';

const COLORS = ['r', 'b', 'v', 'j']; // rouge, bleu, vert, jaune
const START_HAND = 7;
const TURN_MS = 30000;
const AWAY_TURN_MS = 5000; // tour raccourci si le joueur est déconnecté
const MAX_PLAYERS = 8;
// ordinateur (ms) : réflexion, attente quand un joueur doit encore crier, délai pour crier « CHROMO ! »,
// délai avant « Contre ! », et chance d'oublier de crier (réglable par les tests)
export const BOT_TIMING = { think: [900, 1700], waitCall: 4500, call: [250, 650], counter: [2500, 4000], forget: 0.15 };
const between = ([a, b]) => a + Math.random() * (b - a);

const shuffle = (a) => {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const isWild = (card) => card.v === 'w' || card.v === 'w4';
const VALUE_NAME = { d2: '+2', s: 'Saute', i: 'Demi-tour', w: 'Caméléon', w4: 'Caméléon +4' };
const COLOR_NAME = { r: 'rouge', b: 'bleu', v: 'vert', j: 'jaune' };

function makeDeck() {
  let id = 0;
  const deck = [];
  for (const c of COLORS) {
    deck.push({ id: id++, c, v: '0' });
    for (const v of ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'd2', 's', 'i']) {
      deck.push({ id: id++, c, v }, { id: id++, c, v });
    }
  }
  for (let k = 0; k < 4; k++) deck.push({ id: id++, c: null, v: 'w' }, { id: id++, c: null, v: 'w4' });
  return shuffle(deck);
}

export class CartesGame {
  constructor(room, ids, options = {}) {
    this.room = room;
    this.playerIds = [...ids];
    // joueurs de l'ordinateur (option « Ordinateurs » du salon), 8 joueurs au plus en tout
    const nb = Math.max(0, Math.min(MAX_PLAYERS - ids.length, Number(options.bots) || 0));
    const names = shuffle([...BOT_NAMES]);
    this.bots = new Map(Array.from({ length: nb }, (_, k) => [`ordi${k + 1}`, `${names[k]} (ordi)`]));
    this.botTimer = null;
    this.callTimers = [];
    this.order = shuffle([...ids, ...this.bots.keys()]);
    this.hands = new Map();
    this.deck = makeDeck();
    this.discard = [];
    this.color = null;
    this.turn = 0;
    this.dir = 1;
    this.drawn = null; // id de la carte piochée ce tour-ci
    this.timer = null;
    this.turnEndsAt = 0;
    this.log = '';
    this.flash = null;
    this.call = null; // id du joueur qui doit crier « CHROMO ! »
    this.lastBy = null; // qui a posé la carte du dessus (pour l'animation)
    this.finished = false;
  }

  start() {
    for (const id of this.order) this.hands.set(id, this.draw(START_HAND));
    // La première carte retournée est forcément un chiffre.
    let first;
    for (;;) {
      first = this.deck.pop();
      if (/^\d$/.test(first.v)) break;
      this.deck.unshift(first);
    }
    this.discard.push(first);
    this.color = first.c;
    this.log = `La partie commence ! ${this.nameOf(this.current())} joue en premier.`;
    this.endTurn(true);
  }

  nameOf(id) { return this.bots.get(id) ?? this.room.nameOf(id); }
  isBot(id) { return this.bots.has(id); }
  current() { return this.order[this.turn]; }
  top() { return this.discard[this.discard.length - 1]; }
  mod(n) { const l = this.order.length; return ((n % l) + l) % l; }
  next(steps = 1) { this.turn = this.mod(this.turn + this.dir * steps); }
  canPlay(card) { return isWild(card) || card.c === this.color || card.v === this.top().v; }

  draw(n) {
    const out = [];
    for (let k = 0; k < n; k++) {
      if (this.deck.length === 0) {
        // On remélange la défausse (sauf la carte du dessus) pour refaire une pioche.
        const keep = this.discard.pop();
        this.deck = shuffle(this.discard.map((c) => (isWild(c) ? { ...c, c: null } : c)));
        this.discard = [keep];
        if (this.deck.length === 0) break;
      }
      out.push(this.deck.pop());
    }
    return out;
  }

  give(id, n) {
    this.hands.get(id).push(...this.draw(n));
  }

  onMessage(id, d) {
    if (this.finished) return;

    if (d.a === 'call' && this.call === id) {
      this.call = null;
      this.flash = `${this.nameOf(id)} crie CHROMO !`;
      return this.sendState();
    }
    if (d.a === 'counter' && this.call && this.call !== id && this.order.includes(id)) {
      const target = this.call;
      this.call = null;
      this.give(target, 2);
      this.flash = `Contre ! ${this.nameOf(id)} a été plus rapide : ${this.nameOf(target)} pioche 2 cartes.`;
      return this.sendState();
    }

    if (id !== this.current()) return;
    const hand = this.hands.get(id);
    const name = this.nameOf(id);

    if (d.a === 'play') {
      const idx = hand.findIndex((c) => c.id === d.card);
      if (idx < 0) return;
      const card = hand[idx];
      if (!this.canPlay(card)) return this.room.gsend(id, { type: 'oops', msg: 'Tu ne peux pas jouer cette carte.' });
      if (isWild(card) && !COLORS.includes(d.color)) return this.room.gsend(id, { type: 'oops', msg: 'Choisis une couleur.' });
      hand.splice(idx, 1);
      this.discard.push(isWild(card) ? { ...card, c: d.color } : card);
      this.color = isWild(card) ? d.color : card.c;
      this.lastBy = id;
      this.flash = null;
      this.call = null;

      let text = `${name} pose ${VALUE_NAME[card.v] || card.v}`;
      if (isWild(card)) text += ` et choisit le ${COLOR_NAME[d.color]}`;

      if (hand.length === 0) {
        this.log = text + '.';
        return this.finish(id);
      }

      const victim = this.order[this.mod(this.turn + this.dir)];
      if (card.v === 's') {
        text += ` : ${this.nameOf(victim)} passe son tour`;
        this.next(2);
      } else if (card.v === 'i') {
        if (this.order.length === 2) { this.next(2); } else { this.dir *= -1; this.next(1); }
        text += ' : changement de sens';
      } else if (card.v === 'd2' || card.v === 'w4') {
        const n = card.v === 'd2' ? 2 : 4;
        this.give(victim, n);
        text += ` : ${this.nameOf(victim)} pioche ${n} cartes et passe son tour`;
        this.next(2);
      } else {
        this.next(1);
      }
      this.log = text + '.';
      if (hand.length === 1) this.call = id;
      return this.endTurn();
    }

    if (d.a === 'draw') {
      if (this.drawn !== null) return;
      this.call = null;
      this.flash = null;
      const [card] = this.draw(1);
      if (!card) { this.log = `Plus de cartes à piocher, ${name} passe.`; this.next(1); return this.endTurn(); }
      hand.push(card);
      if (this.canPlay(card)) {
        this.drawn = card.id;
        this.log = `${name} pioche une carte.`;
        return this.sendState();
      }
      this.log = `${name} pioche et passe son tour.`;
      this.next(1);
      return this.endTurn();
    }

    if (d.a === 'pass') {
      if (this.drawn === null) return;
      this.log = `${name} passe son tour.`;
      this.next(1);
      return this.endTurn();
    }
  }

  endTurn() {
    this.drawn = null;
    this.resetTimer();
    this.sendState();
  }

  resetTimer() {
    clearTimeout(this.timer);
    if (this.finished) return;
    const ms = this.isBot(this.current()) || this.room.isConnected(this.current()) ? TURN_MS : AWAY_TURN_MS;
    this.turnEndsAt = Date.now() + ms;
    this.timer = setTimeout(() => this.timeout(), ms);
  }

  timeout() {
    if (this.finished) return;
    const id = this.current();
    this.call = null;
    if (this.drawn === null) this.give(id, 1);
    this.log = `${this.nameOf(id)} a mis trop de temps : il pioche et passe.`;
    this.next(1);
    this.endTurn();
  }

  sendState(winner = null) {
    const players = this.order.map((id) => ({
      id,
      name: this.nameOf(id),
      count: this.hands.get(id).length,
      connected: this.isBot(id) || this.room.isConnected(id),
      bot: this.isBot(id),
    }));
    const base = {
      type: 'state',
      players,
      current: this.current(),
      dir: this.dir,
      top: this.top(),
      under: this.discard.slice(-4, -1),
      lastBy: this.lastBy,
      call: this.call,
      color: this.color,
      deckCount: this.deck.length,
      turnLeft: Math.max(0, this.turnEndsAt - Date.now()),
      log: this.log,
      flash: this.flash,
      winner,
    };
    for (const id of this.order) {
      if (this.isBot(id)) continue;
      const hand = this.hands.get(id);
      this.room.gsend(id, { ...base, hand, drawn: id === this.current() ? this.drawn : null });
    }
    this.botsReact();
  }

  // ---------- ordinateur ----------
  // Après chaque changement : un ordinateur dont c'est le tour réfléchit puis joue ; celui qui doit crier
  // « CHROMO ! » le fait (ou l'oublie parfois) ; si un joueur oublie, un ordinateur fait « Contre ! ».
  botsReact() {
    if (this.finished || !this.bots.size) return;
    const cur = this.current();
    if (this.isBot(cur) && this.botTurn !== this.turnKey()) {
      this.botTurn = this.turnKey();
      clearTimeout(this.botTimer);
      // un joueur doit encore crier « CHROMO ! » : l'ordinateur lui laisse le temps (et aux autres de le contrer)
      const wait = this.call && !this.isBot(this.call) ? BOT_TIMING.waitCall : between(BOT_TIMING.think);
      this.botTimer = setTimeout(() => this.botPlay(cur), wait);
    }
    if (this.call && this.callFor !== this.call + ':' + this.discard.length) {
      this.callFor = this.call + ':' + this.discard.length;
      this.callTimers.forEach(clearTimeout);
      const who = this.call;
      if (this.isBot(who)) {
        if (Math.random() >= BOT_TIMING.forget) this.callTimers = [setTimeout(() => this.onMessage(who, { a: 'call' }), between(BOT_TIMING.call))];
      } else {
        // un joueur a une carte : il a 2,5 à 4 s pour crier avant qu'un ordinateur le contre
        const bot = [...this.bots.keys()].find((b) => this.order.includes(b));
        if (bot) this.callTimers = [setTimeout(() => this.onMessage(bot, { a: 'counter' }), between(BOT_TIMING.counter))];
      }
    }
  }
  turnKey() { return `${this.turn}:${this.discard.length}:${this.deck.length}:${this.drawn}`; }
  botPlay(id) {
    if (this.finished || id !== this.current()) return;
    const hand = this.hands.get(id);
    const nextId = this.order[this.mod(this.turn + this.dir)];
    const pick = chooseCard(hand, { top: this.top(), color: this.color, nextCount: this.hands.get(nextId).length, players: this.order.length });
    if (pick) return this.onMessage(id, { a: 'play', card: pick.card.id, color: pick.color });
    if (this.drawn === null) return this.onMessage(id, { a: 'draw' }); // si la carte piochée se pose, il rejoue juste après
    return this.onMessage(id, { a: 'pass' });
  }

  finish(winnerId) {
    this.finished = true;
    clearTimeout(this.timer);
    clearTimeout(this.botTimer);
    this.callTimers.forEach(clearTimeout);
    this.flash = `${this.nameOf(winnerId)} a gagné !`;
    this.sendState(winnerId);
    const ranking = [...this.order].sort((a, b) => this.hands.get(a).length - this.hands.get(b).length);
    const results = ranking.map((id) => {
      const n = this.hands.get(id).length;
      return { name: this.nameOf(id), info: n === 0 ? 'a gagné !' : `${n} carte${n > 1 ? 's' : ''} en main` };
    });
    this.endTimer = setTimeout(() => this.room.endGame(results), 4000);
  }

  onRejoin(id) {
    if (this.hands.has(id)) this.sendState(this.finished ? this.order.find((x) => this.hands.get(x).length === 0) : null);
  }

  onDisconnect(id) {
    if (!this.finished && id === this.current()) { this.resetTimer(); this.sendState(); }
  }

  onLeave(id) {
    const idx = this.order.indexOf(id);
    if (idx < 0 || this.finished) return;
    this.deck.unshift(...this.hands.get(id));
    this.order.splice(idx, 1);
    this.log = `${this.nameOf(id) === '???' ? 'Un joueur' : this.nameOf(id)} a quitté la partie.`;
    if (!this.order.some((p) => !this.isBot(p))) return this.room.endGame(null); // plus que l'ordinateur
    if (this.order.length < 2) {
      if (this.order.length === 1) return this.finish(this.order[0]);
      return this.room.endGame(null);
    }
    if (idx < this.turn || (idx === this.turn && this.dir === -1)) this.turn -= 1;
    this.turn = this.mod(this.turn);
    this.endTurn();
  }

  destroy() {
    this.finished = true;
    clearTimeout(this.timer);
    clearTimeout(this.botTimer);
    this.callTimers.forEach(clearTimeout);
    clearTimeout(this.endTimer);
  }
}

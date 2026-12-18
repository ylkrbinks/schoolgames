// Chromo : joueurs de l'ordinateur (server/games/cartes-bot.js et server/games/cartes.js) : node tests/cartes-bot.test.mjs
// Choix des cartes, puis parties complètes (1 joueur + ordinateurs, et ordinateurs seuls entre eux).
import { chooseCard, bestColor } from '../server/games/cartes-bot.js';
import { CartesGame, BOT_TIMING } from '../server/games/cartes.js';
import { GAMES } from '../server/games/index.js';

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  ÉCHEC ') + msg); if (!cond) fails++; };
const C = (c, v, id = Math.random()) => ({ id, c, v });

console.log('1. Choix des cartes');
{
  const top = C('r', '5');
  ok(chooseCard([C('b', '7'), C('j', '2')], { top, color: 'r', nextCount: 5, players: 3 }) === null, 'aucune carte jouable : il pioche');
  const hand = [C('b', '5', 1), C('r', '2', 2), C('r', '9', 3), C(null, 'w', 4)];
  let wild = 0;
  for (let k = 0; k < 200; k++) { const p = chooseCard(hand, { top, color: 'r', nextCount: 5, players: 3 }); if (p.card.v === 'w') wild++; }
  ok(wild === 0, 'il garde le Caméléon tant qu\'il a d\'autres cartes jouables');
  const att = [C('r', '3', 1), C('r', 'd2', 2), C('b', '8', 3), C('j', '1', 4)];
  let d2 = 0;
  for (let k = 0; k < 200; k++) if (chooseCard(att, { top, color: 'r', nextCount: 1, players: 3 }).card.v === 'd2') d2++;
  ok(d2 === 200, `le suivant n'a plus qu'une carte : il l'attaque avec +2 (${d2}/200)`);
  const w = chooseCard([C(null, 'w4', 1), C('v', '1', 2), C('v', '4', 3), C('b', '6', 4)], { top, color: 'r', nextCount: 4, players: 2 });
  ok(w.card.v === 'w4' && w.color === 'v', `Caméléon +4 (seule carte jouable) : il choisit sa couleur la plus présente (${w.color})`);
  ok(['r', 'b', 'v', 'j'].includes(bestColor([])), 'main vide : une couleur valide quand même');
}

// ---------- parties complètes ----------
Object.assign(BOT_TIMING, { think: [1, 3], waitCall: 6, call: [1, 2], counter: [3, 5], forget: 0.3 });
function fakeRoom(ids) {
  const room = {
    players: new Map(ids.map((id) => [id, { id, connected: true }])),
    nameOf: (id) => id.toUpperCase(),
    isConnected: (id) => !!room.players.get(id)?.connected,
    gsend: (id, m) => room.onSend?.(id, m),
    endGame: (r) => { room.results = r; room.ended = true; },
  };
  return room;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

console.log('2. Un joueur contre 3 ordinateurs (le joueur joue au plus simple et oublie parfois « CHROMO ! »)');
{
  let wins = { me: 0, bot: 0 }, counters = 0, calls = 0, stuck = 0, turns = 0, illegal = 0;
  for (let g = 0; g < 40; g++) {
    const room = fakeRoom(['me']);
    const game = new CartesGame(room, ['me'], { bots: '3' });
    if (g === 0) ok(game.order.length === 4 && [...game.bots.values()].every((n) => n.endsWith('(ordi)')), '4 joueurs dont 3 ordinateurs, nommés « … (ordi) »');
    let last = null;
    room.onSend = (id, m) => {
      if (m.type === 'oops') illegal++;
      if (m.type !== 'state' || m.winner) return;
      last = m;
      if (m.flash?.startsWith('Contre')) counters++;
      if (m.flash?.includes('crie CHROMO')) calls++;
      // une carte en main : le joueur crie « CHROMO ! » 4 fois sur 5 (sinon un ordinateur le contre)
      if (m.call === 'me' && room.callSeen !== m.log) { room.callSeen = m.log; if (Math.random() < 0.8) setTimeout(() => game.onMessage('me', { a: 'call' }), 1); }
      if (m.current !== 'me') return;
      const key = m.log + m.deckCount + m.hand.length + m.drawn;
      if (room.lastKey === key) return;
      room.lastKey = key;
      setTimeout(() => {
        if (game.finished) return;
        turns++;
        const p = chooseCard(m.drawn !== null ? m.hand.filter((c) => c.id === m.drawn) : m.hand, { top: m.top, color: m.color, nextCount: m.players[(m.players.findIndex((q) => q.id === 'me') + m.dir + 4) % 4].count, players: 4 });
        if (p) game.onMessage('me', { a: 'play', card: p.card.id, color: p.color });
        else game.onMessage('me', { a: m.drawn !== null ? 'pass' : 'draw' });
      }, 2);
    };
    game.start();
    const t0 = Date.now();
    while (!game.finished && Date.now() - t0 < 8000) await wait(5);
    if (!game.finished) stuck++;
    else wins[game.hands.get('me').length === 0 ? 'me' : 'bot']++;
    game.destroy();
  }
  ok(stuck === 0, `40 parties terminées, aucune bloquée (${stuck} bloquée(s))`);
  ok(illegal === 0, 'aucun coup refusé par le serveur');
  ok(wins.bot > 0 && wins.me > 0, `chacun gagne parfois : joueur ${wins.me}, ordinateurs ${wins.bot}`);
  ok(calls > 0 && counters > 0, `les ordinateurs crient « CHROMO ! » (${calls}) et contrent les oublis (${counters})`);
}

console.log('3. Règles du salon');
{
  const lim = GAMES.cartes.limits;
  ok(lim({ bots: '0' }).min === 2 && lim({ bots: '0' }).max === 8, 'sans ordinateur : 2 à 8 joueurs, comme avant');
  ok(lim({ bots: '3' }).min === 1 && lim({ bots: '3' }).max === 5, '3 ordinateurs : seul possible, 5 joueurs au plus (8 places en tout)');
  const room = fakeRoom(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  const game = new CartesGame(room, ['a', 'b', 'c', 'd', 'e', 'f', 'g'], { bots: '3' });
  ok(game.order.length === 8, 'jamais plus de 8 joueurs en tout');
  game.destroy();
  // le dernier humain s'en va : la partie s'arrête (pas de partie d'ordinateurs seuls)
  const r2 = fakeRoom(['me']);
  const g2 = new CartesGame(r2, ['me'], { bots: '2' });
  g2.start();
  g2.onLeave('me');
  ok(r2.ended && !r2.results, 'le dernier joueur part : la partie s\'arrête');
  g2.destroy();
}

console.log(fails ? `Chromo (ordinateur) : ${fails} échec(s)` : 'Chromo (ordinateur) : tout est bon');
process.exit(fails ? 1 : 0);

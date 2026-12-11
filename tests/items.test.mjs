// Turbo : tirage des objets (variété, malus, pas de répétition) et relais de la bombe par le serveur.
import { ITEM_ODDS, pickItem } from '../public/js/games/course/items.js';
import { CourseGame } from '../server/games/course.js';

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  ÉCHEC ') + msg); if (!cond) fails++; };
const BAD = ['inverse', 'crevaison', 'encre', 'bombe'];
const KEYS = Object.keys(ITEM_ODDS);

// petit générateur pseudo-aléatoire reproductible
let seed = 12345;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

function draws(col, solo, n = 20000) {
  const count = Object.fromEntries(KEYS.map((k) => [k, 0]));
  let recent = [], repeats = 0, prev = null;
  for (let i = 0; i < n; i++) {
    const k = pickItem(col, solo, recent, rnd);
    count[k]++;
    if (k === prev) repeats++;
    prev = k;
    recent = [k, recent[0]];
  }
  return { count, repeats: repeats / n, share: (k) => count[k] / n };
}

console.log('1. Seul en piste : plus seulement des turbos');
{
  const d = draws(1, true);
  const boosts = d.share('turbo') + d.share('triple') + d.share('mega');
  ok(boosts < 0.6, `turbos ${(boosts * 100).toFixed(0)} % des tirages (avant : 100 %)`);
  ok(d.count.eclair === 0, 'pas d\'éclair quand on est seul');
  for (const k of KEYS) if (k !== 'eclair') ok(d.count[k] > 0, `${k} peut tomber (${(d.share(k) * 100).toFixed(1)} %)`);
}

console.log('2. Toutes les places : tout peut tomber, les malus surtout en tête');
const badShare = [];
for (const col of [0, 1, 2]) {
  const d = draws(col, false);
  ok(KEYS.every((k) => d.count[k] > 0), `place ${['tête', 'milieu', 'derniers'][col]} : les ${KEYS.length} objets sortent`);
  ok(Math.max(...KEYS.map((k) => d.share(k))) < 0.3, `aucun objet au-dessus de 30 % (max ${(Math.max(...KEYS.map((k) => d.share(k))) * 100).toFixed(0)} %)`);
  badShare.push(BAD.reduce((a, k) => a + d.share(k), 0));
}
ok(badShare[0] > badShare[1] && badShare[1] > badShare[2], `malus : ${badShare.map((x) => (x * 100).toFixed(0) + ' %').join(' / ')} (tête / milieu / derniers)`);

console.log('3. Rotation : le même objet revient rarement deux fois de suite');
for (const col of [0, 1, 2]) {
  const d = draws(col, false);
  ok(d.repeats < 0.06, `place ${col} : ${(d.repeats * 100).toFixed(1)} % de répétitions`);
}

console.log('4. Serveur : la bombe ne se refile qu\'à un kart proche, en course, pas trop vite');
{
  const sent = [];
  const room = {
    players: new Map([['a', {}], ['b', {}], ['c', {}]]),
    nameOf: (id) => id.toUpperCase(),
    lookOf: () => null,
    gbroadcast: (m) => sent.push(m),
    gsend: () => {},
  };
  const g = new CourseGame(room, ['a', 'b', 'c']);
  g.botCount = 0;
  g.startRace(0);
  clearInterval(g.tick);
  g.startAt = Date.now() - 1000; // course lancée
  sent.length = 0;
  const put = (id, x, y) => Object.assign(g.humans.get(id), { x, y });
  put('a', 0, 0); put('b', 30, 0); put('c', 900, 0);
  g.onMessage('a', { a: 'bomb', to: 'c', t: 4 });
  ok(sent.length === 0, 'kart trop loin : refusé');
  g.onMessage('a', { a: 'bomb', to: 'a', t: 4 });
  ok(sent.length === 0, 'à soi-même : refusé');
  g.onMessage('a', { a: 'bomb', to: 'zz', t: 4 });
  ok(sent.length === 0, 'joueur inconnu : refusé');
  g.onMessage('a', { a: 'bomb', to: 'b', t: 99 });
  ok(sent.length === 1 && sent[0].to === 'b' && sent[0].t === 6, 'kart proche : relayé, temps borné à 6 s');
  g.onMessage('a', { a: 'bomb', to: 'b', t: 4 });
  ok(sent.length === 1, 'deux fois en moins d\'une seconde : refusé');
  g.lastAct.clear();
  g.botCount = 0;
  g.destroy();
}

console.log(fails ? `\n${fails} échec(s)` : '\nTous les tests des objets passent');
process.exit(fails ? 1 : 0);

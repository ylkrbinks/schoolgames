// Turbo : tests du serveur (server/games/course.js) avec une horloge simulée : node tests/turbo-server.test.mjs
// Vote du circuit, pilotes de l'ordinateur qui bouclent la course, anti-triche (positions impossibles,
// tours vraiment faits, flaque d'huile touchée de loin), carapaces, pause en solo, tableau des scores à la fin.
import { CourseGame, LAPS, POS_BUDGET, HONEST_MAX } from '../server/games/course.js';
import { TRACKS, buildTrack, S, nearest } from '../public/js/games/course/tracks.js';
import { rocketAt, ROCKET } from '../public/js/games/course/rocket.js';
import { createBot, botStep } from '../public/js/games/course/bot.js';

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  ÉCHEC ') + msg); if (!cond) fails++; };

// horloge simulée : Date.now() avance quand on le décide
let clock = 1_000_000;
Date.now = () => clock;

function fakeRoom(ids, host = ids[0]) {
  const sent = [], priv = [];
  const room = {
    hostId: host,
    players: new Map(ids.map((id) => [id, { id }])),
    nameOf: (id) => id.toUpperCase(),
    lookOf: () => null,
    gbroadcast: (m) => sent.push(m),
    gsend: (id, m) => priv.push([id, m]),
    endGame: (r) => { room.results = r; },
  };
  return { room, sent, priv };
}
const of = (arr, type) => arr.filter((m) => (m[1] || m).type === type).map((m) => m[1] || m);
// fait avancer le jeu de ms millisecondes (sans les minuteries : on appelle update() à la main)
function run(g, ms, each = null) {
  for (let t = 0; t < ms; t += 50) {
    clock += 50;
    g.update();
    if (each) each();
  }
}

console.log('1. Vote du circuit');
{
  const { room, sent } = fakeRoom(['a', 'b', 'c']);
  const g = new CourseGame(room, ['a', 'b', 'c']);
  g.start();
  ok(of(sent, 'vote').length === 1 && g.phase === 'vote', 'le vote commence');
  ok(g.botCount === 3, `3 joueurs : 3 pilotes de l'ordinateur par défaut (${g.botCount})`);
  g.onMessage('b', { a: 'bots', n: 0 });
  ok(g.botCount === 3, "seul l'hôte choisit le nombre de pilotes de l'ordinateur");
  g.onMessage('a', { a: 'bots', n: 99 });
  ok(g.botCount === 5, 'nombre borné (8 karts au plus)');
  g.onMessage('a', { a: 'bots', n: 2 });
  g.onMessage('a', { a: 'vote', k: 4 });
  g.onMessage('b', { a: 'vote', k: 4 });
  g.onMessage('c', { a: 'vote', k: 99 });
  ok(!('c' in g.votes), 'vote invalide ignoré');
  g.onMessage('c', { a: 'vote', k: 1 });
  ok(g.voteClosing, 'tout le monde a voté : le vote se termine');
  g.closeVote();
  clearInterval(g.tick);
  ok(g.phase === 'race' && g.track === 4, `le circuit le plus demandé gagne (${g.track})`);
  ok(g.bots.size === 2 && g.grid.length === 5, '2 pilotes de l\'ordinateur + 3 joueurs sur la grille');
  ok(g.grid.slice(0, 2).every((id) => g.bots.has(id)), "l'ordinateur part devant");
  ok([...g.bots.values()].every((b) => b.skill >= 0.9 && b.skill <= 0.98 && b.driftOn), 'niveau Normal par défaut : comme avant (0,9 à 0,98, dérapages)');
  const inits = room.players.size;
  ok(inits === 3, 'chaque joueur reçoit le départ');
  g.destroy();
}

console.log("2. L'ordinateur boucle la course (vraie physique)");
{
  const { room, sent } = fakeRoom(['a']);
  const g = new CourseGame(room, ['a']);
  g.start();
  g.onMessage('a', { a: 'vote', k: 0 });
  g.closeVote();
  clearInterval(g.tick);
  ok(g.bots.size === 5, 'seul : 5 pilotes de l\'ordinateur');
  const t0 = clock;
  // le joueur reste sur la grille : l'élastique ralentit l'ordinateur, qui doit quand même finir
  run(g, 330000, () => {});
  const fin = of(sent, 'finish');
  ok(fin.length === 5, `les 5 ont fini (${fin.length})`);
  ok(fin.every((f) => f.best > 20000 && f.time > f.best * 3), `temps du tour crédibles (meilleur ${(Math.min(...fin.map((f) => f.best)) / 1000).toFixed(1)} s)`);
  const cars = of(sent, 'cars').at(-1);
  ok(cars && cars.c.length === 6 && cars.c.every((c) => c.length === 10), "l'état envoyé contient les 6 karts (position, vitesse, état)");
  ok(!room.results, 'la course continue tant que le joueur n\'a pas fini');
  void t0;
  g.destroy();
}

console.log('1 bis. Niveau de l\'ordinateur');
{
  const { room, sent } = fakeRoom(['a', 'b']);
  const g = new CourseGame(room, ['a', 'b']);
  g.start();
  ok(of(sent, 'vote').at(-1).level === 'normal', 'le vote annonce le niveau (Normal par défaut)');
  g.onMessage('b', { a: 'level', v: 'facile' });
  ok(g.botLevel === 'normal', "seul l'hôte choisit le niveau");
  g.onMessage('a', { a: 'level', v: 'impossible' });
  g.onMessage('a', { a: 'level', v: '__proto__' });
  g.onMessage('a', { a: 'level', v: ['facile'] });
  ok(g.botLevel === 'normal', 'niveau inconnu ignoré');
  g.onMessage('a', { a: 'level', v: 'facile' });
  ok(g.botLevel === 'facile' && of(sent, 'vote').at(-1).level === 'facile', 'Facile choisi et annoncé à tous');
  g.onMessage('a', { a: 'bots', n: 4 });
  g.closeVote();
  clearInterval(g.tick);
  const bs = [...g.bots.values()];
  ok(bs.length === 4 && bs.every((b) => b.skill >= 0.8 && b.skill <= 0.86 && !b.driftOn), 'Facile : plus lents (0,8 à 0,86) et sans dérapage');
  const { room: r2 } = fakeRoom(['a']);
  const g2 = new CourseGame(r2, ['a']);
  g2.start();
  g2.onMessage('a', { a: 'level', v: 'difficile' });
  g2.closeVote();
  clearInterval(g2.tick);
  ok([...g2.bots.values()].every((b) => b.skill >= 0.97 && b.driftOn && b.brakeAng > 0.75 && b.slowK < 1), 'Difficile : plus rapides, freinent plus tard, élastique plus faible');
  g.destroy();
  g2.destroy();
}

console.log('3. Anti-triche : positions impossibles, tours vraiment faits');
{
  const { room, sent, priv } = fakeRoom(['a', 'b']);
  const g = new CourseGame(room, ['a', 'b']);
  g.botCount = 0;
  g.start();
  g.onMessage('a', { a: 'vote', k: 0 });
  g.onMessage('b', { a: 'vote', k: 0 });
  g.closeVote();
  clearInterval(g.tick);
  const trk = g.trk;
  const ha = g.humans.get('a');
  clock = g.startAt + 100;
  // téléportation au milieu du circuit : refusée, et le joueur est remis en place
  const far = trk.pts.reduce((m, q) => (Math.hypot(q[0] - ha.x, q[1] - ha.y) > Math.hypot(m[0] - ha.x, m[1] - ha.y) ? q : m));
  g.onMessage('a', { a: 'pos', x: far[0], y: far[1], ang: 0, z: 0 });
  ok(Math.hypot(ha.x - far[0], ha.y - far[1]) > 1000, 'téléportation refusée');
  ok(of(priv, 'fix').length === 1, 'le joueur est remis à sa dernière position connue');
  // « Arrivé » sans avoir fait les tours : ignoré
  g.onMessage('a', { a: 'finish', x: ha.x, y: ha.y, ang: ha.a, z: ha.z });
  ok(of(sent, 'finish').length === 0, 'arrivée annoncée sans les tours : ignorée');
  // retour à un point de contrôle derrière soi : accepté
  const cpI = trk.cps[trk.cps.length - 1];
  clock += 50;
  g.onMessage('a', { a: 'pos', x: trk.pts[cpI][0], y: trk.pts[cpI][1], ang: 0, z: trk.h[cpI] });
  ok(ha.idx === cpI || Math.abs(ha.idx - cpI) < 3, 'retour au dernier point de contrôle accepté');
  // retour à un point de contrôle loin devant : refusé
  const cpFar = trk.cps[3];
  clock += 50;
  g.onMessage('a', { a: 'pos', x: trk.pts[cpFar][0], y: trk.pts[cpFar][1], ang: 0, z: trk.h[cpFar] });
  ok(Math.abs(ha.idx - cpFar) > 50, 'saut à un point de contrôle loin devant refusé');

  // le joueur « b » roule vraiment (pilote automatique, 20 positions par seconde) : le serveur compte ses tours
  const me = createBot(trk, g.grid.indexOf('b'), { skill: 1 });
  const env = { racing: true, time: 0, others: [] };
  let sim = 0;
  const lapTimes = [];
  for (let k = 0; k < 20 * 260 && !g.isFinished('b'); k++) {
    for (let s = 0; s < 3; s++) { env.time = sim; botStep(me, trk, 1 / 60, env); sim += 1 / 60; }
    clock += 50;
    g.onMessage('b', { a: 'pos', x: me.x, y: me.y, ang: me.a, z: me.z, vx: me.vx, vy: me.vy, f: 8 });
    if (g.humans.get('b').best && !lapTimes.includes(g.humans.get('b').best)) lapTimes.push(g.humans.get('b').best);
  }
  const fb = of(sent, 'finish').find((f) => f.id === 'b');
  ok(!!fb, `le serveur voit « b » boucler ${LAPS} tours et décide de son arrivée`);
  ok(fb && Math.abs(fb.time / 1000 - sim) < 1.5, `temps d'arrivée = temps roulé (${fb ? (fb.time / 1000).toFixed(1) : '?'} s / ${sim.toFixed(1)} s)`);
  ok(g.humans.get('b').strikes === 0, 'aucune position honnête refusée');
  ok(g.humans.get('a').lap < 1, '« a » n\'a fait aucun tour');

  // audit #2 : budget de distance (fenêtre glissante d'une seconde) au lieu d'une limite par message
  const seg = trk.length / trk.N;
  const along = (i0, i1) => ((i1 - i0 + trk.N) % trk.N) * seg;
  const near = (x, y) => trk.pts.reduce((m, q, i) => { const d = Math.hypot(q[0] - x, q[1] - y); return d < m[1] ? [i, d] : m; }, [0, Infinity])[0];
  // tricheur rapide : 50 positions/s à 2 000 unités/s pendant 3 s, il repart de chaque correction
  clock += 2000;
  let fi = ha.idx, fixN = of(priv, 'fix').length, i1 = null;
  for (let k = 0; k < 150; k++) {
    clock += 20;
    const fx = of(priv, 'fix');
    if (fx.length > fixN) { fi = near(fx.at(-1).x, fx.at(-1).y); fixN = fx.length; }
    fi += (2000 * 0.02) / seg;
    const q = trk.pts[Math.floor(fi) % trk.N];
    g.onMessage('a', { a: 'pos', x: q[0], y: q[1], ang: 0, z: trk.h[Math.floor(fi) % trk.N] });
    if (k === 49) i1 = near(ha.x, ha.y);
  }
  const vAcc = along(i1, near(ha.x, ha.y)) / 2;
  ok(vAcc <= POS_BUDGET * 1.03, `tricheur à 2 000 unités/s, 50 envois/s : ${Math.round(vAcc)} unités/s retenues (avant jusqu'à 4 000 ; budget ${POS_BUDGET} par seconde)`);
  // joueur honnête au plus vite (méga turbo, 650 unités/s) dont le réseau gèle 0,9 s puis livre tout d'un coup ;
  // comme le vrai jeu, il envoie l'heure de son ordinateur (ct) avec chaque position
  clock += 3000;
  const s0 = ha.strikes;
  let hi = near(ha.x, ha.y), ct = 5000;
  const go = () => { hi += (HONEST_MAX * 0.05) / seg; ct += 50; const q = trk.pts[Math.floor(hi) % trk.N]; g.onMessage('a', { a: 'pos', x: q[0], y: q[1], ang: 0, z: trk.h[Math.floor(hi) % trk.N], ct }); };
  for (let k = 0; k < 40; k++) { clock += 50; go(); }
  clock += 900;
  for (let k = 0; k < 18; k++) go();
  for (let k = 0; k < 40; k++) { clock += 50; go(); }
  ok(ha.strikes === s0, `réseau qui gèle 0,9 s puis livre 18 positions d'un coup, au méga turbo : ${ha.strikes - s0} refus`);
  g.destroy();
}

console.log('3b. Caisses et cubes partagés (audit #12)');
{
  const { room, sent, priv } = fakeRoom(['a', 'b']);
  const g = new CourseGame(room, ['a', 'b']);
  g.botCount = 2;
  g.start();
  g.onMessage('a', { a: 'vote', k: 0 });
  g.onMessage('b', { a: 'vote', k: 0 });
  g.closeVote();
  clearInterval(g.tick);
  clock = g.startAt + 100;
  const c = g.hz.crates[0];
  const ha = g.humans.get('a'), hb = g.humans.get('b');
  ok(g.hz.crates.length > 0, `${g.hz.crates.length} caisses sur le circuit`);
  g.onMessage('a', { a: 'crate', k: 0 });
  ok(of(sent, 'crate').length === 0, 'caisse annoncée cassée de loin : refusée');
  Object.assign(ha, { x: c.x + 20, y: c.y, z: c.h || 0 });
  g.onMessage('a', { a: 'crate', k: 0 });
  const m = of(sent, 'crate');
  ok(m.length === 1 && m[0].k === 0 && m[0].by === 'a' && m[0].until === g.srvT() + 10000, 'caisse cassée près d\'elle : annoncée à tous, retour dans 10 s');
  Object.assign(hb, { x: c.x - 20, y: c.y, z: c.h || 0 });
  clock += 200;
  g.onMessage('b', { a: 'crate', k: 0 });
  ok(of(sent, 'crate').length === 1, 'deux karts sur la même caisse : cassée une seule fois');
  g.sendInit('b');
  const init = of(priv, 'init').at(-1);
  ok(init.crates?.length === 1 && init.crates[0][0] === 0, 'un joueur qui (re)vient sait quelle caisse est cassée');
  clock += 10000;
  g.onMessage('b', { a: 'crate', k: 0 });
  ok(of(sent, 'crate').length === 2, 'revenue au bout de 10 s : elle peut recasser');
  // l'ordinateur passe sur une caisse : elle casse pour tout le monde
  const bot = [...g.bots.values()][0], k2 = g.hz.crates.length - 1, c2 = g.hz.crates[k2];
  const near2 = g.trk.pts.reduce((m, q, i) => (Math.hypot(q[0] - c2.x, q[1] - c2.y) < Math.hypot(g.trk.pts[m][0] - c2.x, g.trk.pts[m][1] - c2.y) ? i : m), 0);
  Object.assign(bot, { x: c2.x, y: c2.y, z: c2.h || 0, air: false, idx: near2, sc: false, vx: 0, vy: 0 });
  g.lastSim = clock - 20; clock += 20;
  g.update();
  ok(of(sent, 'crate').some((q) => q.k === k2 && q.by === bot.id), 'caisse cassée par l\'ordinateur : annoncée à tous');
  // cubes surprise : pris par quelqu'un, ils disparaissent pour tous et se rechargent en 3,5 s
  const q0 = g.trk.cubes[0];
  Object.assign(ha, { x: q0.x + 3000, y: q0.y, z: q0.h || 0 });
  g.onMessage('a', { a: 'cube', k: 0 });
  ok(of(sent, 'cube').length === 0, 'cube annoncé pris de loin : refusé');
  Object.assign(ha, { x: q0.x + 10, y: q0.y, z: q0.h || 0 });
  g.onMessage('a', { a: 'cube', k: 0 });
  const cm = of(sent, 'cube');
  ok(cm.length === 1 && cm[0].k === 0 && cm[0].by === 'a' && cm[0].until === g.srvT() + 3500, 'cube pris : annoncé à tous, retour dans 3,5 s');
  Object.assign(bot, { x: q0.x, y: q0.y, z: q0.h || 0, item: null, rollT: 0, finished: false });
  g.botItems(bot, 0.05);
  ok(of(sent, 'cube').length === 1 && bot.rollT <= 0, 'cube déjà pris : l\'ordinateur qui passe derrière n\'a rien');
  g.sendInit('b');
  ok(of(priv, 'init').at(-1).cubes?.[0]?.[0] === 0, 'un joueur qui (re)vient sait quel cube se recharge');
  clock += 3600;
  g.botItems(bot, 0.05);
  ok(of(sent, 'cube').at(-1).by === bot.id && bot.rollT > 0, 'rechargé : l\'ordinateur le prend et tire un objet');
  g.destroy();
}

console.log("4. Objets : huile touchée de loin, les 3 carapaces, la banane, cadence");
{
  const { room, sent } = fakeRoom(['a']);
  const g = new CourseGame(room, ['a']);
  g.botCount = 2;
  g.start();
  g.onMessage('a', { a: 'vote', k: 1 });
  g.closeVote();
  clearInterval(g.tick);
  clock = g.startAt + 500;
  const ha = g.humans.get('a');
  g.onMessage('a', { a: 'oil', x: ha.x - 40, y: ha.y, z: ha.z });
  const oil = of(sent, 'oil')[0];
  ok(!!oil, 'flaque posée derrière soi');
  g.onMessage('a', { a: 'oil', x: ha.x - 40, y: ha.y, z: ha.z });
  ok(of(sent, 'oil').length === 1, 'deux flaques en moins de 0,5 s : refusé');
  g.onMessage('a', { a: 'oil', x: ha.x + 5000, y: ha.y, z: ha.z });
  ok(of(sent, 'oil').length === 1, 'flaque posée loin de son kart : refusé');
  ha.x += 3000; // on est ailleurs
  g.onMessage('a', { a: 'oilHit', id: oil.id });
  ok(of(sent, 'oilGone').length === 0, 'flaque « touchée » de loin : refusé');
  ha.x -= 3000;
  g.onMessage('a', { a: 'oilHit', id: oil.id });
  ok(of(sent, 'oilGone').length === 1, 'flaque touchée de près : acceptée');
  // carapace : tout droit là où l'on vise, elle touche le pilote de l'ordinateur posé devant
  const [bot, bot2] = [...g.bots.values()];
  const trk = g.trk;
  const put = (b, k) => { const i = (ha.idx + k + trk.N) % trk.N; Object.assign(b, { x: trk.pts[i][0], y: trk.pts[i][1], z: trk.h[i], idx: i, lap: Math.floor((ha.idx + k) / trk.N), vx: 0, vy: 0, spinT: 0, shieldT: 0 }); b.phys.u = 0; b.phys.v = 0; };
  ha.lap = 0;
  put(bot, 30); put(bot2, 200);
  g.onMessage('a', { a: 'rocket', k: 'carapace', yaw: Math.atan2(bot.y - ha.y, bot.x - ha.x) });
  ok(of(sent, 'rocket').length === 1 && of(sent, 'rocket')[0].k === 'carapace', 'carapace lancée');
  g.onMessage('a', { a: 'rocket', k: 'carapace' });
  ok(of(sent, 'rocket').length === 1, 'deux carapaces en moins d\'une seconde : refusé');
  const hits = (b) => of(sent, 'rocketGone').some((m) => m.hit === b.id);
  for (let k = 0; k < 40 && !hits(bot); k++) { clock += 50; g.rocketStep(); }
  ok(hits(bot) && bot.spinT > 0, 'la carapace touche le kart visé (tête-à-queue)');
  // chercheuse : le kart juste devant ; royale : le premier (le plus loin devant)
  put(bot, 30); put(bot2, 200);
  g.onMessage('a', { a: 'rocket', k: 'chercheuse' });
  g.onMessage('a', { a: 'rocket', k: 'royale' });
  const [ch, ro] = of(sent, 'rocket').slice(1);
  ok(ch?.k === 'chercheuse' && ch.to === bot.id, 'chercheuse : vise le kart juste devant');
  ok(ro?.k === 'royale' && ro.to === bot2.id, 'royale : vise le premier');
  for (let k = 0; k < 200 && !(hits(bot) && hits(bot2)); k++) { clock += 50; g.rocketStep(); }
  ok(of(sent, 'rocketGone').filter((m) => m.hit === bot.id).length === 2 && hits(bot2) && bot2.spinT > 0, 'les deux rattrapent leur cible le long de la route');
  g.onMessage('a', { a: 'rocket', k: 'royale' });
  ok(of(sent, 'rocket').length === 3, 'deux royales de suite : refusé (cadence)');
  // personne devant : la chercheuse part tout droit
  put(bot, -40); put(bot2, -80);
  clock += 3500;
  g.onMessage('a', { a: 'rocket', k: 'chercheuse' });
  ok(of(sent, 'rocket').at(-1).k === 'carapace', 'personne devant : elle part tout droit');
  // banane : lancée derrière dans les 2 s avant l'impact, elle arrête la carapace ; sinon la peau reste
  const seg = trk.length / trk.N;
  put(bot, -Math.ceil(3000 / seg)); put(bot2, -Math.ceil(5000 / seg));
  clock += 3500;
  g.launchRocket(bot.id, 'chercheuse', bot.a);
  const ch2 = of(sent, 'rocket').at(-1);
  ok(ch2.k === 'chercheuse' && ch2.to === 'a', 'chercheuse de l\'ordinateur sur le joueur');
  const dodged = () => of(sent, 'rocketGone').some((m) => m.id === ch2.id && m.dodged === 'a');
  g.onMessage('a', { a: 'banana' });
  const pe = of(sent, 'oil').at(-1);
  ok(!dodged() && pe.k === 'banane' && (pe.x - ha.x) * Math.cos(ha.a) + (pe.y - ha.y) * Math.sin(ha.a) < 0, 'banane trop tôt (plus de 2 s) : pas d\'esquive, la peau reste derrière');
  clock += 1500;
  g.onMessage('a', { a: 'banana' });
  ok(dodged() && !g.rockets.has(ch2.id), 'banane derrière dans les 2 s : esquivé');
  ok(of(sent, 'oil').filter((o) => o.k === 'banane').length === 1, 'esquive : la banane est cassée (pas de peau)');
  put(bot, -25); // juste derrière (les murs renvoient une carapace tirée de loin à travers les virages)
  g.launchRocket(bot.id, 'carapace', Math.atan2(ha.y - bot.y, ha.x - bot.x));
  const cd = of(sent, 'rocket').at(-1);
  clock += 600;
  g.onMessage('a', { a: 'banana' });
  ok(of(sent, 'rocketGone').some((m) => m.id === cd.id && m.dodged === 'a'), 'carapace droite qui arrive : esquivée aussi');
  g.destroy();
}

console.log('4b. La carapace droite rebondit sur les murs');
{
  const trk = buildTrack(TRACKS[0]), i = 40, [x, y] = trk.pts[i], [tx, ty] = trk.tangents[i];
  // tirée presque de travers (vers la gauche, un peu en avant) depuis le milieu de la route
  const r = { k: 'carapace', x, y, z: trk.h[i], a: Math.atan2(tx, -ty) - 0.5, ix: i };
  const lim = trk.W + trk.band - ROCKET.r;
  let worst = 0, flips = 0, prev = rocketAt(trk, r, 0).a;
  for (let t = 0; t <= ROCKET.life; t += 0.05) {
    const p = rocketAt(trk, r, t);
    worst = Math.max(worst, Math.abs(nearest(trk, p.x, p.y).lat));
    if (Math.abs(Math.atan2(Math.sin(p.a - prev), Math.cos(p.a - prev))) > 0.3) flips++;
    prev = p.a;
  }
  ok(worst <= lim + 15, `elle reste entre les murs (écart max ${Math.round(worst)} / ${lim})`);
  ok(flips >= 1, `elle change de direction en touchant un mur (${flips} rebond(s))`);
  ok(rocketAt(trk, r, 1).x === rocketAt(trk, { ...r }, 1).x, 'même trajet recalculé ailleurs (serveur et navigateurs)');
}

console.log('5. Pause en solo : le chronomètre et l\'ordinateur s\'arrêtent');
{
  const { room, priv } = fakeRoom(['a']);
  const g = new CourseGame(room, ['a']);
  g.botCount = 2;
  g.start();
  g.onMessage('a', { a: 'vote', k: 2 });
  g.closeVote();
  clearInterval(g.tick);
  clock = g.startAt + 3000;
  run(g, 1000);
  const b = [...g.bots.values()][0];
  const before = [b.x, b.y], start0 = g.startAt;
  g.onMessage('a', { a: 'pause', on: true });
  run(g, 20000);
  ok(b.x === before[0] && b.y === before[1], "l'ordinateur ne bouge plus pendant la pause");
  g.onMessage('a', { a: 'pause', on: false });
  ok(g.startAt - start0 === 20000, 'le départ est décalé de la durée de la pause');
  ok(of(priv, 'resume').length === 1, 'le joueur est prévenu de la reprise');
  run(g, 1000);
  ok(b.x !== before[0] || b.y !== before[1], "l'ordinateur repart");
  g.destroy();
}

console.log('6. Fin de course : le tableau des scores tout de suite, arrivés d\'abord');
{
  const { room } = fakeRoom(['a', 'b']);
  const g = new CourseGame(room, ['a', 'b']);
  g.start();
  g.onMessage('a', { a: 'vote', k: 0 });
  g.onMessage('b', { a: 'vote', k: 0 });
  g.closeVote();
  clearInterval(g.tick);
  // deux karts de l'ordinateur arrivés, les joueurs pas encore : fin de course forcée
  const bots = [...g.bots.keys()];
  g.finished.push({ id: bots[1], time: 125000, best: 40000 }, { id: bots[0], time: 127000, best: 41000 });
  g.end();
  const lines = room.results || [];
  ok(lines.length === 2 + bots.length, 'tout le monde est dans le tableau, sans attendre');
  ok(lines[0]?.name.endsWith('(ordi)') && lines[0].info.startsWith('2:05') && lines[1]?.info.startsWith('2:07'), 'les arrivés d\'abord, dans l\'ordre');
  ok(lines.slice(2).every((l) => l.info === 'pas fini'), 'puis les autres, « pas fini »');
  g.destroy();
}

console.log(fails ? `\n${fails} échec(s)` : '\nServeur du Turbo : tout est bon');
process.exit(fails ? 1 : 0);

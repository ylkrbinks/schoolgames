// Salle : « Retour au salon » (message stop) en partie rapide : node tests/rooms-stop.test.mjs
// L'invité ne peut pas arrêter la partie des autres, mais s'il est le dernier joueur connecté
// (l'hôte vient de fermer son onglet), il peut revenir au salon.
import { EventEmitter } from 'node:events';
import { handleConnection } from '../server/rooms.js';

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  ÉCHEC ') + msg); if (!cond) fails++; };
const sock = () => { const w = new EventEmitter(); w.readyState = 1; w.got = []; w.send = (s) => w.got.push(JSON.parse(s)); w.say = (m) => w.emit('message', JSON.stringify(m)); handleConnection(w); return w; };
const playing = (w) => [...w.got].reverse().find((m) => m.t === 'room')?.playing;
const gid = 'bombe';

console.log('Partie rapide : retour au salon');
const A = sock(); const B = sock(); const C = sock();
A.say({ t: 'quick', gameId: gid, name: 'Alice', token: 'aaaaaaaa1' });
B.say({ t: 'quick', gameId: gid, name: 'Bob', token: 'bbbbbbbb1' });
A.say({ t: 'start' });
ok(playing(B) === true, 'la partie a démarré');
B.say({ t: 'stop' });
ok(playing(B) === true, "l'invité seul ne peut pas arrêter la partie des autres");
A.emit('close'); // l'hôte ferme son onglet (il reste hôte pendant le délai de retour)
B.say({ t: 'stop' });
ok(playing(B) === false, "l'hôte parti, le dernier joueur connecté revient au salon");

console.log('Partie privée : inchangé');
C.say({ t: 'create', name: 'Chloé', token: 'cccccccc1' });
C.say({ t: 'select', gameId: gid });
C.say({ t: 'start' });
ok(playing(C) === true, 'partie privée lancée');
C.say({ t: 'stop' });
ok(playing(C) === false, 'retour au salon');

console.log('Salon : « Prêt » et changement de jeu');
const D = sock();
D.say({ t: 'join', code: [...C.got].find((m) => m.t === 'joined').code, name: 'Dan', token: 'dddddddd1' });
const ready = (w, name) => [...w.got].reverse().find((m) => m.t === 'room')?.players.find((p) => p.name === name)?.ready;
D.say({ t: 'ready', on: true });
ok(ready(C, 'Dan') === true, "l'invité se déclare prêt");
C.say({ t: 'select', gameId: 'cartes' });
ok(ready(C, 'Dan') === false, "l'hôte change de jeu : chacun revalide");

console.log('Chromo : ordinateurs dans les salons privés seulement');
const room = (w) => [...w.got].reverse().find((m) => m.t === 'room');
const Q = sock();
Q.say({ t: 'quick', gameId: 'cartes', name: 'Quentin', token: 'qqqqqqqq1' });
ok(!room(Q).optionDefs.some((d) => d.key === 'bots'), "partie rapide : pas d'option « Ordinateurs »");
Q.say({ t: 'opt', key: 'bots', value: '2' });
ok((room(Q).options.bots ?? '0') === '0' && room(Q).limits.min === 2, 'partie rapide : ordinateurs refusés par le serveur (2 joueurs au moins)');
ok(room(C).optionDefs.some((d) => d.key === 'bots'), 'salon privé : option « Ordinateurs » proposée');
C.say({ t: 'opt', key: 'bots', value: '2' });
ok(room(C).options.bots === '2', "salon privé : l'hôte ajoute des ordinateurs");

for (const w of [A, B, C, D, Q]) w.emit('close');
console.log(fails ? `\n${fails} échec(s)` : '\nSalle : tout est bon');
process.exit(fails ? 1 : 0);

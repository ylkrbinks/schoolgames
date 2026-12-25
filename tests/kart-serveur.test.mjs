// Serveur de la nouvelle course (Ponpoko Kart) : choix, départ, triche, objets, départ d'un joueur, arrivée.
import assert from 'node:assert/strict';
import { mock } from 'node:test';
import { KartGame, CIRCUITS, TOURS, V_MAX, etatValide } from '../server/games/kart.js';

mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
function salle(ids) {
  const la = new Set(ids);
  const r = {
    hostId: ids[0], envois: [], fin: null, la,
    nameOf: (id) => id.toUpperCase(), isConnected: (id) => la.has(id),
    gsend: (id, d) => r.envois.push({ id, ...d }), gbroadcast: (d) => r.envois.push(d),
    endGame: (l) => { r.fin = l; r.jeu.destroy(); },
  };
  r.dernier = (type) => r.envois.filter((e) => e.type === type).at(-1);
  return r;
}
function partie(ids, options) {
  const r = salle(ids);
  const g = (r.jeu = new KartGame(r, ids, options));
  g.start();
  return [r, g];
}
const choix = { type: 'choix', perso: 'neko', circuit: 'matsuri', cc: '150cc' };
const etat = (id, avance) => [id, 0, 0, 0, 0, 0, 0, 0, 1, 0, avance, 1, 0];
function enCourse(ids, options) {
  const [r, g] = partie(ids, options);
  for (const id of ids) g.onMessage(id, choix);
  for (const id of ids) g.onMessage(id, { type: 'pret' });
  mock.timers.tick(5000);
  assert.equal(g.phase, 'course');
  mock.timers.tick(3000);
  return [r, g];
}

{ // choix : on attend tout le monde, puis 8 karts, le circuit voté
  const [r, g] = partie(['a', 'b']);
  g.onMessage('a', choix);
  g.onMessage('b', { ...choix, circuit: '__proto__' });
  assert.equal(g.phase, 'choix', 'un circuit inconnu est refusé');
  g.onMessage('b', choix);
  assert.equal(g.phase, 'charge');
  const c = r.dernier('course');
  assert.equal(c.karts.length, 8);
  assert.equal(c.circuit, 'matsuri');
  assert.equal(c.pilote, 'a');
  g.onMessage('a', { type: 'pret' });
  mock.timers.tick(6000);
  assert.equal(g.phase, 'charge', 'on attend le joueur qui charge encore');
  mock.timers.tick(40000);
  assert.equal(g.phase, 'course', 'mais pas indéfiniment');
  g.destroy();
}
{ // sans ordinateur ; personne ne choisit : la course part quand même
  const [r, g] = partie(['a', 'b'], { bots: 'non' });
  mock.timers.tick(45000);
  assert.equal(r.dernier('course').karts.length, 2);
  g.destroy();
}
{ // triche : vitesse, kart d'un autre, fausse arrivée, valeurs absurdes
  const [r, g] = enCourse(['a', 'b']);
  mock.timers.tick(1000);
  g.onMessage('a', { type: 'etats', e: [etat('a', 500)] });
  assert.ok(!g.karts.get('a').etat && g.karts.get('a').avance <= 90, 'bond de 500 m refusé');
  g.karts.get('a').avance = 0; g.karts.get('a').reserve = 90;
  g.onMessage('a', { type: 'etats', e: [etat('a', 40), etat('b', 40), etat('ordi0', 40)] });
  assert.equal(g.karts.get('a').avance, 40);
  assert.equal(g.karts.get('b').avance, 0, 'on ne conduit pas le kart d’un autre');
  assert.equal(g.karts.get('ordi0').avance, 40, 'le pilote conduit les ordinateurs');
  g.onMessage('b', { type: 'etats', e: [etat('ordi0', 60)] });
  assert.equal(g.karts.get('ordi0').avance, 40, 'les autres joueurs, non');
  // cadence d'envoi élevée : la vitesse moyenne reste plafonnée
  let p = 40;
  for (let i = 0; i < 1000; i++) { mock.timers.tick(10); g.onMessage('a', { type: 'etats', e: [etat('a', p + 5)] }); p = g.karts.get('a').avance; }
  assert.ok(p <= 40 + V_MAX * 10 + 95, `10 s à fond : ${p} m`);
  g.onMessage('a', { type: 'arrivee', id: 'a', t: 12 });
  assert.equal(g.karts.get('a').temps, null, 'arrivée refusée sans avoir roulé');
  for (const faux of [null, [], etat('a', NaN), etat('a', 1e9), etat(3, 0)]) assert.equal(etatValide(faux), false);
  for (const m of [null, {}, { type: 'etats' }, { type: 'objet' }, { type: 'objet', o: { k: 'tir', by: 'a', id: 'x', p: [1], v: null } }, { type: 'arrivee' }]) g.onMessage('a', m);
  g.destroy();
}
{ // objets : relayés aux autres seulement, cadence limitée
  const [r, g] = enCourse(['a', 'b']);
  const tir = { type: 'objet', o: { k: 'tir', by: 'a', id: 'a1', t: 'shuriken', p: [1, 2, 3], v: [4, 5, 6], c: 'b', pirate: '<b>' } };
  for (let i = 0; i < 20; i++) g.onMessage('a', tir);
  const recus = r.envois.filter((e) => e.type === 'objet');
  assert.equal(recus.length, 5);
  assert.ok(recus.every((e) => e.id === 'b' && !('pirate' in e.o)));
  g.onMessage('b', tir);
  assert.equal(r.envois.filter((e) => e.type === 'objet').length, 5, 'pas d’objet au nom d’un autre');
  g.destroy();
}
{ // l'onglet du pilote passe derrière, puis un joueur s'en va
  const [r, g] = enCourse(['a', 'b']);
  g.onMessage('a', { type: 'cache', on: true });
  assert.equal(r.dernier('pilote').id, 'b');
  r.la.delete('b');
  g.onLeave('b');
  assert.equal(r.dernier('ordi').id, 'b');
  assert.equal(r.dernier('pilote').id, 'a');
  g.destroy();
}
{ // arrivée : la distance est vérifiée, puis le classement ; le joueur qui revient retrouve la course
  const [r, g] = enCourse(['a']);
  const total = CIRCUITS.matsuri * TOURS;
  for (let d = 0; d <= total; d += 40) { mock.timers.tick(1000); g.onMessage('a', { type: 'etats', e: [etat('a', d)] }); }
  g.onRejoin('a');
  assert.ok(r.dernier('course').reprise.t > 60);
  const t = g.ecoule();
  g.onMessage('a', { type: 'arrivee', id: 'a', t: t - 0.5 });
  assert.equal(r.dernier('arrivee').t, t - 0.5);
  const ordi = [...g.karts.values()].find((k) => k.bot);
  ordi.avance = CIRCUITS[g.circuit] * 3 * 0.9; // presque arrivé : temps estimé, derrière le joueur
  mock.timers.tick(4500);
  assert.equal(r.fin[0].name, 'A');
  assert.match(r.fin[1].info, /^\d+:\d\d,\d\d$/);
  assert.equal(r.fin.length, 8);
  assert.equal(r.fin[7].info, 'Pas arrivé');
}
console.log('Serveur de la nouvelle course : tout est bon');

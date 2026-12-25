// Turbo, contre-la-montre (lot 3.6) : fantôme enregistré, rejoué, remplacé seulement par un meilleur tour ;
// côté serveur : pas d'ordinateurs, aucun objet accepté, et les tours se comptent toujours.
import assert from 'node:assert/strict';
import { createRecorder, ghostAt, loadGhost, keepIfBetter } from '../public/js/games/course/ghost.js';
import { CourseGame } from '../server/games/course.js';
import { ANCIEN_TURBO } from '../server/games/index.js';

const mem = () => { const d = {}; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; }, d }; };

// enregistrement : 10 positions par seconde au plus
const r = createRecorder();
for (let t = 0; t <= 2000; t += 16) r.add(t, t, 2 * t, 0, t / 1000);
assert.ok(r.samples().length >= 17 && r.samples().length <= 21, `≈ 10 par seconde (${r.samples().length})`);
// relecture interpolée, hors du tour : rien
const g = { time: 2000, s: r.samples() };
const p = ghostAt(g, 1050);
assert.ok(Math.abs(p.x - 1050) < 1 && Math.abs(p.y - 2100) < 2, 'position interpolée');
assert.equal(ghostAt(g, 5000), null);
// angle : par le plus court chemin (de +3,1 à −3,1 rad, on passe par π)
const turn = { time: 100, s: [[0, 0, 0, 0, 3.1], [100, 0, 0, 0, -3.1]] };
assert.ok(Math.abs(Math.abs(ghostAt(turn, 50).a) - Math.PI) < 0.01);

// sauvegarde : seulement un meilleur tour ; un tour plus lent garde l'ancien fantôme
const s = mem();
let ghost = keepIfBetter(2, 45000, r.samples(), null, s);
assert.equal(loadGhost(2, s).time, 45000);
ghost = keepIfBetter(2, 47000, [[0, 9, 9, 0, 0], [100, 9, 9, 0, 0]], ghost, s);
assert.equal(ghost.time, 45000);
assert.equal(loadGhost(2, s).s[1][1], r.samples()[1][1], 'le fantôme lent n\'a pas remplacé le rapide');
ghost = keepIfBetter(2, 44000, [[0, 1, 1, 0, 0], [100, 2, 2, 0, 0]], ghost, s);
assert.equal(loadGhost(2, s).time, 44000);
s.setItem('turbo-fantome-3', '{abîmé');
assert.equal(loadGhost(3, s), null);

// serveur : contre-la-montre = 1 joueur max, pas d'ordinateurs, objets refusés
assert.deepEqual(ANCIEN_TURBO.limits({ chrono: '1' }), { min: 1, max: 1 });
assert.deepEqual(ANCIEN_TURBO.limits({ chrono: '0' }), { min: 1, max: 8 });
const sent = [];
const room = { hostId: 'a', players: new Map([['a', {}]]), nameOf: (id) => id, lookOf: () => null, gbroadcast: (m) => sent.push(m), gsend: (id, m) => sent.push(m), endGame() {} };
const c = new CourseGame(room, ['a'], { chrono: '1' });
assert.ok(c.chrono && c.botCount === 0);
c.onMessage('a', { a: 'bots', n: 3 });
assert.equal(c.botCount, 0, 'on ne peut pas ajouter d\'ordinateurs');
c.startRace(0);
clearInterval(c.tick);
assert.equal(c.bots.size, 0);
assert.equal(sent.find((m) => m.type === 'init').chrono, true);
const realNow = Date.now;
Date.now = () => c.startAt + 1000;
const before = sent.length;
const h = c.humans.get('a');
c.onMessage('a', { a: 'oil', x: h.x, y: h.y });
c.onMessage('a', { a: 'zap' });
assert.equal(c.oils.size, 0, 'pas de flaque');
assert.ok(!sent.slice(before).some((m) => m.type === 'zap' || m.type === 'oil'), 'aucun objet diffusé');
Date.now = realNow;
// sans l'option : comme avant (ordinateurs par défaut)
assert.ok(new CourseGame(room, ['a'], {}).botCount > 0);
console.log('ok Turbo contre-la-montre : fantôme et serveur');

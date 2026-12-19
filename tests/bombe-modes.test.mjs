// Bombe à mots (lot 3.7) : niveaux (syllabes, temps) et mode Ambiance (personne n'est éliminé, 5 min).
import assert from 'node:assert/strict';
import { BombeGame, LEVELS, AMBIANCE_MS } from '../server/games/bombe.js';
import { EXAMPLES, SYLLABLES } from '../server/words.js';

// niveaux : Facile = syllabes avec le plus de mots courants, temps plus long ; Difficile = plus court
const ease = (l) => Math.min(...l.syllables.map((s) => EXAMPLES.get(s).length));
assert.ok(LEVELS.facile.syllables.length >= 10 && LEVELS.difficile.syllables.length >= 10);
assert.ok(ease(LEVELS.facile) >= ease(LEVELS.normal), 'Facile : pas de syllabe plus dure que la plus dure du Normal');
assert.ok(ease(LEVELS.facile) >= 12, `Facile : chaque syllabe a au moins 12 mots courants (${ease(LEVELS.facile)})`);
assert.ok(LEVELS.facile.turnMs > LEVELS.normal.turnMs && LEVELS.difficile.turnMs < LEVELS.normal.turnMs);
assert.equal(LEVELS.normal.syllables, SYLLABLES, 'Normal : comme avant');

// salon factice (horloge simulée)
const sent = [];
let ended = null;
const room = { gbroadcast: (m) => sent.push(m), nameOf: (id) => id, isConnected: () => true, endGame: (r) => { ended = r; } };
const realNow = Date.now;
let now = 0;
Date.now = () => now;
const timers = [];
global.setTimeout = (fn, ms) => { const t = { fn, at: now + ms }; timers.push(t); return t; };
global.clearTimeout = (t) => { const i = timers.indexOf(t); if (i >= 0) timers.splice(i, 1); };
const run = (ms) => { const end = now + ms; for (;;) { timers.sort((a, b) => a.at - b.at); const t = timers[0]; if (!t || t.at > end) break; timers.shift(); now = t.at; t.fn(); } now = end; };

// Facile : syllabes tirées dans la liste Facile, 18 s par tour
const gf = new BombeGame(room, ['a', 'b'], { level: 'facile' });
gf.start(); run(3000);
assert.ok(LEVELS.facile.syllables.includes(gf.syllable));
assert.equal(sent.at(-1).turnMs, 18000);

// Ambiance à 3 : personne ne parle, les explosions s'enchaînent ; personne n'est éliminé avant 5 min
const g = new BombeGame(room, ['a', 'b', 'c'], { mode: 'ambiance' });
g.start();
run(3000 + AMBIANCE_MS - 1000);
assert.notEqual(g.phase, 'over', 'toujours en jeu juste avant les 5 min');
assert.ok([...g.booms.values()].every((n) => n >= 3), 'tout le monde a explosé plusieurs fois');
assert.ok(['a', 'b', 'c'].every((id) => g.alive(id)), 'personne n\'est éliminé');
assert.equal(g.out.length, 0);
run(1000);
assert.equal(g.phase, 'over', 'fin à 5 min');
run(4000);
assert.equal(ended.length, 3);
const boomsOf = (r) => Number(r.info.match(/^(\d+) explosion/)[1]);
assert.ok(boomsOf(ended[0]) <= boomsOf(ended[1]) && boomsOf(ended[1]) <= boomsOf(ended[2]), 'classement : du moins au plus explosé');

// Classique : inchangé (3 cœurs, élimination)
ended = null;
const gc = new BombeGame(room, ['a', 'b'], {});
gc.start(); run(10 * 60 * 1000);
assert.equal(gc.phase, 'over');
assert.equal(gc.out.length, 1, 'un joueur éliminé, l\'autre gagne');
Date.now = realNow;
console.log('ok Bombe : niveaux et mode Ambiance');

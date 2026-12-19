// Turbo : touches au choix (lot 3.5) — remappage, refus des conflits, sauvegarde.
import assert from 'node:assert/strict';
import { DEFAULTS, loadBinds, saveBinds, keymap, assign } from '../public/js/games/course/keys.js';

const mem = () => { const d = {}; return { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; } }; };

// par défaut : mêmes touches qu'avant (ZQSD/WASD selon le clavier, flèches, Espace, Maj, E, Entrée, R)
const m0 = keymap(DEFAULTS);
for (const [c, a] of Object.entries({ KeyW: 'up', ArrowUp: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', Space: 'drift', ShiftLeft: 'boost', ShiftRight: 'boost', KeyE: 'item', Enter: 'item', KeyR: 'reset', KeyC: 'cam', KeyP: 'pause', KeyH: 'help' })) {
  assert.equal(m0[c], a, `${c} → ${a}`);
}

// objet sur F : marche, E ne fait plus rien, les flèches restent
const r = assign(DEFAULTS, 'item', 'KeyF');
assert.ok(r.ok);
const m1 = keymap(r.binds);
assert.equal(m1.KeyF, 'item');
assert.equal(m1.KeyE, undefined);
assert.equal(m1.ArrowLeft, 'left');

// conflits refusés : touche d'une autre action, flèche, Échap
assert.equal(assign(DEFAULTS, 'item', 'KeyR').ok, false);
assert.match(assign(DEFAULTS, 'item', 'KeyR').why, /Point de contrôle/);
assert.equal(assign(DEFAULTS, 'up', 'ArrowDown').ok, false);
assert.equal(assign(DEFAULTS, 'pause', 'Escape').ok, false);
assert.ok(assign(DEFAULTS, 'item', 'KeyE').ok, 'reprendre sa propre touche : permis');

// Entrée prise par une autre action : elle ne sert plus pour l'objet
const r2 = assign(DEFAULTS, 'boost', 'Enter');
assert.equal(keymap(r2.binds).Enter, 'boost');

// sauvegarde : relue après « rechargement » ; réglage abîmé ou en double → défauts
const s = mem();
saveBinds(r.binds, s);
assert.deepEqual(loadBinds(s), r.binds);
s.setItem('turbo-touches', '{pas du json');
assert.deepEqual(loadBinds(s), DEFAULTS);
s.setItem('turbo-touches', JSON.stringify({ ...DEFAULTS, item: 'KeyW' }));
assert.equal(new Set(Object.values(loadBinds(s))).size, Object.keys(DEFAULTS).length, 'jamais deux actions sur une touche');
console.log('ok touches du Turbo : remappage, conflits, sauvegarde');

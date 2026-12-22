// Arène : direction des sons, bruits de pas, effet d'impact selon le matériau.
import assert from 'assert';
import { stereoPan, stepVolume, footstep, STEP_RANGE } from '../public/js/games/fps/hearing.js';
import { surfaceKind } from '../public/js/games/fps/looks.js';
import { MAPS, rayMap } from '../public/js/games/fps/shared.js';

const right = { x: 1, y: 0, z: 0 }; // on regarde vers -z
const at = (x, z) => stereoPan(right, { x, y: 0, z });
assert.ok(at(10, 0) > 0.8 && at(-10, 0) < -0.8, 'à droite, à gauche');
assert.ok(Math.abs(at(0, -10)) < 1e-9, 'devant : centré');
assert.ok(Math.abs(at(0.1, 0)) < 0.1, 'sur nous : centré');
assert.ok(at(1e6, 0) <= 1 && at(-1e6, 0) >= -1);

assert.equal(stepVolume(0), 1);
assert.equal(stepVolume(STEP_RANGE), 0);
assert.equal(stepVolume(90), 0);

// Une seconde à 60 images/s : combien de pas entend-on ?
const run = (speed, crouch, ground = true) => { const s = {}; const out = []; for (let i = 0; i < 60; i++) { const k = footstep(s, speed / 60, speed, crouch, () => ground); if (k) out.push(k); } return out; };
assert.equal(run(7.5, false).length, 3, 'course : 3 pas par seconde');
assert.deepEqual(run(3.4, true), [], 'accroupi : silencieux');
assert.ok(run(10, true).every((k) => k === 'slide') && run(10, true).length > 0, 'glissade : frottement');
assert.deepEqual(run(7.5, false, false), [], 'en l’air : rien');
assert.deepEqual(run(0, false), [], 'immobile : rien');
{ const s = {}; run(7.5, false); footstep(s, 5, 7.5, false, () => false); assert.equal(footstep(s, 0.01, 7.5, false, () => true), null, 'réapparition loin : pas de faux pas'); }
{ const s = {}; for (let i = 0; i < 60; i++) footstep(s, 0.12, 7.5, false, () => false); assert.equal(footstep(s, 0.12, 7.5, false, () => true), 'step', 'atterrissage : un seul pas'); assert.equal(footstep(s, 0.12, 7.5, false, () => true), null); }

assert.deepEqual(['rail', 'car3', 'wagon'].map(surfaceKind), ['metal', 'metal', 'metal']);
assert.deepEqual(['crate', 'log', 'plank'].map(surfaceKind), ['wood', 'wood', 'wood']);
assert.deepEqual(['sand', 'stuccoA', 'snow', 'teamA', undefined].map(surfaceKind), Array(5).fill('dust'));
for (const m of MAPS) assert.ok(rayMap(m, [0, 60, 0], [0, -1, 0]).m, `${m.id} : le rayon donne le matériau touché`);
console.log('arene-son.test : tout est bon');

// sin/cos déterministes de move.js : précis (< 2e-14 d'écart avec Math.sin/cos) sur tous les angles possibles.
import assert from 'node:assert/strict';
import { sinCos, len2 } from '../public/js/games/fps/move.js';

let worst = 0;
for (let i = -2e5; i <= 2e5; i += 7) {
  const a = i / 1e4 * 3.7; // ±74 rad : la souris peut faire beaucoup de tours
  const [s, c] = sinCos(a);
  worst = Math.max(worst, Math.abs(s - Math.sin(a)), Math.abs(c - Math.cos(a)));
}
assert.ok(worst < 2e-14, `écart max ${worst}`);
assert.deepEqual(sinCos(0), [0, 1]);
assert.equal(len2(3, 4), 5);
console.log(`move-math : sin/cos déterministes, écart max avec Math.sin/cos ${worst.toExponential(1)}`);

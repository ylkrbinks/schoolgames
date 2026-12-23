#!/usr/bin/env node
// Turbo : mesures de tracé de chaque circuit, sans navigateur (l'audit à la main les complète avec les captures).
//   node tools/audit-circuits.mjs        tous les circuits
// Virage : route qui tourne avec un rayon sous 90 m ; serré < 30 m, moyen 30–55 m, large 55–90 m.
import { TRACKS, buildTrack, S } from '../public/js/games/course/tracks.js';

const STEP_M = 25 * S, W = 4; // fenêtre de mesure du rayon : ± 4 pas (≈ 13 m)
for (const def of TRACKS) {
  const t = buildTrack(def), N = t.N, at = (a, i) => a[(i + N) % N];
  const turn = t.pts.map((_, i) => { const [a, b] = at(t.tangents, i - W), [c, d] = at(t.tangents, i + W); return Math.asin(Math.max(-1, Math.min(1, a * d - b * c))); });
  const radius = turn.map((a) => (2 * W * STEP_M) / Math.max(1e-6, Math.abs(a)));
  const start = radius.findIndex((r, i) => r < 90 && at(radius, i - 1) >= 90); // début d'un virage : la ligne droite du départ n'est pas coupée en deux
  const corners = []; let run = null, line = 0, longest = 0;
  for (let k = 0; k < N; k++) {
    const i = (start + k) % N, dir = Math.sign(turn[i]);
    if (radius[i] < 90) {
      if (!run || run.dir !== dir) { run = { dir, r: 1e9, len: 0, u: t.us[i] }; corners.push(run); }
      run.r = Math.min(run.r, radius[i]); run.len += STEP_M; line = 0;
    } else { run = null; line += STEP_M; longest = Math.max(longest, line); }
  }
  const real = corners.filter((c) => c.len > 12), n = (a, b) => real.filter((c) => c.r >= a && c.r < b).length;
  const straight = radius.filter((r) => r >= 90).length / N;
  let up = 0; for (let i = 0; i < N; i++) up += Math.max(0, at(t.h, i + 1) - t.h[i]);
  const cubes = (t.cubes || []).map((q) => { let b = 0, d = 1e9; t.pts.forEach(([x, y], i) => { const e = Math.hypot(x - q.x, y - q.y); if (e < d) { d = e; b = i; } }); return b; }).sort((a, b) => a - b);
  const rows = [...new Set(cubes.map((i) => Math.round(i / 6)))].map((k) => k * 6), gaps = rows.map((r, k) => ((k + 1 < rows.length ? rows[k + 1] : rows[0] + N) - r) * STEP_M);
  console.log(`${def.name} : ${(t.length * S).toFixed(0)} m, largeur ${(2 * t.W * S).toFixed(0)} m + bas-côtés ${(t.band * S).toFixed(0)} m`
    + ` | virages ${real.length} (serrés ${n(0, 30)}, moyens ${n(30, 55)}, larges ${n(55, 90)} ; gauche ${real.filter((c) => c.dir < 0).length} / droite ${real.filter((c) => c.dir > 0).length}), rayon mini ${Math.min(...radius).toFixed(0)} m en ${t.us[radius.indexOf(Math.min(...radius))].toFixed(1)}`
    + ` | lignes droites ${(straight * 100).toFixed(0)} %, la plus longue ${longest.toFixed(0)} m`
    + ` | relief ${Math.max(...t.h).toFixed(0)} m, montée ${up.toFixed(0)} m | sauts ${t.kicks.length}, plaques ${t.pads.length}, cubes ${rows.length} rangées (1re à ${(rows[0] * STEP_M).toFixed(0)} m, écart max ${Math.max(...gaps).toFixed(0)} m)`
    + ` | raccourci ${t.sc ? (t.sc.length * S).toFixed(0) + ' m' : 'aucun'}`);
}

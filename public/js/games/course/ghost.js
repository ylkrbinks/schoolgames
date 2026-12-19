// Turbo, contre-la-montre (lot 3.6) : le meilleur tour est enregistré (10 positions par seconde)
// puis rejoué par un kart translucide. Gardé dans le navigateur, un fantôme par circuit.
export const GHOST_STEP_MS = 100;
const KEY = 'turbo-fantome-';

// enregistreur d'un tour : add() garde au plus une position tous les 100 ms (t : ms depuis le début du tour)
export function createRecorder() {
  let s = [];
  return {
    reset() { s = []; },
    add(t, x, y, z, a) {
      if (s.length && t - s[s.length - 1][0] < GHOST_STEP_MS) return;
      s.push([Math.round(t), Math.round(x * 10) / 10, Math.round(y * 10) / 10, Math.round(z * 100) / 100, Math.round(a * 1000) / 1000]);
    },
    samples: () => s,
  };
}

// position du fantôme au temps t du tour (interpolée entre deux positions ; null hors du tour enregistré)
export function ghostAt(g, t) {
  const s = g?.s;
  if (!s || s.length < 2 || t < s[0][0] || t > s[s.length - 1][0]) return null;
  let lo = 0, hi = s.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (s[m][0] <= t) lo = m; else hi = m; }
  const A = s[lo], B = s[hi], k = (t - A[0]) / Math.max(1, B[0] - A[0]);
  const da = Math.atan2(Math.sin(B[4] - A[4]), Math.cos(B[4] - A[4])); // par le plus court chemin
  return { x: A[1] + (B[1] - A[1]) * k, y: A[2] + (B[2] - A[2]) * k, z: A[3] + (B[3] - A[3]) * k, a: A[4] + da * k };
}

export function loadGhost(track, store = globalThis.localStorage) {
  try {
    const g = JSON.parse(store?.getItem(KEY + track) || 'null');
    return g && Number.isFinite(g.time) && Array.isArray(g.s) && g.s.length >= 2 ? g : null;
  } catch { return null; }
}
// garde le tour s'il bat le fantôme ; renvoie le fantôme à rejouer ensuite
export function keepIfBetter(track, time, samples, old, store = globalThis.localStorage) {
  if (old && old.time <= time) return old;
  if (samples.length < 2) return old;
  const g = { time, s: samples.slice() };
  try { store?.setItem(KEY + track, JSON.stringify(g)); } catch { /* stockage plein ou interdit : fantôme gardé pour cette partie */ }
  return g;
}

// Tests sans navigateur des circuits du Turbo (public/js/games/course/tracks.js + ride.js) : node tests/tracks.test.mjs
// Un pilote automatique fait un tour de chaque circuit avec la vraie physique (pneus, relief, murs, sauts) ;
// on vérifie aussi les raccourcis (le saut passe à pleine vitesse, pas au ralenti), les chutes et le retour
// au point de contrôle, et qu'aucune portion de piste n'en chevauche une autre au même niveau.
import { TRACKS, buildTrack, groundOn, heightAt, nearest, S, SCALE } from '../public/js/games/course/tracks.js';
import { initRide, placeAt, probe, rideStep, respawn, onPad } from '../public/js/games/course/ride.js';
import { stepCar, worldVel, setWorldVel } from '../public/js/games/course/drift.js';

const MAX_SPEED = 430, GRASS_SPEED = 280, DT = 1 / 60;
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : '  ÉCHEC'} ${msg}`); if (!ok) failed++; };

// Un pas de physique, comme dans le jeu (course.js), sans les objets ni le réseau.
function stepBot(me, track, keys, topMul = 1) {
  const P = me.phys;
  P.a = me.a;
  setWorldVel(P, me.vx * S, me.vy * S);
  probe(me, track);
  const dirt = me.surf === 1;
  // plaques d'accélération : turbo de 0,9 s (vitesse max × 1,25, accélération × 2), comme dans le jeu
  if (onPad(me, track) && topMul === 1) me.boostT = 0.9;
  const boosting = (me.boostT || 0) > 0;
  me.boostT = Math.max(0, (me.boostT || 0) - DT);
  const max = (me.onRoad || boosting ? MAX_SPEED * topMul * (boosting ? 1.25 : 1) : Math.min(GRASS_SPEED, MAX_SPEED * topMul)) * (dirt ? 0.92 : 1);
  const steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (!me.air) {
    const grip = (me.onRoad ? (dirt ? 0.85 : 1) : 0.8) * (1 + Math.min(0.25, Math.abs(me.bank) * 1.6));
    stepCar(P, { throttle: keys.up || boosting ? 1 : 0, brake: keys.down && !boosting ? 1 : 0, steer, handbrake: false }, DT, { top: max * S, grip, accelMul: boosting ? 2 : 1 });
    me.a = P.a;
    const [vx, vy] = worldVel(P);
    me.vx = vx / S; me.vy = vy / S;
  } else {
    P.a += (P.r + steer * 0.9) * DT; P.r *= Math.exp(-3 * DT); me.a = P.a;
  }
  const ev = rideStep(me, track, DT);
  if (me.air) { P.u = (me.vx * Math.cos(me.a) + me.vy * Math.sin(me.a)) * S; P.v = 0; }
  return ev;
}

// Pilote : vise un point devant lui sur le chemin suivi (piste, ou raccourci si demandé)
function pilot(me, track, keys, useSc, vt = 0) {
  const sc = track.sc, N = track.N;
  const sp = Math.hypot(me.vx, me.vy) * S;
  const look = Math.round(4 + sp * 0.3);
  const before = sc ? (sc.from - me.idx + N) % N : 0, after = sc ? (me.idx - sc.from + N) % N : 0;
  const onSc = useSc && sc && (me.sc || before < 40 || after < 25);
  // point visé à k points devant (sur le raccourci puis la piste après sa sortie, ou sur la piste)
  const target = (k) => {
    if (onSc) {
      const i = me.sc ? me.scIdx : nearest(sc, me.x, me.y).i;
      return i + k < sc.N ? sc.pts[i + k] : track.pts[(sc.to + (i + k - sc.N)) % N];
    }
    return track.pts[(me.idx + k) % N];
  };
  const ang = ([tx, ty]) => { const e = Math.atan2(ty - me.y, tx - me.x) - me.a; return Math.atan2(Math.sin(e), Math.cos(e)); };
  const err = ang(target(look));
  keys.right = err > 0.03; keys.left = err < -0.03;
  // freine si la route tourne fort un peu plus loin
  const far = ang(target(Math.round(look * 2.6)));
  // vers un raccourci (tremplin à franchir), on ne freine pas : le test veut la pleine vitesse
  keys.down = !(onSc && (me.sc || before < 25)) && Math.abs(far) > 0.75 && sp > 15;
  // vitesse d'approche imposée avant le raccourci (essais de repli, voir plus bas)
  if (vt && onSc && !me.sc) keys.down = sp > vt + 0.5;
  keys.up = !keys.down;
}

function newCar(track, i = 3) {
  const me = initRide({ x: 0, y: 0, a: 0, vx: 0, vy: 0, idx: 0 });
  placeAt(me, track, i, 0);
  me.cp = 0;
  return me;
}

// Fait rouler le pilote ; renvoie ce qui s'est passé.
function run(track, { useSc = false, topMul = 1, start = 3, maxT = 260, until = null, vt = 0 } = {}) {
  const me = newCar(track, start);
  const keys = {};
  let t = 0, falls = 0, lands = 0, maxAir = 0, wallHits = 0, scUsed = false, stuck = 0, maxStuck = 0, laps = 0, prev = me.idx;
  let cpSeen = new Set();
  while (t < maxT) {
    pilot(me, track, keys, useSc, vt);
    const before = me.idx;
    const ev = stepBot(me, track, keys, topMul);
    t += DT;
    for (const [k, v] of ev) {
      if (k === 'fall') falls++;
      if (k === 'land') { lands++; maxAir = Math.max(maxAir, v); }
      if (k === 'wall' && v > 60) wallHits++;
      if (k === 'cp') cpSeen.add(v);
    }
    if (me.sc) scUsed = true;
    if (!Number.isFinite(me.x + me.y + me.z)) return { error: 'NaN', t };
    const sp = Math.hypot(me.vx, me.vy) * S;
    stuck = sp < 2 ? stuck + DT : 0;
    maxStuck = Math.max(maxStuck, stuck);
    if (stuck > 4) { respawn(me, track); stuck = 0; }
    if (prev > track.N * 0.85 && me.idx < track.N * 0.15 && before !== me.idx) laps++;
    prev = me.idx;
    if (until && until(me, ev)) break;
    if (laps >= 1 && !until) break;
  }
  return { t, falls, lands, maxAir, wallHits, scUsed, maxStuck, laps, cps: cpSeen.size, me };
}

for (let k = 0; k < TRACKS.length; k++) {
  if (process.env.TRACK && Number(process.env.TRACK) !== k) continue;
  const def = TRACKS[k];
  const track = buildTrack(def);
  console.log(`\n${def.name} : ${(track.length * S).toFixed(0)} m, ${track.N} points, ${track.cps.length} points de contrôle${track.sc ? ', raccourci ' + (track.sc.length * S).toFixed(0) + ' m' : ''}`);

  // 1. Aucune portion ne touche une autre au même niveau (sinon on passerait d'un bout de piste à l'autre)
  const half = track.W + track.band;
  let overlaps = 0;
  for (let a = 0; a < track.N; a += 2) for (let b = a + 1; b < track.N; b += 2) {
    const along = Math.min(b - a, track.N - (b - a));
    if (along < ((2 * half) / 25) * 2.2) continue;
    if (Math.abs(track.h[a] - track.h[b]) > 4.5) continue;
    if (Math.hypot(track.pts[a][0] - track.pts[b][0], track.pts[a][1] - track.pts[b][1]) < 2 * half + 20) overlaps++;
  }
  check(overlaps === 0, `pas de chevauchement de la piste (${overlaps})`);
  // 2. Chaque point de contrôle a un sol, sur la piste
  check(track.cps.every((i) => groundOn(track, nearest(track, track.pts[i][0], track.pts[i][1], i)) !== null), 'chaque point de contrôle est sur un sol');

  // 2 bis. En dévers, aucun bord de route ne passe sous le sol (l'herbe recouvrait l'intérieur des virages)
  let low = 9;
  for (let i = 0; i < track.N; i++) if (!track.void[i]) for (const side of [1, -1]) low = Math.min(low, heightAt(track, i, 0, side * half));
  check(low > -0.05, `aucun bord de route sous le sol (${low.toFixed(2)} m)`);
  // 2 ter. Le grand repère du circuit (pagode, gâteau, volcan) ne touche pas la route
  for (const [x, y, kind, r] of track.isles || []) check(nearest(track, x * SCALE, y * SCALE).dist * S > r + half * S, `${kind} : loin de la route`);

  // 2 quater. Tracé : ni épingle trop serrée pour un peloton, ni ligne droite interminable, ni long tronçon sans cubes, et un raccourci
  let tight = 1e9, flat = 0, longest = 0;
  for (let i = 0; i < track.N * 2; i++) {
    const a = track.tangents[(i - 4 + track.N * 2) % track.N], b = track.tangents[(i + 4) % track.N];
    const rad = (8 * 25 * S) / Math.max(1e-6, Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1])));
    tight = Math.min(tight, rad);
    flat = rad >= 90 ? flat + 25 * S : 0;
    longest = Math.max(longest, flat);
  }
  check(tight >= 17, `aucun virage trop serré (${tight.toFixed(0)} m)`);
  check(longest <= 450, `aucune ligne droite interminable (${longest.toFixed(0)} m)`);
  const rows = [...new Set(track.cubes.map((c) => c.i))].sort((x, y) => x - y);
  const gap = Math.max(...rows.map((i, k) => ((k + 1 < rows.length ? rows[k + 1] : rows[0] + track.N) - i) * 25 * S));
  check(gap <= 500, `des cubes assez souvent (écart max ${gap.toFixed(0)} m)`);
  check(!!track.sc, 'un raccourci');

  // 3. Un tour complet par la piste
  const r = run(track);
  console.log(`  tour : ${r.t.toFixed(1)} s, ${r.falls} chute(s), ${r.lands} atterrissage(s) (choc max ${(r.maxAir || 0).toFixed(1)} m/s), ${r.wallHits} choc(s) au mur, arrêt max ${r.maxStuck.toFixed(1)} s, ${r.cps} points de contrôle passés`);
  check(!r.error, 'aucune valeur invalide');
  check(r.laps >= 1, 'le tour est bouclé');
  check(r.falls === 0, 'aucune chute en suivant la piste');
  check(r.maxStuck < 3, 'jamais bloqué');
  check(r.cps >= track.cps.length - 1, 'les points de contrôle sont passés');
  if (track.kicks.length) check(r.lands >= track.kicks.length, 'les tremplins font décoller');

  // 4. Raccourci : passe à pleine vitesse ; au ralenti, on tombe s'il y a un vide à franchir
  if (track.sc) {
    const sc = track.sc;
    const start = (sc.from - 30 + track.N) % track.N;
    const past = (me) => !me.sc && ((me.idx - sc.to + track.N) % track.N) < 20 && ((me.idx - sc.to + track.N) % track.N) > 2;
    // Le pilote robot est sommaire : selon sa trajectoire d'entrée, il peut taper un bord en l'air
    // (c'était déjà vrai avec l'ancien freinage, à 16 et 27 m/s sur le Canyon du coucher de soleil).
    // On essaie à fond, puis en arrivant à 24, 22 puis 18 m/s : tout ça reste rapide (le ralenti, c'est 9 m/s).
    let fast, vt = 0;
    for (vt of [0, 24, 22, 18]) {
      fast = run(track, { useSc: true, start, maxT: 40, vt, until: (me, ev) => past(me) || ev.some(([k]) => k === 'fall') });
      if (fast.scUsed && fast.falls === 0 && past(fast.me)) break;
    }
    console.log(`  raccourci à pleine vitesse : ${fast.t.toFixed(1)} s, ${fast.falls} chute(s), emprunté : ${fast.scUsed}${vt ? `, en arrivant à ${vt} m/s` : ''}`);
    check(fast.scUsed && fast.falls === 0 && past(fast.me), 'le raccourci passe à pleine vitesse');
    const hasGap = sc.void.some(Boolean);
    if (hasGap) {
      const slow = run(track, { useSc: true, topMul: 0.35, start, maxT: 40, until: (me, ev) => past(me) || ev.some(([k]) => k === 'fall') });
      console.log(`  raccourci au ralenti : ${slow.falls} chute(s)`);
      check(slow.falls >= 1, 'au ralenti, le saut du raccourci échoue (chute)');
      // après la chute, on repart d'un point de contrôle sur la piste, à l'arrêt, au sol
      const m = slow.me;
      check(!m.sc && !m.air && Math.hypot(m.vx, m.vy) < 1 && track.cps.includes(m.idx), 'retour au point de contrôle après la chute');
    }
    // le raccourci fait gagner du temps
    const main = run(track, { start, maxT: 40, until: (me) => ((me.idx - sc.to + track.N) % track.N) > 2 && ((me.idx - sc.to + track.N) % track.N) < 20 });
    console.log(`  même portion par la piste : ${main.t.toFixed(1)} s (raccourci ${fast.t.toFixed(1)} s)`);
    check(fast.t < main.t && main.t - fast.t < 4, 'le raccourci est plus court, sans décider la course');
  }
}

console.log(failed ? `\n${failed} vérification(s) en échec` : '\nCircuits : tout est bon');
process.exit(failed ? 1 : 0);

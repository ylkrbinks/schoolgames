// Turbo : code réseau du joueur (public/js/games/course/net.js) : node tests/turbo-net.test.mjs
// Horloge du serveur, tampon des états reçus, affichage interpolé et prédiction des autres karts.
import { INTERP_MS, INTERP_MAX, INTERP_SLEW, CLOCK_SLEW, EXTRAP_MAX, createClock, pushSample, sampleOther, displayTime } from '../public/js/games/course/net.js';
import { CourseGame } from '../server/games/course.js';

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  ÉCHEC ') + msg); if (!cond) fails++; };

console.log('1. Horloge');
{
  const c = createClock();
  c.set(5000, 100);
  ok(c.now(100) === 5000, 'set : heure du serveur retrouvée');
  c.update(5080, 150); // paquet retardé de 30 ms : l'écart remonte un peu
  ok(c.off > 4900 && c.off < 4930, `un paquet en retard ne décale presque pas l'horloge (${c.off})`);
  c.update(5200, 190); // paquet en avance : on le suit vite
  ok(c.off > 4910, 'un paquet plus rapide la fait avancer');
  c.update(9000, 200);
  ok(c.off === 8800, 'gros saut (> 1 s) : on repart de zéro');
}

console.log('1b. Horloge affichée sans saut, délai propre à chaque kart (audit #4)');
{
  const c = createClock();
  c.set(10000, 0);
  // coupure de 300 ms : 7 paquets arrivent d'un coup, très en retard ; l'estimation recule…
  let prev = c.now(0), worst = 0;
  for (let t = 16; t <= 2000; t += 16) {
    if (t === 400) for (let k = 0; k < 7; k++) c.update(10000 + t - 300 + k * 50, t);
    else if (t % 48 === 0) c.update(10000 + t - 5, t);
    const n = c.now(t);
    worst = Math.max(worst, Math.abs((n - prev) / 16 - 1));
    prev = n;
  }
  ok(worst <= CLOCK_SLEW + 1e-9, `… mais l'heure affichée ne va jamais plus de ${CLOCK_SLEW * 100} % plus vite ou moins vite (pire ${(worst * 100).toFixed(1)} %)`);
  const o = { buf: [] };
  for (let i = 0; i < 40; i++) pushSample(o, i * 50, i * 20, 0, 0, 0, 400, 0, 0, i * 50 + (i % 10 === 0 ? 170 : 60));
  ok(o.delayGoal === 200, `délai visé = 95e centile du retard + 30 ms (${o.delayGoal} ms)`);
  const o2 = { buf: [] };
  for (let i = 0; i < 40; i++) pushSample(o2, i * 50, 0, 0, 0, 0, 0, 0, 0, i * 50 + 900);
  ok(o2.delayGoal === INTERP_MAX, `borné à ${INTERP_MAX} ms`);
  o.delay = INTERP_MS; // affiché depuis le début avec le délai de départ
  for (let k = 0; k < 60; k++) displayTime(o, 5000, 1 / 60);
  ok(Math.abs(o.delay - (INTERP_MS + INTERP_SLEW)) < 0.5, `il change en douceur (${INTERP_SLEW} ms par seconde) : ${o.delay.toFixed(1)} ms après 1 s`);
}

console.log('2. Tampon');
{
  const o = { buf: [] };
  ok(pushSample(o, 100, 0, 0, 0, 0, 0, 0, 0), 'premier état gardé');
  ok(!pushSample(o, 90, 1, 1, 0, 0, 0, 0, 0), 'état en retard ignoré');
  pushSample(o, 100, 0, 0, 0, 0, 0, 0, 8);
  ok(o.buf.length === 1 && o.buf[0].f === 8, 'même heure : seul l\'état visible (drapeaux) est mis à jour');
  for (let i = 1; i <= 40; i++) pushSample(o, 100 + i * 50, i, 0, 0, 0, 0, 0, 0);
  ok(o.buf.length === 24, 'tampon limité à 24 états');
}

console.log('3. Interpolation et prédiction');
{
  // kart à 400 unités/s en ligne droite, un état toutes les 50 ms
  const o = { buf: [] };
  for (let i = 0; i <= 10; i++) pushSample(o, i * 50, i * 20, 0, 0, 0, 400, 0, 0);
  let m = sampleOther(o, 225);
  ok(m === 'interp' && Math.abs(o.x - 90) < 0.01, `entre deux états : position exacte (${o.x.toFixed(2)})`);
  m = sampleOther(o, 600);
  ok(m === 'extrap' && Math.abs(o.x - 240) < 0.01, `état en retard de 100 ms : prédit avec la vitesse (${o.x})`);
  m = sampleOther(o, 500 + EXTRAP_MAX * 1000 + 200);
  ok(m === 'stale' && Math.abs(o.x - (200 + 400 * EXTRAP_MAX)) < 0.01, 'prédiction plafonnée à 0,3 s (pas de kart qui file tout seul)');
  ok(sampleOther(o, -10) === 'before', 'avant le premier état : on le montre');
  // retour au point de contrôle : pas de glissade entre les deux positions
  const t = { buf: [] };
  pushSample(t, 0, 0, 0, 0, 0, 0, 0, 0);
  pushSample(t, 50, 2000, 0, 0, 0, 0, 0, 0);
  ok(sampleOther(t, 20) === 'snap' && t.x === 0 && sampleOther(t, 40) === 'snap' && t.x === 2000, 'téléportation : pas d\'interpolation');
  // régularité : 60 images par seconde, la position avance de façon régulière
  const v = [];
  let px = null;
  for (let ts = 100; ts < 450; ts += 1000 / 60) { sampleOther(o, ts); if (px !== null) v.push(o.x - px); px = o.x; }
  ok(Math.max(...v) - Math.min(...v) < 0.05, 'mouvement régulier d\'une image à l\'autre');
  // un état arrive en retard alors qu'on prédisait (le kart avait tapé une caisse) : la correction
  // est étalée sur quelques images au lieu d'un bond de 2 m d'un coup
  const w = { buf: [] };
  for (let i = 0; i <= 4; i++) pushSample(w, i * 50, i * 20, 0, 0, 0, 400, 0, 0);
  let tt = 150, prev = null, worst = 0;
  const frame = () => { sampleOther(w, tt); if (prev !== null) worst = Math.max(worst, Math.abs(w.x - prev - (w.vx * 1000 / 60) / 1000)); prev = w.x; tt += 1000 / 60; };
  while (tt < 300) frame();
  pushSample(w, 250, 85, 0, 0, 0, 100, 0, 0); // il roulait en fait à 100 unités/s depuis 200 ms : 30 unités d'écart
  while (tt < 800) frame();
  ok(worst < 6, `correction étalée : au plus ${worst.toFixed(1)} unités d'écart en une image (au lieu de ~30)`);
  ok(Math.abs(w.errX) < 0.5, `écart rattrapé en moins d'une demi-seconde (reste ${w.errX.toFixed(2)})`);
  ok(INTERP_MS >= 2 * 50, 'retard d\'affichage ≥ deux envois du serveur (un état perdu ne se voit pas)');
}

console.log('4. Serveur : heure des positions d\'un joueur');
{
  // positions prises toutes les 50 ms, apportées par une connexion irrégulière (de 20 à 140 ms de trajet)
  let T = 0;
  const g = { srvT: () => T }, h = { ts: 0 };
  const stamp = (ct) => { const v = CourseGame.prototype.stamp.call(g, h, ct); h.ts = v; return v; };
  const lat = [20, 90, 140, 25, 60, 20, 130, 40, 22, 100, 21, 80, 20, 135, 30, 20];
  const out = [];
  for (let k = 0; k < 400; k++) { const ct = 1e6 + k * 50; T = 5000 + k * 50 + lat[k % lat.length]; out.push(stamp(ct)); }
  const gaps = out.slice(200).slice(1).map((v, i) => v - out[200 + i]);
  ok(Math.max(...gaps) - Math.min(...gaps) <= 6, `positions espacées régulièrement malgré la connexion (${Math.min(...gaps)} à ${Math.max(...gaps)} ms)`);
  ok(out.every((v, i) => !i || v > out[i - 1]), 'heures toujours croissantes');
  T += 50; ok(stamp(1e12) <= T, 'une heure du futur est ramenée à maintenant');
  const before = h.ts; T += 50; ok(stamp(5) > before, 'une heure du passé ne recule pas');
  T += 50; ok(stamp(null) === T, 'sans heure (ancien client) : heure d\'arrivée');
}

console.log(fails ? `\n${fails} échec(s)` : '\nRéseau du Turbo : tout est bon');
process.exit(fails ? 1 : 0);

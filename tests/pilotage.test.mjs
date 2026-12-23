// Tests sans navigateur du ressenti de pilotage du Turbo (cibles mesurables) : node tests/pilotage.test.mjs
// Lance le banc tools/feel-turbo.mjs (même physique que le jeu, pas fixe 1/60 s, touches horodatées) et vérifie :
// réponse de la direction, accélération, à-coups bornés, entrée / sortie de dérapage, mini-turbo, contre-braquage,
// déterminisme (10 fois, 30/60/144 images/s), temps au tour des karts de l'ordinateur (±5 % d'avant).
// Les deux autres préréglages (« Arcade nerveux », « Glissant ») sont vérifiés sur les mesures à plat.
import { spawnSync } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';

let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : '  ÉCHEC'} ${msg}`); if (!ok) failed++; };
const f = (v, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '—');

function bench(extra) {
  const out = path.join(os.tmpdir(), `feel-${process.pid}-${Math.random().toString(36).slice(2)}.json`);
  const r = spawnSync(process.execPath, ['tools/feel-turbo.mjs', '--json', out, ...extra], { encoding: 'utf8' });
  if (r.status !== 0) { console.log(r.stdout, r.stderr); throw new Error('banc en échec'); }
  const R = JSON.parse(fs.readFileSync(out, 'utf8'));
  fs.unlinkSync(out);
  return R;
}

// Temps au tour des karts de l'ordinateur AVANT la refonte du pilotage (s) : ils doivent rester à ±5 %
const BOT_BEFORE = {
  // circuits refaits (point 3.4) : référence mesurée à leur création
  'Bourg-les-Moulins': 48.41, 'Ravin des Pépites': 57.86, 'Station des Cimes': 56.64, 'Port-Soleil': 62.45,
  'Mesa du Couchant': 61.01, 'Néon-City': 48.16,
  'Lac aux Lanternes': 57.55, 'Vallée Praline': 60.59, 'Île du Volcan': 51.34,
};

function flat(R, name, strict) {
  console.log(`\n${name}`);
  const a = R.accel;
  check(a.t50 <= 1.2 && a.t90 <= 3.5, `accélération : 0→50 % en ${f(a.t50, 2)} s (≤ 1,2), 0→90 % en ${f(a.t90, 2)} s (≤ 3,5)`);
  for (const s of R.steer) {
    // 90 % du lacet en 120–180 ms (tolérance d'un pas de 1/60 s vers le bas), dépassement ≤ 10 %
    const hi = strict ? 180 : 200;
    check(s.t90 >= 100 - 1e-6 && s.t90 <= hi && s.over <= 10, `direction à ${s.v} m/s : 90 % en ${f(s.t90)} ms, dépassement ${f(s.over, 1)} %`);
    check(s.latJerkMax < 600 && s.headStepMax < 3, `direction à ${s.v} m/s sans à-coup : latéral ${f(s.latJerkMax)} m/s³, ${f(s.headStepMax, 2)}°/pas`);
  }
  check(R.slalom.latJerkMax < 700 && R.slalom.yawAccMax < 40, `slalom : à-coup latéral ${f(R.slalom.latJerkMax)} m/s³ (< 700), lacet ${f(R.slalom.yawAccMax)} rad/s² (< 40)`);
  const d = R.drift;
  check(d.enter.headStepMax <= 3.05, `entrée en dérapage : ${f(d.enter.headStepMax, 2)}°/pas au plus (≤ ~3°)`);
  check(d.angleMean >= 25 && d.angleMean <= 40 && d.angleMax - d.angleMin < 3, `angle de dérapage stable : ${f(d.angleMin)}–${f(d.angleMax)}° (25–40°)`);
  if (strict) {
    check(d.angle25 <= 255, `fondu d'entrée : 25° atteints en ${f(d.angle25)} ms (150–250 ms)`);
    check(d.out90 >= 200 && d.out90 <= 300, `sortie de dérapage : 90 % de l'angle perdu en ${f(d.out90)} ms (200–300 ms)`);
  }
  check(R.driftOut.flips === 0 && R.driftOut.wobble < 1, `dérapage puis braquage extérieur : ${R.driftOut.flips} inversion(s), oscillation ${f(R.driftOut.wobble, 1)}°`);
  for (const c of R.counter) {
    check(c.tRec <= 600 && c.osc === 0 && !c.spun && c.overshoot <= 3, `contre-braquage à ${c.v} m/s : 35° → < 8° en ${f(c.tRec)} ms, ${c.osc} oscillation(s), dépassement ${f(c.overshoot, 1)}°${c.spun ? ', TÊTE-À-QUEUE' : ''}`);
  }
  for (const c of R.handsOff) check(c.osc === 0 && !c.spun, `glisse lâchée à ${c.v} m/s : ${c.osc} oscillation(s), pas de tête-à-queue`);
  const t = R.turbo;
  check(t.jerkStart < 400 && t.jerkEnd < 100 && t.brakeEnd < 10, `mini-turbo : à-coup ${f(t.jerkStart)} / ${f(t.jerkEnd)} m/s³, ralentissement à la fin ${f(t.brakeEnd, 1)} m/s²`);
  check(R.grass.latJerkMax < 200, `entrée / sortie d'herbe : à-coup latéral ${f(R.grass.latJerkMax)} m/s³`);
  // chocs entre karts : on se décale un peu, sans toupie ni grosse perte de vitesse (avant : 21 m/s perdus)
  const br = R.bumpRear, bs = R.bumpSide;
  check(br && br.speedLost < 6, `choc par l'arrière (27 → 21 m/s) : ${f(br?.speedLost, 1)} m/s perdus en 0,3 s (< 6)`);
  check(bs && bs.speedLost < 4 && bs.headStepMax < 3 && bs.yawRateMax < 3, `choc sur le côté : ${f(bs?.speedLost, 1)} m/s perdus, ${f(bs?.headStepMax, 2)}°/pas, lacet en plus ${f(bs?.yawRateMax, 2)} rad/s`);
  const k = R.det;
  check(k.same10 && k.fpsSpread < 0.01 && k.jitterSpread < 0.01, `déterminisme : 10 fois identique, écart 30/60/144 images/s ${f(k.fpsSpread, 3)} m, images irrégulières ${f(k.jitterSpread, 3)} m`);
}

const R = bench([]);
flat(R, 'Préréglage « Dynamique » (par défaut)', true);
console.log('\nCircuits');
for (const t of R.tracks) {
  const ref = BOT_BEFORE[t.track];
  const dev = ref ? (t.bot / ref - 1) * 100 : 0;
  check(Math.abs(dev) <= 5, `${t.track} : tour de l'ordinateur ${f(t.bot, 2)} s (avant ${f(ref, 2)} s, ${dev >= 0 ? '+' : ''}${f(dev, 1)} %)`);
  check(t.falls === 0 && t.yawAccMax < 150, `${t.track} : pilote clavier ${f(t.lap, 2)} s, ${t.falls} chute(s), lacet max ${f(t.yawAccMax)} rad/s²`);
}
for (const p of ['Équilibré', 'Arcade nerveux', 'Glissant']) flat(bench(['--preset', p, '--quick']), `Préréglage « ${p} »`, false);

console.log(failed ? `\n${failed} vérification(s) en échec` : '\nPilotage : tout est bon');
process.exit(failed ? 1 : 0);

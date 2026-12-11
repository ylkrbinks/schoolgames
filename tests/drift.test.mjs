// Tests sans navigateur du modèle de pneus et du dérapage (public/js/games/course/drift.js) : node tests/drift.test.mjs
import { createCar, stepCar, worldVel, setWorldVel, tyreCurve, TUNING } from '../public/js/games/course/drift.js';

const TOP = 28.7; // m/s : vitesse max du jeu (430 unités × 1/15)
let failed = 0;
const check = (ok, msg) => { console.log(`${ok ? '  ok ' : '  ÉCHEC'} ${msg}`); if (!ok) failed++; };

// Fait rouler un kart avec une suite de commandes ; renvoie l'historique
function drive(script, hz = 60, car = createCar(0)) {
  const dt = 1 / hz;
  const log = [];
  let x = 0, y = 0, t = 0;
  for (const [sec, input] of script) {
    const n = Math.round(sec * hz);
    for (let i = 0; i < n; i++) {
      stepCar(car, input, dt, { top: TOP });
      const [vx, vy] = worldVel(car);
      x += vx * dt; y += vy * dt; t += dt;
      log.push({ t, x, y, a: car.a, u: car.u, v: car.v, state: car.state, beta: car.beta, events: [...car.events], boost: car.boostOut, tier: car.tier });
      car.boostOut = 0;
    }
  }
  return { car, log };
}
const deg = (r) => (r * 180) / Math.PI;

// 1. Courbe de pneu : monte, culmine, puis retombe
{
  const f = (d) => tyreCurve((d * Math.PI) / 180, TUNING.rear);
  let peakA = 0, peak = 0;
  for (let d = 0; d <= 60; d += 0.5) if (f(d) > peak) { peak = f(d); peakA = d; }
  console.log(`Courbe de pneu arrière : maximum ${peak.toFixed(2)} à ${peakA}°, ${f(45).toFixed(2)} à 45°`);
  check(peakA > 4 && peakA < 20, 'la force latérale culmine entre 4° et 20°');
  check(f(45) < peak * 0.97 && f(45) > peak * 0.5, 'au-delà, elle retombe (le pneu glisse) sans s\'effondrer');
  check(Math.abs(tyreCurve(0, TUNING.front)) < 1e-9 && tyreCurve(-0.1, TUNING.front) === -tyreCurve(0.1, TUNING.front), 'courbe nulle à 0° et symétrique');
}

// 2. Dérapage complet : entrée au frein à main, tenu 3 s, sortie propre avec mini-turbo
const DRIFT = [
  [3, { throttle: 1 }],
  [3, { throttle: 1, steer: 1, handbrake: true }],
  [1, { throttle: 1, steer: -0.4 }],
  [1.5, { throttle: 1 }],
];
for (const side of [1, -1]) {
  const script = DRIFT.map(([s, i]) => [s, { ...i, steer: (i.steer || 0) * side }]);
  const { log } = drive(script);
  const name = side > 0 ? 'à droite' : 'à gauche';
  const enter = log.findIndex((p) => p.events.includes('enter'));
  const exit = log.findIndex((p) => p.events.includes('exit'));
  const during = log.filter((p) => p.t > 3.5 && p.t <= 6);
  const angles = during.map((p) => deg(Math.abs(p.beta)));
  const minA = Math.min(...angles), maxA = Math.max(...angles);
  const startSpeed = Math.hypot(log[Math.round(3 * 60) - 1].u, log[Math.round(3 * 60) - 1].v);
  const endSpeed = Math.hypot(log[Math.round(6 * 60) - 1].u, log[Math.round(6 * 60) - 1].v);
  const boost = log.reduce((m, p) => Math.max(m, p.boost), 0);
  const maxAll = Math.max(...log.map((p) => deg(Math.abs(p.beta))));
  console.log(`Dérapage ${name} : entrée ${log[enter]?.t.toFixed(2)} s, sortie ${log[exit]?.t.toFixed(2)} s, angle ${minA.toFixed(0)}–${maxA.toFixed(0)}° (max ${maxAll.toFixed(0)}°), vitesse ${startSpeed.toFixed(1)} → ${endSpeed.toFixed(1)} m/s, turbo ${boost} s`);
  check(enter >= 0 && log[enter].t < 3.1, `${name} : le frein à main fait entrer en dérapage tout de suite`);
  check(during.every((p) => p.state === 'drift'), `${name} : le dérapage tient 3 s sans s'arrêter`);
  check(minA > 20 && maxA < 58, `${name} : angle tenu entre 20° et 58°`);
  check(maxAll < 62, `${name} : jamais au-delà de 62°`);
  check(endSpeed > startSpeed * 0.7, `${name} : l'élan est conservé (≥ 70 % de la vitesse)`);
  check(exit > 0 && log[exit].t > 6 && log[exit].t < 7.2, `${name} : sortie propre moins de 1,2 s après avoir relâché`);
  check(boost > 0, `${name} : mini-turbo à la sortie`);
  check(!log.some((p) => p.events.includes('spin')), `${name} : pas de tête-à-queue`);
  const last = log[log.length - 1];
  check(last.state === 'grip' && Math.abs(deg(last.beta)) < 2, `${name} : de nouveau en adhérence, dans l'axe`);
  // le virage va bien du côté demandé
  check(Math.sign(log[Math.round(6 * 60) - 1].a) === side, `${name} : le kart tourne du côté du volant`);
}

// 3. Paliers de la jauge : les trois couleurs arrivent dans l'ordre pendant un long dérapage
{
  const { log } = drive([[3, { throttle: 1 }], [4, { throttle: 1, steer: 1, handbrake: true }]]);
  const tiers = log.filter((p) => p.events.includes('tier')).map((p) => p.tier);
  check(tiers.join(',') === '1,2,3', `paliers 1, 2 puis 3 (obtenus : ${tiers.join(',')})`);
}

// 4. Indépendance aux images/s : même trajectoire à 30, 60, 120 et 144 images/s
{
  const ends = [30, 60, 120, 144].map((hz) => { const { log } = drive(DRIFT, hz); const p = log[log.length - 1]; return { hz, x: p.x, y: p.y, a: p.a }; });
  const ref = ends[2];
  for (const e of ends) {
    const d = Math.hypot(e.x - ref.x, e.y - ref.y);
    console.log(`  ${e.hz} images/s : arrivée (${e.x.toFixed(1)}, ${e.y.toFixed(1)}), écart ${d.toFixed(2)} m`);
    check(d < 1.5, `${e.hz} images/s : moins de 1,5 m d'écart sur ~150 m`);
  }
}

// 5. Conduite au hasard : jamais coincé en glisse, jamais de recul sans freiner, jamais de NaN, pas de toupie
{
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let stuck = 0, back = 0, nan = 0, spins = 0;
  for (let run = 0; run < 40; run++) {
    const car = createCar(rnd() * 6);
    const script = [];
    for (let k = 0; k < 30; k++) {
      script.push([0.2 + rnd() * 1.2, { throttle: rnd() < 0.85 ? 1 : 0, steer: Math.round((rnd() * 2 - 1) * 2) / 2, handbrake: rnd() < 0.3 }]);
    }
    script.push([2.5, { throttle: 1 }]); // on lâche tout sauf les gaz : le kart doit se remettre droit
    const { log } = drive(script, 60, car);
    if (log.some((p) => !Number.isFinite(p.x + p.y + p.u + p.v))) nan++;
    if (log.some((p) => p.u < 0)) back++;
    spins += log.filter((p) => p.events.includes('spin')).length;
    const last = log[log.length - 1];
    if (last.state === 'drift' || Math.abs(deg(last.beta)) > 3) stuck++;
  }
  check(nan === 0, 'aucune valeur invalide sur 40 conduites au hasard');
  check(back === 0, 'la vitesse n\'est jamais négative sans freiner');
  check(stuck === 0, `jamais coincé en glisse (${stuck} cas)`);
  check(spins === 0, `aucun tête-à-queue en conduite normale (${spins})`);
}

// 6. Garde-fous : un pas énorme ou une valeur invalide ne cassent rien
{
  const car = createCar(0);
  stepCar(car, { throttle: 1 }, 5, { top: TOP });
  check(Number.isFinite(car.u + car.v + car.r + car.a), 'un pas de 5 s ne donne pas de NaN');
  car.v = NaN;
  stepCar(car, { throttle: 1 }, 1 / 60, { top: TOP });
  check(Number.isFinite(car.u + car.v + car.r + car.a + car.vRot), 'une vitesse invalide est remise à une valeur sûre (rotation de la vitesse comprise)');
  // après la remise à zéro, on peut de nouveau déraper normalement
  const ok = drive([[3, { throttle: 1 }], [1.5, { throttle: 1, steer: 1, handbrake: true }]], 60, car).log;
  check(ok.filter((p) => p.events.includes('enter')).length === 1 && ok[ok.length - 1].state === 'drift', 'après une valeur invalide, le dérapage fonctionne encore (une seule entrée)');
  const still = createCar(0);
  stepCar(still, { throttle: 0, brake: 0 }, 1 / 60, { top: TOP });
  check(still.u === 0 && still.state === 'grip', 'à l\'arrêt, sans commande, rien ne bouge');
}

// 7. Vitesse de pointe : la vitesse max du jeu est bien atteinte, sans la dépasser
{
  const { log } = drive([[8, { throttle: 1 }]]);
  const top = log[log.length - 1].u;
  console.log(`Vitesse de pointe : ${top.toFixed(2)} m/s (max du jeu ${TOP})`);
  check(top > TOP * 0.98 && top < TOP * 1.02, 'la vitesse max est atteinte (± 2 %)');
}

// 8. Marche arrière : stable, braquage comme une vraie voiture, jamais au-delà de la vitesse de recul
{
  for (const steer of [0, 1, -1]) {
    const car = createCar(0.7); // cap quelconque : le jeu repasse par setWorldVel à chaque pas
    let maxSlip = 0, maxSpeed = 0, spun = false;
    for (let i = 0; i < 300; i++) {
      const [vx, vy] = worldVel(car);
      setWorldVel(car, vx, vy);
      stepCar(car, { brake: 1, steer }, 1 / 60, { top: TOP });
      if (car.events.includes('spin')) spun = true;
      if (i > 60) { maxSlip = Math.max(maxSlip, Math.abs(car.beta)); maxSpeed = Math.max(maxSpeed, Math.hypot(car.u, car.v)); }
    }
    const turn = car.a - 0.7;
    check(!spun && deg(maxSlip) < 3 && maxSpeed <= TUNING.reverseSpeed + 0.01, `marche arrière (volant ${steer}) : stable (dérive ${deg(maxSlip).toFixed(1)}°, ${maxSpeed.toFixed(1)} m/s)`);
    if (steer) check(Math.sign(turn) === -steer, `marche arrière (volant ${steer}) : le nez part du côté opposé au volant, comme une vraie voiture`);
  }
}

// 9. Choc en plein dérapage (vitesse changée hors du modèle) : pas de coup de lacet
{
  const car = createCar(0);
  drive([[3, { throttle: 1 }], [1.2, { throttle: 1, steer: 1, handbrake: true }]], 60, car);
  const [vx, vy] = worldVel(car);
  const c = Math.cos(0.6), s = Math.sin(0.6);
  setWorldVel(car, vx * c - vy * s, vx * s + vy * c); // la vitesse tourne de 0,6 rad (mur)
  let peak = 0;
  for (let i = 0; i < 30; i++) { stepCar(car, { throttle: 1, steer: 1, handbrake: true }, 1 / 60, { top: TOP }); peak = Math.max(peak, Math.abs(car.r)); }
  console.log(`Choc pendant le dérapage : lacet maxi ${peak.toFixed(2)} rad/s`);
  check(peak < 3.5, 'un choc ne donne pas de coup de lacet brutal (< 3,5 rad/s)');
}

// 10. Tête-à-queue forcé (huile) : pas d'entrée en dérapage
{
  const car = createCar(0);
  drive([[3, { throttle: 1 }]], 60, car);
  car.r = 4;
  let entered = false;
  for (let i = 0; i < 60; i++) { stepCar(car, {}, 1 / 60, { top: TOP, noDrift: true }); if (car.events.includes('enter')) entered = true; }
  check(!entered, 'pendant un tête-à-queue forcé, le dérapage ne démarre pas');
}

// 11. Contrôle pendant le dérapage (façon jeu de kart) : côté verrouillé ; vers l'intérieur = courbe serrée et
//     kart plus incliné ; vers l'extérieur = presque tout droit, kart presque droit, sans sortir du dérapage
{
  const start = () => {
    const car = createCar(0);
    drive([[3, { throttle: 1 }], [0.3, { throttle: 1, steer: 1, handbrake: true }]], 60, car);
    return car;
  };
  const head = (car) => car.a + Math.atan2(car.v, car.u);
  const turnWith = (steerDuring, time = 1.5) => {
    const car = start();
    const h0 = head(car);
    const { log } = drive([[time, { throttle: 1, steer: steerDuring, handbrake: true }]], 60, car);
    return { turn: head(car) - h0, drift: log.every((p) => p.state === 'drift'), log, car, speed: Math.hypot(car.u, car.v), ang: Math.abs(car.beta) };
  };
  const tight = turnWith(1), mid = turnWith(0), wide = turnWith(-1);
  console.log(`Courbe en 1,5 s : intérieur ${deg(tight.turn).toFixed(0)}° (kart ${deg(tight.ang).toFixed(0)}°), sans braquer ${deg(mid.turn).toFixed(0)}° (${deg(mid.ang).toFixed(0)}°), extérieur ${deg(wide.turn).toFixed(0)}° (${deg(wide.ang).toFixed(0)}°)`);
  check(tight.turn > mid.turn * 1.3 && mid.turn > wide.turn * 2, 'intérieur = courbe serrée, extérieur = courbe large');
  check(wide.turn > 0, 'vers l\'extérieur, la trajectoire tourne encore un peu du côté du dérapage');
  check(tight.ang > mid.ang && wide.ang < 0.2, 'le kart s\'incline vers l\'intérieur et se remet presque droit vers l\'extérieur');
  check(tight.drift && mid.drift && wide.drift && tight.car.dir === 1 && wide.car.dir === 1, 'le côté reste verrouillé, contre-braquer ne fait pas sortir du dérapage');
  check(Math.min(tight.speed, mid.speed, wide.speed) > TOP * 0.9, 'la vitesse est conservée pendant le dérapage');
  // la jauge monte plus vite vers l'intérieur
  check(tight.car.gauge > mid.car.gauge && mid.car.gauge > wide.car.gauge, 'la jauge monte plus vite en braquant vers l\'intérieur');
  // le kart prend son angle vite à l'entrée (pas de flottement)
  const car = createCar(0);
  const { log } = drive([[3, { throttle: 1 }], [0.25, { throttle: 1, steer: 1, handbrake: true }]], 60, car);
  console.log(`Entrée : angle ${deg(Math.abs(car.beta)).toFixed(0)}° après 0,25 s`);
  check(Math.abs(car.beta) > 0.3, 'à l\'entrée, le kart prend son angle en moins de 0,25 s');
  // paliers : bleu en moins de 0,7 s vers l'intérieur
  const t1 = log.length;
  const more = drive([[2.5, { throttle: 1, steer: 1, handbrake: true }]], 60, car).log;
  const at = (k) => { const i = more.findIndex((p) => p.tier >= k); return i < 0 ? 99 : (i + 1) / 60 + 0.25; };
  console.log(`Paliers vers l'intérieur : bleu ${at(1).toFixed(2)} s, orange ${at(2).toFixed(2)} s, violet ${at(3).toFixed(2)} s`);
  check(at(1) < 0.75 && at(2) < 1.5 && at(3) < 2.5, 'paliers atteints en des temps raisonnables vers l\'intérieur');
  void t1;
}

// 12. Pas de saut : Espace + direction (dans n'importe quel ordre) ; relâcher = sortie immédiate ; réappuyer pour enchaîner
{
  const a = drive([[3, { throttle: 1 }], [0.6, { throttle: 1, handbrake: true }], [1, { throttle: 1, steer: 1, handbrake: true }]]).log;
  check(!a.some((p) => p.events.includes('hop')), 'aucun saut');
  check(a.filter((p) => p.events.includes('enter')).length === 1 && a[a.length - 1].state === 'drift', 'Espace tenu puis tourner lance le dérapage');
  const bc = createCar(0), b = drive([[3, { throttle: 1 }], [0.3, { throttle: 1, steer: -1 }], [0.5, { throttle: 1, steer: -1, handbrake: true }]], 60, bc).log;
  check(b.some((p) => p.events.includes('enter')) && b[b.length - 1].state === 'drift' && bc.dir === -1, 'tourner puis appuyer sur Espace lance le dérapage du même côté');
  const n = drive([[3, { throttle: 1 }], [1, { throttle: 1, handbrake: true }]]).log;
  check(!n.some((p) => p.events.includes('enter')), 'Espace sans direction ne fait rien');
  const c = drive([[3, { throttle: 1 }], [1.5, { throttle: 1, steer: 1, handbrake: true }], [0.1, { throttle: 1, steer: 1 }]]).log;
  const rel = c.findIndex((p) => p.t > 4.5);
  check(c.slice(rel, rel + 2).some((p) => p.events.includes('exit')), 'relâcher le bouton termine le dérapage tout de suite');
  check(c.some((p) => p.boost > 0), 'avec un palier atteint, la sortie donne un mini-turbo');
  const d = drive([[3, { throttle: 1 }], [0.3, { throttle: 1, steer: 1, handbrake: true }], [0.2, { throttle: 1 }]]).log;
  check(!d.some((p) => p.boost > 0), 'un dérapage trop court ne donne pas de turbo');
  // freiner termine le dérapage ; garder Espace ne relance rien tant qu'on n'a pas réappuyé
  const e = drive([[3, { throttle: 1 }], [0.5, { throttle: 1, steer: 1, handbrake: true }], [0.2, { brake: 1, steer: 1, handbrake: true }], [1, { throttle: 1, steer: 1, handbrake: true }]]).log;
  check(e.filter((p) => p.events.includes('enter')).length === 1, 'après une sortie, il faut réappuyer sur Espace pour redéraper');
  const fc = createCar(0), f = drive([[3, { throttle: 1 }], [0.5, { throttle: 1, steer: 1, handbrake: true }], [0.15, { throttle: 1 }], [0.5, { throttle: 1, steer: -1, handbrake: true }]], 60, fc).log;
  check(f.filter((p) => p.events.includes('enter')).length === 2 && fc.dir === -1, 'relâcher puis réappuyer enchaîne un dérapage de l\'autre côté');
  // hors de la route, la jauge ne monte pas
  const g = createCar(0);
  drive([[3, { throttle: 1 }]], 60, g);
  for (let i = 0; i < 90; i++) stepCar(g, { throttle: 1, steer: 1, handbrake: true }, 1 / 60, { top: TOP, grip: 0.8 });
  check(g.state === 'drift' && g.gauge === 0, 'hors de la route, la jauge ne monte pas');
}

console.log(failed ? `\n${failed} vérification(s) en échec` : '\nDérapage : tout est bon');
process.exit(failed ? 1 : 0);

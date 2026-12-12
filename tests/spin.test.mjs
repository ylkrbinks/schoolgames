// Turbo : un tête-à-queue finit exactement dans l'axe de départ (nombre entier de tours, pas de saut final),
// pour toutes les sources (caisse 0,75 s, éclair 0,8, Bougon 1,0, huile 1,1, fusée 1,2, bombe 1,4),
// à 30, 60 et 144 images/s, et chez les autres karts (on ne reçoit que « en tête-à-queue : oui / non »).
import { startSpin, spinStep, remoteSpin, spinTurns } from '../public/js/games/course/kart.js';

let bad = 0;
const ok = (c, m) => { console.log(`  ${c ? 'ok  ' : 'ÉCHEC'} ${m}`); if (!c) bad++; };
const TAU = Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const deg = (r) => (r * 180) / Math.PI;

console.log('Tête-à-queue du joueur et des ordis');
for (const [src, T] of [['caisse', 0.75], ['éclair', 0.8], ['Bougon', 1.0], ['huile', 1.1], ['fusée', 1.2], ['bombe', 1.4]]) {
  for (const hz of [30, 60, 144]) {
    const dt = 1 / hz, k = { spinT: 0, spinA: 0 };
    startSpin(k, T);
    let prev = 0, maxStep = 0, total = 0, steps = 0;
    while (spinStep(k, dt) && steps < 1000) {
      const vis = k.spinA;
      maxStep = Math.max(maxStep, Math.abs(wrap(vis - prev)));
      total = Math.max(total, vis);
      prev = vis; steps++;
    }
    // l'image d'après : rotation remise à 0 ; l'écart visible avec la dernière image doit être nul
    const endJump = Math.abs(wrap(k.spinA - prev));
    const okEnd = endJump < 1e-6 && Math.abs(wrap(k.spinA)) < 1e-9;
    if (hz === 60) ok(okEnd && maxStep < 0.6, `${src} (${T} s) : ${spinTurns(T)} tour(s), ${deg(total).toFixed(0)}°, saut final ${deg(endJump).toFixed(2)}°, pas max ${deg(maxStep).toFixed(1)}°`);
    else ok(okEnd, `${src} à ${hz} images/s : saut final ${deg(endJump).toFixed(2)}°`);
  }
}
// deuxième coup pendant un tête-à-queue (ex. huile puis Bougon) : on repart de l'angle courant, sans saut
{
  const k = { spinT: 0, spinA: 0 }, dt = 1 / 60;
  startSpin(k, 1.1);
  for (let i = 0; i < 30; i++) spinStep(k, dt);
  const mid = k.spinA;
  k.spinT = Math.max(k.spinT, 1.0); // comme le serveur ou une caisse (Math.max) : la durée s'allonge
  spinStep(k, dt);
  const j1 = Math.abs(k.spinA - mid);
  let prev = k.spinA, maxStep = j1;
  while (spinStep(k, dt)) { maxStep = Math.max(maxStep, Math.abs(wrap(k.spinA - prev))); prev = k.spinA; }
  ok(maxStep < 0.6 && Math.abs(wrap(k.spinA - prev)) < 1e-6, `deuxième coup en plein tête-à-queue : pas max ${deg(maxStep).toFixed(1)}°, saut final ${deg(Math.abs(wrap(k.spinA - prev))).toFixed(2)}°`);
}
console.log('Tête-à-queue des autres karts (indicateur seulement)');
for (const on of [0.3, 0.8, 1.0, 1.1, 1.37]) {
  const dt = 1 / 60;
  let a = 0, prev = 0, maxStep = 0, t = 0;
  for (; t < on + 2; t += dt) {
    a = remoteSpin(a, t < on, dt);
    maxStep = Math.max(maxStep, Math.abs(wrap(a - prev)));
    prev = a;
  }
  ok(a === 0 && maxStep < 0.2, `indicateur pendant ${on} s : retour dans l'axe sans saut (pas max ${deg(maxStep).toFixed(1)}°)`);
}
console.log(bad ? `\n${bad} échec(s)` : '\nTête-à-queue : tout est bon');
process.exit(bad ? 1 : 0);

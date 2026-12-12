// Turbo : effets plein écran sans clignotement dangereux (épilepsie photosensible, WCAG 2.3.1 :
// pas plus de 3 flashs par seconde sur une grande zone). On fait tourner course/screenfx.js avec un
// faux canevas, on mesure à chaque image l'intensité plein écran (remplissages + filtre CSS) et on
// compte les allers-retours de plus de 10 %.
//   node tests/screenfx.test.mjs [fichier screenfx.js à tester]
import path from 'node:path';
import { pathToFileURL } from 'node:url';

let bad = 0;
const ok = (c, m) => { console.log(`  ${c ? 'ok  ' : 'ÉCHEC'} ${m}`); if (!c) bad++; };

const W = 1280, H = 720;
let frameI = 0;
function fakeCtx() {
  const g = {
    globalAlpha: 1, fillStyle: '', strokeStyle: '', lineWidth: 1, lineCap: '', lineJoin: '', font: '', textAlign: '', textBaseline: '',
    clearRect() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, closePath() {}, fill() {}, save() {}, restore() {},
    translate() {}, rotate() {}, scale() {}, strokeText() {}, fillText() {},
    createRadialGradient() { return { addColorStop() {}, vignette: true }; },
    fillRect(x, y, w, h) {
      if (w >= W && h >= H) frameI += this.globalAlpha * (this.fillStyle && this.fillStyle.vignette ? 0.4 : 1);
    },
  };
  return g;
}
const canvas3d = { style: { filter: '' } };
globalThis.document = { createElement: () => ({ getContext: () => fakeCtx(), width: 0, height: 0 }) };
const host = { prepend() {}, getBoundingClientRect: () => ({ width: W, height: H }) };

const file = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve('public/js/games/course/screenfx.js');
const { createScreenFx } = await import(pathToFileURL(file).href);

// intensité du filtre CSS : inversion = changement total, luminosité au-delà de 1
function filterI(f) {
  let v = 0;
  if (/invert\(1\)/.test(f)) v += 1;
  const b = /brightness\(([\d.]+)\)/.exec(f);
  if (b) v += Math.abs(Number(b[1]) - 1);
  return v;
}
// flashs par seconde (maximum sur une fenêtre glissante d'1 s) : un flash = une paire de variations opposées ≥ 0,1
function maxFlashesPerSecond(series, dt) {
  const rev = [];
  let hi = series[0], lo = series[0], dir = 0;
  for (let i = 1; i < series.length; i++) {
    const v = series[i];
    hi = Math.max(hi, v); lo = Math.min(lo, v);
    if (dir >= 0 && hi - v >= 0.1) { rev.push(i); dir = -1; lo = v; hi = v; }
    else if (dir <= 0 && v - lo >= 0.1) { rev.push(i); dir = 1; hi = v; lo = v; }
  }
  let best = 0;
  for (let a = 0; a < rev.length; a++) {
    let n = 0;
    while (a + n < rev.length && (rev[a + n] - rev[a]) * dt < 1) n++;
    best = Math.max(best, n / 2);
  }
  return best;
}
function run(setup, secs, st = () => ({ boost: 0, mega: false, bomb: 0, speed: 20 }), calm = false) {
  const fx = createScreenFx(host, canvas3d);
  fx.setCalm?.(calm);
  const dt = 1 / 60, series = [];
  setup(fx);
  for (let i = 0; i < secs * 60; i++) {
    frameI = 0;
    fx.frame(dt, st(i * dt));
    series.push(frameI + filterI(canvas3d.style.filter));
  }
  fx.clear();
  if (process.env.DBG) console.log(series.slice(0, 40).map((v) => v.toFixed(2)).join(" "));
  return maxFlashesPerSecond(series, dt);
}

const cases = [
  ['éclair reçu', (fx) => fx.zap(), 1.5],
  ['éclair lancé', (fx) => fx.zapOut(), 1],
  ['explosion de la bombe', (fx) => fx.boom(), 2],
  ['tourbillon (huile, Bougon, caisse)', (fx) => fx.spin(), 1.5],
  ['bouclier qui casse', (fx) => fx.shieldBreak(), 1],
  ['confettis', (fx) => fx.confetti(), 2.5],
];
console.log('Effets plein écran : au plus 3 flashs par seconde');
for (const calm of [false, true]) {
  for (const [name, f, secs] of cases) {
    const n = run(f, secs, undefined, calm);
    ok(n <= 3, `${name}${calm ? ' (effets réduits)' : ''} : ${n} flash(s)/s`);
  }
  const bomb = run(() => {}, 6.5, (t) => ({ boost: 0, mega: false, bomb: Math.max(0, 6 - t), speed: 20 }), calm);
  ok(bomb <= 3, `bombe en main, de 6 s à 0${calm ? ' (effets réduits)' : ''} : ${bomb} flash(s)/s`);
  const mega = run(() => {}, 3, () => ({ boost: 1, mega: true, bomb: 0, speed: 30 }), calm);
  ok(mega <= 3, `méga turbo${calm ? ' (effets réduits)' : ''} : ${mega} flash(s)/s`);
}
console.log(bad ? `\n${bad} échec(s)` : '\nEffets plein écran : tout est bon');
process.exit(bad ? 1 : 0);

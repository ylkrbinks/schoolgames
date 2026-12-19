#!/usr/bin/env node
// Arène : banc du bunny hop et de l'air strafe (sans navigateur, avec le vrai moteur move.js).
//
//   node tools/bench-bhop.mjs                    moteur actuel
//   node tools/bench-bhop.mjs --moteur f.js      un autre move.js (ex. l'ancien, pour un tableau avant/après)
//   node tools/bench-bhop.mjs --json f           enregistre aussi les mesures
//   node tools/bench-bhop.mjs --trace f          vitesse de chaque pas du « bon joueur » (pour une courbe)
//
// Sur une dalle plate et vide : 1 s de course (Z), puis Espace maintenu pendant 10 sauts.
// En l'air, on alterne A et D à chaque saut, et la souris tourne du même côté :
//   - « sans souris »   : regard fixe (A/D seuls) ;
//   - « joueur moyen »  : la souris vise le bon angle mais ne tourne pas plus vite que 90 °/s (un quart de tour par seconde) ;
//   - « très bon joueur » : angle parfait à chaque pas (souris illimitée).
// Mesures : vitesse horizontale après 3 sauts, max, et moyenne sur les 10 sauts (m/s, et en × vitesse de course).
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));
const { MOVE, FIXED_DT, createMover } = await import(args.moteur ? pathToFileURL(resolve(args.moteur)).href : '../public/js/games/fps/move.js');

const map = { boxes: [[-400, -1, -400, 400, 0, 400, 'sol']], bounds: [-400, -400, 400, 400], spawns: { ffa: [[0, 0, 0]] } };
const RUN = MOVE.speed; // arme à 1,0 (fusil d'assaut)
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export function run(style, hops = 10) {
  const mv = createMover(map);
  const st = { pos: [0, 0.001, 0], vel: [0, 0, 0], grounded: false, crouch: false, slideT: 0, slideCd: 0, slideReady: true, moonT: 0, groundT: 0, jumpBuf: 0, eyeOffset: 0 };
  const inp = { f: true, b: false, l: false, r: false, jump: false, crouch: false, jumpPress: false, canMove: true, alive: true, over: false, yaw: 0, wspeed: 1, adsMove: 1, adsK: 0, ads: false };
  for (let i = 0; i < 60; i++) mv.step(st, inp); // élan au sol
  let n = 0, side = -1, sum = 0, steps = 0, max = 0, at3 = 0;
  const trace = [];
  inp.f = false; inp.jump = true;
  for (let i = 0; i < 60 * 20 && n <= hops; i++) {
    inp.r = side > 0; inp.l = side < 0;
    if (style !== 'sans souris') {
      // Angle idéal : la direction voulue (A ou D) perpendiculaire à la vitesse, du côté où l'on tourne.
      const vx = st.vel[0], vz = st.vel[2];
      const wx = side > 0 ? -vz : vz, wz = side > 0 ? vx : -vx; // vitesse tournée de 90°
      const rx = side * wx, rz = side * wz; // vecteur « droite » du regard
      const want = Math.atan2(-rz, rx);
      const d = wrap(want - inp.yaw), lim = style === 'joueur moyen' ? (90 * Math.PI / 180) * FIXED_DT : Infinity;
      inp.yaw = wrap(inp.yaw + Math.max(-lim, Math.min(lim, d)));
    }
    const vy = st.vel[1];
    mv.step(st, inp);
    const sp = Math.hypot(st.vel[0], st.vel[2]);
    if (vy <= 0 && st.vel[1] > 0) { // décollage : nouveau saut, on change de côté
      side = -side;
      if (n++ === 3) at3 = sp;
    }
    if (n >= 1) { max = Math.max(max, sp); sum += sp; steps++; trace.push(+sp.toFixed(3)); }
  }
  return { max, mean: sum / steps, at3, hops: n, trace };
}

const fmt = (v) => v.toFixed(2).replace('.', ',');
const res = {};
console.log(`Moteur : ${args.moteur || 'actuel'} — vitesse de course ${fmt(RUN)} m/s`);
console.log(`  ${'scénario'.padEnd(18)} ${'après 3 sauts'.padStart(16)} ${'max'.padStart(16)} ${'moy. 10 sauts'.padStart(16)}`);
for (const style of ['sans souris', 'joueur moyen', 'très bon joueur']) {
  const r = run(style);
  res[style] = { apres3: +r.at3.toFixed(3), max: +r.max.toFixed(3), moyenne: +r.mean.toFixed(3), sauts: r.hops };
  const c = (v) => `${fmt(v)} (×${fmt(v / RUN)})`.padStart(16);
  console.log(`  ${style.padEnd(18)} ${c(r.at3)} ${c(r.max)} ${c(r.mean)}`);
  if (args.trace && style === 'très bon joueur') writeFileSync(args.trace, JSON.stringify(r.trace));
}
if (args.json) writeFileSync(args.json, JSON.stringify(res, null, 2));

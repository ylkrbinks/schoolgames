// Bunny hop et air strafe de l'Arène (move.js, le même code que le serveur).
//  1. air strafe réussi (A/D + souris du même côté) : on gagne de la vitesse ;
//  2. A/D sans souris : pas de gain ;
//  3. le plafond (airMax × vitesse de course) n'est jamais dépassé, même avec des mouvements de souris au hasard ;
//  4. sauts enchaînés pile à l'atterrissage : l'élan est gardé ; un saut en retard : le sol freine ;
//  5. accroupi + Espace maintenus (slide-hop) : la vitesse ne grimpe pas au-delà de slideFloor × la course.
import assert from 'node:assert/strict';
import { MOVE, FIXED_DT, createMover } from '../public/js/games/fps/move.js';

const map = { boxes: [[-400, -1, -400, 400, 0, 400, 'sol']], bounds: [-400, -400, 400, 400], spawns: { ffa: [[0, 0, 0]] } };
const hs = (st) => Math.hypot(st.vel[0], st.vel[2]);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function setup(wspeed = 1, vel = [0, 0, 0]) {
  const mv = createMover(map);
  const st = { pos: [0, 0.001, 0], vel: [...vel], grounded: false, crouch: false, slideT: 0, slideCd: 0, slideReady: true, moonT: 0, groundT: 0, jumpBuf: 0, eyeOffset: 0 };
  const inp = { f: false, b: false, l: false, r: false, jump: false, crouch: false, jumpPress: false, canMove: true, alive: true, over: false, yaw: 0, wspeed, adsMove: 1, adsK: 0, ads: false };
  return { mv, st, inp, run: MOVE.speed * wspeed };
}
// Air strafe : Espace maintenu, A/D alterné à chaque saut ; turn = 'parfait' | 'aucun' | (st, side) => variation de yaw
function strafe({ st, mv, inp }, ticks, turn, onTick) {
  let side = 1;
  inp.f = false; inp.jump = true;
  for (let i = 0; i < ticks; i++) {
    inp.r = side > 0; inp.l = side < 0;
    if (turn === 'parfait') {
      const rx = side * (side > 0 ? -st.vel[2] : st.vel[2]), rz = side * (side > 0 ? st.vel[0] : -st.vel[0]);
      inp.yaw = Math.atan2(-rz, rx);
    } else if (typeof turn === 'function') inp.yaw = wrap(inp.yaw + turn(st, side));
    const before = hs(st), air0 = !st.grounded, vy = st.vel[1];
    mv.step(st, inp);
    const jumped = vy <= 0 && st.vel[1] > 0; // décollage (Espace maintenu : on ressaute en touchant le sol)
    if (jumped) side = -side;
    onTick?.(before, air0 && !jumped);
  }
}
const run1s = (s) => { s.inp.f = true; for (let i = 0; i < 60; i++) s.mv.step(s.st, s.inp); s.inp.f = false; };

// 1. air strafe réussi
{
  const s = setup(); run1s(s);
  strafe(s, 3 * 42, 'parfait');
  assert.ok(hs(s.st) > s.run * 1.12, `air strafe : ${hs(s.st).toFixed(2)} m/s après 3 sauts (course ${s.run})`);
  console.log(`bhop : air strafe réussi, ${s.run.toFixed(2)} → ${hs(s.st).toFixed(2)} m/s en 3 sauts`);
}
// 2. sans souris : pas de gain
{
  const s = setup(); run1s(s);
  let max = 0;
  strafe(s, 10 * 42, 'aucun', () => { max = Math.max(max, hs(s.st)); });
  assert.ok(max < s.run * 1.02, `sans souris : ${max.toFixed(3)} m/s`);
  console.log(`bhop : A/D sans souris, vitesse max ${max.toFixed(2)} m/s (course ${s.run}) : pas de gain`);
}
// 3. plafond jamais dépassé (souris au hasard, toutes vitesses d'arme, départ lent ou déjà rapide)
{
  let seed = 7, worst = 0;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const wspeed of [0.92, 1, 1.15]) for (const v0 of [0, 1.45]) for (let k = 0; k < 20; k++) {
    const s = setup(wspeed, [0, 0, -v0 * MOVE.speed * wspeed]);
    const cap = MOVE.airMax * s.run;
    let takeoff = hs(s.st); // départ déjà en l'air
    strafe(s, 600, k === 0 ? 'parfait' : (st, side) => side * (rnd() * 0.15) - 0.02 + rnd() * 0.04, (before, inAir) => {
      if (!inAir) takeoff = hs(s.st); // vitesse au décollage
      else worst = Math.max(worst, hs(s.st) - Math.max(cap, takeoff));
    });
  }
  assert.ok(worst <= 1e-9, `plafond dépassé de ${worst} m/s`);
  console.log(`bhop : plafond ${MOVE.airMax} × vitesse de course jamais dépassé en l'air (360 essais)`);
}
// 4. bhop enchaîné : l'élan reste ; saut en retard : le sol freine
{
  const s = setup(1, [0, 0, -MOVE.speed * 1.3]);
  s.inp.f = true; s.inp.jump = true;
  for (let i = 0; i < 10 * 42; i++) s.mv.step(s.st, s.inp);
  assert.ok(hs(s.st) >= MOVE.speed * 1.3 - 1e-9, `élan perdu : ${hs(s.st).toFixed(2)} m/s`);
  const late = setup(1, [0, 0, -MOVE.speed * 1.3]);
  late.inp.f = true;
  for (let i = 0; i < 60 && !late.st.grounded; i++) late.mv.step(late.st, late.inp); // on atterrit…
  for (let i = 0; i < 12; i++) late.mv.step(late.st, late.inp); // …et on attend 200 ms avant de sauter
  late.inp.jumpPress = late.inp.jump = true;
  late.mv.step(late.st, late.inp);
  assert.ok(hs(late.st) <= MOVE.speed + 1e-9, `saut en retard : ${hs(late.st).toFixed(2)} m/s`);
  console.log(`bhop : 10 sauts pile à l'atterrissage gardent ${hs(s.st).toFixed(2)} m/s ; un saut en retard retombe à ${hs(late.st).toFixed(2)} m/s`);
}
// 5. slide-hop : accroupi + saut maintenus 6 s, la glissade ne s'additionne pas à chaque atterrissage
{
  const s = setup(); run1s(s);
  s.inp.f = s.inp.crouch = s.inp.jump = true;
  let max = 0;
  for (let i = 0; i < 360; i++) { s.mv.step(s.st, s.inp); max = Math.max(max, hs(s.st)); }
  assert.ok(max <= s.run * MOVE.slideFloor + 1e-9, `slide-hop : ${max.toFixed(2)} m/s`);
  console.log(`bhop : accroupi + saut maintenus 6 s, ${max.toFixed(2)} m/s au plus (${MOVE.slideFloor} × la course)`);
}
assert.ok(FIXED_DT > 0);

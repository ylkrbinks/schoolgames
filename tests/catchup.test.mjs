// Turbo : rattrapage (audit #6) — bonus de vitesse plafonné, élastique de l'ordinateur continu.
import { CATCHUP, topBonus, rechargeMul, rubber } from '../public/js/games/course/catchup.js';
import { ITEM_ODDS } from '../public/js/games/course/items.js';

let fails = 0;
const ok = (c, m) => { console.log((c ? '  ok   ' : '  ÉCHEC ') + m); if (!c) fails++; };

ok(topBonus(1) === 0, 'premier : pas de bonus de vitesse');
ok(Math.abs(topBonus(2) - 0.015) < 1e-9 && Math.abs(topBonus(3) - 0.03) < 1e-9, 'bonus +1,5 % par place');
ok(topBonus(6) === 0.06 && topBonus(12) === 0.06, `bonus plafonné à 6 % (place 12 : ${(topBonus(12) * 100).toFixed(1)} %)`);
ok(rechargeMul(1) === 1 && rechargeMul(3) > 1, 'recharge du turbo plus rapide derrière');
let maxStep = 0, lo = Infinity, hi = -Infinity;
for (let d = -1; d <= 1; d += 0.001) {
  maxStep = Math.max(maxStep, Math.abs(rubber(d + 0.001) - rubber(d)));
  lo = Math.min(lo, rubber(d)); hi = Math.max(hi, rubber(d));
}
ok(maxStep <= CATCHUP.rubberK * 0.001 + 1e-9, `élastique continu (plus grand saut ${maxStep.toFixed(4)} pour 0,001 tour ; avant 0,06)`);
ok(lo === CATCHUP.rubberMin && hi === CATCHUP.rubberMax, `élastique borné ${lo} – ${hi}`);
ok(rubber(0) === 1, 'à égalité avec le meilleur humain : vitesse normale');
ok(ITEM_ODDS.mega[2] <= 1.5 && ITEM_ODDS.eclair[2] <= 1.2, 'méga turbo et éclair moins généreux pour les derniers');

console.log(fails ? `\n${fails} vérification(s) en échec` : '\nRattrapage : tout est bon');
process.exit(fails ? 1 : 0);

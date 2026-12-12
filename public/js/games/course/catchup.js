// Turbo : rattrapage des derniers, mêmes réglages pour le client, le serveur et le diagnostic.
// Avant l'audit (#6) : +3 %/place jusqu'à 12 % de vitesse max, élastique de l'ordinateur en marches
// (0,86 / 0,94 / 1 / 1,04 / 1,08) qui faisait des à-coups de vitesse au passage d'un seuil.
export const CATCHUP = {
  topPerPlace: 0.015,     // vitesse max des humains : +1,5 % par place derrière le premier…
  topMax: 0.06,           // … 6 % au plus
  rechargePerPlace: 0.15, // recharge du turbo : +15 % par place
  rubberDead: 0.06,       // ordinateur : à moins de 0,06 tour du meilleur humain, il roule à son niveau…
  rubberK: 0.5,           // … au-delà, vitesse × (1 − k × (avance − 0,06)), en tours…
  rubberMin: 0.86,        // … sans descendre sous 0,86…
  rubberMax: 1.08,        // … ni monter au-dessus de 1,08
};
// réglage à chaud pour le diagnostic (Node seulement) : TURBO_CATCHUP='{"rubberK":0.3}' npm run diag
try { const o = globalThis.process?.env?.TURBO_CATCHUP; if (o) Object.assign(CATCHUP, JSON.parse(o)); } catch { /* ignoré */ }
// bonus de vitesse max à la place `rankPos` (1 = premier)
export const topBonus = (rankPos) => Math.min(CATCHUP.topMax, CATCHUP.topPerPlace * Math.max(0, (rankPos || 1) - 1));
// multiplicateur de recharge du turbo
export const rechargeMul = (rankPos) => 1 + CATCHUP.rechargePerPlace * Math.max(0, (rankPos || 1) - 1);
// élastique de l'ordinateur, continu : d = avance (en tours) sur le meilleur humain, négative s'il est derrière
export const rubber = (d) => {
  const e = Math.sign(d) * Math.max(0, Math.abs(d) - CATCHUP.rubberDead); // zone neutre, toujours continu
  return Math.min(CATCHUP.rubberMax, Math.max(CATCHUP.rubberMin, 1 - CATCHUP.rubberK * e));
};

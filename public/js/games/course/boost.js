// Turbo : économie du boost (touche Maj), mêmes réglages pour le joueur, l'ordinateur et le diagnostic.
// Audit #5 : avant, une charge toutes les 4 s pour 1,3 s de turbo (jusqu'à 32 % du temps avec Maj seule,
// 31–40 % mesuré avec les plaques et les objets). Maintenant une charge toutes les 8 s, et les mini-turbos des
// dérapages remplissent la jauge (le violet, le plus long à charger, rapporte nettement plus).
export const BOOST = {
  max: 3,                     // charges au plus
  recharge: 8,                // s par charge (avant 4)
  time: 1.3,                  // s de turbo par charge
  driftFeed: [0.1, 0.25, 0.5], // charge gagnée à la sortie d'un dérapage bleu / orange / violet
};
// charge gagnée par un mini-turbo de `secs` secondes (palier retrouvé d'après TUNING.tierBoost)
export function driftFeed(tierBoost, secs) {
  const i = tierBoost.indexOf(secs);
  return i < 0 ? 0 : BOOST.driftFeed[i] || 0;
}

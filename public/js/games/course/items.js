// Turbo : tirage des objets des cubes surprise (sans dépendance, testé par tests/items.test.mjs).
// Chances de tirage selon la place : [en tête, au milieu, derniers]. Tous les objets peuvent tomber
// à toutes les places ; les malus tombent surtout sur ceux qui mènent (≈ 19 % en tête, 8 % derniers).
export const ITEM_ODDS = {
  turbo: [3, 3, 2], triple: [1, 2, 3], mega: [0.5, 1, 1.5], huile: [3, 2, 1], eclair: [0.3, 0.8, 1.2], bouclier: [2, 2, 1],
  banane: [2, 2, 1.5], carapace: [2.5, 2.5, 2], chercheuse: [0.8, 1.5, 1.5], royale: [0.1, 0.25, 0.6], // commune, moins rare, rare (course/rocket.js)
  encre: [1.5, 1, 0.5], bombe: [1, 1, 0.5],
};
// Le même objet revient moins souvent : chances × 0,2 pour le dernier tiré, × 0,5 pour l'avant-dernier.
export function pickItem(col, solo, recent = [], rnd = Math.random) {
  const pool = Object.entries(ITEM_ODDS).map(([k, w]) => {
    let p = solo && k === 'eclair' ? 0 : w[col];
    if (recent[0] === k) p *= 0.2;
    else if (recent[1] === k) p *= 0.5;
    return [k, p];
  });
  let x = rnd() * pool.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of pool) { x -= w; if (x < 0) return k; }
  return 'turbo';
}

// Chromo : joueurs de l'ordinateur. Choix d'une carte (fonction pure, testée dans tests/cartes-bot.test.mjs).
// Ils jouent comme quelqu'un de raisonnable : la couleur dont ils ont le plus, les cartes d'attaque quand le
// suivant va bientôt gagner, et ils gardent les Caméléons pour la fin.

export const BOT_NAMES = ['Pixel', 'Boulon', 'Gadget', 'Tournevis', 'Bidule', 'Ressort', 'Cosinus'];
const COLORS = ['r', 'b', 'v', 'j'];
const isWild = (card) => card.v === 'w' || card.v === 'w4';

// couleur la plus présente dans la main (hors Caméléons) ; égalité ou main vide : au hasard
export function bestColor(hand, rnd = Math.random) {
  const n = { r: 0, b: 0, v: 0, j: 0 };
  for (const c of hand) if (!isWild(c)) n[c.c]++;
  const max = Math.max(...Object.values(n));
  const top = COLORS.filter((c) => n[c] === max);
  return top[Math.floor(rnd() * top.length)];
}

// Renvoie { card, color } (color seulement pour un Caméléon) ou null s'il faut piocher.
// st = { top, color, nextCount (cartes du joueur suivant), players (nombre de joueurs) }
export function chooseCard(hand, st, rnd = Math.random) {
  const ok = hand.filter((c) => isWild(c) || c.c === st.color || c.v === st.top.v);
  if (!ok.length) return null;
  const danger = st.nextCount <= 2; // le suivant va bientôt gagner : on l'attaque
  const count = (col) => hand.filter((c) => c.c === col && !isWild(c)).length;
  let best = null, bestS = -Infinity;
  for (const c of ok) {
    let s = rnd() * 0.8; // un peu de hasard : pas toujours le même coup
    if (isWild(c)) s -= hand.length > 2 ? 4 : 0; // on garde les Caméléons pour la fin
    else s += count(c.c) * 0.6 + (c.c === st.color ? 0.5 : 0);
    if (c.v === 'd2') s += danger ? 6 : 1;
    if (c.v === 'w4') s += danger ? 8 : 0;
    if (c.v === 's') s += danger ? 5 : 1;
    if (c.v === 'i') s += danger && st.players > 2 ? 3 : 0.5;
    if (/^\d$/.test(c.v)) s += Number(c.v) * 0.05; // se débarrasser des gros chiffres d'abord
    if (s > bestS) { bestS = s; best = c; }
  }
  const rest = hand.filter((c) => c !== best);
  return { card: best, color: isWild(best) ? bestColor(rest, rnd) : undefined };
}

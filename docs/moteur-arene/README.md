# Arène — moteur de déplacement : avant / après

Branche `refonte-moteur-arene` (créée depuis `refonte-da`). Mesures : `npm run bench-arene` (sortie complète dans
`bench.txt`, valeurs dans `bench.json`) et le test navigateur `tests/arene-net.test.cjs`.
« Avant » = anciens algorithmes, gardés à l'identique dans `tools/bench-legacy.mjs`.

| Mesure | Avant | Après |
|---|---|---|
| À-coup de caméra en course à 60 / 144 / 240 i/s | 0 % | 0 % |
| État de la simulation à chaque pas, identique à 60/144/240 i/s | oui | oui |
| Escalier : la caméra redescend en montant, 60 / 144 / 240 i/s | 12,2 / 24,8 / 27,1 cm | 0,6 / 0,3 / 0,2 cm |
| Corrections visibles du joueur local, latence 50 / 100 / 150 ms + gigue (banc) | 0 (le serveur ne vérifiait rien) | 0 (le serveur rejoue tout) |
| Idem dans un vrai navigateur (`arene-net.test.cjs`) | — | 0 / 0 / 0, écart serveur-navigateur à l'arrêt 0 m |
| Triche : traverser un mur fin de 1,5 m | accepté | impossible |
| Triche : horloge accélérée ×2 (distance gardée, 100 % = honnête) | 201 % | 103 % |
| Autres joueurs : irrégularité de la vitesse affichée, 50 / 100 / 150 ms | 37,1 / 40,6 / 40,4 % | 2,3 / 2,4 / 2,5 % |
| Autres joueurs : pire à-coup d'une image à l'autre, 50 / 100 / 150 ms | 95 / 149 / 120 % | 7,8 / 9,4 / 7,8 % |
| Autres joueurs : téléportations | 0 | 0 |
| Souris : coup de poignet 80 k comptes/s à 60 Hz, événements retenus | 1 sur 3 (16,7 ms de retard) | 0 |
| Joueurs coincés / pas dans un bloc, 7 cartes × 43 200 pas | 0 / 0 | 0 / 0 |

## Captures

- `vitesse-autres-joueurs.svg` : vitesse affichée d'un adversaire qui court à vitesse constante (latence 100 ms).
  Rouge = avant (paliers de 0 à 12 m/s), vert = après (7,5 m/s ± 0,3).
- `arene-latence-100ms.jpg` : partie d'entraînement, latence 100 ms ± 20 ms simulée dans la page, panneau de mesure
  (F8) ouvert : 0 correction de position et d'angle. Rendu logiciel (SwiftShader, ~7 i/s) : la fluidité réelle sur
  une vraie carte graphique n'a pas pu être vue.

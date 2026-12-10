# Journal de progression — nuit Arène + voiture

Branche de travail : `auto/nuit-arene-voiture` (jamais `main`, aucun déploiement Render).
La branche est aussi poussée sur GitHub (`ylkrbinks/schoolgames`, branche du même nom) pour pouvoir reprendre
si le conteneur est recyclé. Ce n'est pas la production : Render déploie `main`, et uniquement à la main.

Reprise automatique : tâche planifiée « Reprise nuit Arène + voiture » (tous les jours vers 3h30 heure de Paris,
dans cette même session). À annuler quand tout est terminé.

## Statut

| Tâche | Statut |
|---|---|
| A — souris : mesures, cause, correctif, test | fait (revue en cours) |
| B0 — propositions des 7 cartes | à faire |
| B1 — Station | à faire |
| B2 — Skatepark | à faire |
| B3 — Médina | à faire |
| B4 — Lagon | à faire |
| B5 — Sommet | à faire |
| B6 — Temple | à faire |
| B7 — Ville | à faire |
| C1 — drift | à faire |
| C2 — circuit 1 | à faire |
| C2 — circuit 2 | à faire |
| C2 — circuit 3 | à faire |
| Revue finale | à faire |

## A — souris de l'Arène : fait

### Mesures (navigateur sans écran, rendu logiciel SwiftShader)
Outil : mode debug `?perf` dans l'adresse, ou **F8** en jeu (F9 = journal dans la console). Il affiche : temps de frame,
frames > 33 ms et > 100 ms, long tasks, movementX/Y (min/max, pics, écart entre événements), événements par frame,
corrections serveur (position / angle), shaders compilés pendant la partie, ramasse-miettes et allocations.

| Mesure | Avant | Après |
|---|---|---|
| Corrections d'angle par le serveur | 0 | 0 (vérifié par test) |
| Corrections de position par le serveur | 0 | 0 |
| Shaders compilés en pleine partie, de façon bloquante | 1 (armes, ~2 s après l'arrivée) | 0 (compilation en tâche de fond + vrai dessin de chauffe) |
| Objets qui pouvaient compiler un shader au moment d'entrer dans le champ | train, adversaires arrivés en cours de partie, effets, objets cachés | aucun : tout est dessiné une fois au chargement |
| Mouvement rapide de 3 × 900 comptes | **jeté** (seuil fixe de 500) | conservé (2710/2710) |
| Saut parasite isolé de 3000 comptes | jeté | jeté |
| Créations de matériaux par tir | 1 traçante + 5-6 étincelles (créées puis détruites) | 0 (objets réutilisés) |
| Pics de movementX observés pendant un balayage régulier | 0 | 0 |
| Appels de dessin par frame (selon la carte) | 221 à 1084 | inchangé ici : traité en partie B |

Les temps de frame mesurés ici (~100 ms) viennent du rendu logiciel sans carte graphique : ils ne reproduisent pas le gel
d'1 s. **À valider à la main sur ton PC avec F8** (voir plus bas).

### Causes vérifiées une par une
- a. Vue écrasée par le serveur : **non confirmée**. Aucun message serveur ne touche aux angles (compteur à 0, test automatique).
- b. Angles appliqués dans la boucle réseau : **non**. L'envoi (33 ms) ne fait que lire les angles.
- c. Pointer Lock : **confirmée en partie**. Pas de mouvement brut demandé, pas de garde contre le delta parasite juste
  après la capture. Corrigé : `pointermove`, `{ unadjustedMovement: true }` (repli automatique), premier événement après
  la capture ignoré, état remis à zéro à la perte ou à la reprise du verrou.
- d. Thread principal bloqué : **confirmée**. Compilations de shaders au premier dessin d'un objet (train, nouvel
  adversaire, effets, armes) : sous Windows (ANGLE/Direct3D), c'est le gel typique de 0,2 à 1 s, au moment où l'objet
  entre dans le champ… donc pendant un balayage. C'est la cause la plus probable du symptôme. Corrigé : chauffe par un vrai
  dessin de toute la scène (objets cachés et hors champ compris) dans 1 pixel, après une compilation non bloquante.
- e. Rejet des gros movementX : **confirmée**. Le seuil fixe de 500 jetait les vrais mouvements rapides (et le mouvement
  accumulé après un blocage). Remplacé par un filtre adaptatif : un pic n'est jeté que s'il est isolé et dans un autre sens.
- f. Lissage de la rotation : **non** (rotation directe, confirmée par le test : chaque image tourne exactement de la même valeur).
- g. Allocations : **confirmée**. Matériaux créés et détruits à chaque tir. Corrigé par des pools (traçantes, étincelles,
  impacts, douilles). Reste : ~0,5 Mo/s d'allocations dans les collisions (petits nombres), sans effet visible.
- h. Onglet / rendu : redimensionnements = 0 en jeu, pixel ratio ≤ 1,5 : **non confirmée**. Le nombre d'appels de dessin
  (jusqu'à 1 084 par frame) est trop élevé : il sera réduit par la refonte des cartes (B).

### Architecture après correctif
Événement souris → simple addition des déplacements. Chaque frame : `applyLook()` applique la somme à la vue, puis la
physique. Le réseau envoie les angles sans jamais les recevoir en retour. Aucun travail lourd dans les événements.

### Fichiers touchés
- `public/js/games/fps.js` (souris, chauffe des shaders, pools d'effets, réglage « Mouvement brut »)
- `public/js/games/fps/perfdebug.js` (nouveau : mode debug)
- `public/js/games/fps/shared.js` (blocs de collision tous de même forme)
- `tests/mouse.test.cjs`, `tests/collisions.test.mjs`, `tests/run.mjs`, `package.json` (`npm test`)

### Tests
- `node tests/mouse.test.cjs` : 10/10 (vue linéaire au pixel près, 0 correction serveur, filtre de pics, vrai balayage).
- `node tests/collisions.test.mjs` : 0 problème sur les 7 cartes.
- Mouvement (glissade, saut, bhop, chute) : valeurs identiques à avant.

### À valider à la main
- Jouer avec **F8** affiché : « >100 ms » doit rester à 0 pendant les balayages, « shaders +N en jeu » ne doit plus
  augmenter après les premières secondes.
- Paramètres → Contrôles → « Mouvement brut » : activé par défaut. Si la souris te paraît différente, tu peux le couper.

## Décisions prises à ta place

- Mode autonome : pas d'attente de « suivante », ni de capture validée avant commit (consigne prioritaire de la nuit).

## Commit stable de référence

- Départ : `83076f0` (main).

## Problèmes ouverts / prochaines actions

- A : revue indépendante du diff en cours.
- B : propositions des 7 cartes, puis refonte.

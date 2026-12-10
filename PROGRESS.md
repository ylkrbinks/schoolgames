# Journal de progression — nuit Arène + voiture

Branche de travail : `auto/nuit-arene-voiture` (jamais `main`, aucun déploiement Render).
La branche est aussi poussée sur GitHub (`ylkrbinks/schoolgames`, branche du même nom) pour pouvoir reprendre
si le conteneur est recyclé. Ce n'est pas la production : Render déploie `main`, et uniquement à la main.

Reprise automatique : tâche planifiée « Reprise nuit Arène + voiture » (tous les jours vers 3h30 heure de Paris,
dans cette même session). À annuler quand tout est terminé.

## Statut

| Tâche | Statut |
|---|---|
| A — souris : mesures, cause, correctif, test | fait + revue indépendante (7 points corrigés) |
| B — nouveau rendu stylisé des 6 cartes en plein air | fait |
| B — abris placés de façon fixe (fin du remplissage au hasard) | fait |
| B — Lagon : tour et toits redevenus accessibles | fait |
| B — test « passages et points d'apparition dégagés » | fait (7/7 cartes) |
| B — Station : nouveau style | non fait (garde son rendu actuel, voir problèmes ouverts) |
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

## A — revue indépendante (sous-agent) : corrigé
- La chauffe des shaders pouvait retirer l'arme affichée de la scène : corrigé (l'arme en main n'est jamais touchée).
- Test souris instable (réapparition au milieu d'un balayage) : relancé jusqu'à 2 fois si une réapparition le fausse.
- La chauffe était lancée avant la compilation en tâche de fond : elle attend maintenant la fin de compileAsync.
- Plus de chauffe complète à chaque arrivée de joueur (l'avatar factice chauffe déjà ses shaders).
- Filtre de pics : seuil abaissé (0,3 → 0,1 × médiane) pour ne plus avaler un vrai « flick ».
- Capture de la souris : repli automatique sans mouvement brut si le navigateur le refuse (plus besoin de 2e clic).
- Journal de débogage F8 : la ligne « notes » n'est plus vide.

## B — refonte visuelle des cartes : fait

Ton message : « les graphismes actuels sont mauvais (plats, vides ou surchargés, sans identité) … choisis un style
stylisé assumé ». Choix : **low-poly coloré, éclairage soigné, contours dessinés**.

### Ce qui a changé
- `public/js/games/fps/world.js` réécrit : tout le décor fixe est fusionné en quelques maillages par zone de 40 m
  et par motif (couleurs dans les sommets). Ombrage « peint » (pied des murs plus sombre, dessous sombre),
  ombres de contact au sol (sous les objets, au pied des murs), liserés clairs sur les plateformes, bandes
  lumineuses d'accent, soubassements de couleur sur les murs, contours en coque inversée (coupés en qualité
  basse), ciel en dégradé avec soleil, brume légère, un seul soleil à ombres + lumière du ciel.
  Objets refaits en formes simples à facettes (caisses à cadre, tonneaux cerclés, jarres, charrettes, étals à
  rayures, bateaux, palmiers, sapins enneigés, colonnes, idole aux yeux lumineux, voitures, bus, lampadaires…).
- `public/js/games/fps/looks.js` (nouveau) : palette de 4 couleurs par carte (dominante, 2 secondaires, accent
  vif réservé aux repères), ciel, brume, soleil, contours, motifs par matériau.
  Skatepark béton/turquoise/corail/jaune · Médina ocre/terre cuite/bleu/turquoise · Lagon sable/vert/bois/rose ·
  Sommet neige/bois/ardoise/rouge · Temple mousse/jungle/terre/or · Ville béton/brique/bleu/jaune taxi.
- `shared.js` : `fillProps` (abris au hasard) remplacé par `coverProps` : grille fixe en quinconce, un petit
  ensemble composé (grand abri + petit, muret, ou objet du thème) uniquement sur les nœuds sans abri à moins de
  4,5 m, loin des murs (2,2 m) et des points d'apparition.
- Lagon : la tour est maintenant agrandie avec la carte (la pente en bois la touche à nouveau, avant il y avait
  2,25 m de vide) ; les caisses pour monter sur les toits touchent de nouveau les murs.
- `fps.js` : la qualité basse coupe les contours (`world.setQuality`).

### Mesures avant / après (appels de dessin d'une image, ombres comprises)
| Carte | Avant | Après |
|---|---|---|
| Skatepark | 966 | 61–82 |
| Médina | 990 | 116–130 |
| Lagon | 1084 | 142 |
| Sommet | 843 | 123 |
| Temple | 221 | 153–168 |
| Ville | 539 | 275 |

Densité d'objets : 1 petit objet pour 52 à 80 m² selon la carte (règle demandée : au plus 1 pour 36 m²).

### Tests
- `tests/passages.test.mjs` (nouveau) : chaque point d'apparition est dégagé (disque de 0,6 m de rayon, donc
  1,2 m de large) et relié à tous les autres ; toute zone de sol de plus de 4 m² est atteignable. 7/7 cartes OK
  (le Lagon échouait avant la correction de la tour).
- `tests/collisions.test.mjs` : 7/7 cartes OK. `tests/mouse.test.cjs` : 11/11.
- Captures à chaque point d'apparition des 6 cartes (rendu logiciel) relues une par une.

### À valider à la main
- L'allure générale sur un vrai écran (les captures sont en rendu logiciel, 960×540).
- Qualité basse : plus de contours, doit rester lisible.
- Les nouveaux abris des grandes cartes (Lagon, Temple, Médina, Sommet, Skatepark) : rien ne doit gêner un passage.

## Décisions prises à ta place

- Mode autonome : pas d'attente de « suivante », ni de capture validée avant commit (consigne prioritaire de la nuit).
- B : style stylisé low-poly coloré plutôt que réaliste (suite à ton message). Palettes choisies par moi (ci-dessus).
- B : les abris sont posés par une règle fixe (grille en quinconce) plutôt qu'un par un à la main : même résultat
  à chaque chargement, et ça reste juste si une carte change de taille. La Ville garde son placement actuel (déjà fixe).
- B : la Station Fantôme (rendu à part, `station.view.js`) n'a pas été refaite cette nuit, faute de temps :
  priorité donnée à la voiture (C1, C2).

## Commit stable de référence

- Départ : `83076f0` (main).
- A + revue : `e06b6aa`.
- B : voir le dernier commit « Arène : abris fixes… ».

## Problèmes ouverts / prochaines actions

- Station Fantôme : à passer au même style (palette + contours) plus tard.
- Reprise à partir de : C1 (drift).

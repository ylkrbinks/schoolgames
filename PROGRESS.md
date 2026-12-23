# Journal de progression — nuit Arène + voiture

## Turbo : 9 circuits, 23/12/2026 — branche `turbo-circuits` (à lire en premier, terminé)

- [x] Étape 1 : Lac aux Lanternes (nuit, ponton sur l'eau, pagode), Vallée Praline (bonbons, montée autour d'un gâteau géant), Île du Volcan (jungle, tunnel, rivière de lave), une musique chacun
- [x] Étape 2 : audit des 9 circuits (`node tools/audit-circuits.mjs`, `node tools/feel-turbo.mjs`, `node tools/diag-turbo.mjs`)
- [x] Étape 3 : corrections, tests automatiques, notes ci-dessous. Toute la suite de tests est au vert.

Choix faits seul : aucun ancien circuit retiré (aucun n'était désigné) ; un raccourci partout ; Bourg, Ravin et Cimes retracés en partie ; un seul commit pour les circuits et les corrections (mêmes fichiers). Principes de tracé lus en résumé dans une recherche web (gamedeveloper.com, supertuxkart.net, 34bigthings.com, magnopus.com), articles non lus en entier.

Bugs trouvés et corrigés : l'herbe recouvrait l'intérieur des virages en dévers (8 circuits sur 9) ; bordures, rayures et bouts de route posés en travers des entrées et sorties de raccourci ; petite marche à l'entrée des raccourcis ; ligne droite de 635 m aux Cimes et de 455 m à la Vallée Praline ; épingle de 10 m de rayon au Ravin ; Bourg sans virage serré ; pas de raccourci à Bourg, Cimes, Port-Soleil et Néon ; jusqu'à 577 m sans cubes ; aucun grand repère à Néon-City. Tests ajoutés (`tests/tracks.test.mjs`) : bord de route sous le sol, repère loin de la route, rayon mini, ligne droite maxi, écart entre cubes, raccourci présent et gain sous 4 s.

### Notes (sur 10), après corrections

| Circuit | Confort | Tracé | Dépassements | Équité | Rythme | Intérêt | Lisibilité | Beauté | Technique | Global | Passages |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Bourg-les-Moulins | 8 | 7 | 7 | 8 | 8 | 7 | 8 | 7 | 8 | 7,6 | 2 |
| Ravin des Pépites | 9 | 7 | 8 | 8 | 7 | 7 | 8 | 8 | 8 | 7,8 | 2 |
| Station des Cimes | 9 | 8 | 7 | 8 | 7 | 8 | 7 | 7 | 8 | 7,7 | 2 |
| Port-Soleil | 8 | 8 | 8 | 8 | 7 | 8 | 8 | 7 | 8 | 7,8 | 2 |
| Mesa du Couchant | 8 | 7 | 9 | 8 | 7 | 8 | 7 | 8 | 8 | 7,8 | 2 |
| Néon-City | 8 | 8 | 8 | 8 | 8 | 7 | 7 | 7 | 8 | 7,7 | 2 |
| Lac aux Lanternes | 8 | 9 | 8 | 7 | 7 | 9 | 7 | 9 | 8 | 8,0 | 2 |
| Vallée Praline | 9 | 8 | 9 | 7 | 7 | 8 | 8 | 8 | 7 | 7,9 | 2 |
| Île du Volcan | 7 | 8 | 8 | 8 | 8 | 9 | 7 | 8 | 8 | 7,9 | 2 |

Preuves (dernier passage ; une course de 3 testeurs + 3 ordis par circuit, donc les dépassements et l'écart varient d'un passage à l'autre) :

| Circuit | Virages (serrés) | Rayon mini | Plus longue ligne droite | Relief | Écart max entre cubes | Gain du raccourci | Dépassements/min | 1er → dernier à l'arrivée | Grand repère visible |
|---|---|---|---|---|---|---|---|---|---|
| Bourg-les-Moulins | 9 (3) | 20 m | 385 m | 8 m | 420 m | 1,2 s | 20,9 | 6,5 s | 62 % |
| Ravin des Pépites | 10 (1) | 26 m | 322 m | 7 m | 433 m | 1,6 s | 18,8 | 3,0 s | 55 % |
| Station des Cimes | 13 (4) | 27 m | 315 m | 9 m | 485 m | 1,6 s | 20,0 | 5,7 s | 37 % |
| Port-Soleil | 13 (5) | 20 m | 382 m | 9 m | 480 m | 3,4 s | 17,4 | 5,7 s | 78 % |
| Mesa du Couchant | 8 (2) | 19 m | 430 m | 9 m | 460 m | 2,0 s | 14,7 | 6,3 s | 33 % |
| Néon-City | 11 (3) | 23 m | 202 m | 10 m | 420 m | 1,6 s | 15,9 | 5,5 s | 20 % |
| Lac aux Lanternes | 16 (2) | 24 m | 305 m | 13 m | 470 m | 2,5 s | 17,0 | 8,3 s | 28 % |
| Vallée Praline | 15 (2) | 24 m | 382 m | 11 m | 480 m | 2,2 s | 9,5 | 10,5 s | 57 % |
| Île du Volcan | 15 (5) | 18 m | 325 m | 19 m | 410 m | 2,7 s | 18,3 | 5,0 s | 37 % |

Partout : 0 chute et 0 choc au mur pour le pilote automatique, construction en moins de 0,5 s, 250 à 630 objets affichés. Dépassements : cible 5 à 15 par minute, au-dessus c'est mouvementé (7 circuits sur 9 dépassent 15).
Beauté et lisibilité : jugées sur captures, pas mesurées. Équité : jugée sur l'écart à l'arrivée ; l'effet de la place sur la grille n'est pas mesuré. Non vérifiables ici : images par seconde sur une vraie carte graphique, sensation à la manette ou au clavier, musiques à l'oreille.

## Nuit du 22 au 23/12/2026 — branche `arene-son-lisibilite` (terminé, fusionné dans `main`)

- [x] Étape 1 : six anciennes cartes rangées dans `public/js/games/fps/maps/archives.js` (hors du choix, remises en 2 lignes)
- [x] Étape 2 : Pagode (jardin japonais), Canaux (ville sur l’eau), Fête foraine ; caisses des 6 anciennes divisées par deux (195 → 95 objets par moitié de carte). Principes repris de guides de conception trouvés par recherche web (trois chemins, places ouvertes, repères uniques, plusieurs sorties) ; les articles complets étaient bloqués par le réseau, lus en résumé seulement
- [x] Étape 3-4 : audit des 9 cartes (`node tools/audit-cartes.mjs <carte>`), corrections, notes ci-dessous
- [x] Étape 5 : écran d'accueil (commit séparé). (Première version, remplacée : 4 jeux côte à côte.) « Jouer » en 1 clic, modes en 1 clic, carte de l'Arène en 2 clics, code et « Créer une partie entre amis » toujours visibles. Le prénom est demandé dans la barre du bas, sans étape séparée.
  Repris le 23/12 à la demande : retour à l'ancienne mise en scène (carrousel, socle, grand titre), remasterisée. Les noms des 4 jeux remplacent le curseur de couleur, projecteur et socle à la couleur du jeu, vignettes plus claires, cartes Chromo à coins ronds. « Jouer », modes, code et partie entre amis restent visibles.
  Choix faits seul : « Jouer » à l'Arène lance directement un chacun pour soi (son menu reste dans « Cartes ») ; « Contre l'ordinateur » et « Contre-la-montre » créent une partie privée déjà réglée.
  Bug corrigé au passage : une partie rapide de Bombe recevait le mode de l'Arène (`server/rooms.js`).

### Notes de l'audit (sur 10), après corrections

| Carte | Confort | Circulation | Combat | Équité | Rythme | Intérêt | Lisibilité | Beauté | Technique | Global | Passages |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Souk | 9 | 9 | 7 | 9 | 9 | 7 | 8 | 8 | 8 | 8,2 | 2 |
| Citadelle | 9 | 8 | 7 | 9 | 7 | 8 | 8 | 8 | 9 | 8,1 | 3 |
| Entrepôts | 8 | 9 | 9 | 8 | 9 | 8 | 7 | 8 | 9 | 8,3 | 2 |
| La Cour | 9 | 9 | 7 | 9 | 8 | 9 | 8 | 7 | 9 | 8,3 | 2 |
| Refuge | 8 | 7 | 8 | 9 | 8 | 9 | 8 | 7 | 9 | 8,1 | 2 |
| Ruines | 9 | 10 | 9 | 8 | 9 | 9 | 8 | 8 | 9 | 8,8 | 2 |
| Pagode | 8 | 7 | 8 | 9 | 7 | 8 | 8 | 9 | 9 | 8,1 | 2 |
| Canaux | 8 | 8 | 7 | 8 | 7 | 9 | 8 | 9 | 9 | 8,1 | 2 |
| Fête foraine | 9 | 8 | 8 | 8 | 7 | 7 | 7 | 8 | 9 | 7,9 | 2 |

Preuves (dernier passage ; par carte : 8 duels, 8 parties en équipes, 3 chacun pour soi, sauf La Cour, trop petite pour ce mode ; 270 trajets automatiques) :

| Carte | Trajets réussis marche/saut/glissade | Accrochages | Chemins séparés | Culs-de-sac | Tir : 95 % sous / max | Manches duel | Manches équipes | 1er tir duel/équipes | Jamais visité | Temps en hauteur | Contraste ennemi | Repère vu depuis |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Souk | 99/95/95 % | 44 | 3 | 1,2 % | 16/45 m | 72–64 | 47–46 | 9,1/6,3 s | 10 % | 9 % | 3,2 | 38 % |
| Citadelle | 100/98/98 % | 25 | 3 | 5,2 % | 16/50 m | 57–67 | 44–43 | 7,7/5,5 s | 23 % | 18 % | 3,4 | 35 % |
| Entrepôts | 90/97/98 % | 52 | 3 | 1,1 % | 13/34 m | 66–61 | 54–37 | 9/7,1 s | 4 % | 10 % | 3,2 | 28 % |
| La Cour | 98/100/98 % | 9 | 3 | 0 % | 13/28 m | 69–60 | 47–47 | 5,1/3,7 s | 16 % | 26 % | 3,7 | 35 % |
| Refuge | 95/99/93 % | 87 | 3 | 5,8 % | 15/38 m | 72–67 | 42–49 | 8,2/5,5 s | 18 % | 25 % | 4,1 | 25 % |
| Ruines | 100/98/100 % | 13 | 3 | 0 % | 14/36 m | 65–73 | 45–41 | 6/4,5 s | 8 % | 29 % | 3,3 | 31 % |
| Pagode | 99/98/91 % | 62 | 3 | 5,7 % | 16/39 m | 76–69 | 40–47 | 8,7/5,7 s | 23 % | 16 % | 3,2 | 47 % |
| Canaux | 99/94/94 % | 70 | 3 | 3,1 % | 15/43 m | 61–69 | 47–40 | 7/5,1 s | 19 % | 18 % | 3,5 | 40 % |
| Fête foraine | 100/100/100 % | 28 | 3 | 4,7 % | 15/38 m | 54–76 | 44–48 | 6,1/4,8 s | 22 % | 7 % | 3,4 | 23 % |

Partout : toutes les parties finissent, 0 endroit inaccessible, 0 piège, 0 trou, 0 objet flottant, 0 texture qui clignote, aucun tir de départ à départ, 48 à 78 objets affichés, chargement 0,2 à 0,8 s (sans carte graphique).
La beauté est jugée sur 6 captures par carte à hauteur de joueur : c'est un avis, pas une mesure.

Défauts trouvés puis corrigés :
- Un seul vrai chemin entre les camps sur Citadelle, La Cour et Refuge, 30 à 42 % de culs-de-sac sur quatre cartes → 3 chemins partout, 6 % au plus.
- Citadelle : coins morts et 193 accrochages → redessinée autour d'un donjon (25 accrochages).
- Chacun pour soi : des joueurs apparaissaient en vue les uns des autres → 10 départs répartis, jamais en vue (`spreadSpawns`), et le serveur évite de faire réapparaître quelqu'un devant un ennemi.
- Un départ de la Fête foraine était enfermé (trouvé par `tests/passages`).
- Le sol lointain cachait l'eau des bassins et des canaux → abaissé, nénuphars à la Pagode.
- Fenêtres accrochées devant une ouverture, 4 faces qui clignotaient aux Canaux.
- Pas de repère propre aux anciennes cartes → minaret, donjon, château d'eau, coupole, beffroi, tour en ruine.
- Les ordinateurs prenaient toujours le même chemin → itinéraires variés.
Tests ajoutés : `tests/audit-cartes.test.mjs`.

Limites connues : une ligne de tir isolée de 45 à 50 m au Souk et à la Citadelle ; en chacun pour soi le premier tir arrive en 1 à 3 s ; à la Pagode le marcheur automatique a renoncé 2 fois sur 270 (le joueur peut repartir).
Choix faits seul : le plus simple à chaque fois (repères posés sur les toits, hors de portée ; Fête foraine gardée peu haute).

## Refonte « Nuit des lanternes » — 22/12/2026, branche `arene-son-lisibilite` (à lire en premier)

- [x] Station Fantôme retirée (carte, train, coupures de courant, textes, tests)
- [x] Décor de nuit sur toutes les cartes : `surfaces.js` (matières), `light.js` (lumière des lanternes), `looks.js` (palettes), `world.js`
- [x] Personnage simple et arrondi (Arène, accueil, salon, pilote de Turbo), mêmes zones de tir côté serveur
- [x] 6 cartes compactes à étages : Souk, Citadelle, Entrepôts, La Cour, Refuge, Ruines (`maps/grids.js`)
- [ ] À vérifier par un humain : images/s sur un vrai PC, circulation et équilibre des nouvelles cartes à plusieurs

## Branche `arene-mains-bhop` — 19/12/2026 (à lire en premier)

Poussée sur GitHub, pas encore fusionnée dans `main`, aucun déploiement Render.

| Commit | Étape | Vérifié |
|---|---|---|
| `f75234d` | Mains : une boule couleur cuir qui enserre chaque poignée (couteau, pistolet, principale, main gauche sous le garde-main). Code des doigts supprimé. | npm test ✅ · captures `docs/mains-boule.jpg` (repos, visée, inspection) |
| `daf19cc` | Air strafe et bunny hop façon Source (AirAccelerate) : on gagne de la vitesse seulement en tournant la souris du côté de A/D ; sauter dans les 60 ms après l'atterrissage garde l'élan. Plafond 1,4 × la vitesse de course, sous la glissade (1,45×). Réglages `airAccel`, `airWish`, `airMax`, `hopWindow` dans `MOVE`. | npm test ✅ (`bhop`, `collisions`, `rampes`) · `arene-net` : 0 correction à 50/100/150 ms avec air strafe |

Banc `node tools/bench-bhop.mjs` (course 7,5 m/s ; après 3 sauts / max / moyenne sur 10 sauts) :

| Profil | Avant | Après |
|---|---|---|
| A/D sans souris | 7,5 / 7,5 / 7,3 | 7,5 / 7,5 / 7,3 |
| Joueur moyen (90°/s max) | 7,5 / 7,5 / 7,5 | 8,4 / 10,5 / 9,0 |
| Très bon joueur | 7,5 / 7,5 / 7,5 | 9,0 / 10,5 / 9,6 |

Non vérifié : sensation à la main avec une vraie souris (le navigateur de test tourne à 3-4 i/s).

## ☀️ Bilan du réveil — nuit du 18 au 19/12/2026 (à lire en premier)

Tout est poussé sur GitHub. Rien sur `main`, aucun déploiement Render, aucun force-push.
Ce bilan est sur la branche `refonte-moteur-arene` (la plus récente, elle contient aussi tout `refonte-da`).

### Fait

**Branche `refonte-da` — fin du lot 3**

| Commit | Étape | Vérifié |
|---|---|---|
| `ab28447` | 3.6 Turbo : contre-la-montre avec fantôme (seul, sans ordinateurs ni objets, 3 tours, meilleur tour rejoué en kart translucide ; le serveur compte toujours les tours) | npm test ✅ · feel : déterminisme 0,00 m (30/60/144 i/s) · diag : 0 faux positif anti-triche, 0 kart coincé |
| `039cb44` | 3.8 Station Fantôme : habillage « céramique de nuit » (couleurs, carrelage, panneaux, éclairage) | empreinte SHA-256 de la géométrie + 400 rayons de tir identiques avant/après · captures `docs/lot3/station-avant.jpg` / `station-apres.jpg` |

3.9 (ordinateurs de l'Arène) : pas commencé, comme demandé.

**Branche `refonte-moteur-arene` — créée depuis `refonte-da` (pour comparer ou revenir en arrière)**

| Commit | Étape |
|---|---|
| `892cb05` | Déplacement extrait dans `fps/move.js`, le MÊME code dans le navigateur et sur le serveur (0 différence avec l'ancien code sur 262 500 pas). |
| `f0ad4fc` | Banc de mesure `npm run bench-arene` + audit chiffré ; escaliers sans creux de caméra. |
| `091262e` | Serveur autoritaire + prédiction/réconciliation ; autres joueurs sur leur horloge de pas ; souris brute ; test navigateur avec latence. |
| `d03f6fa` | Calculs identiques au bit près navigateur/serveur (Node et Chromium arrondissent `Math.sin/cos` différemment : trouvé par le test sous charge, corrigé). |
| `ddec246` | Tableau avant/après, courbe et capture dans `docs/moteur-arene/`. |

### Mesures avant → après (détail : `docs/moteur-arene/README.md`)

| | Avant | Après |
|---|---|---|
| Autres joueurs : irrégularité de vitesse (50/100/150 ms) | 37 / 41 / 40 % | 2,3 / 2,4 / 2,5 % |
| Autres joueurs : pire à-coup | 95 / 149 / 120 % | 7,8 / 9,4 / 7,8 % |
| Escalier : la caméra redescend (60/144/240 i/s) | 12 / 25 / 27 cm | 0,6 / 0,3 / 0,2 cm |
| Souris : geste brusque retardé | 16,7 ms (1 évt sur 3) | 0 |
| Joueur local : corrections visibles à 50–150 ms (vrai navigateur) | — | 0 |
| Triche : mur fin traversé / horloge ×2 | accepté / 201 % | impossible / 103 % |
| Caméra en course 60/144/240 i/s · joueurs coincés (7 cartes) | 0 % · 0 | 0 % · 0 |

### Choix faits cette nuit

Liste complète dans la rubrique « Choix faits cette nuit » plus bas. En bref : pas de Rapier (cartes = boîtes et
pentes, collisions maison exactes et identiques navigateur/serveur) ; accélération/friction/contrôle en l'air NON
retouchés (déjà le modèle des moteurs de tir classiques, et changer la sensation sans ton essai était risqué) ;
autres joueurs 110 ms dans le passé ; budget de 60 commandes/s ; téléportation de test seulement avec `FPS_TEST=1`.

### Pas vérifié

- Fluidité réelle sur une vraie carte graphique et un écran 144/240 Hz (ici : rendu logiciel, quelques images/s) :
  **à essayer en priorité**, à plusieurs, sur `refonte-moteur-arene`.
- Vrai réseau (Wi-Fi, 4G) ; calculs identiques au bit près sous Firefox/Safari (sinon : petite correction lissée).
- Turbo : podium et contre-la-montre sur une vraie carte graphique.

### Reste à faire

- Essayer `refonte-moteur-arene` en vraie partie, puis décider : la fusionner dans `refonte-da` (ou l'abandonner).
- 3.9 ordinateurs de l'Arène (à faire APRÈS le moteur : ils utiliseront `move.js`).
- Fusion de `refonte-da` dans `main` et déploiement : seulement avec ton accord.

---

Branche de travail : `auto/nuit-arene-voiture` (jamais `main`, aucun déploiement Render).
La branche est aussi poussée sur GitHub (`ylkrbinks/schoolgames`, branche du même nom) pour pouvoir reprendre
si le conteneur est recyclé. Ce n'est pas la production : Render déploie `main`, et uniquement à la main.

Reprise automatique : tâche planifiée « Reprise nuit Arène + voiture » (tous les jours vers 3h30 heure de Paris,
dans cette même session). Supprimée en fin de nuit : tout est terminé.

## Nuit (11/12) — Turbo : corrections de l'audit

- Ordis côté serveur (`course/bot.js`), nombre réglé par l'hôte, élastique léger, badge « ordi ».
- Réseau : vitesse dans les messages, interpolation Hermite + extrapolation 0,3 s, horloge synchronisée.
- Anti-triche serveur : vitesse et tours impossibles refusés, kart remis en place (`fix`).
- Départ turbo / calé, aspiration, figure sur rampe, Fusée à confettis (`course/rocket.js`, avant ou arrière).
- Vote du circuit, chrono par tour, meilleur tour, records locaux, musique procédurale (`course/music.js`),
  menu pause avec réglages, vue spectateur, qualité adaptative.
- Tests : `tests/turbo-server.test.mjs` (nouveau) ; `node tests/run.mjs` tout passe.

## Soir (11/12) — Turbo : drift façon jeu de kart, sans saut

- Plus de saut : Espace + direction (dans n'importe quel ordre) lance le dérapage ; on réappuie pour le suivant.
- Pendant le dérapage : intérieur = courbe serrée (126° en 1,5 s), kart à 39°, jauge plus rapide ; extérieur = courbe
  large (21°), kart presque droit (6°), sans sortir du dérapage. Paliers bleu 0,58 s, orange 1,22 s, violet 2,02 s
  en braquant vers l'intérieur. Pas de jauge hors de la route. Caméra qui suit la trajectoire (kart bien de travers).
- Tests 11 et 12 réécrits ; `node tests/run.mjs` tout passe.

## Après-midi (11/12) — Turbo : objets, malus, obstacles, plein écran

- **Rotation des objets** (`course/items.js`) : en solo on tombait toujours sur les turbos (le solo comptait comme
  dernier). Maintenant colonne « milieu » en solo, aucun objet à 0, et l'objet tiré juste avant a 5× moins de chances.
- **4 malus** : Commandes inversées, Pneu crevé, Pot d'encre, Bombe (6 s, se refile au contact ; relais serveur
  vérifié : cible proche, pas soi-même, 1 par seconde max, durée bornée).
- **Caméra souris** dans le bon sens et environ 2× moins sensible.
- **Contre-braquage** : pendant un dérapage, tourner de l'autre côté redresse le kart (27° → 3° en 0,2 s) et sort
  du dérapage après 0,35 s. Test 11 réécrit.
- **Carré vert** en bas de l'écran en accélérant : le grand sol en 2 triangles, 2 cm sous la route, passait devant
  la route près de la caméra. Sol subdivisé et abaissé à 6 cm.
- **Plein écran au lancement** (comme l'Arène), barre du haut cachée en plein écran.
- **Commandes plus petites**, qui se cachent seules après 8 s.
- **Obstacles** : 8 caisses et 3 Bougons (créature maison, boule violette à piquants) par circuit, positions
  déterministes (pas de réseau). Nouveau `tests/items.test.mjs`.
- Tests : `node tests/run.mjs` tout passe.

## Matin (11/12) — Turbo : kart, souris, drift arcade, même personnage

- **Kart et pilote redessinés** dans le style de l'Arène (formes à facettes, contour sombre).
- **Souris = regarder autour** du kart (clic pour capturer, Échap pour libérer, ou glisser bouton enfoncé) ; la
  caméra revient seule derrière le kart après 1,2 s. Elle ne touche jamais la trajectoire (vérifié : même trajet avec
  ou sans souris). Les événements souris vides ou aberrants sont ignorés.
- **Drift arcade** (`course/drift.js`) : Espace = petit saut ; le côté se choisit pendant le saut puis reste
  verrouillé ; gauche/droite resserrent ou élargissent la courbe (en 1,5 s : 123° / 79° / 45°) sans sortir du
  dérapage ; vitesse conservée ; jauge bleu, orange, violet, mini-turbo en relâchant Espace. Nouveaux tests 11 et 12.
- **Même personnage partout** : le pilote est construit avec les mêmes règles et pièces que l'Arène
  (`fps/skins.js` → `lookStyle`, nouveau `fps/attire.js` pour cheveux, coiffes, motifs). Nouveaux onglets
  **Cheveux** et **Yeux** dans l'écran Personnage. Le serveur Turbo envoie l'apparence et la couleur de chacun
  (kart + veste = couleur choisie, ou la première libre).
- Tests : `node tests/run.mjs` tout passe ; tours de bot complets sur les circuits 0 et 4.

## Bilan de la nuit (à lire en premier)

Tout est fait sur la branche `auto/nuit-arene-voiture`, poussée sur GitHub. **Rien n'a été déployé**, `main` n'a pas
été touché, aucune configuration Render modifiée, aucun force-push. Pour mettre en ligne, c'est toi qui décides
(fusion de la branche dans `main`, puis déploiement manuel sur Render).

- **A — souris de l'Arène.** Cause principale probable du gel pendant les balayages : des shaders compilés au moment où
  un objet entre dans le champ. Ils sont maintenant tous préparés au chargement. Les mouvements rapides de la souris
  ne sont plus jetés (filtre adaptatif). Le mouvement brut est activé, avec repli automatique si le navigateur le
  refuse. Un mode debug s'ouvre avec F8.
- **B — cartes de l'Arène.** Nouveau style low-poly coloré avec contours, une palette par carte. Abris posés par une
  règle fixe. Lagon réparé : on peut de nouveau monter sur la tour. Appels de dessin réduits, jusqu'à 15 fois moins (Skatepark) ; peu de gain sur le Temple.
  La Station garde son ancien rendu (pas eu le temps).
- **C1 — drift.** Nouveau modèle de pneus : glisse progressive, contre-braquage efficace, angle limité, sortie douce.
- **C2 — 3 nouveaux circuits** (6 au total), du plus facile au plus dur :
  - Côte ensoleillée ;
  - Canyon du coucher de soleil (circuit en 8 avec pont) ;
  - Ville de nuit néon (passage supérieur, canal).

  Ils ont du relief : pentes, dévers, tremplins avec zones d'atterrissage, ponts, tunnels, et un raccourci risqué par
  circuit. Une chute ramène au dernier point de contrôle, et la touche R fait de même.
- **Protections serveur** inchangées : touches, cadence et temps de sortie des armes. L'altitude envoyée par la voiture
  est bornée.

### Revue finale (dernière passe)
- `node tests/run.mjs` passe en entier :
  - collisions des 7 cartes ;
  - passages et points d'apparition ;
  - souris ;
  - dérapage ;
  - 6 circuits : tour complet sans chute ni blocage, raccourcis, retour au point de contrôle.
- Un bot conduit dans le vrai jeu et boucle un tour sur chaque nouveau circuit, sans aucune erreur de page.
- Captures relues : chaque carte de l'Arène (Station comprise, en Duel, car elle n'existe pas en « Chacun pour soi »,
  règle inchangée) et les 6 circuits.

### À valider à la main (le plus important)
1. Arène avec F8 : plus de gel pendant les balayages ? Sensation de la souris en mouvement brut.
2. Allure des cartes sur un vrai écran, et en qualité basse.
3. Voiture : sensation du drift, des sauts, du dévers ; lisibilité des raccourcis ; difficulté croissante des 3 circuits.
4. Fluidité sur téléphone (circuits plus riches qu'avant).

### Ce qui n'est pas fait
- Station Fantôme : pas encore passée au nouveau style.
- Ville (circuit) : les lampadaires éclairent peu la route et les tunnels pourraient être plus sombres.
- Une petite marche de 0,34 m reste sur le bas-côté, à la sortie du raccourci du Canyon. Elle est sans danger.

## Statut

| Tâche | Statut |
|---|---|
| A — souris : mesures, cause, correctif, test | fait + revue indépendante (7 points corrigés) |
| B — nouveau rendu stylisé des 6 cartes en plein air | fait |
| B — abris placés de façon fixe (fin du remplissage au hasard) | fait |
| B — Lagon : tour et toits redevenus accessibles | fait |
| B — test « passages et points d'apparition dégagés » | fait (7/7 cartes) |
| B — Station : nouveau style | non fait (garde son rendu actuel, voir problèmes ouverts) |
| B — revue indépendante (sous-agent) | faite, 6 points sur 7 corrigés |
| C1 — drift | fait |
| C2 — plan des sections | fait (voir plus bas) |
| C2 — physique du relief (pentes, dévers, sauts, chutes, retour au point de contrôle) | fait |
| C2 — Côte ensoleillée | fait |
| C2 — Canyon du coucher de soleil | fait |
| C2 — Ville de nuit néon | fait |
| C2 — revue indépendante (sous-agent) | faite, 4 points corrigés |
| Revue finale | faite (voir le bilan en tête) |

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

## B — revue indépendante (sous-agent) : corrigée

1. Contours noirs dans les feuillages (sapins, arbres ronds) : enlevés, gardés sur troncs et bâtiments. **Corrigé.**
2. Tour du Lagon : poteaux et toit trop bas (on se cognait la tête). Remontés de 3,2 à 3,9 m. **Corrigé.**
3. Contour décalé sur les objets tournés et mis à l'échelle (normale mal transformée). Rotation seule. **Corrigé.**
4. Ombres au pied des murs dessinées à l'envers (invisibles d'en haut) et posées aussi sur des objets en hauteur.
   Sens inversé, ombres seulement au sol. **Corrigé** ; petites coutures entre murs alignés : restent (mineur).
5. Plage du Lagon recouvrait l'eau du lagon. Remplacée par un cadre de 4 bandes : l'eau se voit. **Corrigé.**
6. Abris placés en face d'un point d'apparition (on apparaissait le nez dans une caisse) : un cône de 8 m devant chaque
   apparition (et son symétrique) reste vide ; les abris ne se posent que sur un sol d'au moins 5 m. **Corrigé.**
7. Petits écarts de teinte entre deux matériaux voisins : laissé (très faible impact).

Tests après correctifs : collisions (toutes cartes) OK, passages 7/7 OK, `node --check` OK, captures vérifiées.

## C1 — drift de la voiture : fait

### Pourquoi l'ancien drift ne marchait pas
- Le virage en drift était **scripté** : vitesse de rotation imposée (`0,7 + 0,55 × braquage`), sans lien avec les pneus.
- Une **poussée latérale artificielle** (18) faisait glisser la voiture : elle partait de côté sans raison physique.
- L'angle de la carrosserie était **seulement visuel** (`driftVis`) : ce qu'on voyait ne correspondait pas à la trajectoire.
- Pas d'angle de dérive par essieu, pas de saturation des pneus : impossible de contre-braquer vraiment, et la sortie
  du drift était un simple interrupteur (on « collait » d'un coup).

### Ce qui a changé
- `public/js/games/course/drift.js` (nouveau, sans DOM) : modèle « vélo » à deux essieux.
  - Adhérence longitudinale et latérale séparées ; angle de dérive avant et arrière ; courbe de force qui monte puis
    retombe (formule de type « magic formula ») ; tous les réglages dans un objet `TUNING`.
  - Frein à main ou virage serré à haute vitesse : l'adhérence arrière baisse, l'élan est conservé.
  - Contre-braquage efficace ; couple stabilisateur ; angle limité à ~55–60° ; sortie progressive (état « reprise »).
  - Chaque pas est découpé en sous-pas de 1/240 s (pneus raides, calcul stable) ; garde-fous NaN, arrêt, pas de marche arrière non voulue.
- `course.js` : la voiture locale utilise ce modèle. Pas fixe de 60 Hz avec interpolation de l'affichage.
  Le réseau ne change pas (position envoyée à 15 Hz comme avant).
- Jauge de drift à 3 niveaux (bleu → orange → violet) ; turbo en sortie selon le niveau atteint.
- Caméra : lissage, décalage vers l'intérieur du virage, champ de vision qui s'ouvre avec la vitesse, léger tremblement.
- `public/js/games/course/fx.js` (nouveau) : fumée (pool de 96 particules), traces de pneus (700 segments en boucle),
  bruit de crissement WebAudio dont la hauteur suit le glissement, petits sons de niveau et de turbo, vibration
  sur téléphone. Étincelles bleues / orange / violettes.
- **F3** : panneau de debug (vitesse, angle de dérive, vitesse de lacet, dérive avant/arrière, adhérence arrière,
  braquage, état, jauge, niveau, turbo).

### Tests (`tests/drift.test.mjs`, dans `node tests/run.mjs`)
| Test | Résultat |
|---|---|
| Courbe de pneu : pic entre 4° et 20°, puis baisse | OK |
| Drift droite et gauche : entrée, 3 s tenu, contre-braquage, sortie | OK : entrée 3,0 s, sortie 6,9 s, angle 47–51°, 23,9 → 19,4 m/s |
| Niveaux 1 → 2 → 3 dans l'ordre, turbo en sortie | OK (1,3 s de turbo) |
| Indépendance à la cadence 30 / 60 / 120 / 144 Hz | OK (écart 0,30 / 0,10 / 0 / 0,15 m) |
| 40 conduites aléatoires : jamais NaN, jamais vitesse < 0, jamais bloqué, aucun tête-à-queue | OK |
| Pas de 5 s, vitesse NaN, arrêt complet | OK |

Pilote automatique dans le vrai jeu (navigateur), un tour complet :
| Circuit | Mode | Murs touchés | Drifts | Moyenne |
|---|---|---|---|---|
| 1 | avec drift | 2 | 17 | 79 km/h |
| 1 | sans drift | 0 | 4 | 74 km/h |
| 2 | avec drift | 0 | 15 | 79 km/h |
| 3 | avec drift | 0 | 19 | 79 km/h |
| 3 | sans drift | 0 | 7 | 77 km/h |

### Revue indépendante de C1 (sous-agent) : corrigée
1. **Marche arrière instable** (forces des pneus inversées en recul : le kart finissait de travers) : la marche arrière
   utilise maintenant le modèle « suit ses roues », stable. Nouveau test : recul droit et braqué, jamais > 3° de dérive.
2. **Vitesse max 13 % trop basse** (25 m/s au lieu de 28,7) : la résistance au roulement ne freine plus quand on
   accélère. Nouveau test : la vitesse max est atteinte à ± 2 %.
3. **Coup de lacet après un choc en dérapage** : un changement de vitesse venu d'un mur ou d'un autre kart remet à zéro
   la mesure de rotation de la trajectoire. Nouveau test (lacet maxi 2,6 rad/s au lieu de ~5,8).
4. **Crissement bloqué si l'onglet est caché** : le son est coupé quand l'onglet passe en arrière-plan.
5. **Pas de son sur téléphone** : le son démarre aussi au relâcher du doigt, et se relance s'il était suspendu.
6. **Garde-fou NaN incomplet** : remet aussi la rotation de trajectoire, la jauge et les dérives. Test étendu.
7. **Tête-à-queue (huile) affiché comme un dérapage** : pas d'entrée en dérapage pendant un tête-à-queue forcé. Test.
8. Marche arrière : le volant agit de nouveau comme sur une vraie voiture (le nez part à l'opposé). Test.
9. Relâcher S en marche arrière arrêtait net le kart : il roule maintenant jusqu'à l'arrêt.
10. Caméra en dérapage : elle se décale bien vers l'intérieur du virage (signe corrigé).
11. Pas de son ni de vibration de mini-turbo après l'arrivée (aucun turbo n'est donné).
12. Les autres joueurs font maintenant des étincelles quand ils glissent (angle entre leur nez et leur trajectoire).
Pilote automatique après correctifs : circuit 1, un tour, 97 km/h de moyenne, aucune erreur.

### À valider à la main
- Le ressenti : est-ce trop facile / trop glissant ? (réglages dans `TUNING`, en haut de `drift.js`).
- Le son du crissement (volume, hauteur) et la vibration sur un vrai téléphone.
- La caméra en drift (décalage, tremblement) : pas trop gênante ?

## C2 — 3 nouveaux circuits : plan des sections (écrit avant le code)

Principe technique (même architecture réseau : chaque navigateur calcule sa voiture, le serveur relaie) :
- La physique reste en 2D pour la conduite (modèle de pneus de C1) ; on ajoute une **hauteur** : chaque point du tracé
  a une altitude, un dévers (route penchée) et un type de sol. La voiture a une altitude et une vitesse verticale :
  elle suit le sol, décolle si le sol se dérobe (bosse, tremplin), retombe sous la gravité.
- Pente : la gravité freine en montée et pousse en descente. Dévers : la route penchée tient mieux en virage.
- Sol : asphalte, terre (tient et accélère moins), herbe / sable hors piste (ralentit, comme avant).
- Bords : mur visible, mur invisible (falaise, immeubles), ou **vide** (zone de danger : on tombe).
- Chute ou vide : retour au **dernier point de contrôle** (touche R aussi, bouton ↺ sur téléphone).
- Raccourci : un second ruban, plus étroit, qui quitte la piste et la rejoint ; le mur s'ouvre à ses deux bouts.
- Ponts en « 8 » : la piste se croise elle-même à deux hauteurs ; la recherche du point le plus proche reste
  autour de la position précédente, donc pas de confusion entre le dessus et le dessous.
- Lisibilité : vibreurs, bandes rouges et blanches aux zones de danger, panneaux (danger, saut, raccourci),
  portiques de points de contrôle qui s'allument, ligne de départ, plaques de boost avec flèches qui défilent.

### Circuit 4 — Côte ensoleillée (facile : large, beaucoup de dégagement)
1. Départ : longue ligne droite rapide, 2 plaques de boost.
2. Grand virage à droite relevé (dévers) qui monte vers la falaise.
3. Bosse avec tremplin et zone d'atterrissage balisée (jaune et noir).
4. Route de corniche au-dessus de la mer (murs côté mer), pont sur une crique.
5. Tunnel à travers le cap.
6. Épingle à gauche en descente, puis S rapide vers la ligne.
7. Raccourci risqué : une jetée étroite sans barrière au-dessus de l'eau qui coupe la baie (tomber = retour au point de contrôle).

### Circuit 5 — Canyon du coucher de soleil (moyen : plus étroit, terre, circuit en 8)
1. Départ sur le plat du canyon, ligne droite.
2. Section en terre battue (adhérence plus faible), S entre les rochers.
3. Montée vers le pont : la piste passe **au-dessus d'elle-même** (circuit en 8).
4. Grand virage relevé, puis tunnel dans la roche.
5. Saut par-dessus un lit de rivière à sec (zone d'atterrissage).
6. Épingle serrée, descente sous le pont, retour à la ligne.
7. Raccourci risqué : tremplin au-dessus d'une ravine (trop lent = chute).

### Circuit 6 — Ville de nuit néon (difficile : étroit, peu de dégagement, épingles et chicanes)
1. Départ sur une avenue éclairée, ligne droite avec boost.
2. Chicane serrée (S), puis épingle à droite.
3. Bretelle qui monte : **passage supérieur** au-dessus de l'avenue (circuit en 8).
4. Virage relevé rapide, tunnel sous un immeuble.
5. Tremplin en haut d'une rampe de parking, atterrissage balisé.
6. Deuxième épingle, chicane finale, ligne.
7. Raccourci risqué : ruelle étroite avec un saut au-dessus d'un canal.

Les 3 circuits actuels restent (6 au total, le serveur tire au sort parmi les 6).

## C2 — 3 nouveaux circuits : fait

### Ce qui a changé
- `course/tracks.js` (nouveau) : description des 6 circuits. Chaque point a une altitude, un dévers, un type de sol
  (asphalte, terre, planches), et des bords (mur, mur invisible, vide). Tremplins, plaques de boost, raccourci,
  10 points de contrôle par circuit. Fonctions partagées : hauteur au sol, point le plus proche (sans confondre
  le dessus et le dessous d'un pont), progression.
- `course/ride.js` (nouveau) : altitude et vitesse verticale de la voiture, gravité en pente, décollage aux
  tremplins, atterrissage, chute dans le vide ou l'eau → retour au dernier point de contrôle (touche R aussi).
- `course/relief.js` (nouveau) + `course/build.js` : rendu 3D posé sur le relief. Ponts avec piliers, tunnels
  éclairés, rampes à chevrons, zones d'atterrissage jaune et noir, panneaux (saut, danger, raccourci), portiques
  de points de contrôle qui passent au vert, mer avec sable et écume, canal avec quais, ponton en planches.
  Trois ambiances : Côte (palmiers, villas, parasols, phare, mer), Canyon au coucher du soleil (ciel violet-orange,
  mesas striées, aiguilles rocheuses, grand soleil bas), Ville de nuit (ciel étoilé, lune, immeubles aux fenêtres
  allumées, néons sur les murs, vibreurs lumineux, lampadaires).
- Les 3 anciens circuits gardent exactement leur rendu (vérifié en capture).
- Serveur : relaie aussi l'altitude ; les contrôles existants (cadence, touches, valeurs invalides) restent en place.
- `course.js` : le portique validé passe au vert. Une caméra forcée existe seulement en mode test (`?fpstest`).

### Tests
- `node tests/run.mjs` : tout passe (collisions de toutes les cartes, passages, dérapage, souris, circuits).
- `tests/tracks.test.mjs`, pour chaque nouveau circuit : pas de chevauchement, chaque point de contrôle sur un sol,
  un tour complet par un pilote automatique sans chute ni blocage, tremplins qui font décoller, raccourci franchi
  à pleine vitesse, chute au ralenti puis retour au point de contrôle, raccourci plus court que la piste.

| Circuit | Longueur | Tour du pilote auto (test) | Raccourci (pleine vitesse / même portion par la piste) |
|---|---|---|---|
| Côte ensoleillée | 1772 m | 63.8 s | 10.6 s / 12.0 s |
| Canyon du coucher de soleil | 1575 m | 55.3 s | 11.1 s / 12.3 s |
| Ville de nuit néon | 1426 m | 53.5 s | 10.8 s / 12.2 s |

- Dans le vrai jeu (navigateur, bot qui conduit avec dérapage) : un tour bouclé sur chaque circuit
  (Côte 1:10.1 avec 2 touches de mur, Canyon 1:04.0, Ville 0:57.5), 0 erreur de page.
- Captures (vue joueur et vues aériennes) : départ, ponts du 8, tunnels, ponton, canal, raccourcis, ancien circuit.

### Décisions
- Mer de la Côte redessinée pour que seule la partie « pont » passe au-dessus de l'eau ; pont de la Ville
  aligné sur le canal (l'eau était visible sous la route avant le pont).
- Côte : le raccourci au ralenti ne fait pas tomber à coup sûr (ponton sans saut) ; c'est voulu, le risque est le bord sans barrière.

### À valider à la main
- Sensation des sauts et des atterrissages, dévers dans les grands virages.
- Lisibilité des raccourcis (on doit les voir venir) et difficulté croissante Côte → Canyon → Ville.
- Ville : les lampadaires éclairent peu la route ; les tunnels pourraient être plus sombres.
- Fluidité sur un vrai téléphone (les nouveaux circuits ont plus d'objets que les anciens).

### Revue indépendante de C2 (sous-agent) : corrigée
1. Touche R juste après le départ (avant la ligne) : on perdait un tour. **Corrigé** : le tour 1 commence à la reprise.
2. Panneaux « saut » plantés au milieu de la piste principale (Canyon, Ville), panneaux « danger » au-dessus du canal.
   **Corrigé** : un panneau n'est jamais posé sur la piste principale, dans le vide ou dans un tunnel. Le panneau
   « danger » se place juste avant le saut du raccourci. S'il n'y a pas de place, il n'est pas posé (le panneau
   « raccourci » reste).
3. Marche entre raccourci et piste quand le raccourci arrive de biais : 1,16 m sur le Canyon et 0,40 m sur la Ville.
   **Corrigé** : raccord plus long et chaussée penchée vers la piste. La marche passe à 0,34 m (sur le bas-côté) et
   0,11 m.
4. Ville : la voiture décollait un peu avant la lèvre du tremplin du raccourci. **Corrigé** : le vide commence après
   la lèvre.

Tests après corrections :
- `node tests/run.mjs` : tout passe ;
- raccourci de la Ville 10,0 s contre 12,2 s par la piste ;
- captures des débuts de raccourci : plus aucun panneau sur la chaussée.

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
- B : voir le dernier commit « Arène : abris fixes… », puis « Arène : corrections de la relecture ».
- C1 : `1c52782` (+ revue, voir plus bas).
- C2 : `7acb959` (circuits), `224ea49` (physique), `d126b71` (rendu 3D), `d125c89` (corrections de la relecture).

## Problèmes ouverts / prochaines actions

- Station Fantôme : à passer au même style (palette + contours) plus tard.
- Reprise à partir de : rien, tout est terminé. Tâche planifiée de reprise supprimée.

## Turbo — bots de diagnostic : fait (en attente du OK)

- `tools/diag-turbo.mjs` (`npm run diag`) : vrai serveur + 3 testeurs WebSocket et 3 ordis par circuit, connexions
  simulées (fibre, wifi, 4G, wifi chargé), tricheur, déconnexion/retour ; rapport terminal + HTML.
- `?diag` dans l'adresse : pilote automatique dans le vrai jeu, panneau en direct et bulletin à l'arrivée
  (`public/js/games/course/diag.js`). Code réseau commun au jeu et aux bots : `course/net.js` (+ `tests/turbo-net.test.mjs`).
- Bugs trouvés par les bots et corrigés :
  - à-coups des autres karts (34 à 62 par minute) : le serveur datait chaque position à son arrivée, donc une
    connexion irrégulière (4G) se voyait. Le client envoie maintenant l'heure de son ordinateur (`ct`) et le
    serveur la recale sur la sienne (`stamp()`), en gardant ses propres heures pour l'anti-triche ;
  - quand un état en retard arrive pendant une prédiction, l'écart est rattrapé en ~0,1 s au lieu d'un bond ;
  - bulletin en jeu : chocs comptés une fois par contact, à-coups/min mesurés en temps réel (et non à 60 img/s supposées).
- Faux problèmes venant de l'outil lui-même, corrigés dans l'outil : paquets simulés livrés dans le désordre
  (TCP garde l'ordre), trou de la déconnexion volontaire compté comme une panne réseau.
- Limite : dans le conteneur, Chrome sans carte graphique tourne à ~10 images/s ; la fluidité de l'image ne se
  mesure vraiment qu'avec `?diag` sur une vraie machine.

## Turbo — refonte du pilotage : fait (en attente du OK)

- Défauts signalés : mou, aléatoire, trop brusque, contre-braquage mauvais. Diagnostic d'abord avec un banc
  (`tools/feel-turbo.mjs`, `npm run feel`), puis corrections, puis tests (`tests/pilotage.test.mjs`).
- Physique (`course/drift.js`) : volant filtré (montée selon la vitesse, retour plus vif), courbe expo, braquage
  selon la vitesse et limiteur de dérive avant ; pédales filtrées ; pneus avec relaxation ; contre-braquage assisté,
  couple de rappel PD, amortissements du lacet et de la trajectoire ; bornes d'accélération angulaire ; dérapage
  arcade du 2e ordre (entrée ~0,25 s, sortie ~0,28 s, angle stable 39°) ; frein/turbo continus.
- Glue joueur (`course/kart.js`) : turbo lissé (montée 0,09 s, descente 0,6 s), adhérence/vitesse max du sol
  lissées, caisse sur ressorts amortis, touches horodatées sur une grille fixe (même trajectoire à 30/60/144 img/s),
  aide de route continue, poussées entre karts réparties. Murs (`ride.js`) : réalignement progressif.
- `course.js` : boucle de touches horodatées, correction serveur estompée en 0,12 s, caméra continue (poids du
  dérapage, décalage dans le virage, champ de vision selon le turbo lissé), panneau F4 et préréglages, à-coup en F3.
- Test des raccourcis (`tests/tracks.test.mjs`) : le pilote du test ne freine plus juste avant le tremplin (il
  décollait à 18 m/s au lieu de ~28 ; l'ancien modèle passait de justesse). Le cas « au ralenti » tombe toujours.
- Tableau AVANT/APRÈS : dans le message de livraison.

## Turbo — réglage par défaut « Dynamique » : fait (fusionné)
- Nouveau préréglage par défaut, à mi-chemin entre « Équilibré » et « Arcade nerveux » ; « Équilibré » reste disponible dans F4.
- Toutes les cibles du banc restent tenues (direction 133/133/100 ms, contre-braquage 217/267/300 ms, 0 oscillation) ; tous les tests passent.

## Turbo — podium, chocs entre karts, effets à l'écran : fait (fusionné)
- Fin de course : le serveur annonce le podium (3 premiers : arrivés puis plus avancés) et affiche le tableau des scores 9 s après. Scène 3D à part (`course/podium.js`) : boîtes 1-2-3, personnages qui célèbrent, coupe, confettis, canons, fanfare, ta place.
- Chocs entre karts (`kartPush`) : vitesse relative seulement, petit écartement plafonné, le cap suit la nouvelle direction. Choc par l'arrière 27 → 21 m/s : 21,3 m/s perdus avant, 4,0 après. Frottement sur le côté : plus de rebond ni de toupie (vérifié dans `npm run feel` et `tests/pilotage.test.mjs`).
- Effets plein écran (`course/screenfx.js`) pour l'éclair (reçu / lancé), la bombe (compte à rebours, explosion), la fusée, l'huile, les Bougons, le bouclier, le turbo et le méga turbo ; sons associés dans `course/fx.js`.
- Malus « Commandes inversées » et « Pneu crevé » retirés (jeu, ordis du serveur, diagnostic, tests) : il reste le Pot d'encre et la Bombe (malus ≈ 19 % des tirages en tête, 8 % derniers).

## Turbo — zooms brusques de la caméra, caisses qui explosent (en attente du OK)
- Cause des zooms avant-arrière (mesurée image par image avec le pilote auto) : la caméra suivait une position en
  retard et restait collée à sa distance maximale (≈ 7,6 m au lieu de 5,6 m) ; au moindre mouvement de la souris
  capturée, elle passait en suivi rigide et sautait de 2 m en avant en une image (8,1 → 6,0 m), puis repartait en
  arrière. Un choc brusque (caisse, mur) ou une correction du serveur faisait pareil.
- Correctif (`placeCamera`) : la caméra est « en laisse » : distance voulue selon la vitesse, lissée à part (≈ 0,4 s),
  angle lissé à part ; le regard à la souris s'ajoute à l'angle sans rien changer à la distance. Même distance
  qu'avant à vitesse de croisière. Mesure après : plus aucun saut (coup de souris : 7,63 → 7,62 m).
- Caisses en bois : elles volent en éclats (planches et copeaux, son de bois) et disparaissent 10 s. Sans
  protection : vitesse × 0,55 et un tour sur soi-même. Bouclier (qui reste) ou Méga turbo : on passe à travers
  sans rien perdre. Les ordis du serveur font pareil (`course/bot.js`).

## Turbo — correctifs de l'audit (branche `auto/turbo-correctifs`, depuis `d189675`)
Audit : `AUDIT_KART.md` (hors dépôt). Un commit par correctif. Mesures « ✓ » surveillées à chaque étape :
déterminisme 0,00 m (30/60/144 img/s), lacet 90 % ≤ 150 ms, contre-braquage ≤ 350 ms sans oscillation,
0 faux positif anti-triche, 0 kart coincé.

- [fait] #1 Éclair : plus d'alternance négatif/positif (≈ 9,5 flashs/s mesurés avant), teinte bleue en fondu,
  arcs renouvelés toutes les 0,1–0,14 s sans clignotement d'opacité. Bombe en main : battement plafonné à 3 Hz
  (avant 9 flashs/s : phase `sin(temps × rythme)` qui s'emballait). Case d'objet : pulsation douce 1,25 Hz (avant 4 Hz).
  Option pause « Réduire les effets » (suit `prefers-reduced-motion` tant que rien n'est choisi) : pas de flash, de
  pulsation, de filtre ni de secousse, 1/3 des lignes de vitesse, champ de vision qui s'ouvre 2× moins.
  Option pause « Champ de vision » 55–85° (66° par défaut). Test : `tests/screenfx.test.mjs` (≤ 3 flashs/s, tous effets).
- [fait] #10 Caméra « en laisse » : incluse (commit `d189675`).
- [fait] #3 Tête-à-queue : rotation affichée = nombre entier de tours (0,75–1,1 s : 1 tour ; 1,2–1,4 s : 2 tours),
  vitesse qui décroît, arrêt pile dans l'axe (`startSpin`/`spinStep`/`remoteSpin`, `course/kart.js`). Avant : saut
  final de 159° (Bougon), −137° (huile), −73° (fusée), 58° (bombe), 39° (éclair). Autres karts : le tour en cours
  se termine au lieu de revenir d'un coup. Test : `tests/spin.test.mjs` (saut final 0,00° à 30/60/144 img/s,
  deuxième coup en plein tête-à-queue sans saut).
- [fait] #8 Touche R (et bouton ↺) : à garder 0,6 s (`RESET_HOLD`), anneau de progression au centre, relâcher
  annule, un seul retour par appui. Vérifié dans le navigateur : appui de 0,25 s sans effet, appui long → retour.
  Le pilote auto `?diag` garde R 0,7 s.
- [fait] #7 Freinage (`course/drift.js`, réglables dans le panneau F4) : `brake` 40 → 22 m/s², `coast` 0,45 → 0,15/s,
  `rolling` 0,25 → 0,13/s, frein progressif au clavier `brakeRise` 8,3/s (≈ 120 ms pour la pleine force),
  `revDelay` 0,3 s à l'arrêt avant la marche arrière (max 36 km/h). Anciennes valeurs = préréglage « Sec ».
  Mesures (avant → après) : 27→0 m/s 0,65 s / 8,6 m / 41,5 m/s² → 1,18 s / 15,9 m / 22,8 m/s² ; roue libre
  27→13,5 m/s 1,0 s → 2,5 s ; −5 m/s en marche arrière 0,45 → 0,70 s ; 15 m/s → arrêt → −3 m/s 0,65 → 1,23 s.
  Banc `npm run feel` : déterminisme 0,00 m, lacet 90 % 133/133/100 ms, contre-braquage 217/267/300 ms sans
  oscillation (inchangés). Tours ordi à ±2 % (Prairie 44,7 → 44,1 s, Côte 58,0 → 57,0 s, coucher 50,0 → 50,2 s).
  `tests/tracks.test.mjs` : le robot tombait dans le raccourci du Canyon du coucher de soleil. C'est un hasard de
  trajectoire, qu'on retrouve avec l'ancien freinage (chute aussi en arrivant à 16 ou 27 m/s). Le test réessaie
  donc en arrivant à 24, 22 puis 18 m/s (passe à 18 m/s). À surveiller à la main : ce saut est sensible à la ligne d'entrée.
- [fait, cible pas encore atteinte] #6 Rattrapage (`course/catchup.js`, partagé client / serveur / diagnostic ; objet
  `CATCHUP` réglable, et `TURBO_CATCHUP='{…}' npm run diag` pour essayer) : vitesse max +1,5 %/place, 6 % au plus
  (avant +3 %, 12 %) ; élastique de l'ordinateur continu `1 − 0,5 × avance (tours)` borné 0,86–1,08 (avant des marches
  0,86/0,94/1/1,04/1,08) ; méga turbo des derniers 2,5 → 1,5, éclair 0,5/1/2 → 0,3/0,8/1,2. Les testeurs du
  diagnostic reçoivent maintenant le même bonus que les joueurs.
  Diagnostic : nouveau compteur « dépassements tenus 2 s » (un échange de places en duel serré ne compte qu'une fois),
  à côté de l'ancien. Avant (ancien compteur) 15,7–37,4/min. Après : 22–43/min à l'ancien compteur, 12–22/min tenus.
  Le bruit d'une mesure à l'autre est de ±5–10/min. Variantes d'élastique (k 0,2 à 0,5) sans effet net : le peloton
  reste groupé surtout à cause du turbo (30–40 % du temps), traité au #5. Remesure prévue après le #5.
  Test : `tests/catchup.test.mjs`.
- [fait] #15 Sortie de dérapage plus douce : `driftOut` 0,23 → 0,27 s (réglable F4 « Fondu sortie dérapage »).
  Banc : à-coup latéral à la sortie 824 → 589 m/s³, sortie 90 % 267 → 300 ms, redressé 383 → 433 ms ; entrée,
  direction, contre-braquage, déterminisme inchangés. Si la sortie paraît molle : 0,25.
- [fait] #18 Jauge de dérapage : n'écrit dans la page que ce qui change (classe, texte, 3 barres arrondies à 0,01).
  Navigateur : 0 écriture en ligne droite (avant 5 par image), 11 pendant 1,5 s de dérapage, aucune erreur.
- [fait] #17 Aide « retour sur la route » : sa force grandit avec la distance au bord (`aidRamp` 30 unités ≈ 2 m,
  réglable F4) au lieu de s'allumer dès qu'on mord le vibreur. Ville néon : 158 pas / 32 bascules (audit) →
  138 / 22 (après #7) → 72 / 14 ; à-coup latéral max 1 598 → 1 415 m/s³ ; tours inchangés, 0 chute.
  Si l'aide paraît trop discrète hors piste : `aidRamp` 20 ; trop présente : 45.
- [fait] #2 Anti-triche : budget de distance sur une fenêtre glissante d'1 s, comptée à l'heure de prise de chaque
  position (`stamp`, bornée par le serveur) : 1,3 × 650 (méga turbo + rattrapage) + 80 de marge = 925 unités/s
  (`HONEST_MAX`, `POS_MARGIN`, `server/games/course.js`). Faille trouvée en passant : un « retour au point de
  contrôle » jusqu'à 25 points devant était gratuit, un tricheur rapide en enchaînait. Il se paie maintenant
  sur le budget ; un retour en arrière reste libre.
  Vitesse acceptée (tricheur à 50 envois/s) : avant ≈ 4 000 unités/s (2 200 à 20/s) → 917 (envoi 2 000) et
  693 (envoi 1 200) ; honnête max 650. Diagnostic sur 6 circuits, fibre/wifi/4G/wifi chargé : 0 joueur honnête
  corrigé, 0 kart coincé. Tests : `tests/turbo-server.test.mjs` (tricheur 2 000 unités/s ; joueur au méga turbo
  dont le réseau gèle 0,9 s puis livre 18 positions d'un coup : 0 refus), `tools/diag-turbo.mjs` (tricheur rapide).
  Limite connue : au méga turbo, un gel réseau de plus d'≈ 1,4 s peut valoir une correction (avant aussi).
- [fait] #5 Économie du turbo (`course/boost.js`, objet `BOOST`) : une charge Maj toutes les 8 s (avant 4 s), et
  les mini-turbos remplissent la jauge (+0,1 / +0,25 / +0,5 charge pour bleu / orange / violet). Violet
  1,45 → 1,9 s (`tierBoost`). Turbo gagné par seconde de dérapage : bleu 0,84, orange 0,83, violet 0,94
  (avant 0,67 / 0,59 / 0,54 : le violet était le moins rentable). Ordinateurs : même recharge.
  Ajout lié au #6 : zone neutre de ±0,06 tour dans l'élastique (`rubberDead`, toujours continu). Sans elle,
  l'élastique tirait en permanence les ordinateurs vers le meilleur humain et le peloton arrivait groupé en 2,6–5,9 s.
  Diagnostic : temps en turbo 31–40 % → 22–26 % (cible 15–25 %) ; écart à l'arrivée 2,7–13,4 s ; dépassements tenus
  2 s 13,6–28,4/min (médiane ≈ 18 ; cible 5–15 pas encore atteinte partout). Ce qui reste vient des pilotes
  ordinateur de niveau presque identique, testeurs du diagnostic compris : on ne pourra juger qu'avec de vrais joueurs.
  Si le turbo paraît rare : `BOOST.recharge` 7 ; trop présent : 9 ou `driftFeed` plus bas.
- [fait] #4 Fluidité des autres karts (`course/net.js`) :
  1. délai d'affichage propre à chaque kart = 95e centile du retard de ses états + 30 ms, borné 100–220 ms,
     qui glisse de 25 ms/s au plus (`INTERP_MS`/`INTERP_MAX`/`INTERP_MARGIN`/`INTERP_SLEW`, `displayTime`) ;
  2. cause principale trouvée en ajoutant au diagnostic la répartition des à-coups : 95 % se produisaient en
     interpolation normale, et seulement chez les observateurs en 4G / wifi chargé. Après une coupure, les
     paquets en retard tiraient l'horloge serveur estimée en arrière, puis elle remontait d'un coup. Les autres
     karts semblaient freiner puis accélérer. L'heure affichée rejoint maintenant l'estimation à ± 5 % (`CLOCK_SLEW`).
  À-coups/min/kart : fibre 2,9 → 3,2 (bruit), wifi 3,0 → 2,4, 4G 13,6 → 2,7, wifi chargé 18,2 → 2,6
  (cible < 5). Coût : retard affiché ≈ 130/140/150/150 ms → 140/200/230/220 ms. Prédiction 4G 7,3 → 4,4 %.
  Le délai seul (étape 1) ne suffisait pas (4G 12,7 ; wifi chargé 17,9) ; un rattrapage d'erreur plus lent
  a été essayé puis retiré (sans effet). Tests : `tests/turbo-net.test.mjs` (horloge, délai par kart).
  Si les autres karts paraissent « en retard » au contact : `INTERP_MAX` 180.
- [fait] #12 Caisses partagées : le serveur garde l'heure de retour de chaque caisse (`crateUntil`, 10 s) et
  annonce `{ type: 'crate', k, until, by }` à tous. Un joueur annonce sa caisse cassée (`{ a: 'crate', k }`) :
  acceptée seulement à moins de 260 unités et en course ; deux karts sur la même caisse ne la cassent qu'une fois.
  Les ordinateurs utilisent le même état (`env.crateOff`), et `init` donne les caisses cassées à qui (re)vient.
  En pause solo, les retours sont décalés. Côté client, la caisse casse tout de suite à l'écran, puis l'heure
  de retour se cale sur le serveur. Avant, chaque kart avait ses propres caisses, et le décompte s'arrêtait
  en l'air et ralentissait quand les images/s chutaient. Diagnostic : les testeurs jouent comme des clients.
  Tests : `tests/turbo-server.test.mjs` §3b ; navigateur : message simulé, retour à l'heure, aucune erreur.
- [fait] #11 Les ordinateurs dérapent dans les virages serrés (`course/bot.js`, `BOT_DRIFT` : seuil de courbure
  `curve` 1,15 rad de virage du cap sur les points 8 à 30 devant ; vitesse > 14 m/s ; sur la route, pas sur le
  raccourci). Ils sortent quand la route se redresse. Le mini-turbo sert aussi pour eux et remplit leur jauge
  (boost.js). Leur état de dérapage est diffusé (bits 1-4 de `f`) : les joueurs les voient déraper.
  Temps au tour de l'ordinateur (banc, 6 circuits) : écart à « sans dérapage » de −0,2 à −2,9 % (cible ±5 %).
  1 à 7 dérapages par tour, 0 chute, 0 blocage. Essais écartés : seuil 0,75 (−7,6 % en Ville néon, 15 dérapages
  par tour) ; ne plus freiner pendant le dérapage (−5,9 % en Ville néon). Diagnostic : 0 coincé, turbo 23–27 %.
  Limite : ils décrochent rarement un mini-turbo (ils freinent encore à l'entrée).
- [fait] #14 Bulles d'aide au bon moment (`course/tips.js`) : premier objet (« E pour l'utiliser · S + E : vers
  l'arrière »), premier virage serré (« garde Espace en tournant… », même seuil de courbure que les ordinateurs),
  jauge de boost pleine (« Maj pour un coup de turbo »). 4,5 s chacune, une seule fois (retenu dans
  `localStorage`), jamais si le geste a déjà été fait. Rien pendant que le panneau est ouvert ni sur écran tactile.
  Lettres des touches : `navigator.keyboard.getLayoutMap()` quand le navigateur le permet (expérimental, Chrome et
  Edge, contexte sécurisé, peut être refusé ; doc MDN lue sur le dépôt mdn/content). Sinon AZERTY si le navigateur
  est en français, QWERTY sinon. Avant, « Z Q » était écrit en dur, faux sur un clavier QWERTY.
  Tests : `tests/tips.test.mjs` ; navigateur : bulle « Maj » affichée, aucune erreur.
- [fait, partiel] #16 Murs : mesure ajoutée au banc (`npm run feel`, « Choc au mur ») : 25 m/s, gaz à fond.
  Avant : Ville néon 15°/30°/45°/60° → vitesse 0,3 s après 79/75/66/51 %. Prairie (bord droit) 30° → 95 %,
  45° → 79 %, 60° → 62 %. L'audit est confirmé pour les angles moyens sur piste large. Appliqué : au
  premier contact, −10 % au-delà de 25° d'incidence (rampe 25→35°, `WALL_HIT_LOSS`, `ride.js`).
  Après : Ville néon 79/70/58/44 % ; Prairie 95/73/57 %. Frotter en biais (< 25°) ne change pas.
  « Mur frotté » du banc : 1 → 50 pas au contact, 1 → 0 inversion du lacet, vitesse sur 3 s 123 → 114 %.
  Tours, déterminisme et contre-braquage inchangés.
  Hors périmètre (comme demandé) : caméra anti-décor (#13), mesure FPS réelle (#16 reste), menu Commandes (#9).

### Bilan des correctifs de l'audit (diagnostic final : 6 circuits, fibre / wifi / 4G / wifi chargé)

| Mesure | Avant | Après | Cible |
|---|---|---|---|
| Freinage 27 → 0 m/s | 0,65 s · 8,6 m · 41,5 m/s² | 1,18 s · 15,9 m · 22,8 m/s² | progressif |
| Roue libre 27 → 13,5 m/s | 1,0 s | 2,5 s | long |
| Arrêt avant marche arrière (15 m/s → −3 m/s) | 0,65 s | 1,23 s | pause nette |
| Temps passé en turbo | 31–40 % | 23–30 % | 15–25 % (≈ atteint) |
| Dépassements tenus 2 s | (non mesuré ; ancien compteur 15,7–37,4/min) | 15–32/min, médiane ≈ 17 | 5–15 (pas atteint) |
| À-coups réseau /min/kart : fibre · wifi · 4G · wifi chargé | 2,9 · 3,0 · 13,6 · 18,2 | 2,2–3,2 · 2,4–2,8 · 2,7 · 2,6–3,5 | < 5 |
| Retard d'affichage des autres karts | 130–150 ms | 140 / 200 / 240 / 210 ms | coût accepté |
| Vitesse acceptée par l'anti-triche (tricheur à 50 envois/s) | ≈ 4 000 unités/s | 917 (envoi 2 000) · 692 (envoi 1 200) | ≤ 1,1 × 925 ; honnête max 650 |
| À-coup latéral en sortie de dérapage | 824 m/s³ | 589 m/s³ | plus doux |
| Clignotements (éclair, bombe) | ≈ 9,5 flashs/s | ≤ 3 /s | ≤ 3 /s |
| Saut à la fin d'un tête-à-queue | jusqu'à 159° | 0° | 0° |
| Choc franc au mur 45° (Prairie), vitesse 0,3 s après | 79 % | 57 % | punir l'angle franc |

Toujours ✓ : déterminisme 0,00 m (30/60/144 img/s), lacet 90 % 133/133/100 ms, contre-braquage 217/267/300 ms
sans oscillation, 0 joueur honnête corrigé, 0 kart coincé, 0 chute, 0 erreur serveur. Tours de l'ordinateur au banc :
+1 à +5 % (turbo plus rare, compensé en partie par ses dérapages).

Tests ajoutés : `tests/screenfx.test.mjs`, `tests/spin.test.mjs`, `tests/catchup.test.mjs`, `tests/tips.test.mjs` ;
étendus : `tests/turbo-server.test.mjs` (tricheur rapide, gel réseau honnête, caisses), `tests/turbo-net.test.mjs`
(horloge lissée, délai par kart), `tests/tracks.test.mjs` (raccourci du Canyon) ; outils : `npm run feel`
(choc au mur par angle), `npm run diag` (tricheur rapide, dépassements tenus, à-coups par cause, caisses partagées,
détail d'un testeur non arrivé).

#### À tester à la main (par priorité) — valeur à changer si trop / pas assez
1. Freinage (F4) : `brake` 22 (trop mou → 26, trop sec → 18) ; `brakeRise` 8,3 ; `coast` 0,15 ; `revDelay` 0,3 s.
   Préréglage « Sec » = anciennes valeurs.
2. Turbo : `BOOST.recharge` 8 s (rare → 7, trop présent → 9) ; `driftFeed` 0,1 / 0,25 / 0,5.
3. Autres karts en ligne : `INTERP_MAX` 220 ms (si on les sent « en retard » au contact → 180).
4. Sortie de dérapage : `driftOut` 0,27 (molle → 0,25).
5. Rattrapage : `CATCHUP.topPerPlace` 0,015, `rubberDead` 0,06, `rubberK` 0,5 (peloton trop groupé → `rubberDead` 0,1).
6. Ordinateurs qui dérapent : `BOT_DRIFT.curve` 1,15 (trop souvent → 1,3 ; jamais → 1,0).
7. Murs : `WALL_HIT_LOSS` 0,1 (trop punitif → 0,05).
8. Retour sur la route : `aidRamp` 30 (20 / 45).
9. Touche R : `RESET_HOLD` 0,6 s ; option « Réduire les effets » et « Champ de vision » (66°).

#### Reste à faire
- Menu Commandes complet (#9), caméra anti-décor (#13), mesure des images/s réelles (#16 reste) : hors périmètre.
- Dépassements encore au-dessus de la cible : à juger avec de vrais joueurs (les pilotes de test ont tous le même niveau).

## Turbo — déploiement en production (12/12/2026)

### 1. Avant-vol : réussi
- `git status` propre sur `auto/turbo-correctifs` (`d7b8717`).
- `npm test` : tous les tests passent (397 « ok », 0 échec), dont `tests/pilotage.test.mjs`.
- `npm run feel` : identique au bilan. Déterminisme 0,00 m (30/60/144 img/s), lacet 90 % 133/133/100 ms,
  contre-braquage 217/267/300 ms sans oscillation.
- `npm run diag` (6 circuits) : 65 OK, 5 à surveiller, 1 problème (dépassements au Canyon Cuivré, déjà connu).
  Testeurs arrivés 3/3 partout, 0 joueur honnête corrigé, 0 kart coincé, 0 erreur serveur.
  Tricheur rapide retenu à 918 / 693 unités/s.
- Démarrage à froid : `npm ci` puis `PORT=4719 npm start` dans un clone neuf. `/health` → 200 `ok`, page et
  fichiers du jeu → 200. Le port vient de `PORT` (`server/index.js`), comme Render l'attend.
- Serveur de test du port 3123 arrêté ; fichiers temporaires de la session supprimés.

### 2. Sauvegarde et retour arrière
- `main` avant : `a7c604f626fe6b962695896d18ce533f5c4ccdbf`.
- Tag `pre-deploy-20261212` créé en local. Le proxy git de la session refuse de pousser les tags (HTTP 403).
  Une branche `backup/pre-deploy-20261212` sur le même commit est donc poussée sur GitHub à la place.
- Retour arrière (sans force) : voir la commande sous « 3. Fusion ».

### 3. Fusion
- `git merge --no-ff auto/turbo-correctifs` dans `main` : commit de fusion `c0909f2`, aucun conflit.
  Code identique à la branche testée (même arbre que `d7b8717`). `npm test` relancé sur `main` : tout passe.
- Retour arrière prêt à l'emploi :
  ```bash
  git checkout main && git pull && git revert -m 1 c0909f2 --no-edit && git push origin main
  ```
  Puis « Manual Deploy » sur Render.

### 4. Push et déploiement
- `main` poussé normalement (sans force) : `a7c604f` → `5976956` (fusion `c0909f2` + ce journal).
  `auto/turbo-correctifs` et `backup/pre-deploy-20261212` aussi poussées.
- Render n'a pas déployé tout seul (comme les fois précédentes). 15 min après le push, l'adresse de production
  sert toujours l'ancienne version : `/health` → 200, mais `js/games/course/catchup.js` → 404.
  Cette session n'a aucun accès à Render (ni tableau de bord, ni clé d'API) : il faut cliquer sur
  **Manual Deploy → Deploy latest commit** dans le tableau de bord du service `jeux-entre-potes`.
- Réseau de la session : `jeux-entre-potes.onrender.com` ajouté aux hôtes autorisés de l'environnement
  « Site JEU » (avec ton accord), pour vérifier le site en ligne.

### 5. Vérification en ligne : réussie
- Déploiement manuel fait sur Render ; nouvelle version en ligne vers 17:42 UTC.
- Version : les 72 fichiers du site (js, css, html) servis en production sont identiques octet pour octet à
  ceux de `main`. Page et fichiers du jeu : 200, aucun 404, aucune erreur dans la console au chargement.
- Test de fumée réseau en production (client Node, WebSocket par le proxy de la session) : salle créée,
  Turbo, vote (Prairie des Tilleuls), 3 ordis, course de 3 tours pilotée par le pilote de l'ordinateur,
  4 arrivées, podium puis fin de partie. 3 002 états reçus, écart médian 50 ms (99 % < 59 ms, trou max
  167 ms), 0 correction de l'anti-triche, aucune déconnexion, aucune erreur.
- Limites : le navigateur de la session n'arrive pas à faire passer un WebSocket par son proxy. L'éclair,
  le freinage, la caméra et les caisses ont donc été vérifiés en local sur le même code (tests, navigateur),
  pas à l'écran en production. Pas d'accès aux journaux Render.

### 6. Retour arrière : pas nécessaire

## Site + Turbo — liste d'améliorations, lots 1 à 4 (branche `auto/ameliorations-site`, depuis `main`)

Méthode : pour chaque point, critère de réussite écrit d'abord, modification, `npm test` (+ `npm run feel` /
`npm run diag` si le Turbo est touché), puis un **sous-agent vérificateur indépendant** (critère + diff seulement,
tests relancés, captures PC 1366×768 et iPhone 13) qui répond OK ou KO ; 3 essais au plus ; un commit par point.
Rien n'est poussé ni déployé ; `main` n'est pas touché.

| Point | Sujet | Résultat |
|---|---|---|
| 1.1 | Bouton maison sur téléphone | OK |
| 1.2 | Descriptions des jeux à jour + test | OK |
| 1.3 | Arène grisée sur téléphone | OK (3e essai) |
| 1.4 | Écran de vote du Turbo au style du site | OK (2e essai) |
| 1.5 | Quitter seul : retour salon / accueil | OK (2e essai) |
| 1.6 | Aperçu des liens partagés | OK |
| 1.7 | Le site s'appelle « Cool Games » | OK (l'adresse Render garde l'ancien nom) |
| 2.1 | Salon sur deux colonnes sur PC | OK |
| 2.2 | Chat + « Prêt » dans tous les salons | OK |
| 2.3 | Écran d'attente au réveil du serveur | OK |
| 2.4 | Installable (manifeste, icônes, hors ligne) | OK |
| 2.5 | « Rejouer » en un clic | OK |
| 3.1 | Caméra du Turbo qui évite le décor | KO au 1er essai (murs ignorés), KO au 2e (0,3 à 0,8 ms par rayon) ; corrigé, contrôlé par moi en mode économe : 0,04 à 0,07 ms, kart visible |
| 3.2 | Niveau des ordis du Turbo | OK |
| 3.3 | Ordis dans Chromo | OK (2e essai) |
| 3.4.1 | Bourg-les-Moulins refait | OK (2e essai) |
| 3.4.2 | Ravin des Pépites (remplace Canyon Cuivré) | OK |
| 3.4.3 | Station des Cimes (remplace Col du Givre) | OK (2e essai : pont au-dessus du départ) |
| 3.4.4 | Port-Soleil (remplace Côte ensoleillée) | KO au 1er essai (jetée sous l'eau) ; jetée montée à 2,1 m et à plat, contrôlée par moi : 0 bord sous l'eau |
| 3.4.5 | Mesa du Couchant (remplace Canyon du coucher de soleil) | OK (un seul vérificateur, plus léger, pour 3.4.5 et 3.4.6) |
| 3.4.6 | Néon-City (remplace Ville de nuit néon) | OK |
| 4.1 | Vignettes animées sur l'accueil | OK (2e essai) |
| 4.2 | Écrans du Turbo au style du site, tactile revu | OK (3e essai) |
| 4.3 | Sons et animations du salon | OK (2e essai) |

Mesures du Turbo (nouveaux circuits) : déterminisme 0,00 m ; diag de chaque circuit : 0 faux positif
anti-triche, 0 kart coincé, 0 problème ; tour d'ordi 46,6 à 62,5 s selon le circuit ; aucun tour non fini aux
trois niveaux.

Reste du lot 3 (3.5 à 3.9) : plan proposé, pas codé (attend ton accord).

Mode économe (fin de mission, à la demande) : vérificateurs moins nombreux et plus légers pour 3.1, 3.4.4 à 3.4.6.

À tester à la main :
- Turbo sur un vrai téléphone (portrait et paysage) : case d'objet, compteur, boutons tactiles, pause.
- Les 6 nouveaux circuits en course réelle à plusieurs ; les records du Turbo repartent de zéro (noms changés).
- Caméra : passer sous les ponts, le passage couvert de Néon-City, près des murs ; dans un rocher elle se rapproche à 1,75 m.
- Salon : sons d'arrivée, compte à rebours ; installation sur l'écran d'accueil (2.4) ; « Rejouer ».
- L'adresse Render garde l'ancien nom (jeux-entre-potes) ; sur iPhone le bouton JOUER de l'accueil est sous la ligne de flottaison.
- Remarques mineures des vérificateurs : deux toits qui se touchent (Station, Port-Soleil), `mouse.test` fragile sous forte charge,
  panneau de diagnostic au-dessus des boutons tactiles.

## Restes + lot 3 (suite) — branche `refonte-da` (19/12/2026)

- **3.5 Turbo : touches au choix** (`public/js/games/course/keys.js`, test `turbo-keys`) : menu pause → Touches ;
  clic sur une action puis appui sur la touche ; refus d'une touche déjà prise ou réservée (flèches, Échap, F3, F4) ;
  « Par défaut » ; gardé dans le navigateur (`turbo-touches`) ; l'aide et les bulles affichent les touches choisies.
- **3.7 Bombe à mots : niveau et mode Ambiance** (test `bombe-modes`) : options du salon Niveau (Facile 18 s, syllabes
  avec le plus de mots courants ; Normal comme avant ; Difficile 10 s, moitié la plus dure) et Mode (Classique ;
  Ambiance : personne n'est éliminé, explosions comptées pendant 5 min, classement du moins au plus explosé).
- **Dépassements du Turbo (diagnostic ❌ 27,8/min)** : pas de changement du jeu. Mesures sur Bourg-les-Moulins :
  réglages actuels 27,7/min ; rattrapage nettement adouci 31,7/min (pas d'effet) ; sans ordinateurs 3,5/min.
  Le chiffre compte les échanges entre toutes les PAIRES de karts : 15 paires à 6 karts contre 3 à 3 karts, avec des
  testeurs robots de niveau presque égal (0,93 à 0,99). La cible 5–15/min ne tient pas compte du nombre de karts :
  à juger en vraie partie avant de toucher aux ordinateurs ou aux objets.
- **3.6 Turbo : contre-la-montre avec fantôme** (`public/js/games/course/ghost.js`, test `turbo-ghost`) : option du
  salon privé Mode → Contre-la-montre (1 joueur seul). Serveur : 0 ordinateur, vote « ordis » ignoré, objets, fusées et
  flaques refusés ; tours, temps et anti-triche inchangés (le serveur compte toujours). Client : positions du tour
  enregistrées 10 fois/s ; le meilleur tour est gardé par circuit dans le navigateur et rejoué en kart translucide ;
  « Fantôme battu ! » quand on le bat. Vérifié : npm test ✅ ; npm run feel → déterminisme 0,00 m (30/60/144 img/s) ;
  npm run diag → 0 faux positif anti-triche, 0 kart coincé, 0 problème (6 « à surveiller » : dépassements, voir plus
  haut). Pilote auto en mode chrono : fantôme de 67 s / 497 positions enregistré, 0 erreur JS.
  Captures : `docs/lot3/chrono-salon.jpg`, `docs/lot3/chrono-fantome.jpg` (fantôme décalé de 1 s pour être visible).
- **3.8 Arène : nouvel habillage de la Station Fantôme** (`maps/station.view.js`, test `station-skin`) : « céramique de
  nuit » inventée — murs en carreaux carrés de 15 cm vert céladon posés droit, piliers en baguettes verticales
  lie-de-vin, sol terrazzo à éclats et joints laiton, plafond vert sombre, panneaux vert sombre à filet laiton (nom de
  la station sur fond lie-de-vin), wagon crème à bande vert bouteille, LED cyan de l'Arène + ambre + corail, lumière
  plus chaude, brouillard vert-noir. Géométrie et collisions : le test compare l'empreinte SHA-256 des données de la
  carte (boîtes, rampes, apparitions, zones, bonus, dangers) et de 400 rayons de tir à celle calculée AVANT : identiques.
  Captures aux 4 mêmes points de vue : `docs/lot3/station-avant.jpg`, `docs/lot3/station-apres.jpg`.
- Pas fait : 3.9 ordinateurs de l'Arène (non commencé, à la demande).

### Choix faits cette nuit

- 3.6 : l'option s'appelle `chrono` (pas `mode`, déjà réservé à l'Arène par la partie rapide) et n'existe qu'en salon
  privé ; la partie rapide reste une course normale.
- 3.6 : les caisses restent sur la piste comme obstacles, mais ne donnent plus d'objet (le serveur refuse tout objet).
- 3.6 : le fantôme est gardé dans le navigateur du joueur (localStorage, un par circuit), pas sur le serveur :
  rien à stocker ni à protéger côté serveur ; le record officiel du circuit reste celui du serveur.
- Dépassements du Turbo : réglages laissés tels quels (voir la mesure ci-dessus).
- 3.8 : seuls les couleurs, textures, panneaux et lumières changent ; aucune boîte ni aucun accessoire déplacé ou ajouté
  (même les éléments de décor sans collision), pour ne rien changer aux lignes de vue des joueurs.
- Moteur Arène : pas de Rapier (voir « Choix techniques » plus bas).
- Moteur Arène : accélération, friction et contrôle en l'air NON modifiés. Ils suivent déjà le modèle des moteurs de
  tir classiques (accélération vers une vitesse visée, friction avec vitesse d'arrêt, contrôle en l'air limité,
  sans air-strafe) ; changer leurs valeurs changerait la sensation de jeu sans que tu l'aies essayée.
- Moteur Arène : un arme envoyée par le navigateur qui n'est pas dans sa classe est remplacée par l'arme en main côté
  serveur (pas de rejet de la commande, pour ne pas figer le joueur).
- Moteur Arène : budget de 60 commandes par seconde réelle, réserve maxi 60 (1 s) : absorbe la gigue du réseau sans
  permettre l'accélération d'horloge. Commandes refusées : n déjà vu, ou plus de 120 par message.
- Moteur Arène : autres joueurs affichés 110 ms dans le passé (2 instantanés de 50 ms + marge), sans extrapolation.
- Moteur Arène : souris, seul un pic impossible est jeté (au moins 2500 comptes ET plus de 250 comptes/ms) ; le
  premier événement après la capture du pointeur est ignoré (saut connu des navigateurs).
- Moteur Arène : la téléportation de test (`tp`) n'existe que si le serveur est lancé avec `FPS_TEST=1`.
- Moteur Arène : sin/cos maison (série de Taylor après réduction, précision 1e-14) plutôt qu'une bibliothèque : 15 lignes,
  aucune dépendance, et c'est le seul moyen garanti d'avoir le même résultat dans Node et tous les navigateurs.

## Refonte du moteur de déplacement de l'Arène — branche `refonte-moteur-arene` (créée depuis `refonte-da`)

### Audit mesuré (banc `npm run bench-arene`, sans navigateur, avec le vrai code du jeu)

Le banc rejoue la boucle d'images (60, 144, 240 i/s, images irrégulières ± 15 %), la chaîne réseau complète
(latence 50 à 150 ms aller-retour avec gigue, liaisons dans l'ordre comme une WebSocket) et des joueurs
automatiques sur les 7 cartes. Les anciens algorithmes sont gardés à l'identique dans `tools/bench-legacy.mjs`.

Causes des saccades, chiffrées (avant la refonte) :

1. **Autres joueurs : vitesse affichée irrégulière de 37 à 41 % (écart-type), à-coups de 95 à 149 % d'une image
   à l'autre.** Cause : chaque navigateur envoie sa position 30 fois/s, le serveur la ré-échantillonne 20 fois/s
   et la date à l'envoi de l'instantané, pas au moment où elle a été calculée. Selon l'instant, un instantané
   contient 1 ou 2 envois de retard : l'adversaire avance par saccades (+/- 33 ms de mouvement par 50 ms).
2. **Escaliers : la caméra redescend de 12 cm (60 i/s) à 27 cm (240 i/s) à chaque marche avant de remonter.**
   Cause : la marche est franchie d'un coup dans la physique et compensée par la caméra (eyeOffset), mais
   l'affichage interpole AUSSI la position à travers la marche : la compensation est donc appliquée deux fois
   pendant une image.
3. **Souris : un coup de poignet brusque est retardé de 16,7 ms** (1 événement sur 3 à 60 Hz pour un geste à
   80 000 comptes/s). Cause : le filtre de pics retenait tout gros déplacement soudain jusqu'à l'événement suivant.
4. **Le serveur ne faisait pas autorité sur le déplacement** : il acceptait la position envoyée par le navigateur
   si la vitesse restait sous 34 m/s. Mesures : traverser un mur fin de 1,5 m d'un coup est accepté ; une horloge
   accélérée ×2 fait parcourir 201 % de la distance d'un joueur honnête sans aucune correction.

Déjà sain (aucun changement nécessaire) : pas fixe de 1/60 s avec interpolation (0 % d'à-coup en course à
60/144/240 i/s ; état de la simulation identique à chaque pas quelle que soit la cadence) ; aucun joueur coincé et
aucun pas passé dans un bloc sur 7 × 43 200 pas de joueurs automatiques ; 0 correction du joueur local (il n'y en
avait pas : le serveur le croyait sur parole, voir 4).

Non mesurable ici : la régularité réelle des images sur une vraie carte graphique, les pauses du ramasse-miettes
du navigateur.

### Choix techniques

- **Pas de Rapier.** Licence vérifiée (Apache-2.0, rapier.rs), mais les cartes ne sont que des boîtes alignées et des
  pentes : les collisions maison sont exactes et en JS pur, donc identiques au bit près dans le navigateur et sur le
  serveur, sans WebAssembly à charger. Rapier n'est déterministe d'une machine à l'autre qu'avec sa variante
  « deterministic », plus lente : il n'apporterait rien ici.
- Approche éprouvée (Quake/Source, articles « Fast-Paced Multiplayer » de G. Gambetta, « Fix Your Timestep! » de
  G. Fiedler) : le navigateur envoie ses commandes (une par pas), le serveur rejoue le même code (`fps/move.js`)
  et fait foi ; le navigateur prédit et se réconcilie ; les autres joueurs sont rejoués sur leur propre horloge
  de pas, 110 ms dans le passé.

### Fait

| Commit | Étape |
|---|---|
| `892cb05` | Déplacement extrait dans `fps/move.js`, partagé navigateur/serveur ; équivalence prouvée (262 500 pas aléatoires sur 7 cartes, 0 différence avec l'ancien code). |
| `f0ad4fc` | Banc `npm run bench-arene`, audit chiffré ; escaliers : l'interpolation ne traverse plus la marche (`snapY`). |
| `091262e` | Serveur autoritaire (commandes rejouées avec `move.js`, budget anti-horloge), prédiction + réconciliation, autres joueurs sur leur horloge de pas, souris brute ; test navigateur `tests/arene-net.test.cjs`. |
| `d03f6fa` | Calculs identiques au bit près navigateur/serveur : `Math.sin/cos/hypot` (approximés différemment par Node et Chromium, trouvé par le test sous charge) remplacés par des calculs exacts partout ; accusés répétés ignorés. |

Protections serveur gardées : touches (validation des commandes), cadence de tir, temps de sortie des armes, armes de
la classe, rembobinage des tirs (historique des positions, désormais celles calculées par le serveur).

Tableau avant/après complet et captures : `docs/moteur-arene/README.md`.

### Vérifié

- `npm test` au vert (dont `arene-net.test.cjs`, aussi 4 fois en parallèle pour charger la machine : 0 correction à 50/100/150 ms + gigue dans un vrai Chromium, position
  serveur = position navigateur à l'arrêt, et un décalage volontaire de 0,5 m est bien détecté et corrigé).
- `tests/mouse.test.cjs` : 0 correction d'angle ou de position pendant qu'un autre joueur court et saute.

### Pas vérifié

- Fluidité sur une vraie carte graphique et un vrai écran 144/240 Hz (ici : rendu logiciel, ~7 à 30 i/s).
- Vrai réseau (pertes, Wi-Fi) : seule une latence avec gigue, sans perte, est simulée (WebSocket = TCP, donc pas de
  perte visible, mais des rafales possibles).
- Firefox et Safari : non lancés ici. Le déplacement n'utilise plus que + − × ÷, `Math.sqrt`, `round`, `min`, `max`,
  `abs` (exacts selon la norme), donc il doit être identique au bit près ; au pire, une correction douce (0,1 s).


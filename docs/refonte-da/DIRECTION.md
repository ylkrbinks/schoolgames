# Refonte du site : direction artistique « Studio »

Ce fichier est la référence de la refonte. Toute session qui reprend le travail le lit en entier avant de toucher au code, et ne change pas de direction sans l'accord de l'utilisateur.

## Ce que l'utilisateur veut, et ce qu'il a refusé

- **Le but** : un design sobre qui fait jeu vidéo, sans avoir l'air « fait par une IA ».
- **Refusé** :
  - les maquettes arcade néon, cartoon, console, papier ;
  - l'étagère de boîtes de jeu, le code façon panneau d'aéroport, l'écran partagé ;
  - une version épurée bleu nuit avec un accent jaune (trop banale) ;
  - les captures d'écran avec des caractères ASCII.
- **Validé** : l'ambiance d'une vidéo de référence (le site d'une marque de boisson énergisante), à suivre dans l'esprit, sans la recopier : ni ses canettes, ni son logo, ni ses textes.

### La vidéo de référence (description)

- **Chargement** : sur fond noir, le logo en très gros caractères gras, penchés et condensés se remplit de lumière. Un pourcentage minuscule et espacé s'affiche dessous. Puis le site apparaît en fondu.
- **Accueil** :
  - le produit en 3D réaliste (reflets, métal) au centre, posé sur un socle rond ;
  - les autres produits flottent en arc derrière, plus sombres et un peu flous ;
  - des flèches pointillées de chaque côté ;
  - le nom du produit en très gros dessous ;
  - une barre aux couleurs de tous les produits avec un curseur pour choisir ;
  - « Scroller pour découvrir ».
- **Changement de produit** : l'arc tourne, le nom change en glissant, et le fond prend la couleur du produit.
- **Défilement** : le produit grossit et pivote, tout le fond se remplit de sa couleur, des blocs de texte apparaissent un par un à gauche, et des pastilles rondes à droite marquent la progression. Un énorme titre flou derrière l'objet devient net. La page finit sur un « mur » de tous les produits en vague.
- **Interface** :
  - très peu de boutons : son (petites barres animées), langue, menu, un bouton blanc ;
  - le logo au centre en haut ;
  - de petits coins en équerre aux bords de l'écran, comme un viseur.
- **Style** :
  - fond noir et sol gris éclairé, comme un studio photo ;
  - la couleur vient seulement du produit choisi ;
  - titres gras, penchés et condensés ;
  - petits textes discrets.

## La direction pour Cool Games

- **Scène** : fond « studio » noir, sol gris éclairé, halo de la couleur du jeu choisi.
- **Couleur par jeu** (variable CSS `--game`, avec l'attribut `data-game` sur un parent) :

  | Jeu | Code | Couleur |
  |---|---|---|
  | Chromo | `cartes` | `#2fae78` |
  | Bombe à mots | `bombe` | `#8a5cf0` |
  | Turbo | `course` | `#e8552f` |
  | Arène | `fps` | `#22b5c9` |

  Le reste de l'interface est en gris graphite (`#050506` à `#f2f2f4`).
- **Typo** :
  - Archivo, police variable, en 900, italique, largeur 62 %, majuscules, pour les titres ;
  - Archivo normale pour le texte ;
  - JetBrains Mono pour les petits chiffres et le pourcentage.
  - Les polices sont hébergées dans `public/fonts`.
- **Boutons** :
  - principal : la couleur du jeu, texte noir, titre penché (« JOUER À TURBO ») ;
  - bouton blanc pour les actions d'en-tête ;
  - secondaire : un simple filet.
- **Éléments signature** :
  - code de salon en 5 touches de clavier (`.keys`) ;
  - socle rond (`.pedestal`) ;
  - barre des couleurs des jeux avec curseur (`.swatch-track`) ;
  - coins en équerre (`.corners`) ;
  - indicateur de son (`.eq`) ;
  - préchargement (`.studio-load`) ;
  - titre qui change en glissant (`.title-swap`).
- **Animations** : une seule courbe (`cubic-bezier(.22,1,.36,1)`), pas de rebond, pas de pulsation ni de flottement en boucle. Tout est coupé avec `prefers-reduced-motion` ou `.reduce-motion`.
- **Accueil** : carrousel en arc des 4 jeux. Au centre, un **vrai objet 3D par jeu** (Three.js, déjà dans le site) posé sur le socle :
  - Turbo : le kart du jeu ;
  - Chromo : une carte épaisse avec reflets ;
  - Bombe : la bombe avec sa mèche ;
  - Arène : l'arme ou le personnage.

  En attendant les objets 3D, la maquette utilise des captures des jeux.

La maquette validée en esprit est `docs/refonte-da/maquette-accueil.html`. Il y a aussi la vidéo `maquette-accueil.mp4` et les captures `capture-*.jpg`.

## Le plan

La version téléphone est mise de côté : le site doit rester utilisable sur téléphone, sans travail de design dessus. Le site se joue surtout sur ordinateur.

0. **Bases**, dans `public/ui/ui-tokens.css`, qui pilote tout : couleurs, polices, boutons, panneaux, badges, onglets, barres, nouveaux éléments.
1. **Accueil** (`public/index.html`, `public/js/app.js`) :
   - préchargement branché sur le vrai réveil du serveur Render ;
   - prénom demandé dans la scène ;
   - carrousel 3D ;
   - « Jouer à… » et « Rejoindre » avec le code ;
   - Amis et Paramètres en panneaux.
2. **Salon d'attente** (`public/ui/salon.js`, `salon.css`) :
   - code en grand ;
   - joueurs sur une rangée de socles ;
   - choix du jeu avec la barre de couleurs ;
   - compte à rebours en gros chiffres penchés ;
   - petit podium des résultats ;
   - objet 3D du jeu en fond.
3. **Accueil de l'Arène** (`public/arene.html`, `public/ui/home.*`, `loadout.*`, `character.*`) : même scène et même typo, avec la couleur de l'Arène.
4. **Éléments communs** : fenêtres, messages, écran de réveil du serveur, `offline.html`.
5. **Dans les jeux** : seulement l'habillage (affichages de jeu, pause, écrans de fin). On ne touche ni au gameplay ni aux protections serveur.
7. **Vérification** :
   - `npm test` ;
   - mesures Turbo sans dégradation (`npm run feel` : déterminisme 0,00 m, 0 faux positif anti-triche, 0 kart bloqué) ;
   - contraste, clavier, fluidité ;
   - captures avant/après.

## État d'avancement

- Branche `refonte-da`, partie de `main` (fca6bd3).
- Étapes faites (une capture par étape dans ce dossier, validée par l'utilisateur avant chaque commit) :
  - 0 : jetons, polices Archivo et JetBrains Mono (8695c17) ;
  - 1 : accueil « studio », carrousel en arc des 4 jeux, couleur du jeu sur la scène (7183c2d, `etape1-accueil.jpg`) ;
  - 2 : salon (53df96c, `etape2-salon.jpg`) ;
  - 3 : accueil et salon de l'Arène (4560b72, `etape3-arene.jpg`) ;
  - 4 : fenêtres, messages, réveil du serveur, sous-écrans de l'Arène (30bfbc5, `etape4-communs.jpg`) ;
  - 5 : habillage en jeu, Archivo partout, Fredoka et Rajdhani plus chargés (583b2f7, `etape5-en-jeu.jpg`) ;
  - 6 (téléphone) : abandonnée, le site vise l'ordinateur ;
  - 7 : vérification (`etape7-fins.jpg`) : écrans de fin de l'Arène et bandeau du podium Turbo mis au style.
  - restes (`restes-lotA.jpg`) : objets 3D du jeu sur le socle de l'accueil (`public/js/home-objects.js` : kart et fusil
    des jeux, cartes Chromo et bombe dessinées), préchargement qui attend le réveil du serveur, anciennes polices
    supprimées, résultats du salon à la place de la grande capture (tout tient en 1366×768).
- Reste à faire : version téléphone, si l'utilisateur la redemande.

## Règles de travail

- Répondre en français, court et bien expliqué. Vérifier en ligne les faits techniques incertains.
- **Avant chaque commit d'étape**, envoyer une capture et attendre le oui de l'utilisateur.
- Un commit par étape, sur `refonte-da`. **Ne pas déployer** sur Render, ne pas pousser sur `main`, pas de force-push, sans demande explicite.
- Ne jamais afficher de secret ni de variable d'environnement.
- Arrêter seulement les serveurs qu'on a lancés soi-même.
- Pas de plagiat : rien de copié d'un jeu ou d'un site existant (noms, logos, objets, textes).
- L'utilisateur surveille sa consommation : rester économe (peu de captures, pas de relectures inutiles).

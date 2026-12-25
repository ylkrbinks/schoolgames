# Cool Games

Des petits jeux à plusieurs dans le navigateur, **sans inscription**. On entre d'abord son prénom, puis on a trois choix :

- **entrer un code** à 5 chiffres pour rejoindre des amis ;
- **partie rapide** : on choisit un jeu et on rejoint une partie publique ouverte (ou on en crée une). Elle démarre toute seule 15 s après l'arrivée du 2e joueur ;
- **créer une partie privée** et partager son code.

Quand on quitte une partie, le site demande si l'on quitte **seul** (les autres continuent) ou **avec le groupe** (tout le monde revient au salon ; en partie rapide, seul l'hôte peut le faire).

## Les jeux

| Jeu | Joueurs | Principe |
|---|---|---|
| **Chromo** | 2 à 8 (1 à 8 en partie privée) | Jeu de cartes de couleurs : pose une carte de la même couleur ou du même symbole. Cartes spéciales : +2, Saute, Demi-tour, Caméléon (choisir la couleur), Caméléon +4. Le premier qui n'a plus de cartes gagne. 30 s par tour. Dans un salon privé, l'hôte peut ajouter 1 à 3 **ordinateurs** (option « Ordinateurs ») : on peut alors jouer seul. Ils posent la couleur dont ils ont le plus, attaquent (+2, Saute) quand le suivant va gagner, gardent les Caméléons pour la fin, crient « CHROMO ! » (mais l'oublient parfois) et font « Contre ! » si tu oublies (`server/games/cartes-bot.js`). |
| **Bombe à mots** | 1 à 8 | Écris un mot qui contient les lettres de la bombe avant la fin du temps (15 s, visible). Sinon la bombe explose : tu perds un cœur (3 cœurs). Les lettres sont choisies pour être faciles, et le jeu montre des exemples de mots quand la bombe explose. Les accents ne comptent pas. |
| **Turbo** | 1 à 8 | Course de karts en 3D, 3 tours, 3 circuits (rizières au couchant, cerisiers en fleur, nuit de festival), 8 pilotes, 50/100/150cc. Chacun choisit son pilote et vote pour le circuit et la vitesse (45 s). Dérapage à étincelles (Espace), figures sur les tremplins, départ canon, pièces, 7 objets (E), planeur. Complété par des ordinateurs jusqu'à 8 karts (réglable en partie privée). Le jeu vient de [Ponpoko Kart](https://github.com/tanuu5/ponpoko-kart) (licence MIT, texte dans `ponpoko/LICENSE`), traduit et adapté au multijoueur : ses sources sont dans `ponpoko/`, la version servie dans `public/ponpoko/` (la refaire : `cd ponpoko && npm install && npm run build`). Chaque navigateur calcule son kart, l'un d'eux calcule aussi les ordinateurs ; le serveur (`server/games/kart.js`) relaie et refuse les vitesses et arrivées impossibles. L'ancien Turbo (9 circuits) reste dans `server/games/course*` et `public/js/games/course*`, sans être proposé. |
| **Arène** | 1 à 8 | FPS nerveux en 3D, sur ordinateur, personnages simples et arrondis. **Accueil à part** (`arene.html`, lien « Personnage, armes et menu » dans le panneau Cartes du site) : ton personnage en 3D sur un socle, gros bouton JOUER (partie rapide dans le dernier mode choisi), « Choisir un mode » (grandes cartes de modes, choix de la carte puis partie rapide ou partie privée ; Domination et Capture de drapeau marquées « Bientôt »), rejoindre avec un code, ping, réglages rapides (sons, musique, animations réduites, mode économie, daltoniens) ; en quittant la partie on revient sur cet accueil. **Personnage** : aperçu 3D qu'on fait tourner (poses repos, victoire, salut), onglets Peau, Cheveux, Yeux, Coiffe, Tenue, Gants, Motif, Couleur (le même personnage conduit les karts de Turbo) avec raretés (commun, rare, épique, légendaire) et objets verrouillés par niveau ; survol = essayage, Équiper = enregistré dans le navigateur (`public/js/games/fps/skins.js`). L'apparence est envoyée au serveur en rejoignant une partie : les autres la voient en jeu, et la couleur choisie sert de couleur de veste en Chacun pour soi si personne ne l'a déjà (en Équipes, la veste reste rouge ou bleue). Niveau, XP, monnaie, actualités, défi du jour et amis y sont pour l'instant des données de démonstration (`public/ui/demo-data.js`). **Salon de l'Arène** (`public/ui/salon.js`) : cartes des joueurs avec leur vrai personnage (portrait 3D), niveau, hôte, statut PRÊT ; en Équipes, colonnes Rouges / Bleus avec « Rejoindre » (le choix est respecté au lancement, sinon placé au hasard pour équilibrer) ; chat avec messages rapides ; code à copier ; l'hôte d'une partie privée change le mode et la carte (« Changer », ce qui annule les PRÊT). Quand tout le monde est prêt, compte à rebours de 5 s puis lancement (Espace pour annuler) ; en partie rapide, lancement automatique 15 s après l'arrivée du 2e joueur. Clavier : Espace prêt, T chat, Entrée envoyer. Les cartes proposées dépendent du mode : Duel et Équipes sur les petites et moyennes cartes, Chacun pour soi à partir des moyennes (`MODE_SIZES` dans `shared.js`). Modes : **Duel** (1 contre 1, premier à 10 manches), **Équipes** (2 contre 2 jusqu'à 4 contre 4, une manche est gagnée quand toute l'équipe adverse est éliminée, première équipe à 7 manches ; une fois éliminé on regarde un coéquipier) et **Chacun pour soi** (jusqu'à 8, on réapparaît, premier à 25 éliminations, 4 min max). Au début de chaque partie à plusieurs : **échauffement de 30 s** (on joue librement, rien ne compte, réapparition en 1 s) avec les règles du mode et de la carte affichées à l'écran ; au bout des 30 s, la partie démarre direct. 9 cartes, toutes de nuit (« Nuit des lanternes » : lune froide, lanternes chaudes, sol mouillé). Cartes compactes à étages, dessinées sur une grille dans `public/js/games/fps/maps/grids.js` (ruelles, balcons, passerelles, fenêtres de tir, cachettes, trois chemins reliés, 95 % des lignes de tir sous 20 m, soin à ramasser) : **Souk**, **Citadelle**, **Entrepôts**, **La Cour**, **Refuge**, **Ruines**, **Pagode** (jardin japonais), **Canaux** (ville sur l'eau, on marche dans le canal) et **Fête foraine**. Peu de caisses : les abris sont surtout des murets, piliers, arcades et passages couverts. Les six anciennes grandes cartes (Skatepark, Médina, Sommet, Lagon, Temple, Ville) sont rangées dans `maps/archives.js`, avec le mode d'emploi pour les remettre. Matières en relief fabriquées par le code (`surfaces.js`), lumière et ombres des lanternes calculées au chargement (`light.js`), palettes dans `looks.js`. Physique nerveuse (slide-hop) : accélération au sol très vive, glissade en touchant le sol accroupi (boost de vitesse, caméra baissée), sauter pendant la glissade garde tout l'élan et la glissade suivante en rajoute (jusqu'à ~24 m/s), ressauter dans les 60 ms après l'atterrissage ne fait rien perdre, accroupi en l'air = chute rapide (gravité ×2,4) ; en l'air la trajectoire reste droite (pas d'air-strafe : tourner la caméra ne fait ni virer ni accélérer). « Saut lunaire » (lâcher l'accroupi juste avant de sauter en glissade va plus haut), pentes qui accélèrent en glissade et servent de tremplin. Changer d'arme prend du temps (on range l'arme, puis on sort la nouvelle : couteau 0,3 s, pistolet 0,35 s, mitraillette 0,4 s, fusil 0,5 s, pompe 0,55 s, sniper 0,65 s), sans tir, visée ni rechargement pendant ce temps (vérifié aussi par le serveur) ; le viseur pâlit tant que l'arme n'est pas prête. Armes en main plus petites et rangées dans le coin pour mieux voir. Visée précise : recul en motif fixe qu'on apprend, plus faible en visant ; l'arme ne bouge pas avec la souris. En jeu, l'écran n'affiche que le HUD (plus de barre en haut), épuré et transparent (`public/ui/hud.css`) : vie en bas à gauche (barre qui passe du vert au rouge, clignote sous 25 %, armure et puissance au-dessus), munitions en bas à droite (chargeur / capacité, silhouette de l'arme, emplacements 1-2-3, « R Recharger » quand il le faut), scores et chrono en haut au centre (plaques rouge / bleue, ou ta place face au premier en Chacun pour soi), fil des éliminations en haut à droite (arme, headshot, tes lignes surlignées), messages au centre (+100 ÉLIMINATION, HEADSHOT, SÉRIE x3), repère de touche blanc ou rouge, flèche de dégâts, vignette rouge sous 30 % ; taille, opacité et affichage images/s + ping réglables dans Paramètres. **Échap** : pause au fond flouté avec trois gros boutons Reprendre, Paramètres et Quitter, plus le code de la partie. **Paramètres** : onglets Contrôles (sensibilité, sensibilité en visant, souris inversée, champ de vision, toutes les touches réglables avec deux touches par action ; une touche déjà prise est retirée de l'autre action, qui s'affiche en rouge si elle n'a plus de touche ; Échap annule, Retour arrière efface), Vidéo (qualité, plein écran, balancement), Audio (volume général, effets du jeu, son de touche, sons et musique des menus), Interface (taille, opacité, images/s + ping, viseur avec aperçu en direct) et Compte (profil, niveau de démo, tout remettre par défaut) ; « Réinitialiser » remet l'onglet par défaut. Tout est gardé dans le navigateur. **Tab** : tableau des scores (équipes en couleur avec leurs manches, ou classement en Chacun pour soi ; score, éliminations, morts, K/D, ping de chacun envoyé par le serveur ; ta ligne surlignée). **Écran de mort** : qui t'a éliminé, avec quelle arme, à la tête ou non, les PV qu'il lui reste, compte à rebours de réapparition (ou « Fin de la manche pour toi ») et bouton Changer de classe (B). **Fin de partie** (14 s) : Victoire / Défaite / Égalité, confettis, podium des 3 premiers avec leurs personnages, MVP, tes stats (score, éliminations, morts, K/D, têtes, précision, meilleure série), barre d'XP qui monte avec passage de niveau et pièces gagnées (XP et pièces encore en démo), REJOUER (tu reviens au salon déjà prêt) et MENU. **Touche B** : écran Équipement (arme principale seulement, aperçu 3D qu'on fait tourner, stats comparées au survol, 1 à 4 pour choisir, Entrée pour équiper, B ou Échap pour revenir) ; l'arme est donnée tout de suite pendant l'échauffement ou en entraînement, sinon à la prochaine apparition ou manche, et le choix est retenu. 4 classes (touche B) : Fusil d'assaut, Mitraillette, Sniper ou Fusil à pompe (8 plombs, recharge cartouche par cartouche, tirer interrompt la recharge), toujours avec un pistolet (touche 2) et un couteau de combat (touche 3 : clic gauche taille en alternant les côtés, clic droit estoc plus lent et plus fort, un coup dans le dos élimine ; on court 15 % plus vite couteau en main). Toutes les valeurs des armes sont dans `public/js/games/fps/weapons.js` (voir `public/js/games/fps/ARMES.md`) ; la dispersion est tirée d'une graine que le serveur rejoue, il valide chaque tir (arme en main, cadence, chargeur, dispersion selon la posture, départ depuis les yeux du joueur : `tests/arene-tirs.test.mjs`). Sons enregistrés (`public/sounds`, `public/ui/sounds.js`). Déplacements : Espace maintenu = sauts enchaînés, Maj ou C en courant ou en retombant = glissade (on garde l'élan en sautant pendant la glissade), Maj ou C en l'air = chute rapide. Tête / torse / jambes, la vie remonte après 3,5 s sans dégâts. Points : +100 élimination, +50 tête, +25 en glissade, +25 en plein vol. ZQSD/WASD, souris, clic gauche tirer, clic droit viser, 1/2/3 ou molette changer d'arme (1 à 4 dans l'écran Équipement), R recharger, Tab scores, Échap menu. Seul : entraînement. |

## Lancer sur ton ordinateur

Il faut [Node.js](https://nodejs.org) version 20 ou plus.

```bash
npm install
```

```bash
npm start
```

Puis ouvre http://localhost:3000. Pour tester seul à plusieurs joueurs, ouvre plusieurs onglets : chaque onglet compte comme un joueur différent.

## Mettre en ligne gratuitement (Render)

1. Mets ce dossier sur un dépôt GitHub.
2. Crée un compte sur https://render.com (connexion avec GitHub, pas de carte bancaire).
3. **New → Web Service**, choisis le dépôt.
4. Réglages :
   - **Runtime** : Node
   - **Build Command** : `npm install`
   - **Start Command** : `npm start`
   - **Instance Type** : Free
5. Clique sur **Deploy**. Au bout de quelques minutes, le site est en ligne à une adresse du type `https://ton-site.onrender.com`.

À savoir sur l'offre gratuite : le serveur **s'endort après 15 minutes sans joueur**. Le premier qui ouvre le site attend alors environ une minute (un message « Le serveur se réveille… » s'affiche). Ensuite, tout est rapide.

Chaque fois que tu pousses du code sur GitHub, Render remet le site à jour tout seul.

## Diagnostic de Turbo (bots testeurs)

Deux outils pour vérifier que la course marche, qu'elle est fluide et qu'elle a du rythme.

**1. Course de bots testeurs** (aucun navigateur, quelques minutes) :

```bash
npm run diag
```

Lance le vrai serveur, puis une course sur chaque circuit avec 3 testeurs + 3 ordis. Les testeurs sont de vrais clients WebSocket qui pilotent comme des joueurs (dérapages, cubes, objets, carapaces, bombes) à travers une connexion simulée (fibre, wifi, 4G, wifi chargé avec pics de latence). Le rapport vérifie : déroulé de la course (vote, arrivées, fin, déconnexion puis retour en course), anti-triche (aucun joueur honnête corrigé, et un « tricheur » qui tente téléportation, fausse arrivée, rafale de carapaces, objets de loin, messages abîmés…), régularité du réseau, fluidité des autres karts à l'écran (à-coups, prédiction, retard, écart avec la vraie position), dynamisme (temps au tour, écarts, dépassements, temps en turbo). Résumé dans le terminal (✅ ⚠️ ❌) et rapport détaillé dans `diag-turbo-rapport.html`. Options : `--track 0` (un seul circuit), `--testers 4`, `--bots 2`, `--out fichier.html`.

**2. Pilote automatique dans le jeu** : ajoute `?diag` à l'adresse (par exemple `http://localhost:3000/?diag&bots=5`, ou l'adresse du site en ligne), crée une partie et lance Turbo. Le vote se fait tout seul, ton kart roule seul (départ turbo, dérapages, boosts, objets, figures, pause, vue spectateur) et un petit panneau en bas à gauche montre les mesures en direct. À l'arrivée, un bulletin s'affiche : mécaniques vérifiées une par une, fluidité de l'image (images par seconde, saccades, longues tâches), fluidité des autres karts, dynamisme ; bouton « Copier le rapport ». C'est le seul moyen de mesurer la vraie fluidité, sur ta machine et ta carte graphique.

## Pilotage de Turbo : banc de mesure et réglages

```bash
npm run feel
```

Banc sans navigateur (quelques secondes) : même physique que le jeu, pas fixe de 1/60 s. Mesure la réponse de la direction à 8, 16 et 24 m/s, l'accélération, les à-coups (slalom, herbe, mini-turbo), l'entrée et la sortie de dérapage, le contre-braquage (35° → moins de 8°), le déterminisme (10 fois la même course, 30/60/144 images/s) et les temps au tour. Options : `--preset "Glissant"`, `--set steerFall=14,alignD=9` (essayer un réglage), `--quick` (sans les circuits), `--json fichier.json`. Les cibles sont vérifiées par `tests/pilotage.test.mjs`.

En jeu, **F4** ouvre le panneau de réglage du pilotage : 4 préréglages (« Dynamique » par défaut, à mi-chemin entre « Équilibré » et « Arcade nerveux », puis « Équilibré », « Arcade nerveux », « Glissant »), des curseurs (montée et retour du volant, courbe, limites, fondus du dérapage, contre-braquage assisté, rappel, amortissements, lissage du sol) et une lecture en direct (vitesse, dérive, lacet, à-coup, état). Les réglages restent dans le navigateur et ne touchent que ta voiture. **F3** affiche les infos de conduite détaillées.

## Comment c'est organisé

```
server/
  index.js        serveur web + WebSocket (/ws)
  rooms.js        parties, codes à 5 chiffres, hôte, reconnexion
  words.js        dictionnaire français (Bombe à mots)
  common.js       mots courants et syllabes faciles (Bombe à mots)
  games/          règles de chaque jeu (côté serveur)
public/
  index.html      accueil (carrousel des 4 jeux, modes, code, partie entre amis, panneaux Amis / Paramètres / Cartes), salon, écran de jeu
  arene.html      accueil de l'Arène (personnage 3D, JOUER, profil, défi, actualités)
  ui/             design system « Arcade coloré » de l'Arène : ui-tokens.css, icons.js, ui-sfx.js, ui-kit.js,
                  home.* (accueil), demo-data.js (données fictives), styleguide.html (guide de style)
  css/site.css    style du site (accueil, salon, barre de jeu, fenêtres), DA de ui/
  css/style.css   style des jeux
  js/app.js       navigation et salon
  js/net.js       connexion au serveur (reconnexion automatique)
  js/games/       affichage de chaque jeu (fps/ : Arène, course/ : circuit et voitures 3D de Turbo)
  vendor/         three.min.js + three-addons.js (3D de l'Arène et de Turbo, chargées seulement pour ces jeux)
  config.js       adresse du serveur si le site est hébergé ailleurs
tools/
  diag-turbo.mjs  bots testeurs de Turbo (npm run diag)
  feel-turbo.mjs  banc de mesure du pilotage de Turbo (npm run feel)
```

- Le serveur fait foi pour les cartes et la bombe, donc impossible de tricher en modifiant la page.
- Pour la course, chaque navigateur calcule sa voiture et envoie sa position 20 fois par seconde, avec l'heure de son ordinateur : le serveur la recale sur la sienne pour que les autres le voient rouler régulièrement même si sa connexion est irrégulière.
- Pour l'Arène, chaque navigateur calcule ses déplacements (le serveur refuse les vitesses impossibles) ; les tirs sont vérifiés par le serveur, en tenant compte du ping.
- Si quelqu'un recharge la page ou perd le wifi, il a 20 secondes pour revenir à sa place.

### Ajouter un jeu

1. Crée `server/games/monjeu.js` : une classe avec `start()`, `onMessage(id, data)`, `onLeave(id)`, `onRejoin(id)`, `destroy()`. Elle appelle `room.endGame(resultats)` à la fin.
2. Déclare-le dans `server/games/index.js`.
3. Crée `public/js/games/monjeu.js` avec `mount(element, api)`, qui renvoie `{ onMessage, unmount }`.
4. Déclare-le dans `GAMES` en haut de `public/js/app.js`.

## Crédits

Dictionnaire : [an-array-of-french-words](https://github.com/words/an-array-of-french-words) (licence MIT).

Sons : Kenney, Oculus Audio Pack 01 (Oculus VR, CC BY 4.0), qubodup, domasx2, craigsmith, ReadeOnly, Planman et Mateusz_Chenc ; auteurs, sources et licences dans [`public/sounds/SOURCES.txt`](public/sounds/SOURCES.txt).

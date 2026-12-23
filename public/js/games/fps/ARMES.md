# Système d'armes de l'Arène

5 armes à balles (fusil d'assaut, mitraillette, sniper, fusil à pompe, pistolet) + 1 couteau de combat.
Toutes sont décrites dans `weapons.js` (données pures, lues par le navigateur ET le serveur).
Un seul moteur lit cette config : aucune arme n'a de code à elle.

## Modules
| Fichier | Côté | Rôle | Étape |
|---|---|---|---|
| `fps/weapons.js` | partagé | config des 5 armes + couteau, 4 classes, apparences de couteau + calculs communs (portée, dispersion, recul, plombs à graine, couteau, TTK) | 1 |
| `fps/shared.js` | partagé | carte, joueur, boîtes de tir ; `WEAPONS` / `CLASSES` / `loadout` dérivés de weapons.js | 2 |
| `fps/weaponsys.js` | client | `WeaponSystem` : états (prête, tir, culasse/pompe, rechargement, changement, visée), cadence, chargeur, rechargement chargeur ou cartouche, visée, dispersion + bloom, recul (dessin + retour), prédiction locale | 2 |
| `server/games/fps.js` | serveur | arbitre : vérifie cadence / munitions / origine, recalcule les plombs avec la graine, compensation de latence, zones, portée, tête, armure, élimination | 2 |
| `fps/guns.js` | client | modèles des 5 armes + couteau de combat (+ karambit en apparence, optionnel) et leurs animations | 3–4 |
| `fps/vfx.js` | client | pools : flash, douilles (InstancedMesh), traceurs, impacts, décalcomanies, nombres de dégâts | 5 |
| `fps/sfx.js` | client | sons enregistrés (`public/sounds`) nommés dans `sound` (tir, rechargement en 2 temps, changement, touche, tête, élimination, clic à vide, couteau sur mur / sur joueur) | 5 |
| `fps/hud.js` | client | viseur dynamique (reflète la dispersion), munitions, indicateurs, fil des éliminations, menu des classes | 6 |
| `fps.js` | client | boucle de jeu : entrées, physique, réseau ; branche les modules ci-dessus | 2–6 |

## Flux d'un tir (de l'entrée au hitmarker)
1. **Entrée** : clic gauche → `WeaponSystem.trigger(now)`.
2. **Autorisation** : état « prête », délai entre deux tirs écoulé (`fireDelay`), culasse/pompe manœuvrée.
   Chargeur vide → clic sec + rechargement automatique. Pendant un rechargement cartouche par cartouche, tirer l'interrompt.
3. **Dispersion** : `spreadCone()` = hanche ↔ visée (selon l'avancement de la visée) + course / saut / glissade + bloom
   (dispersion de rafale : `bloom` par tir, se referme `bloomDelay` après le dernier tir, réduite à 40 % en visant). Le viseur
   à l'écran est ce cône, à l'échelle.
   Graine aléatoire → `pelletOffsets()` donne la direction de chaque balle ou plomb.
4. **Effets locaux immédiats** : flash, douille, son, recul (`recoilAt(n° du tir)` sur la caméra + recul du viewmodel),
   traceur jusqu'au mur touché (rayon contre la carte). Le joueur n'attend jamais le serveur pour « sentir » son tir.
5. **Envoi** : `{ a:'shot', w, o (œil), d (direction visée), seed, n° du tir }`.
6. **Serveur** : vérifie la cadence, les munitions, l'arme en main, impose l'origine (les yeux du joueur) et le cône minimal.
   Recalcule les mêmes plombs avec la graine, recule les adversaires dans le temps (latence), lance les rayons contre
   les boîtes de tir (tête, torse, jambes) puis contre la carte. Dégâts = `damageAt(arme, zone, distance)` × bonus,
   armure, coup dans le dos.
7. **Réponses** : au tireur `hit` (zone, dégâts, élimination) ; à la victime `hurt` (vie, direction) ; à tous `shot`
   (traceurs des autres) et `kill` (fil des éliminations).
8. **Retour visuel** : hitmarker blanc (corps), rouge + son aigu (tête), croix spéciale (élimination), chiffre de dégâts,
   vignette rouge + flèche de direction chez la victime, ligne dans le fil des éliminations avec l'icône de l'arme.

Toutes les armes sont hitscan : il n'y a aucun projectile simulé.

# Rig des bras, mains et personnages (Arène)

Tout est construit par code (pavés chanfreinés, flat shading), sans fichier externe.
Les nouveaux modules remplacent progressivement `buildArms` / `fist` (guns.js) et `avatar.js`.

## Modules
| Fichier | Rôle | Étape |
|---|---|---|
| `rig/materials.js` | matériaux partagés par couleur (flat + liseré « rim »), `chamferBox` (44 triangles), `shade` | 1 |
| `rig/hand.js` | `createHand`, poses (`HAND_POSES`, `blendPose`), enroulement auto `wrapAround`, 8 peaux, 6 gants | 1 |
| `rig/arm.js` | bras complet (manche, avant-bras conique, manchette, détails) + IK à 2 segments | 2 |
| `rig/grips.js` | ancrages des 5 armes + couteau (main droite, main gauche, ADS, recharge, inspection) + poses de doigts | 3 |
| `rig/fpsanim.js` | animations FPS pilotées par les ancrages (idle, tir, recharge avec chargeur tenu, swap, inspection, ADS) | 3 |
| `rig/viewmodel.js` | rendu du viewmodel : caméra dédiée (FOV 68), effacement de la profondeur, éclairage rim | 4 |
| `rig/character.js` | personnage articulé, vêtements, couleur d'équipe, locomotion, mort | 5–6 |
| `rig/skins.js` | données des skins (peaux, vestes, gants, couvre-chefs, motifs) | 7 |
| `public/dev/*.html` | une page de test autonome par étape | 1–7 |

Les ancrages sont mis dans `rig/grips.js` et pas dans un `weapons.js` : `WEAPONS` (shared.js) est lu par le serveur et ne
doit contenir que des règles de jeu, pas de données visuelles.

## Conventions
- Unités : mètres, taille réelle. Repère Three.js : y en haut ; l'avant de la caméra / de l'arme est -z.
- **Main** : origine = articulation du poignet ; doigts vers -z ; dos de la main vers +y ; pouce en -x (main droite).
  La main gauche est le miroir exact en x (construite avec `side = -1`, pas d'échelle négative).
- **Flexion** positive = vers la paume. Une pose = `{ index:[base,bout], middle, ring, pinky, thumb:[écart, rotation, base, bout], spread }` (radians, spread de 0 à 1).
- **Bras** : chaîne épaule -> coude -> poignet ; l'IK place le poignet sur l'ancrage ; un vecteur « pôle » oriente le coude (vers le bas-extérieur).
- **Ancrage** (étape 3) : `{ pos:[x,y,z], rot:[x,y,z], pose:'nom' | pose, wrap?: { center, axis, radius } }` dans le repère de l'arme.
  Si `wrap` est donné, les doigts sont calculés par `wrapAround` (ils touchent réellement la poignée).
- **Skin** (étape 7) : `{ skin, sleeve, pattern, glove, gloveColor, accent, headgear }` ; mêmes données pour le viewmodel et le personnage.

## Budgets
- Main : 880 triangles (mains nues), 1 232 (gants tactiques) ; 1 matériau par couleur, partagé.
- Personnage complet : < 1 500 triangles (main simplifiée : 3 blocs).

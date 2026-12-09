// Bombe à mots : mots français COURANTS (avec leurs accents), utilisés pour
//  1) ne garder que des syllabes faciles (présentes dans beaucoup de mots connus),
//  2) montrer un exemple de mot quand le temps est écoulé.
// Tous les mots du grand dictionnaire restent acceptés pendant la partie.
export const COMMON = `
maison chat chien oiseau poisson cheval lapin souris vache cochon mouton poule canard lion tigre ours loup renard
singe girafe zèbre éléphant serpent tortue grenouille papillon abeille fourmi araignée dauphin requin baleine
table chaise lit porte fenêtre mur toit cuisine salon chambre jardin garage escalier armoire bureau lampe
tapis rideau miroir canapé frigo four placard douche baignoire toilettes clé verre assiette fourchette
couteau cuillère bol tasse bouteille casserole
pain beurre fromage lait œuf pomme poire banane orange fraise cerise raisin citron tomate carotte salade
patate frite pizza pâtes riz viande poulet jambon gâteau chocolat bonbon glace confiture sucre sel
poivre soupe sandwich crêpe biscuit yaourt café thé jus eau sirop croissant baguette tarte
école classe cartable cahier livre stylo crayon gomme règle trousse tableau professeur maître maîtresse élève
copain copine ami amie camarade collège lycée cantine récréation devoir leçon examen note
voiture camion moto vélo bus train avion bateau métro tramway taxi route rue ville village pays monde
maman papa frère sœur bébé enfant famille parent oncle tante cousin cousine grand-père grand-mère
tête cheveux oreille nez bouche dent œil yeux bras main doigt jambe pied genou ventre dos cœur
soleil lune étoile nuage pluie neige vent orage ciel mer plage montagne forêt rivière lac île sable
arbre fleur herbe feuille rose
rouge bleu vert jaune noir blanc gris violet marron
grand petit gros beau belle joli jolie gentil méchant content triste rapide lent chaud froid nouveau vieux
jeune long court fort facile difficile drôle sympa super génial
manger boire dormir jouer courir sauter marcher nager chanter danser lire écrire parler regarder écouter
dessiner compter penser aimer adorer donner prendre porter tomber monter descendre ouvrir fermer acheter
vendre chercher trouver gagner perdre partir arriver rester venir aller faire dire voir savoir pouvoir
vouloir travailler apprendre comprendre oublier rire pleurer crier appeler attendre commencer finir
jeu ballon football basket tennis sport match équipe joueur partie carte musique chanson guitare piano
film télévision ordinateur téléphone tablette console vidéo photo image dessin histoire conte
bonjour bonsoir salut merci pardon oui non bravo
matin midi soir nuit jour semaine mois année hiver printemps été automne lundi mardi mercredi jeudi
vendredi samedi dimanche heure minute seconde
roi reine prince princesse château dragon fantôme sorcière monstre robot pirate trésor
docteur pompier policier boulanger facteur cuisinier
argent cadeau anniversaire fête vacances voyage valise
chapeau manteau pantalon chemise robe jupe chaussure chaussette pull veste casquette lunettes
bougie guirlande sapin Noël
lumière bruit couleur forme nombre chiffre lettre mot phrase question réponse
`.trim().split(/\s+/);

// Syllabes candidates (faciles à lire et à prononcer).
export const EASY_SYLLABLES = `
an ar au ba be bo bou ca ce ch ci co da de di en er eu fa fe fi fr ga gr il in ir la le li lo lu
ma me mi mo na ne ni no oi on or ou pa pe pi pl po pr ra re ri ro ru sa se si so ta te ti to tr
ur va ve vi vo
ain age ant ble bon cha che eau ent ion ier lle mon oir ond our pou ser son ter tou tre
`.trim().split(/\s+/);

// Mots récents ou d'usage courant absents du grand dictionnaire.
export const EXTRA_WORDS = `
burger burgers smartphone smartphones wifi selfie selfies emoji emojis manga mangas tablette tablettes
youtubeur youtubeurs youtubeuse streameur streameuse gamer gamers baskets hashtag hashtags spoiler
cookie cookies donut donuts muffin muffins pop popcorn hamburger hamburgers sushi sushis
`.trim().split(/\s+/);

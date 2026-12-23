// Arène — DONNÉES DE DÉMONSTRATION de l'accueil.
// Rien ici ne vient du serveur : niveau, XP, monnaie, actualités, défi du jour et amis sont fictifs,
// le temps que la progression des joueurs existe. Tout ce qui est branché sur le vrai jeu est dans home.js.
export const DEMO = {
  level: 12,
  xp: 1340,
  xpNext: 2000,
  coins: 4250,
  gems: 85,
  quests: 3, // quêtes à rendre (pastille sur QUÊTES)
  shopNew: true, // pastille « nouveau » sur BOUTIQUE
  // Carrousel d'actualités (passe tout seul toutes les 6 s)
  news: [
    { tag: 'Événement', tone: 'pink', icon: 'fire', title: 'Week-end double XP', text: 'Toutes les parties rapportent deux fois plus d’XP jusqu’à dimanche soir.', cta: 'Jouer' },
    { tag: 'Nouveau', tone: 'cyan', icon: 'map', title: 'Neuf cartes de nuit', text: 'Pagode, Canaux et Fête foraine rejoignent le Souk, la Citadelle et les autres : ruelles, balcons et grandes places.', cta: 'Voir la carte' },
    { tag: 'Boutique', tone: 'accent', icon: 'gem', title: 'Pack « Néon »', text: 'Veste fluo, gants assortis et traînée de balles violette.', cta: 'Voir le pack' },
  ],
  // Défi du jour : se renouvelle à minuit (compte à rebours réel, contenu fictif)
  daily: { icon: 'headshot', text: 'Fais 5 éliminations à la tête', done: 3, goal: 5, reward: 150 },
  friends: [
    { name: 'Léa', status: 'En partie · Duel', color: '#ff3d9a' },
    { name: 'Sami', status: 'Dans le menu', color: '#19cfff' },
    { name: 'Noé', status: 'En partie · Chacun pour soi', color: '#36dd6e' },
  ],
};

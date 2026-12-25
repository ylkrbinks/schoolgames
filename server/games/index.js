// Liste des jeux disponibles. Pour ajouter un jeu : créer server/games/xxx.js et public/js/games/xxx.js.
import { CartesGame } from './cartes.js';
import { BombeGame, OPTIONS as BOMBE_OPTIONS } from './bombe.js';
import { CourseGame } from './course.js';
import { KartGame } from './kart.js';
import { FpsGame } from './fps.js';
import { OPTIONS as FPS_OPTIONS, MODES, defaultMap, mapsForMode } from '../../public/js/games/fps/shared.js';
import { BOT_LEVELS } from './fps-bots.js';

// Arène : ordinateurs (salon privé). Ils prennent des places du mode : en duel, 1 au plus.
const FPS_BOTS = [
  { key: 'bots', label: 'Ordinateurs', privateOnly: true, choices: Array.from({ length: 8 }, (_, n) => [String(n), n ? String(n) : 'Aucun']) },
  { key: 'niveau', label: 'Niveau des ordinateurs', privateOnly: true, choices: Object.entries(BOT_LEVELS).map(([k, l]) => [k, l.name]) },
];
const fpsMax = (o) => MODES[o.mode]?.max ?? 2;
const fpsBots = (o) => Math.min(Number(o.bots) || 0, fpsMax(o) - 1);

// Notre premier Turbo (9 circuits), mis de côté : pour le remettre, course: ANCIEN_TURBO ci-dessous et ./games/course.js dans public/js/app.js.
export const ANCIEN_TURBO = {
  name: 'Turbo', min: 1, max: 8, Game: CourseGame,
  // contre-la-montre : seul (partie privée), sans ordinateurs ni objets, avec son fantôme
  options: [{ key: 'chrono', label: 'Mode', privateOnly: true, choices: [['0', 'Course'], ['1', 'Contre-la-montre (seul, avec fantôme)']] }],
  limits: (o) => (o.chrono === '1' ? { min: 1, max: 1 } : { min: 1, max: 8 }),
};

export const GAMES = {
  cartes: {
    name: 'Chromo', min: 2, max: 8, Game: CartesGame,
    // joueurs de l'ordinateur : on peut jouer seul contre eux, et ils comptent dans les 8 places
    options: [{ key: 'bots', label: 'Ordinateurs', privateOnly: true, choices: [['0', 'Aucun'], ['1', '1'], ['2', '2'], ['3', '3']] }],
    limits: (o) => { const b = Number(o.bots) || 0; return { min: Math.max(1, 2 - b), max: 8 - b }; },
  },
  bombe: { name: 'Bombe à mots', min: 1, max: 8, Game: BombeGame, options: BOMBE_OPTIONS },
  course: {
    name: 'Turbo', min: 1, max: 8, Game: KartGame,
    options: [{ key: 'bots', label: 'Ordinateurs', privateOnly: true, choices: [['oui', 'Oui, jusqu’à 8 karts'], ['non', 'Non']] }],
  },
  fps: {
    name: 'Arène', min: 1, max: 8, Game: FpsGame,
    options: [...FPS_OPTIONS, ...FPS_BOTS],
    // Dans le salon, seules les cartes de la bonne taille pour le mode choisi sont proposées (et assez peu d'ordinateurs)
    optionsFor: (o) => [...FPS_OPTIONS, ...FPS_BOTS].map((d) =>
      d.key === 'map' ? { ...d, choices: d.choices.filter(([v]) => mapsForMode(o.mode).includes(+v)) }
      : d.key === 'bots' ? { ...d, choices: d.choices.filter(([v]) => +v < fpsMax(o)) } : d),
    limits: (o) => ({ min: 1, max: fpsMax(o) - fpsBots(o) }),
    // Quand l'hôte change de mode, on lui propose la carte prévue pour ce mode (et on garde des places pour les humains).
    fixOptions: (o, changed) => {
      const out = { ...o, bots: String(fpsBots(o)) };
      if (changed !== 'map' && changed !== 'bots' && changed !== 'niveau') out.map = String(defaultMap(o.mode));
      return out;
    },
    // Partie rapide « au hasard » : une des cartes prévues pour ce mode
    randomMap: (mode) => { const ok = mapsForMode(mode); return String(ok[Math.floor(Math.random() * ok.length)] ?? defaultMap(mode)); },
  },
};

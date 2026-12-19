// Liste des jeux disponibles. Pour ajouter un jeu : créer server/games/xxx.js et public/js/games/xxx.js.
import { CartesGame } from './cartes.js';
import { BombeGame, OPTIONS as BOMBE_OPTIONS } from './bombe.js';
import { CourseGame } from './course.js';
import { FpsGame } from './fps.js';
import { OPTIONS as FPS_OPTIONS, MODES, defaultMap, mapsForMode } from '../../public/js/games/fps/shared.js';

export const GAMES = {
  cartes: {
    name: 'Chromo', min: 2, max: 8, Game: CartesGame,
    // joueurs de l'ordinateur : on peut jouer seul contre eux, et ils comptent dans les 8 places
    options: [{ key: 'bots', label: 'Ordinateurs', privateOnly: true, choices: [['0', 'Aucun'], ['1', '1'], ['2', '2'], ['3', '3']] }],
    limits: (o) => { const b = Number(o.bots) || 0; return { min: Math.max(1, 2 - b), max: 8 - b }; },
  },
  bombe: { name: 'Bombe à mots', min: 1, max: 8, Game: BombeGame, options: BOMBE_OPTIONS },
  course: {
    name: 'Turbo', min: 1, max: 8, Game: CourseGame,
    // contre-la-montre : seul (partie privée), sans ordinateurs ni objets, avec son fantôme
    options: [{ key: 'chrono', label: 'Mode', privateOnly: true, choices: [['0', 'Course'], ['1', 'Contre-la-montre (seul, avec fantôme)']] }],
    limits: (o) => (o.chrono === '1' ? { min: 1, max: 1 } : { min: 1, max: 8 }),
  },
  fps: {
    name: 'Arène', min: 1, max: 8, Game: FpsGame,
    options: FPS_OPTIONS,
    // Dans le salon, seules les cartes de la bonne taille pour le mode choisi sont proposées
    optionsFor: (o) => FPS_OPTIONS.map((d) => (d.key === 'map' ? { ...d, choices: d.choices.filter(([v]) => mapsForMode(o.mode).includes(+v)) } : d)),
    limits: (o) => ({ min: 1, max: MODES[o.mode]?.max ?? 2 }),
    // Quand l'hôte change de mode, on lui propose la carte prévue pour ce mode.
    fixOptions: (o, changed) => (changed === 'map' ? o : { ...o, map: String(defaultMap(o.mode)) }),
    // Partie rapide « au hasard » : une des cartes prévues pour ce mode
    randomMap: (mode) => { const ok = mapsForMode(mode); return String(ok[Math.floor(Math.random() * ok.length)] ?? defaultMap(mode)); },
  },
};

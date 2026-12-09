// Liste des jeux disponibles. Pour ajouter un jeu : créer server/games/xxx.js et public/js/games/xxx.js.
import { CartesGame } from './cartes.js';
import { BombeGame } from './bombe.js';
import { CourseGame } from './course.js';
import { FpsGame } from './fps.js';
import { OPTIONS as FPS_OPTIONS, MODES, defaultMap } from '../../public/js/games/fps/shared.js';

export const GAMES = {
  cartes: { name: 'Chromo', min: 2, max: 8, Game: CartesGame },
  bombe: { name: 'Bombe à mots', min: 1, max: 8, Game: BombeGame },
  course: { name: 'Turbo', min: 1, max: 8, Game: CourseGame },
  fps: {
    name: 'Arène', min: 1, max: 8, Game: FpsGame,
    options: FPS_OPTIONS,
    limits: (o) => ({ min: 1, max: MODES[o.mode]?.max ?? 2 }),
    // Quand l'hôte change de mode, on lui propose la carte prévue pour ce mode.
    fixOptions: (o, changed) => (changed === 'map' ? o : { ...o, map: String(defaultMap(o.mode)) }),
  },
};

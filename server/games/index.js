// Liste des jeux disponibles. Pour ajouter un jeu : créer server/games/xxx.js et public/js/games/xxx.js.
import { CartesGame } from './cartes.js';
import { BombeGame } from './bombe.js';
import { CourseGame } from './course.js';
import { FpsGame } from './fps.js';

export const GAMES = {
  cartes: { name: 'Chromo', min: 2, max: 8, Game: CartesGame },
  bombe: { name: 'Bombe à mots', min: 1, max: 8, Game: BombeGame },
  course: { name: 'Bolides', min: 1, max: 8, Game: CourseGame },
  fps: { name: 'Arène', min: 1, max: 2, Game: FpsGame },
};

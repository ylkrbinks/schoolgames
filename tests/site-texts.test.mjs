// Les textes du site qui annoncent un nombre (circuits du Turbo, cartes de l'Arène) suivent les vraies données.
import fs from 'fs';
import { TRACKS } from '../public/js/games/course/tracks.js';
import { MAPS } from '../public/js/games/fps/shared.js';

let bad = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? 'ok  ' : 'ÉCHEC'} ${msg}`); if (!cond) bad++; };
const app = fs.readFileSync('public/js/app.js', 'utf8');
const desc = (id) => (app.match(new RegExp(`\\b${id}: \\{[^\\n]*?desc: '([^']*)'`)) || [])[1] || '';
const num = (text, word) => Number((text.match(new RegExp(`(\\d+) (?:grands? )?${word}`)) || [])[1]);

console.log('Textes du site');
ok(num(desc('course'), 'circuits') === TRACKS.length, `Turbo : « ${desc('course')} » annonce ${TRACKS.length} circuits`);
ok(num(desc('fps'), 'cartes') === MAPS.length, `Arène : « ${desc('fps')} » annonce ${MAPS.length} cartes`);
const readme = fs.readFileSync('README.md', 'utf8');
ok(num(readme.split('\n').find((l) => l.startsWith('| **Turbo**')) || '', 'circuits') === TRACKS.length, `README : le Turbo annonce ${TRACKS.length} circuits`);

console.log(bad ? `\n${bad} échec(s)` : '\nTextes du site : tout est bon');
process.exit(bad ? 1 : 0);

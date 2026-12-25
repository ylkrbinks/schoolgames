// Les textes du site qui annoncent un nombre (circuits du Turbo, cartes de l'Arène) suivent les vraies données.
import fs from 'fs';
import { CIRCUITS } from '../server/games/kart.js';
import { MAPS } from '../public/js/games/fps/shared.js';

let bad = 0;
const ok = (cond, msg) => { console.log(`  ${cond ? 'ok  ' : 'ÉCHEC'} ${msg}`); if (!cond) bad++; };
const app = fs.readFileSync('public/js/app.js', 'utf8');
const desc = (id) => (app.match(new RegExp(`\\b${id}: \\{[^\\n]*?desc: '([^']*)'`)) || [])[1] || '';
const num = (text, word) => Number((text.match(new RegExp(`(\\d+) (?:grands? )?${word}`)) || [])[1]);

console.log('Textes du site');
ok(num(desc('course'), 'circuits') === Object.keys(CIRCUITS).length, `Turbo : « ${desc('course')} » annonce ${Object.keys(CIRCUITS).length} circuits`);
ok(num(desc('fps'), 'cartes') === MAPS.length, `Arène : « ${desc('fps')} » annonce ${MAPS.length} cartes`);
const readme = fs.readFileSync('README.md', 'utf8');
ok(num(readme.split('\n').find((l) => l.startsWith('| **Turbo**')) || '', 'circuits') === Object.keys(CIRCUITS).length, `README : le Turbo annonce ${Object.keys(CIRCUITS).length} circuits`);

// Nom du site : « Cool Games » (l'ancien nom ne doit plus apparaître dans ce que l'on voit)
const NAME = 'Cool Games';
const index = fs.readFileSync('public/index.html', 'utf8');
ok(index.includes(`<title>${NAME}</title>`), `onglet du navigateur : « ${NAME} »`);
ok(index.includes(`aria-label="${NAME}"`), `logo de l'accueil : « ${NAME} »`);
ok(readme.startsWith(`# ${NAME}`), `README : titre « ${NAME} »`);
const old = ['public/index.html', 'public/arene.html', 'public/js/app.js', 'README.md'].filter((f) => /jeux entre potes/i.test(fs.readFileSync(f, 'utf8')));
ok(old.length === 0, `plus de « Jeux entre potes » ${old.length ? 'dans ' + old.join(', ') : ''}`);

console.log(bad ? `\n${bad} échec(s)` : '\nTextes du site : tout est bon');
process.exit(bad ? 1 : 0);

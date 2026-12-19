// Station Fantôme (lot 3.8) : le nouvel habillage ne change ni la géométrie ni les collisions, au bit près.
// Empreintes calculées AVANT l'habillage, sur la carte telle que le serveur l'utilise (complétée par shared.js) ; seuls l'éclairage, le brouillard et la couleur du fond peuvent changer.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { STATION } from '../public/js/games/fps/maps/station.js';
import { MAPS, rayMap } from '../public/js/games/fps/shared.js';

const { fog, skyColor, lights, ...geo } = STATION;
const AVANT = '81ed697416441186b1dba6f815c821e7395818e62b2bc45f2fa437c234ddc3ab';
assert.equal(createHash('sha256').update(JSON.stringify(geo)).digest('hex'), AVANT, 'boîtes, rampes, apparitions, zones, bonus, dangers : identiques');
assert.equal(MAPS[0], STATION, 'la carte 0 du serveur est bien la Station');

// collisions des tirs : 400 rayons fixes, même empreinte qu'avant
let acc = '';
for (let i = 0; i < 400; i++) {
  const a = i * 2.399963, o = [Math.cos(i) * 20, 0.3 + (i % 7), Math.sin(i * 1.7) * 12];
  const h = rayMap(STATION, o, [Math.cos(a), Math.sin(i * 0.37) * 0.4, Math.sin(a)]);
  acc += JSON.stringify(h && Number.isFinite(h.t) ? h.t : h) + ';';
}
assert.equal(createHash('sha256').update(acc).digest('hex').slice(0, 16), '6603e63eae7669c9', 'rayons');
console.log('Station : géométrie et collisions identiques');

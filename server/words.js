// Dictionnaire français pour la Bombe à mots (liste « an-array-of-french-words » + mots courants).
// Les mots sont « normalisés » : minuscules, sans accents (é -> e, œ -> oe).
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export const norm = (w) =>
  String(w)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .replace(/[’']/g, '')
    .trim();

import { COMMON, EASY_SYLLABLES, EXTRA_WORDS } from './common.js';

export const WORDS = new Set();
export let SYLLABLES = [];
export const EXAMPLES = new Map(); // syllabe -> mots courants qui la contiennent

// Une syllabe n'est gardée que si au moins MIN_COMMON mots COURANTS la contiennent
// (et beaucoup de mots du dictionnaire) : elle reste facile pour tout le monde.
const MIN_COMMON = 6;
const MIN_WORDS = 400;

(function load() {
  const t = Date.now();
  const list = JSON.parse(fs.readFileSync(require.resolve('an-array-of-french-words/index.json'), 'utf8'));
  for (const w of [...list, ...EXTRA_WORDS, ...COMMON]) {
    const n = norm(w);
    if (/^[a-z-]+$/.test(n) && n.length >= 2) WORDS.add(n);
  }
  const common = [...new Set(COMMON.map((w) => w.toLowerCase()))]; // gardés avec les accents pour l'affichage
  for (const syl of EASY_SYLLABLES) {
    const ex = common.filter((w) => norm(w).includes(syl));
    if (ex.length < MIN_COMMON) continue;
    let n = 0;
    for (const w of WORDS) if (w.includes(syl) && ++n >= MIN_WORDS) break;
    if (n < MIN_WORDS) continue;
    SYLLABLES.push(syl);
    EXAMPLES.set(syl, ex);
  }
  console.log(`Dictionnaire : ${WORDS.size} mots, ${SYLLABLES.length} syllabes faciles (${Date.now() - t} ms)`);
})();

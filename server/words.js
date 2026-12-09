// Dictionnaire français pour la Bombe à mots.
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

export const WORDS = new Set();
export let SYLLABLES = [];

// Une syllabe est retenue si au moins MIN_WORDS mots la contiennent (sinon c'est trop dur).
const MIN_WORDS = 1500;

(function load() {
  const t = Date.now();
  const list = JSON.parse(fs.readFileSync(require.resolve('an-array-of-french-words/index.json'), 'utf8'));
  for (const w of list) {
    const n = norm(w);
    if (/^[a-z-]+$/.test(n)) WORDS.add(n);
  }
  const count = new Map();
  for (const w of WORDS) {
    const seen = new Set();
    for (const len of [2, 3]) {
      for (let i = 0; i + len <= w.length; i++) {
        const s = w.slice(i, i + len);
        if (/^[a-z]+$/.test(s)) seen.add(s);
      }
    }
    for (const s of seen) count.set(s, (count.get(s) || 0) + 1);
  }
  SYLLABLES = [...count].filter(([, n]) => n >= MIN_WORDS).map(([s]) => s);
  console.log(`Dictionnaire : ${WORDS.size} mots, ${SYLLABLES.length} syllabes (${Date.now() - t} ms)`);
})();

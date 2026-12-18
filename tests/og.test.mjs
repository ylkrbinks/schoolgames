// Aperçu des liens : balises présentes dans la page et adresse d'origine bien filtrée.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { originOf } from '../server/origin.js';

const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
for (const p of ['og:title', 'og:description', 'og:image', 'og:url', 'og:image:width', 'og:image:height']) {
  assert.match(html, new RegExp(`property="${p}" content="[^"]+"`), p);
}
assert.match(html, /name="twitter:card" content="summary_large_image"/);
assert.match(html, /property="og:image" content="%ORIGIN%\/og\.jpg"/);
assert.ok(fs.existsSync(new URL('../public/og.jpg', import.meta.url)), 'og.jpg existe');

const r = (h) => ({ headers: h });
assert.equal(originOf(r({ host: 'jeux.onrender.com', 'x-forwarded-proto': 'https' })), 'https://jeux.onrender.com');
assert.equal(originOf(r({ host: 'localhost:4740' })), 'http://localhost:4740');
assert.equal(originOf(r({ host: 'a.com', 'x-forwarded-host': 'b.com, c.com', 'x-forwarded-proto': 'https,http' })), 'https://b.com');
assert.equal(originOf(r({ host: 'evil.com"><script>' })), '');
assert.equal(originOf(r({})), '');
assert.equal(originOf(r({ host: 'x.com', 'x-forwarded-proto': 'javascript' })), 'http://x.com');
console.log('ok og : balises + origine');

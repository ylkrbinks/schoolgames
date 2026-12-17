// Appli installable (PWA) : manifeste, icônes aux bonnes tailles, service worker : node tests/pwa.test.mjs
import fs from 'node:fs';

let fails = 0;
const ok = (cond, msg) => { console.log((cond ? '  ok   ' : '  ÉCHEC ') + msg); if (!cond) fails++; };
const pub = (f) => new URL('../public/' + f, import.meta.url);
const pngSize = (f) => { const b = fs.readFileSync(pub(f)); return b.toString('ascii', 1, 4) === 'PNG' ? [b.readUInt32BE(16), b.readUInt32BE(20)] : null; };

console.log('Appli installable');
const m = JSON.parse(fs.readFileSync(pub('manifest.webmanifest'), 'utf8'));
ok(m.name === 'Cool Games' && m.short_name, `nom : ${m.name}`);
ok(m.start_url === '/' && m.display === 'standalone', 'démarre sur l’accueil, en plein écran (standalone)');
for (const i of m.icons) {
  const [w, h] = (i.sizes || '').split('x').map(Number);
  const real = fs.existsSync(pub(i.src)) && pngSize(i.src);
  ok(real && real[0] === w && real[1] === h, `icône ${i.src} : ${i.sizes} (${i.purpose})`);
}
ok(m.icons.some((i) => i.sizes === '192x192') && m.icons.some((i) => i.sizes === '512x512'), 'icônes 192 et 512 présentes');
ok(m.icons.some((i) => i.purpose === 'maskable'), 'icône « maskable » (Android) présente');
const html = fs.readFileSync(pub('index.html'), 'utf8');
ok(html.includes('rel="manifest" href="manifest.webmanifest"'), 'la page annonce le manifeste');
ok(/rel="apple-touch-icon" href="([^"]+)"/.test(html) && pngSize(html.match(/rel="apple-touch-icon" href="([^"]+)"/)[1])?.[0] === 180, 'icône iPhone 180×180');
const sw = fs.readFileSync(pub('sw.js'), 'utf8');
ok(/addEventListener\('fetch'/.test(sw) && fs.existsSync(pub('offline.html')), 'service worker avec page hors ligne');
ok(!/cache\.addAll|c\.addAll/.test(sw), 'le service worker ne met pas le jeu en cache (pas de vieille version après une mise à jour)');

console.log(fails ? `\n${fails} échec(s)` : '\nAppli installable : tout est bon');
process.exit(fails ? 1 : 0);

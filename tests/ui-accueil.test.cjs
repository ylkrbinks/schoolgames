// Accueil (navigateur sans écran, Playwright) :
//  1. « Comment jouer » : le bouton est là, le tour s'ouvre, saute les zones cachées, se ferme avec Échap ;
//  2. Arène : « Choisir un mode » reste cliquable (jamais sous la barre du bas), même dans une fenêtre basse
//     avec un « dernier mode » long sous JOUER (bug vu en 1897×900 avec la barre de favoris).
// Lancement : node tests/ui-accueil.test.cjs   (démarre son propre serveur sur un port libre)
const { spawn } = require('child_process');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); } catch { console.log('ui-accueil.test : Playwright absent, test ignoré'); process.exit(0); }

const PORT = 3100 + Math.floor(Math.random() * 800);
const URL = `http://localhost:${PORT}`;
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log(`${ok ? '  ok  ' : '  ÉCHEC'} ${msg}`); };

(async () => {
  const server = spawn(process.execPath, ['server/index.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(URL); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
    const errs = [];
    const page = async (w, h, pseudo, extra = {}) => {
      const ctx = await browser.newContext({ viewport: { width: w, height: h } });
      await ctx.addInitScript(([p, x]) => {
        if (p) localStorage.setItem('pseudo', p); sessionStorage.setItem('seen-load', '1');
        for (const [k, v] of Object.entries(x)) localStorage.setItem(k, v);
      }, [pseudo, extra]);
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errs.push(e.message));
      return p;
    };

    // 1. tour, joueur connu puis nouveau venu
    for (const [pseudo, min, label] of [['Léo', 8, 'joueur connu'], ['', 4, 'nouveau venu']]) {
      const p = await page(1366, 768, pseudo);
      await p.goto(`${URL}/`);
      await p.waitForSelector('.tour-btn', { timeout: 15000 });
      await p.click('.tour-btn');
      const n = await p.evaluate(() => +document.querySelector('.tour-count').textContent.split('/')[1]);
      check(n >= min, `${label} : le tour a ${n} étapes (au moins ${min})`);
      const first = await p.evaluate(() => document.querySelector('.tour-title').textContent);
      check(pseudo ? first !== 'Ton prénom' : first === 'Ton prénom', `${label} : première étape « ${first} »`);
      await p.click('[data-next]');
      check(await p.evaluate(() => document.querySelector('.tour-count').textContent.startsWith('2 /')), `${label} : « Suivant » passe à l'étape 2`);
      await p.keyboard.press('Escape');
      check(await p.evaluate(() => !document.querySelector('.tour') && document.activeElement.classList.contains('tour-btn')), `${label} : Échap ferme le tour et rend le focus au bouton`);
      await p.context().close();
    }

    // 2. Arène : « Choisir un mode » cliquable à plusieurs tailles de fenêtre
    for (const [w, h] of [[1897, 900], [1366, 768], [1280, 600], [1920, 1080]]) {
      const p = await page(w, h, 'ylkr', { 'arena-last': JSON.stringify({ mode: 'Duel', map: 'Station Fantôme (petite)' }) });
      await p.goto(`${URL}/arene.html`);
      await p.waitForTimeout(2500);
      const ok = await p.evaluate(() => {
        const q = document.querySelector('#btn-modes').getBoundingClientRect();
        const t = document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2);
        return !!t?.closest('#btn-modes') && q.bottom <= document.querySelector('.home-bottom').getBoundingClientRect().top;
      });
      check(ok, `Arène ${w}×${h} : « Choisir un mode » visible au-dessus de la barre du bas et cliquable`);
      await p.context().close();
    }
    check(errs.length === 0, `aucune erreur dans les pages${errs.length ? ' : ' + errs.slice(0, 3).join(' | ') : ''}`);
  } catch (e) {
    fails.push(String(e?.message || e));
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
  if (fails.length) { console.log(`ui-accueil.test : ${fails.length} échec(s)`); process.exit(1); }
  console.log('ui-accueil.test : tout est bon');
})();

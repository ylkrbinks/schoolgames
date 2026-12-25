// Accueil (navigateur sans écran, Playwright) :
//  1. « Comment jouer » : le bouton est là, le tour s'ouvre, saute les zones cachées, se ferme avec Échap ;
//  2. accueil : les 4 jeux, le code et la partie entre amis tiennent dans l'écran ; chaque bouton mène à la bonne partie ;
//  3. Arène : « Choisir un mode » reste cliquable (jamais sous la barre du bas), même dans une fenêtre basse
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

    // 2. tout est visible sans défiler, rien n'est coupé
    for (const [w, h] of [[1366, 768], [1920, 1080]]) for (const pseudo of ['Léo', '']) {
      const p = await page(w, h, pseudo);
      await p.goto(`${URL}/`);
      await p.waitForSelector('#game-names button');
      const bad = await p.evaluate(() => {
        const out = [];
        for (const e of document.querySelectorAll('.studio-name h2, .studio-name p, .studio-bottom button, .studio-bottom input, .tour-btn, .studio-top button')) {
          const r = e.getBoundingClientRect();
          if (!r.width) continue; // autre étape (prénom ou jouer)
          if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight || (e.matches('button:not([data-tip])') && e.scrollWidth > e.clientWidth + 1)) out.push(e.textContent.trim().slice(0, 30) || e.id);
        }
        if (document.querySelectorAll('#game-names button').length !== 4 || document.querySelector('.studio-name').getBoundingClientRect().bottom > document.querySelector('.studio-bottom').getBoundingClientRect().top || document.documentElement.scrollHeight > innerHeight) out.push('page');
        return out;
      });
      check(!bad.length, `accueil ${w}×${h} ${pseudo ? 'joueur connu' : 'nouveau venu'} : tout tient dans l'écran ${bad.join(', ')}`);
      await p.context().close();
    }
    // chaque bouton : on choisit le jeu, puis 1 clic, ou 2 pour une carte de l'Arène ; on lit le salon envoyé par le serveur
    const nom = (g) => `#game-names button:nth-of-type(${['cartes', 'bombe', 'course', 'fps'].indexOf(g) + 1})`;
    for (const [label, clicks, want] of [
      ['Jouer à Chromo', [nom('cartes'), '#btn-play'], (r) => r.public && r.gameId === 'cartes'],
      ['Chromo contre l’ordinateur', [nom('cartes'), '#modes button'], (r) => !r.public && r.gameId === 'cartes' && r.options.bots === '2'],
      ['Jouer à Bombe', [nom('bombe'), '#btn-play'], (r) => r.public && r.gameId === 'bombe' && r.options.mode === 'classique'],
      ['Bombe Ambiance', [nom('bombe'), '#modes button:nth-child(2)'], (r) => r.public && r.options.mode === 'ambiance'],
      ['Jouer à Turbo', [nom('course'), '#btn-play'], (r) => r.public && r.gameId === 'course'],
      ['Turbo contre l’ordinateur', [nom('course'), '#modes button'], (r) => !r.public && r.gameId === 'course' && r.options.bots === 'oui'],
      ['Jouer à l’Arène', [nom('fps'), '#btn-play'], (r) => r.public && r.gameId === 'fps' && r.options.mode === 'ffa'],
      ['Arène Duel', [nom('fps'), '#modes button'], (r) => r.public && r.options.mode === 'duel'],
      ['Arène, 3e carte en Duel', [nom('fps'), '#modes button:nth-child(3)', '#map-list li:nth-child(3) .mode-btn'], (r) => r.options.mode === 'duel' && r.options.map === '2'],
      ['Créer une partie entre amis', ['#btn-create'], (r) => !r.public],
    ]) {
      const p = await page(1366, 768, 'Léo');
      const rooms = [];
      p.on('websocket', (ws) => ws.on('framereceived', (f) => { try { const m = JSON.parse(f.payload); if (m.t === 'room') rooms.push(m); } catch { /* trame binaire */ } }));
      await p.goto(`${URL}/`);
      await p.waitForSelector('#game-names button');
      for (const c of clicks) await p.click(c);
      let ok = false;
      for (let i = 0; i < 40 && !ok; i++) { await p.waitForTimeout(100); ok = rooms.length > 0 && !!want(rooms.at(-1)); }
      check(ok, `${label} : ${clicks.length} clic(s)`);
      await p.context().close();
    }
    { // nouveau venu : le prénom tapé en bas suffit, sans « OK » ; sans prénom on le lui demande
      const p = await page(1366, 768, '');
      await p.goto(`${URL}/`);
      await p.click('#btn-create');
      check(await p.evaluate(() => document.activeElement.id === 'pseudo'), 'sans prénom : on le demande');
      await p.fill('#pseudo', 'Zoé');
      await p.click('#btn-create');
      await p.waitForSelector('#lobby:not(.hidden)', { timeout: 5000 });
      const code = await p.evaluate(() => location.hash.slice(1));
      const q = await page(1366, 768, 'Max');
      await q.goto(`${URL}/`);
      await q.fill('#code', code);
      await q.click('#btn-join');
      await q.waitForSelector('#lobby:not(.hidden)', { timeout: 5000 });
      check(await q.evaluate((c) => location.hash === '#' + c, code), 'rejoindre avec un code');
      for (const x of [p, q]) await x.context().close();
    }

    // 3. Arène : « Choisir un mode » cliquable à plusieurs tailles de fenêtre
    for (const [w, h] of [[1897, 900], [1366, 768], [1280, 600], [1920, 1080]]) {
      const p = await page(w, h, 'ylkr', { 'arena-last': JSON.stringify({ mode: 'Duel', map: 'Souk (moyenne)' }) });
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

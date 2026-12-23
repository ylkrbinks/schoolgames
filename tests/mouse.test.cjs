// Test automatique de la souris dans l'Arène (navigateur sans écran, Playwright).
// Vérifie :
//  1. un balayage linéaire régulier tourne la vue de façon parfaitement linéaire (aucun lissage, aucun gel) ;
//  2. le serveur n'applique AUCUNE correction à la vue (ni angle, ni position) pendant le balayage,
//     alors qu'un autre joueur bouge et que les instantanés arrivent ;
//  3. le filtre de pics jette un saut parasite isolé mais garde un vrai mouvement très rapide ;
//  4. un vrai balayage de souris (événements du navigateur) donne exactement la rotation attendue.
// Lancement : node tests/mouse.test.cjs   (démarre son propre serveur sur un port libre)
const { spawn } = require('child_process');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); } catch { console.log('mouse.test : Playwright absent, test ignoré'); process.exit(0); }

const PORT = 3100 + Math.floor(Math.random() * 800);
const ROOT = path.join(__dirname, '..');
const URL = `http://localhost:${PORT}`;
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log(`${ok ? '  ok  ' : '  ÉCHEC'} ${msg}`); };

(async () => {
  const server = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(URL); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
    const errs = [];
    const mk = async (n) => {
      const ctx = await browser.newContext({ viewport: { width: 400, height: 240 } });
      await ctx.addInitScript((n) => { localStorage.setItem('pseudo', n); sessionStorage.setItem('arena', '1'); localStorage.setItem('fps-settings', '{"v":2,"quality":"basse"}'); }, n);
      const p = await ctx.newPage();
      p.on('pageerror', (e) => errs.push(`${n} : ${e.message}`));
      return p;
    };
    const A = await mk('Alice');
    await A.goto(`${URL}/index.html?fpstest&perf#arene-prive-ffa-1`);
    await A.waitForTimeout(2000);
    const code = await A.evaluate(() => sessionStorage.getItem('code'));
    const B = await mk('Bob');
    await B.goto(`${URL}/index.html?fpstest#arene-code-${code}`);
    await B.waitForTimeout(800);
    await A.click('#sal-force');
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      await A.waitForTimeout(500);
      ready = await A.evaluate(() => !!(window.__fps?.me.alive && window.__fps.world)) && await B.evaluate(() => !!window.__fps?.me.alive);
    }
    check(ready, 'les deux joueurs sont en jeu');
    if (!ready) throw new Error('partie non démarrée');
    await A.evaluate(() => window.__fps.lock());
    await B.evaluate(() => window.__fps.lock());
    // Bob court en rond et saute : des instantanés arrivent sans arrêt chez Alice.
    await B.evaluate(() => { const f = window.__fps; f.keys.f = true; setInterval(() => { f.me.yaw += 0.3; f.keys.jump = Math.random() < 0.3; }, 200); });
    await A.waitForTimeout(1000);

    // 1 + 2 : balayage linéaire déterministe, 5 comptes par image pendant 120 images (pas plus : sur une
    // machine lente, l'échauffement de 30 s finirait au milieu et la réapparition tournerait la vue).
    const lin = await A.evaluate(async () => {
      const f = window.__fps;
      f.perf.reset();
      f.setAds(false);
      const s = 0.0022 * f.settings.sens;
      const out = { steps: [], start: f.me.yaw };
      let prev = f.me.yaw, t = performance.now();
      await new Promise((res) => {
        let n = 0;
        const tick = () => {
          // valeur affichée à cette image (la caméra lit me.yaw à chaque image)
          if (n > 0) { out.steps.push(prev - f.me.yaw); prev = f.me.yaw; }
          if (n++ >= 120) return res();
          t += 8; f.feedMouse(2, 0, t); t += 8; f.feedMouse(3, 0, t);
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });
      out.expected = 5 * s;
      out.end = f.me.yaw;
      out.stats = { ...f.perf.stats };
      return out;
    });
    const bad = lin.steps.filter((d) => Math.abs(d - lin.expected) > 1e-9).length;
    if (bad) console.log('  images écartées :', lin.steps.map((d, i) => [i, d]).filter(([, d]) => Math.abs(d - lin.expected) > 1e-9));
    check(bad === 0, `vue linéaire : ${lin.steps.length} images, toutes tournent exactement de ${(lin.expected * 1000).toFixed(2)} mrad (écarts : ${bad})`);
    check(Math.abs((lin.start - lin.end) - 120 * lin.expected) < 1e-7, 'rotation totale = déplacement total × sensibilité (aucun mouvement perdu)');
    check(lin.stats.angleCorrections === 0, `aucune correction d'angle venue du serveur (${lin.stats.angleCorrections})`);
    check(lin.stats.posCorrections === 0, `aucune correction de position venue du serveur (${lin.stats.posCorrections})`);

    // 3 : filtre de pics
    const spike = await A.evaluate(() => {
      const f = window.__fps; const s = 0.0022 * f.settings.sens;
      let t = performance.now() + 1000;
      for (let i = 0; i < 20; i++) { t += 8; f.feedMouse(4, 0, t); }
      f.applyLook();
      const y0 = f.me.yaw;
      t += 8; f.feedMouse(-3000, 0, t); // saut parasite isolé, sens opposé
      t += 8; f.feedMouse(4, 0, t);
      f.applyLook();
      const afterSpike = y0 - f.me.yaw;
      const y1 = f.me.yaw;
      // vrai coup de poignet : trois gros déplacements dans le même sens
      t += 8; f.feedMouse(900, 0, t); t += 8; f.feedMouse(900, 0, t); t += 8; f.feedMouse(900, 0, t); t += 8; f.feedMouse(10, 0, t);
      f.applyLook();
      const flick = y1 - f.me.yaw;
      return { afterSpike: afterSpike / s, flick: flick / s };
    });
    check(Math.abs(spike.afterSpike - 4) < 1e-6, `saut parasite isolé jeté (vue tournée de ${spike.afterSpike.toFixed(1)} comptes au lieu de 4)`);
    check(Math.abs(spike.flick - 2710) < 1e-6, `mouvement très rapide conservé (${spike.flick.toFixed(0)} comptes sur 2710)`);

    // 4 : vrai balayage avec la souris du navigateur
    // Si la partie change de phase pendant le balayage (fin de l'échauffement), la réapparition remet la vue
    // à zéro : ce n'est pas une erreur de la souris, on recommence (3 essais).
    const sweep = async () => {
      await A.mouse.move(40, 120);
      await A.waitForTimeout(100);
      const y0 = await A.evaluate(() => { window.__fps.applyLook(); window.__fps.perf.reset(); return window.__fps.me.yaw; });
      for (let x = 40; x <= 360; x += 4) await A.mouse.move(x, 120);
      await A.waitForTimeout(150);
      return A.evaluate((y0) => { const f = window.__fps; f.applyLook(); return { turned: (y0 - f.me.yaw) / (0.0022 * f.settings.sens), stats: { ...f.perf.stats } }; }, y0);
    };
    let real = await sweep();
    for (let k = 0; k < 2 && real.stats.resets > 0; k++) real = await sweep();
    check(real.stats.resets === 0, 'balayage réel sans réapparition au milieu');
    check(Math.abs(real.turned - 320) < 0.5, `balayage réel : ${real.turned.toFixed(1)} comptes appliqués sur 320`);
    check(real.stats.angleCorrections === 0, 'aucune correction d\'angle pendant le balayage réel');
    check(errs.length === 0, `aucune erreur dans la page${errs.length ? ' : ' + errs.slice(0, 3).join(' | ') : ''}`);
  } catch (e) {
    fails.push(String(e && e.message || e));
    console.log('  ÉCHEC', e);
  } finally {
    await browser?.close();
    server.kill();
  }
  console.log(fails.length ? `mouse.test : ${fails.length} échec(s)` : 'mouse.test : tout est bon');
  process.exit(fails.length ? 1 : 0);
})();

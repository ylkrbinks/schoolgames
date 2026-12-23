// Test réseau de l'Arène (navigateur sans écran, Playwright) : le serveur fait autorité sur le déplacement.
// Une latence de 50, 100 puis 150 ms aller-retour (± gigue, messages toujours dans l'ordre) est simulée dans la
// page. Le joueur court, saute, glisse, tourne, puis enchaîne des sauts en air strafe (A/D + souris). On vérifie :
//  1. aucune correction de position venue du serveur (la prédiction tombe juste) ;
//  2. la position du serveur rejoint exactement celle du navigateur une fois arrêté ;
//  3. aucune erreur dans la page.
// Lancement : node tests/arene-net.test.cjs   (démarre son propre serveur sur un port libre)
const { spawn } = require('child_process');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); } catch { console.log('arene-net.test : Playwright absent, test ignoré'); process.exit(0); }

const PORT = 3100 + Math.floor(Math.random() * 800);
const ROOT = path.join(__dirname, '..');
const URL = `http://localhost:${PORT}`;
const fails = [];
const check = (ok, msg) => { if (!ok) fails.push(msg); console.log(`${ok ? '  ok  ' : '  ÉCHEC'} ${msg}`); };

// Latence simulée : chaque message (envoyé ou reçu) est retardé de RTT/2 ± gigue, sans jamais dépasser le précédent.
const LAG = `(() => {
  const W = window.WebSocket;
  window.__lag = { rtt: 0, jit: 0 };
  const delay = () => window.__lag.rtt / 2 + Math.random() * window.__lag.jit;
  window.WebSocket = function (...a) {
    const ws = new W(...a);
    window.__ws = ws;
    let upLast = 0, downLast = 0;
    const send = ws.send.bind(ws);
    ws.send = (m) => { const t = Math.max(upLast, performance.now() + delay()); upLast = t; setTimeout(() => { if (ws.readyState === 1) send(m); }, t - performance.now()); };
    let handler = null;
    Object.defineProperty(ws, 'onmessage', {
      set(h) { handler = h; },
      get() { return handler; },
    });
    ws.addEventListener('message', (e) => {
      const t = Math.max(downLast, performance.now() + delay()); downLast = t;
      setTimeout(() => handler && handler({ data: e.data }), t - performance.now());
    });
    return ws;
  };
  window.WebSocket.prototype = W.prototype; Object.assign(window.WebSocket, W);
})();`;

(async () => {
  const server = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  let browser;
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(URL); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--ignore-gpu-blocklist'] });
    const errs = [];
    const ctx = await browser.newContext({ viewport: { width: 400, height: 240 } });
    await ctx.addInitScript(() => { localStorage.setItem('pseudo', 'Alice'); sessionStorage.setItem('arena', '1'); localStorage.setItem('fps-settings', '{"v":2,"quality":"basse"}'); });
    await ctx.addInitScript(LAG);
    const A = await ctx.newPage();
    A.on('pageerror', (e) => errs.push(e.message));
    await A.goto(`${URL}/index.html?fpstest&perf#arene-prive-ffa-1`);
    await A.waitForTimeout(2000);
    await A.click('#sal-force');
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) { await A.waitForTimeout(500); ready = await A.evaluate(() => !!(window.__fps?.me.alive && window.__fps.world)); }
    if (!ready) console.log(await A.evaluate(() => ({ f: !!window.__fps, alive: window.__fps?.me.alive, world: !!window.__fps?.world, hash: location.hash, txt: document.body.innerText.slice(0, 200) })), errs);
    check(ready, 'le joueur est en jeu');
    if (!ready) throw new Error('partie non démarrée');
    await A.evaluate(() => window.__fps.lock());
    for (const rtt of [50, 100, 150]) {
      const r = await A.evaluate(async (rtt) => {
        const f = window.__fps;
        window.__lag.rtt = rtt; window.__lag.jit = rtt / 5;
        await new Promise((res) => setTimeout(res, 600));
        f.perf.reset();
        // vers la direction la plus dégagée : on ne court pas dans un mur
        const eye = [f.me.pos[0], f.me.pos[1] + 0.9, f.me.pos[2]], free = (yaw) => f.rayMap(eye, [-Math.sin(yaw), 0, -Math.cos(yaw)]).t;
        f.me.yaw = [...Array(64).keys()].map((i) => (i * Math.PI) / 32).sort((a, b) => free(b) - free(a))[0];
        let path = 0, last = [...f.me.pos];
        // course, sauts, glissades, virages pendant 4 s
        const t0 = performance.now();
        await new Promise((res) => {
          const tick = () => {
            const t = performance.now() - t0;
            const hop = t > 2600 && t < 3700; // air strafe : Espace maintenu, A/D alternés, souris du même côté
            const side = Math.floor(t / 330) % 2 ? 1 : -1;
            f.keys.f = t < 2600;
            f.keys.r = (t > 1800 && t < 2600) || (hop && side > 0);
            f.keys.l = hop && side < 0;
            f.keys.jump = (t > 400 && t < 500) || (t > 2000 && t < 2100) || hop;
            f.keys.crouch = t > 900 && t < 1500;
            f.me.yaw += hop ? -side * 0.03 : 0.004;
            path += Math.hypot(f.me.pos[0] - last[0], f.me.pos[2] - last[2]); last = [...f.me.pos];
            if (t < 4000) requestAnimationFrame(tick); else res();
          };
          requestAnimationFrame(tick);
        });
        for (const k of ['f', 'r', 'l', 'jump', 'crouch']) f.keys[k] = false;
        await new Promise((res) => setTimeout(res, 800 + rtt * 2)); // arrêt : le dernier accusé arrive
        return { moved: path, corr: f.perf.stats.posCorrections, pos: [...f.me.pos], phase: f.phase };
      }, rtt);
      check(r.moved > 5, `latence ${rtt} ms : le joueur a bien couru (${r.moved.toFixed(1)} m parcourus)`);
      check(r.corr === 0, `latence ${rtt} ms : aucune correction de position venue du serveur (${r.corr})`);
    }
    // 2 : la position du serveur (vue par un instantané) = celle du navigateur
    const same = await A.evaluate(() => new Promise((res) => {
      const f = window.__fps;
      const h = (e) => { const m = JSON.parse(e.data); if (m.t === 'g' && m.d.type === 'ack') { window.__ws.removeEventListener('message', h); res({ srv: m.d.st[0], me: [...f.me.pos] }); } };
      window.__ws.addEventListener('message', h);
      setTimeout(() => res({ srv: [NaN, NaN, NaN], me: [...f.me.pos] }), 3000);
    }));
    const gap = Math.hypot(...[0, 1, 2].map((i) => same.srv[i] - same.me[i]));
    check(gap < 1e-9, `serveur et navigateur au même endroit à l'arrêt (écart ${gap.toExponential(1)} m)`);
    // contrôle : une vraie divergence (position décalée en douce dans le navigateur) EST corrigée et comptée
    const ctl = await A.evaluate(async () => {
      const f = window.__fps;
      f.perf.reset();
      f.me.pos[0] += 0.5;
      await new Promise((res) => setTimeout(res, 1200));
      return f.perf.stats.posCorrections;
    });
    check(ctl > 0, `contrôle : un décalage de 0,5 m est bien détecté et corrigé (${ctl})`);
    check(errs.length === 0, `aucune erreur dans la page${errs.length ? ' : ' + errs.slice(0, 3).join(' | ') : ''}`);
  } catch (e) {
    fails.push(String(e && e.message || e));
  } finally {
    if (browser) await browser.close();
    server.kill();
  }
  if (fails.length) { console.log(`arene-net.test : ${fails.length} échec(s)`); process.exit(1); }
  console.log('arene-net.test : tout est bon');
})();

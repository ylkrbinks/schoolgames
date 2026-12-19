// Turbo : mode diagnostic (adresse avec ?diag). Un pilote automatique conduit TON kart avec les
// touches, exactement comme un joueur (accélérer, tourner, déraper, boost, objets, figures), pendant
// que l'on mesure tout : images par seconde et saccades, fluidité des autres karts, réseau,
// mécaniques déclenchées, dynamisme de la course. À l'arrivée : un bulletin à l'écran (que l'on peut copier).
import { pilot, crateLanes } from './bot.js';

const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const f1 = (v) => (Math.round(v * 10) / 10).toString().replace('.', ',');
const fmtT = (ms) => { const s = ms / 1000; return `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`.replace('.', ','); };
const KMH = 3.6 / 15;

// ctx : accès à l'état du jeu (voir course.js)
export function createDiag(ctx) {
  const { me, keys, others } = ctx;
  const t0 = performance.now();
  const ap = { keys: {}, lane: 0, laneGoal: 0, laneT: 1, rnd: Math.random, seed: 3, wobT: 0, useSc: false, gauge: 0 };
  const drv = { pwm: 0, driftT: 0, drifting: false, slowT: 0, itemT: 0, wasAir: false, trickK: 0, startTried: false, boostK: 0, itemK: 0, resetK: 0, resetHold: 0, pauseDone: false, specDone: false, rocketBack: false, lastBump: 0, backTried: false, backT: 0, backDir: 1, lastBack: -1e9 };
  let lanes = null;
  // mesures
  const M = {
    frames: [], steps: [], clamp6: 0, long: 0, longMs: 0, myHitch: 0, myFrames: 0, camJerk: 0,
    others: { frames: 0, time: 0, modes: {}, hitch: 0, jumps: 0 }, carsAt: [], srvDt: [], offs: [],
    speeds: [], topSteps: 0, boostSteps: 0, raceSteps: 0, wrongSteps: 0, ranks: [], overtakes: 0, lost: 0,
    quality: [], errors: [],
  };
  const ev = { start: null, tiers: [0, 0, 0, 0], mini: 0, miniBest: 0, boost: 0, pad: 0, rolls: 0, items: {}, used: {}, slip: 0, trick: 0, air: 0, laps: [], finish: null, srvFinish: null,
    fall: 0, reset: 0, stuck: 0, fix: 0, hit: {}, bump: 0, wall: 0, crate: 0, critter: 0, spec: false, pause: null, rocketBack: 0, sc: 0, stuckAt: [], unstick: 0 };
  const lastShock = {};
  const onErr = (e) => M.errors.push(String(e.message || e.reason || e).slice(0, 160));
  window.addEventListener('error', onErr);
  window.addEventListener('unhandledrejection', onErr);
  let po = null;
  try {
    po = new PerformanceObserver((l) => { for (const e of l.getEntries()) { M.long++; M.longMs = Math.max(M.longMs, e.duration); } });
    po.observe({ type: 'longtask', buffered: false });
  } catch { po = null; /* pas pris en charge (Firefox, Safari) */ }

  // ---------- panneau ----------
  const box = document.createElement('div');
  box.className = 't-diag';
  document.body.append(box);
  let panelT = 0;

  // ---------- pilote automatique ----------
  function drive(dt) {
    const track = ctx.track();
    if (!track) return;
    const now = Date.now(), startAt = ctx.startAt();
    for (const k in keys) keys[k] = false;
    if (me.finished) { afterFinish(); return; }
    if (ctx.paused()) return;
    // départ : on accélère un peu moins d'une demi-seconde avant « Partez ! » (départ turbo)
    if (now < startAt) { keys.up = startAt - now < 450; return; }
    if (!lanes && ctx.hz()) lanes = crateLanes(track, ctx.hz());
    const P = me.phys;
    const sp = Math.hypot(me.vx, me.vy);
    // on donne au pilote de l'ordinateur la position du kart ; en dérapage, il vise avec la direction du mouvement
    Object.assign(ap, { x: me.x, y: me.y, vx: me.vx, vy: me.vy, idx: me.idx, sc: me.sc, scIdx: me.scIdx, gauge: me.gauge, wobT: 0 });
    ap.a = drv.drifting && sp > 50 ? Math.atan2(me.vy, me.vx) : me.a;
    ap.useSc = !!track.sc && me.lap === 1; // raccourci au 2e tour
    pilot(ap, track, { crateLanes: lanes || [], time: (now - startAt) / 1000 }, dt);
    // virage à venir (pour déraper)
    const step = track.length / track.N;
    const k = Math.max(4, Math.round(260 / step));
    const [ax, ay] = track.tangents[me.idx], [bx, by] = track.tangents[(me.idx + k) % track.N];
    const curve = wrapA(Math.atan2(by, bx) - Math.atan2(ay, ax));
    // dérapage : entrée dans les virages marqués, sortie quand le virage se termine (avec le mini-turbo)
    if (!drv.drifting) {
      if (!me.air && me.onRoad && sp > 260 && Math.abs(curve) > 0.55 && me.spinT <= 0 && !me.sc) { drv.drifting = true; drv.dir = Math.sign(curve); drv.driftT = 0; }
    } else {
      drv.driftT += dt;
      const done = (P.tier >= 2 && Math.abs(curve) < 0.3) || Math.abs(curve) < 0.12 || drv.driftT > 3.2 || !me.onRoad || sp < 140 || me.spinT > 0 || me.air;
      if (done) drv.drifting = false;
    }
    let steer = ap.keys.steer;
    if (drv.drifting && drv.driftT < 0.12) steer = drv.dir; // on lance le dérapage du côté du virage
    // volant au clavier : on appuie plus ou moins souvent selon l'angle voulu
    drv.pwm += Math.min(1, Math.abs(steer) * 1.3);
    if (drv.pwm >= 1) { drv.pwm -= 1; keys[steer > 0 ? 'right' : 'left'] = true; }
    keys.up = ap.keys.up || drv.drifting;
    keys.down = ap.keys.down && !drv.drifting && sp > 200;
    keys.drift = drv.drifting;
    // figure : Espace juste après le décollage
    if (me.air && !drv.wasAir) drv.trickK = 3;
    drv.wasAir = me.air;
    if (drv.trickK > 0) { drv.trickK--; keys.drift = drv.trickK === 1; }
    // boost dans les lignes droites
    if (drv.boostK > 0) drv.boostK--;
    else if (ap.straight && me.gauge >= 1.2 && me.boostT <= 0 && !me.air && Math.random() < 0.01) { keys.boost = true; drv.boostK = 30; }
    // objets : on s'en sert après un court temps de réflexion ; la carapace part parfois en arrière
    if (me.item && me.rollT <= 0 && me.item !== 'bombe') {
      drv.itemT += dt;
      if (drv.itemT > 0.9) {
        keys.item = true; drv.itemT = -0.4;
        if (me.item === 'carapace' && !drv.backTried && ev.used.carapace) { keys.down = true; drv.backTried = true; }
      }
    } else if (!me.item) drv.itemT = 0;
    // bloqué contre un obstacle : comme un joueur, marche arrière en braquant à l'opposé, puis on repart
    drv.slowT = sp < 25 && me.spinT <= 0 && !me.air ? drv.slowT + dt : 0;
    if (drv.slowT > 0.8 && drv.backT <= 0 && now - drv.lastBack > 2000) { drv.backT = 0.7; drv.backDir = steer || 1; drv.lastBack = now; ev.unstick++; }
    if (drv.backT > 0) {
      drv.backT -= dt;
      keys.up = keys.drift = keys.boost = keys.left = keys.right = false;
      keys.down = true;
      keys[drv.backDir > 0 ? 'left' : 'right'] = true;
    }
    // vraiment coincé (la marche arrière n'a pas suffi) : touche R, anomalie notée
    // (R se garde enfoncée 0,6 s : on la tient 0,7 s)
    if (drv.resetHold > 0) { drv.resetHold -= dt; keys.reset = true; }
    if (drv.slowT > 3) {
      drv.resetHold = 0.7; keys.reset = true; drv.slowT = 0; ev.stuck++;
      const near = performance.now() - (lastShock.crate || -1e9) < 1500 ? 'contre une caisse' : performance.now() - (lastShock.wall || -1e9) < 1500 ? 'contre un mur' : 'sur place';
      ev.stuckAt.push(`tour ${me.lap + 1}, point ${me.idx}/${track.N}, ${near}`);
    }
    // pause pendant le 1er tour (vérifie que le chrono est bien décalé en solo)
    if (!drv.pauseDone && me.lap === 0 && me.idx > track.N * 0.5) { drv.pauseDone = true; testPause(); }
  }
  function testPause() {
    const solo = ctx.solo();
    const s0 = ctx.startAt();
    const a = Date.now();
    ctx.togglePause();
    setTimeout(() => {
      ctx.togglePause();
      const shift = ctx.startAt() - s0, len = Date.now() - a;
      ev.pause = solo ? { ok: Math.abs(shift - len) < 120, txt: `chrono décalé de ${shift} ms pour ${len} ms de pause` } : { ok: !ctx.paused(), txt: 'à plusieurs : la course continue, menu ouvert et refermé' };
    }, 1200);
  }
  let finT = 0;
  function afterFinish() {
    // à l'arrivée, la caméra montre mon pilote (spec null) ; ← → passe aux autres karts
    if (!finT) finT = performance.now();
    if (!drv.specDone && performance.now() - finT > 1000) {
      drv.specDone = true;
      const a = ctx.spec();
      ctx.cycleSpec(1);
      const b = ctx.spec();
      ev.spec = a === null && (others.size === 0 || b !== null);
      setTimeout(showReport, 800);
    }
  }

  // ---------- événements du jeu ----------
  function on(k, v) {
    if (k === 'start') ev.start = v;
    else if (k === 'tier') ev.tiers[v] = (ev.tiers[v] || 0) + 1;
    else if (k === 'mini') { ev.mini++; ev.miniBest = Math.max(ev.miniBest, v); }
    else if (k === 'boost') ev.boost++;
    else if (k === 'pad') ev.pad++;
    else if (k === 'roll') ev.rolls++;
    else if (k === 'item') ev.items[v] = (ev.items[v] || 0) + 1;
    else if (k === 'use') ev.used[v] = (ev.used[v] || 0) + 1;
    else if (k === 'slip') ev.slip++;
    else if (k === 'trick') ev.trick++;
    else if (k === 'air') ev.air++;
    else if (k === 'lap') ev.laps.push(v);
    else if (k === 'finish') ev.finish = v;
    else if (k === 'srvFinish') ev.srvFinish = v;
    else if (k === 'fall') ev.fall++;
    else if (k === 'reset') ev.reset++;
    else if (k === 'fix') ev.fix++;
    else if (k === 'hit') ev.hit[v] = (ev.hit[v] || 0) + 1;
    // un choc = un événement, même si le kart reste collé (le jeu le signale à chaque pas de physique)
    else if (k === 'bump' || k === 'wall' || k === 'crate' || k === 'critter') {
      const t = performance.now();
      if (t - (lastShock[k] || -1e9) > 600) ev[k]++;
      lastShock[k] = t;
    }
    else if (k === 'rocketBack') ev.rocketBack++;
    else if (k === 'sc') ev.sc++;
  }
  function net(srvT) {
    const t = performance.now();
    M.carsAt.push(t);
    if (M.lastSrv != null) M.srvDt.push(srvT - M.lastSrv);
    M.lastSrv = srvT;
    M.offs.push(ctx.clockOff());
  }

  // ---------- chaque image ----------
  let prevView = null, prevCam = null, prevCamD = null, lastRank = 0;
  function frame(dt, n) {
    if (dt <= 0) return;
    const racing = Date.now() >= ctx.startAt() && !me.finished && !ctx.paused();
    M.frames.push(dt * 1000);
    if (M.frames.length > 20000) M.frames.splice(0, 5000);
    M.steps.push(n);
    if (n === 6) M.clamp6++;
    M.quality.push(ctx.quality());
    if (racing) {
      // mon kart à l'écran : avance-t-il régulièrement ?
      const v = ctx.view();
      const sp = Math.hypot(me.vx, me.vy);
      if (prevView && sp > 150 && !me.air) {
        const d = Math.hypot(v.x - prevView.x, v.y - prevView.y) / dt;
        M.myFrames++;
        if (Math.abs(d - sp) / sp > 0.45 && Math.abs(d - sp) > 60) M.myHitch++;
      }
      prevView = { x: v.x, y: v.y };
      // caméra : à-coups (accélération brusque de la caméra d'une image à l'autre)
      const c = ctx.camera.position;
      if (prevCam) {
        const d = [(c.x - prevCam.x) / dt, (c.z - prevCam.z) / dt];
        if (prevCamD) { const j = Math.hypot(d[0] - prevCamD[0], d[1] - prevCamD[1]) * dt; if (j > 2.5) M.camJerk++; }
        prevCamD = d;
      }
      prevCam = { x: c.x, z: c.z };
      // autres karts
      for (const o of others.values()) {
        if (!o.mode || ctx.isFinished(o)) continue;
        const s = M.others;
        s.frames++;
        s.time += dt;
        s.modes[o.mode] = (s.modes[o.mode] || 0) + 1;
        const osp = Math.hypot(o.vx || 0, o.vy || 0);
        if (o.dpx !== undefined && o.mode !== 'snap' && osp > 150) {
          const vd = Math.hypot(o.x - o.dpx, o.y - o.dpy) / dt;
          const bad = Math.abs(vd - osp) / osp > 0.5; // une suite d'images irrégulières = un à-coup
          if (bad && !o.dHitch) s.hitch++;
          o.dHitch = bad;
          if (vd > osp * 3) s.jumps++;
        }
        o.dpx = o.x; o.dpy = o.y;
      }
      // dynamisme
      M.raceSteps++;
      M.speeds.push(sp);
      if (sp > 400) M.topSteps++;
      if (me.boostT > 0) M.boostSteps++;
      if (me.wrongWay > 0.5) M.wrongSteps++;
      const r = me.rankPos;
      if (lastRank && r < lastRank) M.overtakes += lastRank - r;
      if (lastRank && r > lastRank) M.lost += r - lastRank;
      lastRank = r;
    } else { prevView = null; prevCam = null; prevCamD = null; }
    panelT += dt;
    if (panelT > 0.25) { panelT = 0; panel(); }
  }

  // ---------- panneau en direct ----------
  function checks() {
    const track = ctx.track();
    const hasPads = !!track && ((track.pads || []).length || (track.sc?.pads || []).length);
    const shells = (ev.used.carapace || 0) + (ev.used.chercheuse || 0) + (ev.used.royale || 0);
    const list = [
      ['Départ turbo', ev.start ? (ev.start.kind === 'turbo' ? 'ok' : 'warn') : 'wait', ev.start ? `${ev.start.kind} (Z ${Math.round(ev.start.lead * 1000)} ms avant)` : ''],
      ['Dérapage niveau 1 (bleu)', ev.tiers[1] ? 'ok' : 'wait', ev.tiers[1] ? `×${ev.tiers[1]}` : ''],
      ['Dérapage niveau 2 (orange)', ev.tiers[2] ? 'ok' : 'wait', ev.tiers[2] ? `×${ev.tiers[2]}` : ''],
      ['Dérapage niveau 3 (violet)', ev.tiers[3] ? 'ok' : 'opt', ev.tiers[3] ? `×${ev.tiers[3]}` : 'pas atteint'],
      ['Mini-turbo en sortie de dérapage', ev.mini ? 'ok' : 'wait', ev.mini ? `×${ev.mini}, jusqu'à ${f1(ev.miniBest)} s` : ''],
      ['Boost (Maj)', ev.boost ? 'ok' : 'wait', ev.boost ? `×${ev.boost}` : ''],
      ['Plaque d\'accélération', ev.pad ? 'ok' : hasPads ? 'wait' : 'opt', ev.pad ? `×${ev.pad}` : hasPads ? '' : 'pas sur ce circuit'],
      ['Cube surprise', ev.rolls ? 'ok' : 'wait', Object.entries(ev.items).map(([k, v]) => `${k} ${v}`).join(', ')],
      ['Objet utilisé', Object.keys(ev.used).length ? 'ok' : 'wait', Object.entries(ev.used).map(([k, v]) => `${k} ${v}`).join(', ')],
      ['Carapace lancée et vue par le serveur', shells ? (ev.rocketBack ? 'ok' : 'bad') : 'opt', shells ? `${shells} lancée(s), ${ev.rocketBack} confirmée(s)` : 'pas de carapace tirée'],
      ['Aspiration', ev.slip ? 'ok' : 'opt', ev.slip ? `×${ev.slip}` : 'pas eu l\'occasion'],
      ['Saut et figure', ev.trick ? 'ok' : ev.air ? 'warn' : 'opt', ev.air ? `${ev.air} saut(s), ${ev.trick} figure(s)` : 'pas de tremplin pris'],
      ['Tours chronométrés', ev.laps.length ? 'ok' : 'wait', ev.laps.map(fmtT).join(' · ')],
      ['Arrivée', ev.finish != null ? 'ok' : 'wait', ev.finish != null ? fmtT(ev.finish) : ''],
      ['Arrivée confirmée par le serveur', ev.srvFinish ? (Math.abs(ev.srvFinish.time - ev.finish) < 1500 ? 'ok' : 'warn') : ev.finish != null ? 'wait' : 'wait', ev.srvFinish ? `${ev.srvFinish.place}e, écart ${Math.round(ev.srvFinish.time - ev.finish)} ms avec mon chrono` : ''],
      ['Pause', ev.pause ? (ev.pause.ok ? 'ok' : 'bad') : 'wait', ev.pause?.txt || ''],
      ['Vue spectateur', ev.spec ? 'ok' : 'wait', ''],
      ['Aucune correction du serveur (anti-triche)', ev.fix ? 'bad' : 'ok', ev.fix ? `${ev.fix} correction(s)` : ''],
      ['Jamais coincé', ev.stuck ? 'bad' : 'ok', (ev.stuck ? `${ev.stuck} fois : ${ev.stuckAt.join(' ; ')}` : '') + (ev.unstick ? `${ev.stuck ? ' · ' : ''}${ev.unstick} marche(s) arrière pour se dégager` : '')],
      ['Erreurs JavaScript', M.errors.length ? 'bad' : 'ok', M.errors.slice(0, 2).join(' | ')],
    ];
    return list;
  }
  function fps() {
    const fr = M.frames.slice(-600);
    const avg = 1000 / Math.max(1, mean(fr));
    const low = 1000 / Math.max(1, pct(fr, 99));
    return { avg, low, p99: pct(fr, 99) };
  }
  function panel() {
    const c = checks();
    const done = c.filter(([, s]) => s === 'ok').length, need = c.filter(([, s]) => s !== 'opt').length;
    const f = fps();
    const o = M.others;
    const hitchMin = o.time > 1 ? o.hitch / (o.time / 60) : 0; // par minute et par kart, en temps réel
    const gaps = M.carsAt.slice(-200).slice(1).map((v, i, a) => v - (i ? a[i - 1] : M.carsAt[Math.max(0, M.carsAt.length - 200)]));
    box.innerHTML = `<b>Diagnostic</b> <span>pilote auto</span>
      <div>${Math.round(f.avg)} img/s · 1 % bas ${Math.round(f.low)} · ${Math.round(ctx.quality() * 100)} % résol.</div>
      <div>autres karts : ${f1(hitchMin)} à-coup/min · réseau trou max ${Math.round(Math.max(0, ...gaps))} ms</div>
      <div>mécaniques ${done}/${need} · ${c.filter(([, s]) => s === 'bad').length} problème(s)</div>`;
  }

  // ---------- bulletin ----------
  function grade(ok, warn) { return ok ? 'ok' : warn ? 'warn' : 'bad'; }
  function sections() {
    const f = fps();
    const fr = M.frames;
    const med = pct(fr, 50);
    const hitches = fr.filter((v) => v > Math.max(33, med * 2)).length, freezes = fr.filter((v) => v > 100).length;
    const durMin = (performance.now() - t0) / 60000;
    const o = M.others;
    const hitchMin = o.time > 1 ? o.hitch / (o.time / 60) : 0; // par minute et par kart, en temps réel
    const stale = o.frames ? ((o.modes.stale || 0) / o.frames) * 100 : 0, extrap = o.frames ? ((o.modes.extrap || 0) / o.frames) * 100 : 0;
    const gaps = M.carsAt.slice(1).map((v, i) => v - M.carsAt[i]);
    const offSd = Math.sqrt(mean(M.offs.map((v) => (v - mean(M.offs)) ** 2)));
    const raceMin = M.raceSteps / 60 / 60 || 1;
    const myH = M.myFrames ? (M.myHitch / M.myFrames) * 100 : 0;
    const qMin = Math.min(...M.quality);
    return [
      ['Mécaniques', checks().map(([l, s, d]) => [s === 'wait' ? 'bad' : s === 'opt' ? 'info' : s, l, s === 'wait' ? (d || 'jamais vu') : d])],
      ['Fluidité de l\'image', [
        [grade(f.avg >= 55, f.avg >= 40), 'Images par seconde', `moyenne ${Math.round(1000 / Math.max(1, mean(fr)))} · 1 % les plus lentes ${Math.round(1000 / Math.max(1, pct(fr, 99)))} img/s`],
        [grade(hitches / Math.max(0.1, durMin) < 6, hitches / Math.max(0.1, durMin) < 20), 'Saccades (image 2× plus longue que d\'habitude)', `${hitches} en ${f1(durMin)} min · gels > 100 ms : ${freezes}`],
        [grade(M.long === 0, M.long < 10), 'Longues tâches du navigateur (> 50 ms)', po ? `${M.long} (max ${Math.round(M.longMs)} ms)` : 'mesure non disponible sur ce navigateur'],
        [grade(M.clamp6 === 0, M.clamp6 < 5), 'Physique en retard (rattrapage plafonné)', `${M.clamp6} fois`],
        [grade(myH < 1, myH < 4), 'Mon kart avance régulièrement à l\'écran', `${f1(myH)} % d'images irrégulières`],
        [grade(M.camJerk < 10, M.camJerk < 40), 'Caméra sans à-coups', `${M.camJerk} à-coup(s)`],
        ['info', 'Qualité adaptative', qMin < 1 ? `résolution descendue jusqu'à ${Math.round(qMin * 100)} %` : 'pleine résolution tout du long'],
      ]],
      ['Fluidité des autres karts', [
        [grade(hitchMin < 3, hitchMin < 10), 'À-coups des autres karts', `${f1(hitchMin)} par minute et par kart · sauts ${o.jumps}`],
        [grade(stale < 0.5, stale < 2), 'Karts figés (plus d\'état reçu depuis 0,4 s)', `${f1(stale)} % du temps`],
        ['info', 'Prédiction (état en retard)', `${f1(extrap)} % du temps`],
        [grade(pct(gaps, 99) < 120, pct(gaps, 99) < 250), 'Réception des états (cible : toutes les 50 ms)', `médiane ${Math.round(pct(gaps, 50))} ms · 99 % < ${Math.round(pct(gaps, 99))} ms · trou max ${Math.round(Math.max(0, ...gaps))} ms`],
        [grade(pct(M.srvDt, 99) <= 80, pct(M.srvDt, 99) <= 120), 'Régularité du serveur', `99 % des envois espacés de moins de ${pct(M.srvDt, 99)} ms`],
        ['info', 'Stabilité de l\'horloge', `variation ${Math.round(offSd)} ms`],
      ]],
      ['Dynamisme', [
        ['info', 'Vitesse moyenne / pointe', `${Math.round(mean(M.speeds) * KMH)} / ${Math.round(pct(M.speeds, 99) * KMH)} km/h`],
        [grade(M.boostSteps / Math.max(1, M.raceSteps) > 0.1, M.boostSteps / Math.max(1, M.raceSteps) > 0.05), 'Temps passé en turbo', `${Math.round((M.boostSteps / Math.max(1, M.raceSteps)) * 100)} %`],
        ['info', 'Places gagnées / perdues', `${M.overtakes} / ${M.lost} (${f1((M.overtakes + M.lost) / raceMin)} changements par minute)`],
        ['info', 'Actions par minute (dérapages, boosts, objets)', f1((ev.mini + ev.boost + Object.values(ev.used).reduce((a, b) => a + b, 0)) / raceMin)],
        ['info', 'Chocs : karts / murs / caisses / Bougons', `${ev.bump} / ${ev.wall} / ${ev.crate} / ${ev.critter}`],
        ['info', 'Touché par : ' + (Object.keys(ev.hit).join(', ') || 'rien'), Object.values(ev.hit).join(' / ')],
        [grade(M.wrongSteps === 0, M.wrongSteps < 120), 'Mauvais sens', `${f1(M.wrongSteps / 60)} s`],
        ['info', 'Chutes / retours au point de contrôle', `${ev.fall} / ${ev.reset}`],
      ]],
    ];
  }
  function text(secs) {
    const ic = { ok: '✔', warn: '!', bad: '✘', info: '·' };
    return `Turbo : diagnostic (${ctx.trackName()}, ${new Date().toLocaleString('fr-FR')}, ${navigator.userAgent})\n` +
      secs.map(([t, rows]) => `\n${t}\n` + rows.map(([k, l, d]) => `${ic[k]} ${l}${d ? ' : ' + d : ''}`).join('\n')).join('\n');
  }
  let shown = false;
  function showReport() {
    if (shown) return;
    shown = true;
    const secs = sections();
    const all = secs.flatMap(([, r]) => r);
    const n = (k) => all.filter(([s]) => s === k).length;
    const el = document.createElement('div');
    el.className = 't-diag-report';
    const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
    el.innerHTML = `<div class="card"><h2>Bulletin du diagnostic</h2>
      <p class="sum"><b class="ok">${n('ok')} OK</b><b class="warn">${n('warn')} à surveiller</b><b class="bad">${n('bad')} problème(s)</b> · ${esc(ctx.trackName())}</p>
      ${secs.map(([t, rows]) => `<h3>${esc(t)}</h3><table>${rows.map(([k, l, d]) => `<tr><td class="${k}">${{ ok: '✔', warn: '!', bad: '✘', info: '·' }[k]}</td><td>${esc(l)}</td><td class="d">${esc(d)}</td></tr>`).join('')}</table>`).join('')}
      <div class="btns"><button class="t-btn primary" data-k="copy">Copier le rapport</button><button class="t-btn ghost" data-k="close">Fermer</button></div></div>`;
    el.addEventListener('click', (e) => {
      const k = e.target?.dataset?.k;
      if (k === 'close') el.remove();
      if (k === 'copy') { navigator.clipboard?.writeText(text(secs)).then(() => { e.target.textContent = 'Copié !'; }, () => {}); }
    });
    document.body.append(el); // en dehors du jeu : le bulletin reste quand on revient au salon
    window.__turboDiag = { text: text(secs), sections: secs };
  }

  return {
    drive, frame, on, net, showReport,
    get report() { return sections(); },
    dispose() {
      box.remove();
      window.removeEventListener('error', onErr);
      window.removeEventListener('unhandledrejection', onErr);
      po?.disconnect();
      if (!shown && me.finished) showReport();
    },
  };
}

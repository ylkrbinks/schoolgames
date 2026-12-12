// Turbo : effets plein écran. Chaque objet subi ou lancé se voit directement, pas seulement en texte :
//   zap()        éclair reçu : arcs électriques sur tout l'écran, teinte bleue qui s'efface en fondu
//   zapOut()     éclair lancé : éclairs vers l'avant (haut de l'écran), flash jaune
//   boom()       la bombe explose : flash blanc, boule de feu, onde de choc, débris, fumée
//   confetti()   touché par une fusée : pluie de confettis sur l'écran
//   spin(color)  flaque d'huile, Bougon : tourbillon de traînées
//   shieldBreak() le bouclier bloque un malus : éclats verts
//   frame(dt, st) états qui durent : lignes de vitesse (turbo, méga turbo), bombe en main (compte à rebours rouge).
// Dessin sur un canevas 2D par-dessus la 3D ; le canevas 3D reçoit aussi un filtre CSS (couleurs).
// Sécurité (épilepsie photosensible) : aucune zone large ne clignote à plus de 3 Hz (WCAG 2.3.1) ;
// les seuls flashs sont uniques (explosion). setCalm(true) = « Réduire les effets » : pas de flash,
// pas de pulsation, peu de lignes de vitesse et de confettis, filtres de couleur coupés.
export const MAX_FLASH_HZ = 3;
const TAU = Math.PI * 2;
const CONF = ['#ff4d6d', '#ffd23f', '#4ade80', '#4c8bff', '#b46bff', '#ff8a3d', '#3de0e0', '#ffffff'];
const rnd = (a, b) => a + Math.random() * (b - a);

export function createScreenFx(host, scene3d) {
  const cv = document.createElement('canvas');
  cv.className = 't-fxc';
  host.prepend(cv);
  const g = cv.getContext('2d');
  let W = 1, H = 1, dirty = false, filterNow = '';
  const shots = []; // effets ponctuels { kind, t, dur, ... }
  const parts = []; // particules d'écran (confettis, débris, éclats, bouffées)
  const lines = Array.from({ length: 46 }, () => ({ a: Math.random() * TAU, p: Math.random(), v: rnd(1.6, 2.6), w: rnd(1, 3) }));
  let lineK = 0, megaK = 0, bombK = 0, time = 0, calm = false, bombPh = 0;

  function resize() {
    const r = host.getBoundingClientRect();
    W = Math.max(1, Math.round(r.width)); H = Math.max(1, Math.round(r.height));
    cv.width = W; cv.height = H;
  }
  resize();

  // éclair : ligne brisée de a vers b (déplacement des milieux), avec des branches
  function bolt(x0, y0, x1, y1, rough, depth = 0) {
    let pts = [[x0, y0], [x1, y1]];
    let off = rough;
    for (let k = 0; k < 6; k++) {
      const nx = [pts[0]];
      for (let i = 1; i < pts.length; i++) {
        const [ax, ay] = pts[i - 1], [bx, by] = pts[i];
        const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1;
        const m = rnd(-off, off);
        nx.push([(ax + bx) / 2 - (dy / l) * m, (ay + by) / 2 + (dx / l) * m], [bx, by]);
      }
      pts = nx; off *= 0.55;
    }
    const out = [pts];
    if (depth < 1) for (let i = 0; i < 2; i++) {
      const s = pts[Math.floor(rnd(0.2, 0.7) * pts.length)];
      const ang = Math.atan2(y1 - y0, x1 - x0) + rnd(-0.9, 0.9), len = Math.hypot(x1 - x0, y1 - y0) * rnd(0.2, 0.4);
      out.push(...bolt(s[0], s[1], s[0] + Math.cos(ang) * len, s[1] + Math.sin(ang) * len, rough * 0.5, depth + 1));
    }
    return out;
  }
  function strokeBolts(list, color, width, alpha) {
    g.save();
    g.globalAlpha = alpha;
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const pass of [[color, width * 3.2, 0.35], [color, width * 1.6, 0.8], ['#ffffff', width * 0.7, 1]]) {
      g.strokeStyle = pass[0]; g.lineWidth = pass[1]; g.globalAlpha = alpha * pass[2];
      for (const pts of list) {
        g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.stroke();
      }
    }
    g.restore();
  }
  const edgePoint = () => {
    const s = Math.floor(Math.random() * 4);
    return s === 0 ? [rnd(0, W), -10] : s === 1 ? [W + 10, rnd(0, H)] : s === 2 ? [rnd(0, W), H + 10] : [-10, rnd(0, H)];
  };

  function vignette(color, inner, alpha) {
    const r = Math.hypot(W, H) / 2;
    const gr = g.createRadialGradient(W / 2, H / 2, r * inner, W / 2, H / 2, r);
    gr.addColorStop(0, 'rgba(0,0,0,0)');
    gr.addColorStop(1, color);
    g.globalAlpha = alpha;
    g.fillStyle = gr;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 1;
  }

  function add(kind, dur, extra = {}) { shots.push({ kind, t: 0, dur, ...extra }); dirty = true; }

  return {
    el: cv,
    resize,
    setCalm(v) { calm = !!v; },
    get calm() { return calm; },
    zap() { add('zap', 1.1, { bolts: [], next: 0 }); },
    zapOut() { add('zapOut', 0.5, { bolts: [], next: 0 }); },
    boom() {
      add('boom', 1.7);
      for (let i = 0, n = calm ? 16 : 46; i < n; i++) {
        const a = Math.random() * TAU, v = rnd(300, 1100);
        parts.push({ k: 'debris', x: W / 2, y: H * 0.55, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 250, s: rnd(6, 18), r: Math.random() * TAU, w: rnd(-12, 12), c: Math.random() < 0.5 ? '#2a2630' : Math.random() < 0.5 ? '#ff8a1f' : '#ffd23f', life: rnd(0.8, 1.4) });
      }
    },
    confetti() {
      for (let i = 0, n = calm ? 70 : 220; i < n; i++) {
        parts.push({ k: 'conf', x: rnd(-0.1, 1.1) * W, y: rnd(-0.7, 0.1) * H, vx: rnd(-60, 60), vy: rnd(140, 280), s: rnd(12, 24), r: Math.random() * TAU, w: rnd(-9, 9), c: CONF[i % CONF.length], ph: Math.random() * TAU, life: 2.4 });
      }
      add('confetti', 0.35);
    },
    spin(color = '#9b7bff') { add('spin', 1.1, { color, a0: Math.random() * TAU }); },
    shieldBreak() {
      add('shield', 0.7);
      for (let i = 0; i < 26; i++) {
        const a = Math.random() * TAU, v = rnd(400, 900);
        parts.push({ k: 'shard', x: W / 2, y: H / 2, vx: Math.cos(a) * v, vy: Math.sin(a) * v, s: rnd(10, 22), r: a, w: rnd(-6, 6), c: Math.random() < 0.5 ? '#7ff0b0' : '#2bb673', life: 0.7 });
      }
    },
    // st : { boost 0..1, mega, bomb (s restantes ou 0), speed (m/s) }
    frame(dt, st) {
      time += dt;
      const ease = (k, on, up = 6, down = 3) => k + ((on ? 1 : 0) - k) * Math.min(1, dt * (on ? up : down));
      lineK = ease(lineK, st.boost > 0.05 && st.speed > 8);
      megaK = ease(megaK, st.mega);
      bombK = ease(bombK, st.bomb > 0, 5, 6);
      const active = shots.length || parts.length || lineK > 0.01 || bombK > 0.01;
      let filter = '';
      if (!active) {
        if (dirty) { g.clearRect(0, 0, W, H); dirty = false; }
      } else {
        dirty = true;
        g.clearRect(0, 0, W, H);
        // ---- états qui durent ----
        if (lineK > 0.01) {
          // lignes de vitesse : partent du bord vers le centre (turbo blanc, méga turbo vert et jaune)
          const cx = W / 2, cy = H * 0.52, R = Math.hypot(W, H) / 2;
          g.lineCap = 'round';
          for (let li = 0; li < lines.length; li++) {
            const l = lines[li];
            l.p += dt * l.v * (1 + megaK);
            if (calm && li % 3) continue; // effets réduits : une ligne sur trois
            if (l.p > 1) { l.p -= 1; l.a = Math.random() * TAU; }
            const r0 = R * (1.05 - l.p * 0.6), r1 = r0 + R * (0.26 + megaK * 0.16);
            const c = Math.cos(l.a), s = Math.sin(l.a);
            g.strokeStyle = megaK > 0.5 ? (l.w > 2 ? '#c8ff3d' : '#ffe27a') : '#ffffff';
            g.globalAlpha = lineK * (0.4 + megaK * 0.35) * Math.sin(l.p * Math.PI) * (calm ? 0.5 : 1);
            g.lineWidth = l.w * 1.6 * (1 + megaK * 0.8);
            g.beginPath(); g.moveTo(cx + c * r0, cy + s * r0); g.lineTo(cx + c * r1, cy + s * r1); g.stroke();
          }
          g.globalAlpha = 1;
          // pulsation lente (1,6 Hz) ; fixe en effets réduits
          if (megaK > 0.01) vignette('rgba(200,255,61,0.8)', 0.45, megaK * (calm ? 0.6 : 0.75 + 0.25 * Math.sin(time * 10)));
        }
        if (bombK > 0.01) {
          // bombe en main : bords rouges qui battent de plus en plus vite, compte à rebours au centre
          const left = Math.max(0, st.bomb);
          // |sin(rate·t)| bat à rate/π Hz : plafonné à MAX_FLASH_HZ (avant : jusqu'à 5,2 Hz) ; fixe en effets réduits
          // (phase cumulée : avec sin(temps × rythme), un rythme qui accélère faisait battre bien plus vite)
          const rate = Math.min(MAX_FLASH_HZ * Math.PI * 0.95, 3 + (6 - Math.min(6, left)) * 1.1);
          bombPh += dt * rate;
          vignette('rgba(255,40,40,0.8)', 0.42, bombK * (calm ? 0.65 : 0.45 + 0.45 * Math.abs(Math.sin(bombPh))));
          if (left > 0 && left <= 3.2) {
            const n = Math.ceil(left), f = left - Math.floor(left);
            g.save();
            g.globalAlpha = bombK * Math.min(1, 0.3 + f);
            g.fillStyle = '#ff3b3b'; g.strokeStyle = '#2a0000'; g.lineWidth = 10;
            g.font = `700 ${Math.round(H * (0.16 + (1 - f) * 0.05))}px Fredoka, system-ui, sans-serif`;
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.strokeText(String(n), W / 2, H * 0.36); g.fillText(String(n), W / 2, H * 0.36);
            g.restore();
          }
        }
        // ---- effets ponctuels ----
        for (let i = shots.length - 1; i >= 0; i--) {
          const s = shots[i];
          s.t += dt;
          const k = s.t / s.dur;
          if (k >= 1) { shots.splice(i, 1); continue; }
          if (s.kind === 'zap' || s.kind === 'zapOut') {
            const out = s.kind === 'zapOut';
            s.next -= dt;
            // nouveaux arcs toutes les 0,1 à 0,14 s (traits fins) ; en effets réduits, dessinés une seule fois
            if (s.next <= 0 && !(calm && s.bolts.length)) {
              s.next = rnd(0.1, 0.14);
              s.bolts = [];
              const n = out ? 3 : (calm ? 3 : 4 + Math.floor(Math.random() * 3));
              for (let b = 0; b < n; b++) {
                if (out) s.bolts.push(...bolt(W / 2 + rnd(-W * 0.1, W * 0.1), H * 0.62, rnd(0.15, 0.85) * W, -20, W * 0.06));
                else { const [x0, y0] = edgePoint(); s.bolts.push(...bolt(x0, y0, W / 2 + rnd(-W * 0.18, W * 0.18), H / 2 + rnd(-H * 0.18, H * 0.18), Math.min(W, H) * 0.12)); }
              }
            }
            // teinte plein écran qui s'efface en fondu : aucune alternance (avant : négatif/positif à ≈ 11 Hz)
            const fade = 1 - k, sm = fade * fade * (3 - 2 * fade);
            g.globalAlpha = (out ? 0.2 : 0.28) * sm * (calm ? 0.6 : 1);
            g.fillStyle = out ? '#ffd23f' : '#6fb6ff';
            g.fillRect(0, 0, W, H);
            g.globalAlpha = 1;
            vignette(out ? 'rgba(255,210,63,0.9)' : 'rgba(80,170,255,0.95)', 0.35, sm);
            strokeBolts(s.bolts, out ? '#ffd23f' : '#7cc8ff', Math.max(2, Math.min(W, H) / 260), sm * (calm ? 0.6 : 1));
            // image bleutée et désaturée qui revient en douceur
            if (!out && !calm) filter += ` saturate(${(0.35 + 0.65 * k).toFixed(2)}) hue-rotate(${Math.round(-25 * sm)}deg) brightness(${(1 + 0.12 * sm).toFixed(2)})`;
          } else if (s.kind === 'boom') {
            // flash blanc, boule de feu, onde de choc, fumée sur les bords
            // un seul flash (autorisé : < 3 par seconde) ; en effets réduits, lueur orange douce à la place
            if (calm) { if (s.t < 0.4) { g.fillStyle = '#ffb347'; g.globalAlpha = 0.35 * (1 - s.t / 0.4); g.fillRect(0, 0, W, H); } }
            else if (s.t < 0.12) { g.fillStyle = '#ffffff'; g.globalAlpha = 1 - s.t / 0.12 * 0.3; g.fillRect(0, 0, W, H); }
            const R = Math.hypot(W, H);
            const fire = Math.max(0, 1 - k * 1.6);
            if (fire > 0) {
              const gr = g.createRadialGradient(W / 2, H * 0.55, 0, W / 2, H * 0.55, R * (0.25 + k * 0.6));
              gr.addColorStop(0, 'rgba(255,250,210,1)'); gr.addColorStop(0.35, 'rgba(255,170,40,0.95)'); gr.addColorStop(0.7, 'rgba(255,70,20,0.6)'); gr.addColorStop(1, 'rgba(120,20,0,0)');
              g.globalAlpha = fire; g.fillStyle = gr; g.fillRect(0, 0, W, H);
            }
            g.globalAlpha = Math.max(0, 1 - k * 1.3);
            g.strokeStyle = '#fff3c4'; g.lineWidth = 16 * (1 - k) + 2;
            g.beginPath(); g.arc(W / 2, H * 0.55, R * k * 0.9, 0, TAU); g.stroke();
            g.globalAlpha = 1;
            vignette('rgba(30,24,28,0.95)', 0.25, Math.min(1, k * 3) * (1 - k));
            if (!calm) filter += ` saturate(${(1.6 - 0.6 * k).toFixed(2)}) contrast(${(1.25 - 0.25 * k).toFixed(2)})`;
          } else if (s.kind === 'spin') {
            // tourbillon : traînées en arc autour du centre
            const fade = Math.sin(k * Math.PI);
            g.save();
            g.translate(W / 2, H * 0.55);
            g.rotate(s.a0 + s.t * 7);
            g.strokeStyle = s.color; g.lineCap = 'round';
            const R = Math.min(W, H);
            for (let j = 0; j < 7; j++) {
              g.globalAlpha = fade * 0.55;
              g.lineWidth = R * 0.018;
              const rr = R * (0.32 + j * 0.06);
              g.beginPath(); g.arc(0, 0, rr, j * 0.9, j * 0.9 + 1.1); g.stroke();
            }
            g.restore();
            vignette(s.color, 0.5, fade * 0.6);
          } else if (s.kind === 'shield') {
            const R = Math.hypot(W, H) / 2;
            g.globalAlpha = 1 - k;
            g.strokeStyle = '#7ff0b0'; g.lineWidth = 10 * (1 - k) + 2;
            g.beginPath(); g.arc(W / 2, H / 2, R * (0.2 + k * 0.8), 0, TAU); g.stroke();
            g.globalAlpha = 1;
            vignette('rgba(74,222,128,0.8)', 0.4, 1 - k);
          }
        }
        // ---- particules ----
        for (let i = parts.length - 1; i >= 0; i--) {
          const p = parts[i];
          p.life -= dt;
          if (p.life <= 0 || p.y > H + 60) { parts.splice(i, 1); continue; }
          if (p.k === 'conf') { p.vx = Math.sin(time * 3 + p.ph) * 90; }
          else if (p.k === 'debris') { p.vy += 1400 * dt; p.vx *= 1 - dt * 0.8; }
          else if (p.k === 'shard') { p.vx *= 1 - dt * 2.5; p.vy *= 1 - dt * 2.5; }
          p.x += p.vx * dt; p.y += p.vy * dt; p.r += p.w * dt;
          g.globalAlpha = Math.min(1, p.life * 3);
          g.fillStyle = p.c;
          g.save(); g.translate(p.x, p.y); g.rotate(p.r);
          if (p.k === 'shard') { g.beginPath(); g.moveTo(0, -p.s); g.lineTo(p.s * 0.5, p.s * 0.6); g.lineTo(-p.s * 0.6, p.s * 0.4); g.closePath(); g.fill(); }
          else if (p.k === 'conf') { g.scale(1, Math.cos(time * 8 + p.ph)); g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); }
          else g.fillRect(-p.s / 2, -p.s / 2, p.s, p.s);
          g.restore();
        }
        g.globalAlpha = 1;
      }
      filter = filter.trim();
      if (filter !== filterNow) { filterNow = filter; scene3d.style.filter = filter; }
    },
    clear() { shots.length = 0; parts.length = 0; lineK = megaK = bombK = 0; g.clearRect(0, 0, W, H); scene3d.style.filter = ''; filterNow = ''; },
  };
}

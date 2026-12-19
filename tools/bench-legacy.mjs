// Banc de l'Arène : les ANCIENS algorithmes (copiés de public/js/games/fps.js et server/games/fps.js avant la
// refonte du moteur, commit 892cb05), pour mesurer « avant » dans tools/bench-arene.mjs. Non utilisés par le jeu.

// Serveur : le navigateur envoie sa position 30 fois/s ; le serveur la borne en vitesse, sinon « tp ».
const MAX_HSPEED = 34, MAX_VSPEED = 70;
export function legacyServer() {
  const p = { pos: null, lastMove: 0 };
  return {
    get pos() { return p.pos; },
    move(np, now) {
      if (!p.pos) { p.pos = [...np]; p.lastMove = now; return 'ok'; }
      const dt = Math.max(0.03, (now - p.lastMove) / 1000);
      if (Math.hypot(np[0] - p.pos[0], np[2] - p.pos[2]) > MAX_HSPEED * dt + 1 || Math.abs(np[1] - p.pos[1]) > MAX_VSPEED * dt + 1) return 'tp';
      p.pos = [...np];
      p.lastMove = now;
      return 'ok';
    },
    snapshot(t) { return p.pos ? { t, pos: [...p.pos] } : null; },
  };
}

// Navigateur : interpolation des autres joueurs (onSnap + updateRemotes, INTERP_MS = 100).
export function legacyRemote() {
  let snapOff = null;
  const snaps = [];
  return {
    push(d, recvNow) {
      let now = recvNow;
      const est = now - d.t;
      snapOff = snapOff == null || est < snapOff ? est : snapOff + (est - snapOff) * 0.02;
      now = d.t + snapOff;
      const lastT = snaps.length ? snaps[snaps.length - 1].t : -Infinity;
      snaps.push({ t: Math.max(now, lastT + 1), pos: d.pos });
      if (snaps.length > 30) snaps.shift();
    },
    sample(now) {
      const t = now - 100, s = snaps;
      if (!s.length) return null;
      let a = s[0], b = s[0];
      for (let i = s.length - 1; i >= 0; i--) { if (s[i].t <= t) { a = s[i]; b = s[i + 1] || s[i]; break; } }
      let k = b === a ? 0 : Math.min(1, (t - a.t) / Math.max(1, b.t - a.t));
      if (b === a && a === s[s.length - 1] && s.length > 1 && t > a.t) {
        const p0 = s[s.length - 2];
        if (a.t - p0.t < 250) { b = a; a = p0; k = 1 + Math.min(t - b.t, 100) / Math.max(1, b.t - a.t); }
      }
      return [0, 1, 2].map((j) => a.pos[j] + (b.pos[j] - a.pos[j]) * k);
    },
  };
}

// Navigateur : filtre de pics de la souris (un gros déplacement soudain est RETENU jusqu'à l'événement suivant).
export function legacyMouse() {
  let lookDX = 0, lookDY = 0, mouseRate = 0, mouseTs = 0, heldDX = 0, heldDY = 0, heldAt = 0;
  const SPIKE_MIN = 600;
  const self = {
    applied: 0,
    feed(dx, dy, ts) {
      const gap = Math.min(1000, Math.max(1, mouseTs ? ts - mouseTs : 16));
      mouseTs = ts;
      const mag = Math.max(Math.abs(dx), Math.abs(dy));
      if (heldAt) {
        const hm = Math.max(Math.abs(heldDX), Math.abs(heldDY));
        if (dx * heldDX + dy * heldDY > 0 && mag > hm * 0.1) { lookDX += heldDX; lookDY += heldDY; mouseRate = hm / 16; }
        heldAt = 0;
      }
      if (mag > Math.max(SPIKE_MIN, mouseRate * gap * 8)) { heldDX = dx; heldDY = dy; heldAt = ts || 1; return; }
      mouseRate += (mag / gap - mouseRate) * 0.3;
      lookDX += dx;
      lookDY += dy;
    },
    apply(now) {
      if (heldAt && now - heldAt > 60) heldAt = 0;
      self.applied += Math.abs(lookDX) + Math.abs(lookDY);
      lookDX = lookDY = 0;
    },
  };
  return self;
}

// Turbo : réseau côté joueur, sans DOM (utilisé par le jeu et par les bots de diagnostic, tools/diag-turbo.mjs).
// - horloge du serveur : écart estimé entre son temps et l'horloge locale ;
// - tampon des états reçus pour chaque autre kart ;
// - affichage « maintenant − délai », entre deux états (courbe de Hermite avec les vitesses). Le délai est
//   propre à chaque kart (audit #4) : 95e centile du retard de ses états + 30 ms, entre 100 et 220 ms, et il
//   ne bouge que lentement (sinon le kart affiché accélérerait ou ralentirait d'un coup) ;
//   avec une prédiction de 300 ms au plus si les états tardent, et une erreur de prédiction
//   rattrapée en douceur quand l'état en retard arrive.
export const INTERP_MS = 100; // délai minimum (et de départ)
export const INTERP_MAX = 220;
export const INTERP_MARGIN = 30; // ms au-dessus du 95e centile du retard
export const INTERP_SLEW = 25; // ms de délai en plus ou en moins par seconde, au plus
const LATE_N = 100; // derniers états gardés pour mesurer le retard (≈ 5 s)
export const EXTRAP_MAX = 0.3; // s
export const BUF_MAX = 24;
export const SNAP_DIST = 300; // au-delà, c'est une téléportation (retour au point de contrôle) : pas d'interpolation
export const ERR_TAU = 0.1; // s : temps de rattrapage d'une erreur de prédiction
const ERR_MAX = 150; // au-delà, on ne lisse pas (on montre la bonne position tout de suite)

const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Horloge : on garde l'écart le plus favorable (le paquet le moins retardé), on suit lentement
// les dérives, et l'on repart de zéro après un gros saut.
// L'heure rendue par now() suit cette estimation sans saut, à ± CLOCK_SLEW près (audit #4) : après une coupure
// réseau, les paquets en retard tiraient l'estimation en arrière puis elle remontait d'un coup ; tous les
// autres karts semblaient alors freiner puis accélérer (l'essentiel des à-coups mesurés en 4G et wifi chargé).
export const CLOCK_SLEW = 0.05; // l'heure affichée avance entre 0,95 et 1,05 fois plus vite que l'horloge locale
export function createClock() {
  return {
    off: null, // estimation de l'écart serveur − local
    shown: null, // écart utilisé pour l'affichage (rejoint off en douceur)
    at: null,
    set(srvT, local) { this.off = this.shown = srvT - local; this.at = local; },
    update(srvT, local) {
      const off = srvT - local;
      if (this.off === null || Math.abs(off - this.off) > 1000) { this.off = this.shown = off; this.at = local; }
      else this.off += (off - this.off) * (off > this.off ? 0.3 : 0.02);
    },
    now(local) {
      if (this.off === null) return local;
      if (this.shown === null || Math.abs(this.off - this.shown) > 1000) this.shown = this.off;
      else if (this.at !== null && local > this.at) {
        const step = CLOCK_SLEW * (local - this.at);
        this.shown += Math.max(-step, Math.min(step, this.off - this.shown));
      }
      if (this.at === null || local > this.at) this.at = local;
      return local + this.shown;
    },
  };
}

// Nouvel état reçu (ts = heure du serveur). Renvoie false s'il est en retard (déjà dépassé).
// arrive : heure du serveur (estimée) à la réception, pour mesurer le retard de ce kart (facultatif).
export function pushSample(o, ts, x, y, a, z, vx, vy, f, arrive) {
  if (arrive !== undefined) {
    const late = o.late || (o.late = []);
    late.push(arrive - ts);
    if (late.length > LATE_N) late.shift();
    if (late.length >= 10) {
      const q = [...late].sort((u, v) => u - v)[Math.floor(late.length * 0.95)];
      o.delayGoal = Math.min(INTERP_MAX, Math.max(INTERP_MS, q + INTERP_MARGIN));
    }
  }
  const L = o.buf[o.buf.length - 1];
  if (!L || ts > L.t) {
    o.buf.push({ t: ts, x, y, a, z, vx, vy, f });
    if (o.buf.length > BUF_MAX) o.buf.shift();
    return true;
  }
  if (ts === L.t) L.f = f;
  return false;
}

// Heure serveur à afficher pour ce kart : maintenant − son délai, qui rejoint lentement sa cible.
export function displayTime(o, srvNow, dt) {
  const goal = o.delayGoal ?? INTERP_MS;
  const d = o.delay ?? goal;
  const step = INTERP_SLEW * Math.max(0, Math.min(0.1, dt));
  o.delay = d + Math.max(-step, Math.min(step, goal - d));
  return srvNow - o.delay;
}

// Position affichée d'un autre kart à l'heure serveur rt. Remplit o.x, o.y, o.z, o.a, o.f, o.vx, o.vy
// et renvoie le cas : 'none', 'before', 'interp', 'snap', 'extrap' ou 'stale' (prédiction plafonnée).
export function sampleOther(o, rt) {
  const mode = rawSample(o, rt);
  if (mode === 'none') return mode;
  // Lissage : quand un état arrive alors qu'on prédisait, la position « vraie » saute un peu.
  // On garde l'écart (ce qu'on montrait − la nouvelle position) et on le fait fondre en ~0,1 s.
  const b = o.buf, L = b[b.length - 1], E = o.extL;
  const dts = o.errRt === undefined ? 0 : Math.max(0, (rt - o.errRt) / 1000);
  o.errRt = rt;
  const k = Math.exp(-dts / ERR_TAU);
  let ex = (o.errX || 0) * k, ey = (o.errY || 0) * k;
  if (E && E !== L && mode !== 'snap') {
    const e = Math.min(EXTRAP_MAX, Math.max(0, (rt - E.t) / 1000));
    ex += E.x + E.vx * e - o.x; ey += E.y + E.vy * e - o.y;
  }
  if (mode === 'snap' || Math.hypot(ex, ey) > ERR_MAX) ex = ey = 0;
  o.extL = mode === 'extrap' || mode === 'stale' ? L : null;
  o.errX = ex; o.errY = ey;
  o.x += ex; o.y += ey;
  return mode;
}

function rawSample(o, rt) {
  const b = o.buf, n = b.length;
  if (!n) return 'none';
  const put = (C) => { o.x = C.x; o.y = C.y; o.z = C.z; o.a = C.a; o.f = C.f; o.vx = C.vx; o.vy = C.vy; };
  if (rt >= b[n - 1].t) {
    const L = b[n - 1], raw = (rt - L.t) / 1000, e = Math.min(EXTRAP_MAX, raw);
    o.x = L.x + L.vx * e; o.y = L.y + L.vy * e; o.z = L.z; o.a = L.a; o.f = L.f; o.vx = L.vx; o.vy = L.vy;
    return raw > EXTRAP_MAX ? 'stale' : raw > 0 ? 'extrap' : 'interp';
  }
  if (rt <= b[0].t) { put(b[0]); return 'before'; }
  let i = n - 2;
  while (i > 0 && b[i].t > rt) i--;
  const A = b[i], B = b[i + 1], u = (rt - A.t) / Math.max(1, B.t - A.t);
  if (Math.hypot(B.x - A.x, B.y - A.y) > SNAP_DIST) { put(u < 0.5 ? A : B); return 'snap'; }
  const T = (B.t - A.t) / 1000, u2 = u * u, u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
  o.x = h00 * A.x + h10 * T * A.vx + h01 * B.x + h11 * T * B.vx;
  o.y = h00 * A.y + h10 * T * A.vy + h01 * B.y + h11 * T * B.vy;
  o.z = A.z + (B.z - A.z) * u;
  o.a = A.a + wrapA(B.a - A.a) * u;
  o.vx = A.vx + (B.vx - A.vx) * u; o.vy = A.vy + (B.vy - A.vy) * u;
  o.f = u < 0.5 ? A.f : B.f;
  return 'interp';
}

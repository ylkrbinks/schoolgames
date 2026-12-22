// Arène : réseau du déplacement, partagé navigateur / serveur.
//
// Le serveur fait autorité : le navigateur n'envoie plus sa position mais ses COMMANDES (une par pas de 1/60 s :
// touches, regard, arme). Le serveur rejoue chaque commande avec le même code (move.js) et renvoie l'état obtenu.
// Le navigateur prédit son propre joueur avec ces mêmes commandes (aucune attente) et se réconcilie à chaque
// accusé de réception : il repart de l'état du serveur et rejoue les commandes pas encore reçues. Le code étant
// le même des deux côtés, la prédiction tombe juste et il n'y a rien à corriger.
// Les autres joueurs sont rejoués sur leur propre horloge de pas (numéro de commande), un peu dans le passé :
// leur mouvement reste parfaitement régulier quelle que soit la gigue du réseau.
// Références : « Fast-Paced Multiplayer » (G. Gambetta), « Source Multiplayer Networking » (Valve),
// « Fix Your Timestep! » (G. Fiedler).
import { WEAPONS } from './shared.js';
import { FIXED_DT, MOVE } from './move.js';
import { spreadCone } from './weapons.js';

export const TICK_MS = FIXED_DT * 1000;
// Champs de l'état qui comptent pour le déplacement (les autres sont des effets de caméra).
export const SIM = ['pos', 'vel', 'grounded', 'crouch', 'slideT', 'slideCd', 'slideReady', 'moonT', 'groundT', 'jumpBuf'];
const BITS = ['f', 'b', 'l', 'r', 'jump', 'crouch', 'jumpPress', 'ads', 'canMove'];

// ---------- commandes ----------
// [n, bits, yaw, pitch, adsK (0..255), arme] ; le regard est arrondi (1e-4 rad) des deux côtés à l'identique.
const q4 = (v) => Math.round(v * 1e4) / 1e4;
export function encode(n, inp, pitch, w) {
  let bits = 0;
  BITS.forEach((k, i) => { if (inp[k]) bits |= 1 << i; });
  return [n, bits, q4(inp.yaw), q4(pitch), Math.round(Math.max(0, Math.min(1, inp.adsK)) * 255), w];
}
// Entrée de move.js depuis une commande ; gate : ce que le serveur autorise de son côté (vivant, phase de jeu).
export function decode(c, gate = { canMove: true, alive: true, over: false }) {
  const inp = {};
  BITS.forEach((k, i) => { inp[k] = !!(c[1] & (1 << i)); });
  const w = WEAPONS[c[5]] || WEAPONS[0];
  inp.canMove = inp.canMove && gate.canMove;
  inp.alive = gate.alive;
  inp.over = gate.over;
  inp.yaw = c[2];
  inp.adsK = c[4] / 255;
  inp.wspeed = w.speed;
  inp.adsMove = w.ads?.move ?? 1;
  return inp;
}
export function validCommand(c) {
  return Array.isArray(c) && c.length === 6 && Number.isInteger(c[0]) && Number.isInteger(c[1]) && c[1] >= 0 && c[1] < 1 << BITS.length &&
    Number.isFinite(c[2]) && Math.abs(c[2]) < 1e6 && Number.isFinite(c[3]) && Number.isInteger(c[4]) && c[4] >= 0 && c[4] <= 255 && Number.isInteger(c[5]) && !!WEAPONS[c[5]];
}

// Rayon du cône de dispersion (radians) d'après l'état du joueur : même calcul au navigateur et au serveur.
// adsK : visée de la dernière commande (0..1) ; lunette du sniper : précis seulement une fois en place.
export function coneFor(w, st, adsK, bloom = 0) {
  const cone = spreadCone(w, {
    ads: w.scope ? (adsK > 0.92 ? 1 : 0) : adsK, moving: Math.min(1, Math.hypot(st.vel[0], st.vel[2]) / MOVE.speed),
    air: !st.grounded, slide: st.slideT > 0, bloom,
  });
  return st.crouch && st.slideT <= 0 ? Math.max(w.spreadRad.ads, cone * 0.8) : cone;
}

// remise à zéro du déplacement (apparition, téléportation de test) : identique des deux côtés
export function resetSim(st, pos) { Object.assign(st, { pos: [...pos], vel: [0, 0, 0], grounded: false, crouch: false, slideT: 0, slideCd: 0, slideReady: true, moonT: 0, groundT: 0, jumpBuf: 0 }); }
export const copySim = (st) => SIM.map((k) => (Array.isArray(st[k]) ? [...st[k]] : st[k]));
export function setSim(st, arr) { SIM.forEach((k, i) => { st[k] = Array.isArray(arr[i]) ? [...arr[i]] : arr[i]; }); }
const COSMETIC = ['eyeOffset', 'landKick', 'jumpKick', 'slideKick', 'teleported'];

// ---------- navigateur : prédiction et réconciliation ----------
export function createPredictor(mover, st) {
  let n = 0, sent = 0, acked = -1;
  let pending = []; // { n, c, after } : commandes pas encore confirmées, état prédit après chacune
  return {
    get n() { return n; },
    // un pas : la commande est encodée PUIS décodée, pour jouer exactement ce que le serveur jouera
    step(inp, pitch = 0, w = 0) {
      n++;
      const c = encode(n, inp, pitch, w), gate = { canMove: true, alive: inp.alive, over: inp.over };
      mover.step(st, decode(c, gate), FIXED_DT);
      pending.push({ n, c, gate, after: copySim(st) });
      if (pending.length > 600) pending.shift(); // 10 s sans réponse : on n'en garde pas plus
      return c;
    },
    // commandes à envoyer depuis le dernier envoi
    flush() {
      const c = pending.filter((p) => p.n > sent).map((p) => p.c);
      if (c.length) sent = c[c.length - 1][0];
      return { c };
    },
    // accusé du serveur : état après la commande ack. Renvoie l'écart corrigé (m), 0 si la prédiction était juste.
    ack(ack, state) {
      if (ack <= acked) return 0; // accusé déjà traité (le serveur le répète à chaque instantané)
      acked = ack;
      const i = pending.findIndex((p) => p.n === ack);
      const mine = i >= 0 ? pending[i].after : null;
      pending = pending.filter((p) => p.n > ack);
      if (mine && JSON.stringify(mine) === JSON.stringify(state)) return 0;
      const before = [...st.pos];
      const keep = COSMETIC.map((k) => st[k]);
      setSim(st, state);
      for (const p of pending) { mover.step(st, decode(p.c, p.gate), FIXED_DT); p.after = copySim(st); }
      COSMETIC.forEach((k, j) => { st[k] = keep[j]; });
      return Math.hypot(st.pos[0] - before[0], st.pos[1] - before[1], st.pos[2] - before[2]);
    },
    // nouvelle vie, téléportation : on oublie les commandes en vol (elles sont pour l'ancienne position)
    reset() { pending = []; sent = n; },
  };
}

// ---------- serveur : un joueur simulé ----------
// Budget de commandes : le temps réel en accorde 60 par seconde (réserve d'une demi-seconde pour rattraper un
// retard réseau, pas plus : sinon on se fige puis on se téléporte). Au-delà (horloge accélérée), les commandes sont ignorées et le joueur est corrigé.
export const BUDGET_MAX = 30;
export function createServerPlayer(M) {
  const st = { pos: [0, 0, 0], vel: [0, 0, 0], grounded: false, crouch: false, slideT: 0, slideCd: 0, slideReady: true, moonT: 0, groundT: 0, jumpBuf: 0, eyeOffset: 0 };
  let last = 0, budget = 10, budgetT = null;
  const self = {
    st,
    get pos() { return st.pos; },
    get last() { return last; },
    dropped: 0,
    lastCmd: null,
    spawn(pos) { resetSim(st, pos); },
    // applique une liste de commandes ; gate(c) : ce que le serveur autorise ; onStep(c, k) après chaque pas
    run(list, now, gate, onStep) {
      if (budgetT == null) budgetT = now;
      budget = Math.min(BUDGET_MAX, budget + ((now - budgetT) * 60) / 1000);
      budgetT = now;
      let k = 0;
      for (const c of list) {
        if (!validCommand(c) || c[0] <= last) continue;
        if (c[0] > last + 600) { last = c[0]; continue; } // trou énorme : on resynchronise sans jouer
        last = c[0];
        self.lastCmd = c;
        if (budget < 1) { self.dropped++; continue; }
        budget--;
        M.step(st, decode(c, gate(c)), FIXED_DT);
        onStep?.(c, k++);
      }
    },
    ackState: () => copySim(st),
  };
  return self;
}

// ---------- navigateur : interpolation d'un autre joueur ----------
// Échantillons rangés par numéro de commande (temps du joueur, pas d'arrivée). L'horloge de lecture avance avec
// le temps réel, un peu ajustée (± 5 %) pour garder DELAY ms de marge derrière le dernier échantillon reçu.
export const REMOTE_DELAY_MS = 110;
export function createRemoteBuffer() {
  let s = []; // { n, pos, ... } triés par n
  let play = null, lastNow = null;
  const self = {
    push(e, now) {
      if (!e || !Number.isFinite(e.n)) return;
      const lastS = s[s.length - 1];
      if (lastS && e.n <= lastS.n) return; // déjà reçu (pas de nouvelle commande)
      // saut de plus de 5 m en 3 pas ou moins : réapparition, on repart de là sans glisser
      if (lastS && Math.hypot(e.pos[0] - lastS.pos[0], e.pos[1] - lastS.pos[1], e.pos[2] - lastS.pos[2]) > 5 + (e.n - lastS.n) * 0.6) { s = []; play = null; }
      s.push(e);
      if (s.length > 64) s.shift();
      if (play == null) { play = e.n * TICK_MS - REMOTE_DELAY_MS; lastNow = now; }
    },
    reset() { s = []; play = null; },
    sample(now) {
      if (!s.length) return null;
      const dt = lastNow == null ? 0 : Math.max(0, Math.min(250, now - lastNow));
      lastNow = now;
      const target = s[s.length - 1].n * TICK_MS - REMOTE_DELAY_MS;
      const err = target - (play + dt);
      if (Math.abs(err) > 400) play = target; // grosse coupure : on se recale d'un coup
      else play += dt * (1 + Math.max(-0.05, Math.min(0.05, err / 1000)));
      const tick = play / TICK_MS;
      if (tick <= s[0].n) return { ...s[0], k: 0 };
      for (let i = s.length - 1; i >= 0; i--) {
        if (s[i].n <= tick) {
          const a = s[i], b = s[i + 1];
          if (!b) return { ...a }; // plus rien après : on attend sur place (pas d'extrapolation)
          const k = (tick - a.n) / (b.n - a.n);
          const dy = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
          return { ...(k < 0.5 ? a : b), pos: [0, 1, 2].map((j) => a.pos[j] + (b.pos[j] - a.pos[j]) * k), yaw: a.yaw + dy * k, pitch: a.pitch + (b.pitch - a.pitch) * k };
        }
      }
      return { ...s[0] };
    },
  };
  return self;
}

// ---------- souris brute ----------
// Chaque déplacement est appliqué tel quel à l'image suivante (aucun lissage, aucun retard). Seul un saut
// physiquement impossible (≥ 2 500 comptes ET plus de 250 comptes par ms) est jeté : défaut connu de certains
// navigateurs en capture de souris. Le premier événement après la capture est ignoré (même raison).
export const SPIKE_MIN = 2500, SPIKE_RATE = 250;
export function createMouse() {
  let dx = 0, dy = 0, ts = 0, skip = false;
  const self = {
    applied: 0, rejected: 0,
    skipNext() { skip = true; },
    reset() { dx = dy = ts = 0; },
    feed(x, y, t) {
      if (skip) { skip = false; return; }
      const gap = Math.min(1000, Math.max(1, ts ? t - ts : 16));
      ts = t;
      if (Math.max(Math.abs(x), Math.abs(y)) >= Math.max(SPIKE_MIN, gap * SPIKE_RATE)) { self.rejected++; return; }
      dx += x; dy += y;
    },
    // déplacement à appliquer à cette image
    take() { const r = [dx, dy]; dx = dy = 0; return r; },
    apply() { self.applied += Math.abs(dx) + Math.abs(dy); dx = dy = 0; }, // (banc de mesure)
  };
  return self;
}

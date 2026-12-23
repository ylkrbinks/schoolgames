// Arène : joueurs de l'ordinateur (bots). Ils jouent avec les mêmes règles que les humains : chaque pas, ils
// envoient au jeu une commande de déplacement (rejouée par move.js) et leurs tirs passent par les mêmes contrôles
// que ceux d'un navigateur (cadence, arme sortie, tir depuis les yeux, dispersion). Seule la « tête » change.
import { PLAYER, WEAPONS, rayMap } from '../../public/js/games/fps/shared.js';
import { encode } from '../../public/js/games/fps/netcode.js';
import { PARTS } from '../../public/js/games/fps/skins.js';
import { navFor } from './fps-nav.js';

// Niveaux : temps de réaction, erreur de visée (rad), vitesse de rotation (rad/s), part de tirs visés à la tête,
// cadence (× l'intervalle de l'arme), pas de côté pour esquiver, sauts, précision de la visée (lunette) ou à la hanche.
export const BOT_LEVELS = {
  1: { name: 'Facile', react: 900, aimErr: 0.09, turn: 3, head: 0, fireMul: 2.2, strafe: false, hop: 0, ads: false },
  2: { name: 'Moyen', react: 550, aimErr: 0.05, turn: 6, head: 0.12, fireMul: 1.6, strafe: true, hop: 0, ads: false },
  3: { name: 'Difficile', react: 400, aimErr: 0.036, turn: 9, head: 0.25, fireMul: 1.3, strafe: true, hop: 0.15, ads: true },
  4: { name: 'Très difficile', react: 160, aimErr: 0.008, turn: 18, head: 0.45, fireMul: 1, strafe: true, hop: 0.2, ads: true },
};
const NAMES = ['Bip', 'Zorg', 'Pixel', 'Nova', 'Turbo', 'Bloc', 'Kiwi'];

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 0.5; // ~ loi normale centrée, écart-type ~1

export function botProfile(i) {
  const look = {};
  for (const p of PARTS) look[p.key] = Math.floor(Math.random() * p.items.length);
  return { name: `${NAMES[i % NAMES.length]} (ordi)`, look };
}

// Un pas de réflexion pour un bot (appelé ~20 fois par seconde). game : FpsGame ; b : le joueur bot.
export function thinkBot(game, b, now) {
  const L = BOT_LEVELS[b.level ?? game.botLevel] ?? BOT_LEVELS[1];
  const ai = (b.ai ??= { n: 0, acc: 0, last: now, target: null, seenAt: 0, errY: 0, errP: 0, errAt: 0, side: 1, sideAt: 0, goal: null, goalUntil: 0, checkAt: now + 1000, checkPos: [...b.pos], stuck: 0, hopAt: 0, mag: null, reloadUntil: 0 });
  const dt = Math.min(0.25, (now - ai.last) / 1000);
  ai.last = now;
  if (!b.alive) { ai.target = null; return; }
  const eyeH = b.crouch ? PLAYER.crouchEye : PLAYER.eye;
  const eye = [b.pos[0], b.pos[1] + eyeH, b.pos[2]];

  // Cible : l'adversaire visible le plus proche (pas de mur entre les deux).
  let best = null, bestD = Infinity;
  for (const t of game.players.values()) {
    if (!game.enemies(b, t) || !t.alive || !game.connected(t)) continue;
    const c = [t.pos[0], t.pos[1] + (t.crouch ? 0.7 : 1.15), t.pos[2]];
    const v = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]], d = Math.hypot(...v);
    if (d > 80 || d >= bestD) continue;
    if (rayMap(game.map, eye, v.map((x) => x / d), d).t < d - 0.3) continue;
    best = t; bestD = d;
  }
  if (best !== ai.target) { ai.target = best; ai.seenAt = now; }

  const inp = { f: false, b: false, l: false, r: false, jump: false, crouch: false, jumpPress: false, ads: false, canMove: true, yaw: b.yaw, adsK: 0 };
  let wantYaw = b.yaw, wantPitch = 0;
  const w = WEAPONS[b.weapon];
  if (best) {
    // Visée : point du corps (ou tête), plus une erreur qui change toutes les 0,4 s et diminue à mesure qu'on suit la cible.
    if (now > ai.errAt) {
      const k = L.aimErr * (0.35 + 0.65 * Math.exp(-(now - ai.seenAt) / 1200));
      ai.errY = gauss() * k; ai.errP = gauss() * k * 0.6; ai.errAt = now + 400;
      ai.head = Math.random() < L.head;
    }
    const ty = best.pos[1] + (ai.head ? (best.crouch ? PLAYER.crouchEye : PLAYER.eye) - 0.05 : best.crouch ? 0.7 : 1.15);
    const dx = best.pos[0] - eye[0], dy = ty - eye[1], dz = best.pos[2] - eye[2], hd = Math.hypot(dx, dz);
    wantYaw = Math.atan2(-dx, -dz) + ai.errY;
    wantPitch = Math.atan2(dy, hd) + ai.errP;
    // Déplacement en combat : pas de côté (on change de sens de temps en temps), on se rapproche si c'est loin.
    if (L.strafe) {
      if (now > ai.sideAt) { ai.side = Math.random() < 0.5 ? -1 : 1; ai.sideAt = now + 450 + Math.random() * 800; }
      inp.l = ai.side < 0; inp.r = ai.side > 0;
    }
    if (bestD > (w.melee ? 1.5 : Math.min(15, w.range * 0.4))) inp.f = true;
    else if (bestD < 4 && !w.melee) inp.b = true;
    if (L.hop && now > ai.hopAt) { ai.hopAt = now + 900 + Math.random() * 1500; if (Math.random() < L.hop) inp.jump = inp.jumpPress = true; }
  } else {
    // Pas de cible : on part vers l'adversaire vivant le plus proche (ou un point d'apparition au hasard),
    // en suivant le chemin calculé sur la carte de navigation (escaliers, sauts, détours).
    const nav = navFor(game.map);
    if (!ai.goal || now > ai.goalUntil || !ai.path?.length) {
      let g = null, gd = Infinity;
      for (const t of game.players.values()) {
        if (!game.enemies(b, t) || !t.alive || !game.connected(t)) continue;
        const d = Math.hypot(t.pos[0] - b.pos[0], t.pos[2] - b.pos[2]);
        if (d < gd) { gd = d; g = t.pos; }
      }
      const S = game.map.spawns.ffa;
      ai.goal = g && ai.stuck < 2 && !ai.noPath ? [...g] : S[Math.floor(Math.random() * S.length)];
      ai.goalUntil = now + 2500;
      ai.path = nav.path(nav.nodeAt(b.pos), nav.nodeAt(ai.goal), b.seq + b.id.length + b.id.charCodeAt(b.id.length - 1)); // un chemin préféré par vie
      ai.noPath = !ai.path; // pas de chemin (toit inaccessible...) : la prochaine fois, un point au hasard
    }
    const path = ai.path ?? [];
    while (path.length && Math.hypot(path[0].x - b.pos[0], path[0].z - b.pos[2]) < 0.9 && Math.abs(path[0].y - b.pos[1]) < 1.2) path.shift();
    const wp = path[0] ?? { x: ai.goal[0], y: ai.goal[1], z: ai.goal[2] };
    const hd = Math.hypot(wp.x - b.pos[0], wp.z - b.pos[2]);
    wantYaw = Math.atan2(-(wp.x - b.pos[0]), -(wp.z - b.pos[2]));
    inp.f = Math.abs(wrap(wantYaw - b.yaw)) < 1.2;
    if (wp.y - b.pos[1] > 0.45 && hd < 2.6) inp.jump = inp.jumpPress = true; // marche trop haute : on saute
  }
  // Coincé (presque pas bougé en 1 s alors qu'on avance) : on saute, puis on change de but.
  if (now > ai.checkAt) {
    const moved = Math.hypot(b.pos[0] - ai.checkPos[0], b.pos[2] - ai.checkPos[2]);
    ai.stuck = moved < 0.8 && (inp.f || inp.l || inp.r) ? ai.stuck + 1 : 0;
    if (ai.stuck) { inp.jump = inp.jumpPress = true; ai.side = -ai.side; }
    if (ai.stuck >= 2) ai.goalUntil = 0;
    ai.checkAt = now + 1000; ai.checkPos = [...b.pos];
  }
  if (ai.stuck && !best) { inp.l = ai.side < 0; inp.r = ai.side > 0; }

  // Rotation limitée (un bot ne se retourne pas d'un coup).
  const maxTurn = L.turn * dt;
  b.yaw = wrap(b.yaw + Math.max(-maxTurn, Math.min(maxTurn, wrap(wantYaw - b.yaw))));
  const pitch = Math.max(-1.4, Math.min(1.4, b.pitch + Math.max(-maxTurn, Math.min(maxTurn, wantPitch - b.pitch))));
  inp.yaw = b.yaw;

  // Commandes de déplacement : une par pas de 1/60 s écoulé (comme un navigateur).
  ai.acc += dt * 60;
  const cmds = [];
  while (ai.acc >= 1 && cmds.length < 15) {
    ai.acc -= 1;
    cmds.push(encode(++ai.n, inp, pitch, b.weapon));
    inp.jumpPress = false;
  }
  if (cmds.length) game.onMessage(b.id, { a: 'in', s: b.seq, c: cmds });

  // Tir : cible visible depuis assez longtemps (réaction), visée assez proche, chargeur non vide.
  if (!best || now - ai.seenAt < L.react || now < ai.reloadUntil || now < b.protectUntil) return;
  if (ai.mag == null || ai.magW !== b.weapon) { ai.mag = w.mag ?? Infinity; ai.magW = b.weapon; }
  const off = Math.abs(wrap(wantYaw - b.yaw)) + Math.abs(wantPitch - b.pitch);
  if (off > 0.05 + 0.6 / Math.max(2, bestD)) return;
  if (w.melee ? bestD > 2.2 : bestD > w.range) return;
  if (now - (b.lastShotBy[b.weapon] ?? 0) < (w.fireDelay ?? 500) * L.fireMul) return;
  const cp = Math.cos(b.pitch);
  const d = [-Math.sin(b.yaw) * cp, Math.sin(b.pitch), -Math.cos(b.yaw) * cp];
  const o = [b.pos[0], b.pos[1] + eyeH, b.pos[2]];
  const before = b.lastShotBy[b.weapon];
  game.onMessage(b.id, { a: 'shot', w: b.weapon, o, d, c: L.ads ? w.spreadRad?.ads : w.spreadRad?.hip, s: Math.floor(Math.random() * 2 ** 31) });
  if (b.lastShotBy[b.weapon] !== before && --ai.mag <= 0) {
    // Rechargement : chargeur entier (ou une cartouche à la fois pour le pompe).
    const r = w.reload ?? { time: 1.5 };
    ai.reloadUntil = now + 1000 * r.time * (r.mode === 'shell' ? w.mag : 1);
    ai.mag = w.mag;
  }
}

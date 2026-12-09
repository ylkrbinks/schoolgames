// Arène : FPS en duel (1 ou 2 joueurs), en manches : le premier à 10 manches gagne.
// Chaque navigateur calcule les déplacements de son joueur et envoie sa position 30 fois/s.
// Le serveur fait foi pour les combats : il vérifie chaque tir (avec compensation de latence),
// gère la vie, les classes, les manches et le score.
import { MAPS, PLAYER, WEAPONS, CLASSES, RULES, loadout, rayMap, rayPlayer } from '../../public/js/games/fps/shared.js';

const SNAP_MS = 50; // 20 envois par seconde
const HISTORY_MS = 1000;
const MAX_REWIND_MS = 300;
const INTERP_MS = 100; // retard d'affichage des adversaires chez le client
const MAX_SPEED = 30; // m/s toléré (sauts, chutes)

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export class FpsGame {
  constructor(room, ids) {
    this.room = room;
    this.playerIds = [...ids];
    this.map = MAPS[0];
    this.phase = 'countdown'; // countdown -> play -> roundEnd -> countdown ... -> over
    this.round = 0;
    this.phaseEnd = 0; // fin de la phase en cours (ms)
    this.players = new Map();
    ids.forEach((id, i) => {
      this.players.set(id, {
        id,
        slot: i, // 0 = côté A, 1 = côté B
        pos: [0, 0, 0],
        yaw: 0,
        pitch: 0,
        hp: PLAYER.maxHp,
        alive: true,
        rounds: 0,
        kills: 0,
        deaths: 0,
        seq: 0, // numéro de vie (ignore les positions d'une vie précédente)
        history: [],
        lastShot: 0,
        lastShotBy: {},
        protectUntil: 0,
        rtt: 100,
        lastMove: 0,
        crouch: false,
        cls: 0,
        nextCls: 0,
        weapon: 0,
      });
    });
    this.timers = [];
    this.roundTimer = null;
  }

  get solo() { return this.playerIds.length < 2; }

  start() {
    this.snapTimer = setInterval(() => this.snapshot(), SNAP_MS);
    this.pingTimer = setInterval(() => this.room.gbroadcast({ type: 'ping', t: Date.now() }), 2000);
    this.nextRound(true);
  }

  later(ms, fn) {
    clearTimeout(this.roundTimer);
    this.roundTimer = setTimeout(fn, ms);
  }

  // ---------- manches ----------
  nextRound(first = false) {
    if (this.phase === 'over') return;
    this.round += 1;
    this.phase = 'countdown';
    this.phaseEnd = Date.now() + RULES.countdownMs;
    for (const p of this.players.values()) {
      p.cls = p.nextCls;
      p.weapon = loadout(p.cls)[0];
      this.spawn(p, true);
    }
    if (first) for (const id of this.playerIds) this.sendInit(id);
    this.broadcastPhase();
    this.later(RULES.countdownMs, () => {
      this.phase = 'play';
      this.phaseEnd = this.solo ? 0 : Date.now() + RULES.roundMs;
      this.broadcastPhase();
      if (!this.solo) this.later(RULES.roundMs, () => this.endRound(this.timeoutWinner()));
    });
  }

  // Temps écoulé : celui qui a le plus de vie gagne la manche (sinon égalité).
  timeoutWinner() {
    const ps = [...this.players.values()].filter((p) => this.room.players.has(p.id) && p.alive);
    if (ps.length < 2) return ps[0] ?? null;
    ps.sort((a, b) => b.hp - a.hp);
    return ps[0].hp > ps[1].hp ? ps[0] : null;
  }

  endRound(winner) {
    if (this.phase !== 'play') return;
    this.phase = 'roundEnd';
    this.phaseEnd = Date.now() + RULES.roundEndMs;
    if (winner) winner.rounds += 1;
    const done = winner && winner.rounds >= RULES.roundsToWin;
    this.room.gbroadcast({ type: 'roundEnd', round: this.round, winner: winner?.id ?? null, scores: this.scores(), last: !!done });
    this.broadcastPhase();
    this.later(RULES.roundEndMs, () => (done ? this.finish() : this.nextRound()));
  }

  // ---------- apparition ----------
  pickSpawn(p, first) {
    const sp = this.map.spawns;
    if (first) return sp[p.slot === 0 ? 0 : 3];
    // Le point le plus loin des adversaires vivants.
    const enemies = [...this.players.values()].filter((o) => o !== p && o.alive);
    let best = sp[0], bestD = -1;
    for (const s of sp) {
      const d = enemies.length ? Math.min(...enemies.map((e) => len(sub(e.pos, s)))) : Math.random();
      if (d > bestD) { bestD = d; best = s; }
    }
    return best;
  }

  spawn(p, first = false) {
    const s = this.pickSpawn(p, first);
    p.pos = [s[0], s[1], s[2]];
    p.yaw = s[3];
    p.pitch = 0;
    p.hp = PLAYER.maxHp;
    p.alive = true;
    p.seq += 1;
    p.crouch = false;
    p.lastShotBy = {};
    p.history = [{ t: Date.now(), pos: [...p.pos], crouch: false }];
    const protect = first ? 0 : RULES.protectMs;
    p.protectUntil = Date.now() + protect;
    p.lastMove = Date.now();
    this.room.gbroadcast({ type: 'spawn', id: p.id, seq: p.seq, pos: p.pos, yaw: p.yaw, protect, cls: p.cls });
  }

  // ---------- messages ----------
  sendInit(id) {
    const now = Date.now();
    this.room.gsend(id, {
      type: 'init',
      map: 0,
      phase: this.phase,
      round: this.round,
      phaseIn: this.phaseEnd ? this.phaseEnd - now : 0,
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: this.room.nameOf(p.id), slot: p.slot, rounds: p.rounds, kills: p.kills, deaths: p.deaths,
        alive: p.alive, hp: p.hp, pos: p.pos, yaw: p.yaw, seq: p.seq, cls: p.cls, nextCls: p.nextCls,
      })),
    });
  }

  broadcastPhase() {
    this.room.gbroadcast({ type: 'phase', phase: this.phase, round: this.round, phaseIn: this.phaseEnd ? this.phaseEnd - Date.now() : 0 });
  }

  scores() {
    return [...this.players.values()].map((p) => [p.id, p.rounds, p.kills, p.deaths]);
  }

  snapshot() {
    const p = [];
    for (const pl of this.players.values()) {
      if (!this.room.players.has(pl.id)) continue;
      p.push([pl.id, +pl.pos[0].toFixed(3), +pl.pos[1].toFixed(3), +pl.pos[2].toFixed(3), +pl.yaw.toFixed(3), +pl.pitch.toFixed(3), pl.alive ? 1 : 0, pl.hp, pl.crouch ? 1 : 0, pl.weapon]);
    }
    this.room.gbroadcast({ type: 'snap', t: Date.now(), p });
  }

  onMessage(id, d) {
    const p = this.players.get(id);
    if (!p || this.phase === 'over') return;
    const now = Date.now();

    if (d.a === 'pong' && finite(d.t)) {
      p.rtt = Math.min(1000, Math.max(0, now - d.t));
      return;
    }

    if (d.a === 'cls') {
      if (!Number.isInteger(d.c) || !CLASSES[d.c]) return;
      p.nextCls = d.c;
      // Pendant le compte à rebours (ou à l'entraînement), le changement est immédiat.
      if (this.phase === 'countdown' || this.solo) { p.cls = d.c; p.weapon = loadout(p.cls)[0]; }
      this.room.gsend(id, { type: 'cls', cls: p.cls, next: p.nextCls });
      return;
    }

    if (d.a === 'st') {
      if (!p.alive || d.s !== p.seq || !Array.isArray(d.p) || d.p.length !== 3 || !d.p.every(finite)) return;
      if (!finite(d.y) || !finite(d.pi)) return;
      const np = d.p.map((v) => Math.max(-60, Math.min(60, v)));
      const dt = Math.max(0.03, (now - p.lastMove) / 1000);
      if (len(sub(np, p.pos)) > MAX_SPEED * dt + 1) {
        // Déplacement impossible : on renvoie le joueur à sa dernière position connue.
        this.room.gsend(id, { type: 'tp', seq: p.seq, pos: p.pos });
        return;
      }
      p.pos = np;
      p.yaw = d.y;
      p.pitch = Math.max(-1.6, Math.min(1.6, d.pi));
      p.lastMove = now;
      p.crouch = d.c === 1;
      if (loadout(p.cls).includes(d.w)) p.weapon = d.w;
      p.history.push({ t: now, pos: [...np], crouch: p.crouch });
      while (p.history.length > 2 && p.history[0].t < now - HISTORY_MS) p.history.shift();
      return;
    }

    if (d.a === 'shot') {
      if (!p.alive || this.phase !== 'play') return;
      if (!loadout(p.cls).includes(d.w)) return;
      const w = WEAPONS[d.w];
      if (now - (p.lastShotBy[d.w] ?? 0) < w.fireDelay * 0.8 || now - p.lastShot < 50) return;
      if (!Array.isArray(d.o) || !Array.isArray(d.d) || !d.o.every(finite) || !d.d.every(finite)) return;
      const dl = len(d.d);
      if (dl < 0.5) return;
      const dir = d.d.map((v) => v / dl);
      const eye = [p.pos[0], p.pos[1] + (p.crouch ? PLAYER.crouchEye : PLAYER.eye), p.pos[2]];
      if (len(sub(d.o, eye)) > 2.5) return; // le tir doit partir des yeux du joueur
      p.lastShot = now;
      p.lastShotBy[d.w] = now;
      p.weapon = d.w;
      this.shoot(p, d.o, dir, now, d.w);
    }
  }

  // Position (et posture) d'un joueur à un instant passé (compensation de latence).
  posAt(p, t) {
    const h = p.history;
    if (!h.length) return { pos: p.pos, crouch: p.crouch };
    if (t <= h[0].t) return h[0];
    for (let i = h.length - 1; i >= 0; i--) {
      if (h[i].t <= t) {
        const a = h[i], b = h[i + 1];
        if (!b) return a;
        const k = (t - a.t) / Math.max(1, b.t - a.t);
        return { pos: [0, 1, 2].map((j) => a.pos[j] + (b.pos[j] - a.pos[j]) * k), crouch: k < 0.5 ? a.crouch : b.crouch };
      }
    }
    return { pos: p.pos, crouch: p.crouch };
  }

  shoot(shooter, o, d, now, wi) {
    const W = WEAPONS[wi];
    const wall = rayMap(this.map, o, d, W.range);
    let hit = null, target = null;
    const rewind = Math.min(MAX_REWIND_MS, shooter.rtt / 2 + INTERP_MS);
    for (const t of this.players.values()) {
      if (t === shooter || !t.alive || !this.room.players.has(t.id)) continue;
      const past = this.posAt(t, now - rewind);
      const r = rayPlayer(o, d, past.pos, past.crouch);
      if (r && r.t < wall.t && r.t < W.range && (!hit || r.t < hit.t)) { hit = r; target = t; }
    }
    const endT = hit ? hit.t : Math.min(wall.t, W.range);
    const end = [o[0] + d[0] * endT, o[1] + d[1] * endT, o[2] + d[2] * endT];
    // Les autres voient la traînée de la balle (ou le coup de couteau).
    for (const id of this.playerIds) {
      if (id !== shooter.id) this.room.gsend(id, { type: 'shot', id: shooter.id, o, e: end, n: hit || W.melee || wall.t > W.range ? null : wall.n, flesh: !!hit, w: wi });
    }
    if (!target || now < target.protectUntil) return;

    const dmg = hit.head ? W.headDamage : W.damage;
    target.hp = Math.max(0, target.hp - dmg);
    const kill = target.hp <= 0;
    this.room.gsend(shooter.id, { type: 'hit', head: hit.head, kill, dmg });
    this.room.gsend(target.id, { type: 'hurt', hp: target.hp, from: [shooter.pos[0], shooter.pos[2]] });
    if (kill) this.kill(target, shooter, hit.head, wi);
  }

  kill(victim, killer, head, weapon = 0) {
    victim.alive = false;
    victim.deaths += 1;
    if (killer) killer.kills += 1;
    this.room.gbroadcast({
      type: 'kill', killer: killer?.id ?? null, victim: victim.id, head: !!head, w: weapon,
      scores: this.scores(), respawn: this.solo ? RULES.respawnMs : 0,
    });
    if (this.solo) {
      this.timers.push(setTimeout(() => {
        if (this.phase !== 'over' && this.players.has(victim.id)) this.spawn(victim);
      }, RULES.respawnMs));
      return;
    }
    // En duel, une élimination termine la manche.
    this.endRound(killer && killer !== victim ? killer : this.timeoutWinner());
  }

  finish() {
    if (this.phase === 'over') return;
    this.phase = 'over';
    clearTimeout(this.roundTimer);
    const ranking = [...this.players.values()]
      .filter((p) => this.room.players.has(p.id))
      .sort((a, b) => b.rounds - a.rounds || b.kills - a.kills || a.deaths - b.deaths);
    const tie = ranking.length > 1 && ranking[0].rounds === ranking[1].rounds;
    this.room.gbroadcast({ type: 'over', winner: tie ? null : ranking[0]?.id ?? null, scores: this.scores() });
    const results = ranking.map((p, i) => ({
      name: this.room.nameOf(p.id),
      info: `${i === 0 && !tie && ranking.length > 1 ? 'a gagné ! ' : ''}${p.rounds} manche${p.rounds > 1 ? 's' : ''} · ${p.kills} élim.`,
    }));
    clearInterval(this.snapTimer);
    clearInterval(this.pingTimer);
    this.timers.push(setTimeout(() => this.room.endGame(results), 6000));
  }

  onRejoin(id) { this.sendInit(id); }

  onLeave(id) {
    this.players.delete(id);
    if (this.phase === 'over') return;
    const left = [...this.players.values()].filter((p) => this.room.players.has(p.id));
    if (left.length === 0) return this.room.endGame(null);
    // En duel, si l'adversaire part, l'autre gagne.
    if (this.playerIds.length > 1 && left.length === 1) {
      left[0].rounds = Math.max(left[0].rounds, RULES.roundsToWin);
      this.finish();
    }
  }

  destroy() {
    this.phase = 'over';
    clearInterval(this.snapTimer);
    clearInterval(this.pingTimer);
    clearTimeout(this.roundTimer);
    this.timers.forEach(clearTimeout);
  }
}

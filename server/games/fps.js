// Arène : FPS jusqu'à 8 joueurs. Trois modes (voir MODES dans shared.js) :
//  - Duel et Équipes : en manches, une équipe gagne la manche quand l'autre est éliminée (pas de réapparition).
//  - Chacun pour soi : on réapparaît, le premier à 25 éliminations gagne (ou le meilleur à la fin du temps).
// Seul dans la partie : entraînement (on réapparaît, pas de chrono).
// Chaque navigateur envoie ses commandes de déplacement (une par pas de 1/60 s) ; le serveur les rejoue avec le
// même code (fps/move.js) et fait foi sur les positions. Il fait aussi foi pour les combats : il vérifie chaque tir (avec compensation de latence),
// gère la vie, les classes, les manches et le score.
import { MAPS, MODES, assignTeams, PLAYER, WEAPONS, CLASSES, RULES, loadout, rayMap, rayPlayer } from '../../public/js/games/fps/shared.js';
import { damageAt, bloomAfter, pelletOffsets, offsetDir, netCone } from '../../public/js/games/fps/weapons.js';
import { sanitizeLook, JACKET_COLORS } from '../../public/js/games/fps/skins.js';
import { createMover } from '../../public/js/games/fps/move.js';
import { createServerPlayer, coneFor, TICK_MS, REMOTE_DELAY_MS } from '../../public/js/games/fps/netcode.js';
import { BOT_LEVELS, botProfile, thinkBot } from './fps-bots.js';

const SNAP_MS = 50; // 20 envois par seconde
const HISTORY_MS = 1000;
const SHOT_SLACK_MS = 100; // avance tolérée sur la cadence (gigue réseau, images lentes)
const RELOAD_SLACK_MS = 250; // avance tolérée sur le rechargement (gigue réseau)
const CROUCH_MS = 80; // durée du passage accroupi / debout de la caméra (comme le navigateur)
const MAX_REWIND_MS = 400;
// Le tireur voit les autres REMOTE_DELAY_MS derrière le dernier instantané reçu, lui-même âgé de ~SNAP_MS/2 en moyenne.
const INTERP_MS = REMOTE_DELAY_MS + 35;
const REGEN_DELAY = 3500; // la vie remonte après 3,5 s sans dégâts
const REGEN_RATE = 15; // PV par seconde
// Points : élimination, tête, en glissade, en l'air.
const POINTS = { kill: 100, head: 50, drift: 25, air: 25 };
// Bonus à ramasser (cartes qui en ont) : soin +50 PV, armure 50 (absorbe 60 % des dégâts), puissance x1,35 pendant 15 s.
const PICK = { soin: 50, armure: 50, armorShare: 0.6, power: 1.35, powerMs: 15000 };

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

const END_MS = 14000; // durée de l'écran de fin de partie

export class FpsGame {
  constructor(room, ids, opts = {}) {
    this.room = room;
    this.playerIds = [...ids];
    this.mode = MODES[opts.mode] ? opts.mode : 'duel';
    this.M = MODES[this.mode];
    this.mapIndex = MAPS[Number(opts.map)] ? Number(opts.map) : 0;
    this.map = MAPS[this.mapIndex];
    this.mover = createMover(this.map);
    this.phase = 'countdown'; // (warmup ->) countdown -> play -> roundEnd -> countdown ... -> over
    this.round = 0;
    this.phaseEnd = 0; // fin de la phase en cours (ms)
    this.teamRounds = [0, 0];
    this.players = new Map();
    // Joueurs de l'ordinateur (salon privé) : ils prennent les places restantes du mode.
    this.botLevel = BOT_LEVELS[opts.niveau] ? Number(opts.niveau) : 1;
    const nBots = Math.max(0, Math.min(this.M.max - ids.length, Number(opts.bots) || 0));
    const bots = Array.from({ length: nBots }, (_, i) => ({ id: `ordi${i + 1}`, ...botProfile(i) }));
    const botOf = new Map(bots.map((b) => [b.id, b]));
    ids = [...ids, ...bots.map((b) => b.id)];
    this.isSolo = ids.length < 2;
    // Équipes : celle choisie au salon s'il y a de la place, sinon équilibrées (assignTeams) ; en chacun pour soi, chacun sa couleur :
    // celle choisie dans l'écran Personnage si personne ne l'a déjà prise, sinon la première libre.
    const teams = assignTeams(ids, (id) => room.teamOf?.(id) ?? -1);
    const taken = new Set();
    ids.forEach((id, i) => {
      const bot = botOf.get(id);
      const look = sanitizeLook(bot ? bot.look : room.lookOf?.(id));
      let color = look.couleur;
      if (taken.has(color)) color = [...JACKET_COLORS.keys()].find((c) => !taken.has(c)) ?? i;
      taken.add(color);
      const cls = bot ? Math.floor(Math.random() * CLASSES.length) : 0;
      this.players.set(id, {
        id,
        bot: !!bot,
        name: bot?.name,
        team: this.M.teams ? teams.get(id) : -1,
        color,
        look,
        pos: [0, 0, 0],
        sim: null,
        yaw: 0,
        pitch: 0,
        hp: PLAYER.maxHp,
        alive: true,
        kills: 0,
        deaths: 0,
        score: 0,
        lastHurt: 0,
        seq: 0, // numéro de vie (ignore les positions d'une vie précédente)
        history: [],
        lastShotBy: {},
        freeAt: {}, // heure à partir de laquelle chaque arme peut retirer
        mag: {}, // cartouches restantes par arme (absent : chargeur plein)
        bloom: 0, // dispersion de rafale juste après le dernier tir
        crouchK: 0, // hauteur des yeux : 0 debout, 1 accroupi
        protectUntil: 0,
        rtt: bot ? 0 : 100,
        lastMove: 0,
        crouch: false,
        cls,
        nextCls: cls,
        weapon: loadout(cls)[0],
        armor: 0,
        powerUntil: 0,
      });
    });
    const [x0, z0, x1, z1] = this.map.bounds;
    this.limits = [x0 - 2, z0 - 2, x1 + 2, z1 + 2];
    this.timers = [];
    this.roundTimer = null;
    this.pk = (this.map.pickups || []).map(() => true); // bonus présents
    this.train = null; // train en cours de passage
    this.darkUntil = 0;
  }

  get solo() { return this.isSolo; } // seul dans la partie (sans ordinateurs) : entraînement
  get rounds() { return this.M.rounds && !this.solo; } // en manches (sinon on réapparaît)
  connected(p) { return p.bot || this.room.players.has(p.id); }
  nameOf(p) { return p.name ?? this.room.nameOf(p.id); }
  enemies(a, b) { return a !== b && (a.team < 0 || a.team !== b.team); }
  lo(p) { return loadout(p.cls); }

  start() {
    this.snapTimer = setInterval(() => this.snapshot(), SNAP_MS);
    // Ping : le serveur renvoie à chacun sa latence mesurée au tour précédent.
    this.pingTimer = setInterval(() => {
      // all : le ping de chacun, pour le tableau des scores (Tab)
      const all = [...this.players.values()].map((p) => [p.id, Math.round(p.rtt) || 0]);
      for (const p of this.players.values()) if (this.connected(p)) this.room.gsend(p.id, { type: 'ping', t: Date.now(), rtt: Math.round(p.rtt), all });
    }, 2000);
    if (this.solo) this.nextRound(true);
    else this.startWarmup();
    this.startHazards();
  }

  // ---------- échauffement (30 s) : on se met en jambes, rien ne compte ----------
  startWarmup() {
    this.phase = 'warmup';
    this.phaseEnd = Date.now() + RULES.warmupMs;
    for (const p of this.players.values()) this.spawn(p);
    for (const id of this.playerIds) this.sendInit(id);
    this.later(RULES.warmupMs, () => this.endWarmup());
  }

  endWarmup() {
    if (this.phase !== 'warmup') return;
    for (const p of this.players.values()) { p.kills = 0; p.deaths = 0; p.score = 0; }
    this.pk = this.pk.map(() => true);
    this.room.gbroadcast({ type: 'warm', end: true, scores: this.scores(), pk: this.pk });
    this.nextRound(false, true); // on enchaîne direct, sans compte à rebours
  }

  // ---------- dangers de la carte (horloge du serveur, la même pour tous) ----------
  startHazards() {
    for (const h of this.map.hazards || []) {
      const loop = (delay) => this.timers.push(setTimeout(() => {
        if (this.phase === 'over') return;
        if (h.type === 'train') this.runTrain(h);
        if (h.type === 'blackout') {
          this.darkUntil = Date.now() + h.dur;
          this.room.gbroadcast({ type: 'env', ev: 'dark', dur: h.dur });
        }
        loop(h.every);
      }, delay));
      // Le train est annoncé h.warn ms avant son passage.
      loop(h.type === 'train' ? h.first - h.warn : h.first);
    }
  }

  runTrain(h) {
    const dir = this.trainDir = -(this.trainDir || -1); // un coup vers l'est, un coup vers l'ouest
    this.room.gbroadcast({ type: 'env', ev: 'warn', dir, in: h.warn });
    this.timers.push(setTimeout(() => {
      if (this.phase === 'over') return;
      const x0 = Math.max(Math.abs(h.box[0]), Math.abs(h.box[3])) + 6; // la tête part 6 m dans le tunnel
      this.train = { h, dir, t0: Date.now(), x0, dur: ((2 * x0 + h.length) / h.speed) * 1000 };
      this.room.gbroadcast({ type: 'env', ev: 'train', dir, speed: h.speed, length: h.length, x0 });
    }, h.warn));
  }

  // Les joueurs sur la voie, là où passe le train, sont éliminés.
  trainHits(now) {
    const tr = this.train;
    if (!tr) return;
    const t = (now - tr.t0) / 1000;
    if (now - tr.t0 > tr.dur) { this.train = null; return; }
    const head = tr.dir * (-tr.x0 + tr.h.speed * t), tail = head - tr.dir * tr.h.length;
    const [bx0, by0, bz0, bx1, by1, bz1] = tr.h.box;
    const xa = Math.max(bx0, Math.min(head, tail)), xb = Math.min(bx1, Math.max(head, tail));
    if (xa >= xb || (this.phase !== 'play' && this.phase !== 'warmup')) return;
    for (const p of this.players.values()) {
      if (!p.alive || !this.connected(p)) continue;
      const [x, y, z] = p.pos, hgt = p.crouch ? PLAYER.crouchHeight : PLAYER.height;
      if (x + PLAYER.half > xa && x - PLAYER.half < xb && z + PLAYER.half > bz0 && z - PLAYER.half < bz1 && y < by1 && y + hgt > by0) {
        p.hp = 0;
        this.room.gsend(p.id, { type: 'hurt', hp: 0, ar: 0, from: [head, (bz0 + bz1) / 2] });
        this.kill(p, null, false, 0, {}, 'train');
      }
    }
  }

  // Ramassage des bonus (le serveur vérifie la position envoyée par le joueur).
  touchPickups(p, now) {
    const list = this.map.pickups;
    if (!list || !p.alive || (this.phase !== 'play' && this.phase !== 'warmup' && !this.solo)) return;
    list.forEach((pk, i) => {
      if (!this.pk[i]) return;
      const [x, y, z] = pk.pos;
      if (Math.abs(p.pos[0] - x) > 1.1 || Math.abs(p.pos[2] - z) > 1.1 || p.pos[1] < y - 0.6 || p.pos[1] > y + 1.2) return;
      if (pk.kind === 'soin') { if (p.hp >= PLAYER.maxHp) return; p.hp = Math.min(PLAYER.maxHp, p.hp + PICK.soin); }
      else if (pk.kind === 'armure') { if (p.armor >= PICK.armure) return; p.armor = PICK.armure; }
      else if (pk.kind === 'puissance') p.powerUntil = now + PICK.powerMs;
      else return;
      this.pk[i] = false;
      this.room.gbroadcast({ type: 'pk', i, on: false, id: p.id, kind: pk.kind, hp: Math.ceil(p.hp), ar: p.armor, pw: pk.kind === 'puissance' ? PICK.powerMs : 0 });
      this.timers.push(setTimeout(() => {
        if (this.phase === 'over') return;
        this.pk[i] = true;
        this.room.gbroadcast({ type: 'pk', i, on: true });
      }, pk.respawn));
    });
  }

  later(ms, fn) {
    clearTimeout(this.roundTimer);
    this.roundTimer = setTimeout(fn, ms);
  }

  // ---------- manches ----------
  nextRound(first = false, direct = false) {
    if (this.phase === 'over') return;
    this.round += 1;
    this.phase = 'countdown';
    this.phaseEnd = Date.now() + RULES.countdownMs;
    this.usedSpawns = new Set();
    for (const p of this.players.values()) {
      p.cls = p.nextCls;
      p.weapon = this.lo(p)[0];
      this.spawn(p, true);
    }
    this.usedSpawns = null;
    if (first) for (const id of this.playerIds) this.sendInit(id);
    this.broadcastPhase();
    this.later(direct ? 0 : RULES.countdownMs, () => {
      this.phase = 'play';
      const ms = this.solo ? 0 : this.rounds ? this.M.roundMs : this.M.timeMs;
      this.phaseEnd = ms ? Date.now() + ms : 0;
      this.broadcastPhase();
      if (!ms) return;
      if (this.rounds) this.later(ms, () => this.endRound(this.timeoutWinner()));
      else this.later(ms, () => this.finish());
    });
  }

  alive(team) {
    return [...this.players.values()].filter((p) => p.team === team && p.alive && this.connected(p));
  }

  // Temps écoulé : l'équipe qui a le plus de joueurs en vie (puis le plus de vie) gagne la manche.
  timeoutWinner() {
    const a = this.alive(0), b = this.alive(1);
    if (a.length !== b.length) return a.length > b.length ? 0 : 1;
    const ha = a.reduce((s, p) => s + p.hp, 0), hb = b.reduce((s, p) => s + p.hp, 0);
    return ha === hb ? null : ha > hb ? 0 : 1;
  }

  endRound(team) {
    if (this.phase !== 'play') return;
    this.phase = 'roundEnd';
    this.phaseEnd = Date.now() + RULES.roundEndMs;
    if (team != null) this.teamRounds[team] += 1;
    const done = team != null && this.teamRounds[team] >= this.M.roundsToWin;
    this.room.gbroadcast({ type: 'roundEnd', round: this.round, team: team ?? null, teamRounds: this.teamRounds, scores: this.scores(), last: !!done });
    this.broadcastPhase();
    this.later(RULES.roundEndMs, () => (done ? this.finish() : this.nextRound()));
  }

  // Après une élimination ou un départ : une équipe entièrement éliminée perd la manche.
  checkRound() {
    if (!this.rounds || this.phase !== 'play') return;
    const a = this.alive(0).length, b = this.alive(1).length;
    if (a && b) return;
    this.endRound(a ? 0 : b ? 1 : null);
  }

  // ---------- apparition ----------
  pickSpawn(p, first) {
    const S = this.map.spawns;
    if (first && p.team >= 0 && !this.solo) {
      // Début de manche : chaque joueur d'une équipe à son point (côté A ou B).
      const list = p.team === 0 ? S.a : S.b;
      const mates = [...this.players.values()].filter((o) => o.team === p.team);
      return list[mates.indexOf(p) % list.length];
    }
    // Sinon : un des points les plus éloignés des adversaires vivants (un peu au hasard).
    const foes = [...this.players.values()].filter((o) => this.enemies(o, p) && o.alive && this.connected(o));
    const list = p.team >= 0 && this.solo ? S.a : S.ffa;
    const scored = list.map((s) => {
      let d = foes.length ? Math.min(...foes.map((e) => len(sub(e.pos, s)))) : 50 * Math.random();
      if (this.usedSpawns?.has(s)) d -= 100;
      return { s, d: d + Math.random() * 6 };
    }).sort((x, y) => y.d - x.d);
    const s = scored[0].s;
    this.usedSpawns?.add(s);
    return s;
  }

  spawn(p, first = false) {
    if (!first) { p.cls = p.nextCls; p.weapon = this.lo(p)[0]; } // nouvelle classe à la réapparition
    const s = this.pickSpawn(p, first);
    p.sim ||= createServerPlayer(this.mover);
    p.sim.spawn([s[0], s[1], s[2]]);
    p.pos = p.sim.st.pos; // la simulation fait foi
    p.yaw = s[3];
    p.pitch = 0;
    p.hp = PLAYER.maxHp;
    p.armor = 0;
    p.powerUntil = 0;
    p.alive = true;
    p.seq += 1;
    p.crouch = false;
    p.lastShotBy = {};
    p.freeAt = {};
    p.mag = {};
    p.bloom = 0;
    p.crouchK = 0;
    p.history = [{ t: Date.now(), pos: [...p.pos], crouch: false, yaw: p.yaw }];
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
      mode: this.mode,
      map: this.mapIndex,
      phase: this.phase,
      round: this.round,
      teamRounds: this.teamRounds,
      solo: this.solo,
      phaseIn: this.phaseEnd ? this.phaseEnd - now : 0,
      pk: this.pk,
      dark: Math.max(0, this.darkUntil - now),
      players: [...this.players.values()].map((p) => ({
        id: p.id, name: this.nameOf(p), team: p.team, color: p.color, kills: p.kills, deaths: p.deaths,
        alive: p.alive, hp: p.hp, pos: p.pos, yaw: p.yaw, seq: p.seq, cls: p.cls, nextCls: p.nextCls,
        ar: p.armor, pw: Math.max(0, p.powerUntil - now), look: p.look,
      })),
    });
  }

  broadcastPhase() {
    this.room.gbroadcast({ type: 'phase', phase: this.phase, round: this.round, phaseIn: this.phaseEnd ? this.phaseEnd - Date.now() : 0 });
  }

  scores() {
    return [...this.players.values()].map((p) => [p.id, p.kills, p.deaths, p.score]);
  }

  snapshot() {
    const now = Date.now();
    for (const b of this.players.values()) if (b.bot) thinkBot(this, b, now);
    this.trainHits(now);
    // Régénération : +15 PV/s après 3,5 s sans dégâts.
    if (this.phase === 'play' || this.phase === 'roundEnd' || this.phase === 'warmup') {
      for (const pl of this.players.values()) {
        if (pl.alive && pl.hp < PLAYER.maxHp && now - pl.lastHurt > REGEN_DELAY) pl.hp = Math.min(PLAYER.maxHp, pl.hp + (REGEN_RATE * SNAP_MS) / 1000);
      }
    }
    const p = [];
    for (const pl of this.players.values()) {
      if (!this.connected(pl)) continue;
      p.push([pl.id, +pl.pos[0].toFixed(3), +pl.pos[1].toFixed(3), +pl.pos[2].toFixed(3), +pl.yaw.toFixed(3), +pl.pitch.toFixed(3), pl.alive ? 1 : 0, Math.ceil(pl.hp), pl.crouch ? 1 : 0, pl.weapon, pl.sim?.last ?? 0]);
      // accusé de réception : état exact après la dernière commande jouée (le navigateur se réconcilie dessus)
      if (pl.alive && pl.sim) this.room.gsend(pl.id, { type: 'ack', s: pl.seq, n: pl.sim.last, st: pl.sim.ackState() });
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
      if (this.phase === 'countdown' || this.phase === 'warmup' || this.solo) { p.cls = d.c; p.weapon = this.lo(p)[0]; p.mag = {}; p.bloom = 0; }
      this.room.gsend(id, { type: 'cls', cls: p.cls, next: p.nextCls });
      return;
    }

    if (d.a === 'in') {
      if (!p.alive || d.s !== p.seq || !p.sim || !Array.isArray(d.c) || d.c.length > 120) return;
      const canMove = this.phase === 'play' || this.phase === 'roundEnd' || this.phase === 'warmup';
      const gate = () => ({ canMove, alive: p.alive, over: false });
      const lo = this.lo(p);
      // arme hors de l'équipement (triche ou changement de classe) : on joue avec l'arme tenue
      const list = d.c.map((c) => (Array.isArray(c) && !lo.includes(c[5]) ? [...c.slice(0, 5), p.weapon] : c));
      p.sim.run(list, now, gate, () => { p.crouchK = Math.max(0, Math.min(1, p.crouchK + (p.sim.st.crouch ? TICK_MS : -TICK_MS) / CROUCH_MS)); });
      p.pos = p.sim.st.pos;
      const c = p.sim.lastCmd;
      if (!c) return;
      p.yaw = c[2];
      p.pitch = Math.max(-1.6, Math.min(1.6, c[3]));
      p.crouch = p.sim.st.crouch;
      if (c[5] !== p.weapon && lo.includes(c[5])) {
        p.mag[p.weapon] = this.ammoLeft(p, p.weapon, now); // rechargée avant d'être rangée
        p.weapon = c[5];
        p.weaponAt = now;
        p.bloom = 0;
      }
      p.lastMove = now;
      p.history.push({ t: now, pos: [...p.pos], crouch: p.crouch, yaw: p.yaw });
      while (p.history.length > 2 && p.history[0].t < now - HISTORY_MS) p.history.shift();
      if (this.pk.length) this.touchPickups(p, now);
      return;
    }

    // Téléportation : seulement pour les tests automatiques (serveur lancé avec FPS_TEST=1), jamais en jeu.
    if (d.a === 'tp' && process.env.FPS_TEST === '1') {
      if (!p.alive || !p.sim || !Array.isArray(d.p) || d.p.length !== 3 || !d.p.every(finite)) return;
      p.sim.spawn(d.p);
      p.pos = p.sim.st.pos;
      return;
    }

    if (d.a === 'shot') {
      if (!p.alive || (this.phase !== 'play' && this.phase !== 'warmup')) return;
      if (d.w !== p.weapon) return; // seule l'arme en main tire (le changement arrive par les commandes, avant le tir)
      const w = WEAPONS[d.w];
      // L'arme doit être sortie (marge de moitié pour le réseau).
      if (now - (p.weaponAt ?? 0) < w.drawMs * 0.5) return;
      const heavy = !!(d.h && w.melee); // couteau : estoc (clic droit), sinon taille
      // Cadence : chaque tir réserve son délai, si bien que la moyenne ne dépasse jamais celle de l'arme.
      const start = now - (w.melee ? (heavy ? w.attacks.stab : w.attacks.slash).hitAt * 1000 : 0); // couteau : début du geste
      const free = p.freeAt[d.w] ?? 0;
      if (start < free - SHOT_SLACK_MS) return;
      if (!finite(d.o?.[1]) || !Array.isArray(d.d) || d.d.length !== 3 || !d.d.every(finite)) return;
      const dl = len(d.d);
      if (dl < 0.5) return;
      const dir = d.d.map((v) => v / dl);
      const left = w.mag ? this.ammoLeft(p, d.w, now) : Infinity;
      if (left < 1) return;
      // Le tir part des yeux du joueur selon le serveur ; du navigateur on ne garde que la hauteur, à 15 cm près (il s'accroupit).
      const eyeY = p.pos[1] + PLAYER.eye + (PLAYER.crouchEye - PLAYER.eye) * p.crouchK;
      const o = [p.pos[0], Math.max(eyeY - 0.15, Math.min(eyeY + 0.15, d.o[1])), p.pos[2]];
      p.freeAt[d.w] = Math.max(start, free) + (heavy ? w.heavyDelay : w.fireDelay);
      p.lastShotBy[d.w] = now;
      if (w.mag) p.mag[d.w] = left - 1;
      p.protectUntil = 0; // tirer met fin à la protection d'apparition
      // Dispersion : le client envoie la graine et le rayon du cône ; le serveur retrouve les mêmes balles / plombs.
      // Le cône ne peut pas être plus serré que ce que permet l'état du joueur : course, saut, glissade, visée, rafale.
      let dirs = [dir];
      if (!w.melee) {
        const sp = w.spreadRad;
        const maxCone = sp.hip + sp.move + sp.air + sp.slide + sp.bloomMax;
        const bloom = bloomAfter(w, p.bloom, w.fireDelay + Math.max(0, start - free)); // temps depuis le tir précédent, sans la gigue
        p.bloom = Math.min(sp.bloomMax, bloom + sp.bloom);
        const min = p.bot ? sp.ads : coneFor(w, p.sim.st, (p.sim.lastCmd?.[4] ?? 0) / 255, bloom);
        const cone = netCone(Math.min(maxCone, Math.max(min, finite(d.c) ? d.c : sp.hip)));
        const seed = Number.isInteger(d.s) ? d.s >>> 0 : 0;
        dirs = pelletOffsets(w, cone, seed).map((off) => offsetDir(dir, off));
      }
      // Bonus déclarés par le tireur (glissade, en l'air) : purement cosmétiques, ils ne changent que le score.
      this.shoot(p, o, dirs, now, d.w, heavy, { drift: d.sl === 1, air: d.air === 1 });
    }
  }

  // Cartouches dans le chargeur. Le navigateur n'annonce pas ses rechargements : on les déduit du temps passé
  // arme en main sans tirer (assez long : elle a pu être rechargée).
  ammoLeft(p, wi, now) {
    const { mag, reload: r, reloadMs } = WEAPONS[wi], left = p.mag[wi] ?? mag;
    if (!r) return left;
    const idle = now - Math.max(p.lastShotBy[wi] ?? 0, p.weaponAt ?? 0) + RELOAD_SLACK_MS;
    if (r.mode === 'shell') return Math.min(mag, left + Math.max(0, Math.floor((idle / 1000 - r.start) / r.time)));
    return idle >= reloadMs ? mag : left;
  }

  // Position (et posture) d'un joueur à un instant passé (compensation de latence).
  posAt(p, t) {
    const h = p.history;
    if (!h.length) return { pos: p.pos, crouch: p.crouch, yaw: p.yaw };
    if (t <= h[0].t) return h[0];
    for (let i = h.length - 1; i >= 0; i--) {
      if (h[i].t <= t) {
        const a = h[i], b = h[i + 1];
        if (!b) return a;
        const k = (t - a.t) / Math.max(1, b.t - a.t);
        const dy = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
        return { pos: [0, 1, 2].map((j) => a.pos[j] + (b.pos[j] - a.pos[j]) * k), crouch: k < 0.5 ? a.crouch : b.crouch, yaw: a.yaw + dy * k };
      }
    }
    return { pos: p.pos, crouch: p.crouch, yaw: p.yaw };
  }

  // Un tir : une ou plusieurs balles (plombs du pompe). Les dégâts sont additionnés par cible.
  shoot(shooter, o, dirs, now, wi, heavy = false, style = {}) {
    const W = WEAPONS[wi];
    const range = W.melee ? (heavy ? W.attacks.stab.range : W.attacks.slash.range) : W.range;
    // Un bot vise les positions actuelles du serveur : rien à remonter dans le temps.
    // Ping entier : l'instantané a mis ping/2 pour arriver chez le tireur, et le tir ping/2 pour revenir.
    const rewind = shooter.bot ? 0 : Math.min(MAX_REWIND_MS, shooter.rtt + INTERP_MS);
    const pastOf = new Map(); // position passée de chaque adversaire (calculée une fois par tir)
    const targets = new Map(); // cible -> { dmg, head, zone, back }
    const ends = [];
    let flesh = false, normal = null;
    for (const d of dirs) {
      const wall = rayMap(this.map, o, d, range);
      let hit = null, target = null;
      for (const t of this.players.values()) {
        // Pas de tir ami : les balles traversent les coéquipiers.
        if (!this.enemies(shooter, t) || !t.alive || !this.connected(t)) continue;
        if (!pastOf.has(t)) pastOf.set(t, this.posAt(t, now - rewind));
        const at = pastOf.get(t);
        const r = rayPlayer(o, d, at.pos, at.crouch, at.yaw ?? t.yaw, Math.min(wall.t, range));
        if (r && (!hit || r.t < hit.t)) { hit = r; target = t; }
      }
      const endT = hit ? hit.t : Math.min(wall.t, range);
      ends.push([o[0] + d[0] * endT, o[1] + d[1] * endT, o[2] + d[2] * endT].map((v) => +v.toFixed(3)));
      if (hit) flesh = true;
      else if (!W.melee && wall.t <= range && !normal) normal = wall.n;
      if (!target || now < target.protectUntil) continue;
      const acc = targets.get(target) ?? { dmg: 0, head: false, zone: hit.zone, back: false };
      if (W.melee) {
        // Couteau : dans le dos (la victime regarde dans le sens du coup), un coup élimine.
        const past = pastOf.get(target);
        const fx = -Math.sin(past.yaw ?? target.yaw), fz = -Math.cos(past.yaw ?? target.yaw);
        const hx = past.pos[0] - shooter.pos[0], hz = past.pos[2] - shooter.pos[2];
        const hl = Math.hypot(hx, hz) || 1;
        acc.back = (fx * hx + fz * hz) / hl > W.backAngle;
        acc.dmg = acc.back && W.backstab === 'kill' ? 999 : (heavy ? W.attacks.stab : W.attacks.slash).damage;
      } else {
        acc.dmg += damageAt(W, hit.zone, hit.t);
      }
      if (hit.head) { acc.head = true; acc.zone = 'head'; }
      targets.set(target, acc);
    }
    // Les autres voient les traînées des balles (ou le coup de couteau).
    const msg = { type: 'shot', id: shooter.id, o, w: wi, h: heavy ? 1 : 0, flesh, n: normal };
    if (ends.length > 1) msg.es = ends; else msg.e = ends[0];
    for (const id of this.playerIds) if (id !== shooter.id) this.room.gsend(id, msg);

    for (const [target, acc] of targets) {
      if (!target.alive) continue;
      let dmg = Math.round(acc.dmg);
      if (now < shooter.powerUntil && dmg < 999) dmg = Math.round(dmg * PICK.power);
      // L'armure encaisse 60 % des dégâts tant qu'il en reste (sauf le coup de couteau dans le dos).
      if (target.armor > 0 && !acc.back) {
        const a = Math.min(target.armor, Math.round(dmg * PICK.armorShare));
        target.armor -= a;
        dmg -= a;
      }
      target.hp = Math.max(0, target.hp - dmg);
      target.lastHurt = now;
      const kill = target.hp <= 0;
      this.room.gsend(shooter.id, { type: 'hit', head: acc.head, zone: acc.zone, kill, dmg: Math.min(dmg, 100), back: acc.back });
      this.room.gsend(target.id, { type: 'hurt', hp: Math.ceil(target.hp), ar: target.armor, from: [shooter.pos[0], shooter.pos[2]] });
      if (kill) this.kill(target, shooter, acc.head, wi, style);
    }
  }

  kill(victim, killer, head, weapon = 0, style = {}, cause = null) {
    victim.alive = false;
    victim.armor = 0;
    victim.powerUntil = 0;
    if (this.phase === 'warmup') {
      // Échauffement : rien ne compte, on revient vite.
      this.room.gbroadcast({ type: 'kill', killer: killer?.id ?? null, victim: victim.id, head: !!head, w: weapon, scores: this.scores(), respawn: RULES.warmRespawnMs, bonus: [], cause, khp: killer ? Math.max(0, Math.round(killer.hp)) : null });
      this.timers.push(setTimeout(() => {
        if (this.phase === 'warmup' && this.players.has(victim.id)) this.spawn(victim);
      }, RULES.warmRespawnMs));
      return;
    }
    victim.deaths += 1;
    // Points : +100 l'élimination, +50 à la tête, +25 en glissade, +25 en l'air.
    const bonus = [];
    if (killer) {
      killer.kills += 1;
      bonus.push(['kill', POINTS.kill]);
      if (head) bonus.push(['head', POINTS.head]);
      if (style.drift) bonus.push(['drift', POINTS.drift]);
      if (style.air) bonus.push(['air', POINTS.air]);
      killer.score += bonus.reduce((s, b) => s + b[1], 0);
    }
    const respawn = this.rounds ? 0 : RULES.respawnMs;
    // khp : PV restants du tueur (affichés sur l'écran de mort de la victime)
    this.room.gbroadcast({ type: 'kill', killer: killer?.id ?? null, victim: victim.id, head: !!head, w: weapon, scores: this.scores(), respawn, bonus, cause, khp: killer ? Math.max(0, Math.round(killer.hp)) : null });
    if (!this.rounds) {
      if (!this.solo && killer && killer.kills >= this.M.killsToWin) return this.finish();
      this.timers.push(setTimeout(() => {
        if (this.phase !== 'over' && this.players.has(victim.id)) this.spawn(victim);
      }, RULES.respawnMs));
      return;
    }
    this.checkRound();
  }

  finish() {
    if (this.phase === 'over') return;
    this.phase = 'over';
    clearTimeout(this.roundTimer);
    const present = [...this.players.values()].filter((p) => this.connected(p));
    const deaths = (p) => `${p.deaths} mort${p.deaths > 1 ? 's' : ''}`;
    let winner = null, team = null, results;
    if (this.M.teams) {
      const [ra, rb] = this.teamRounds;
      team = ra === rb ? null : ra > rb ? 0 : 1;
      // En duel, le gagnant est un joueur ; en équipes, une équipe.
      const ranking = present.sort((a, b) => (b.team === team) - (a.team === team) || b.kills - a.kills || a.deaths - b.deaths);
      if (this.mode === 'duel' && team != null) winner = ranking.find((p) => p.team === team)?.id ?? null;
      const teamName = (t) => (t === 0 ? 'Rouges' : 'Bleus');
      results = ranking.map((p) => ({
        name: this.nameOf(p),
        info: `${team != null && p.team === team && present.length > 1 ? 'a gagné ! ' : ''}${this.mode === 'duel' ? '' : `${teamName(p.team)} · `}${p.score} pts · ${p.kills} élim. · ${deaths(p)}`,
      }));
    } else {
      const ranking = present.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
      const tie = ranking.length > 1 && ranking[0].kills === ranking[1].kills && ranking[0].deaths === ranking[1].deaths;
      winner = tie ? null : ranking[0]?.id ?? null;
      results = ranking.map((p, i) => ({
        name: this.nameOf(p),
        info: `${i === 0 && !tie && ranking.length > 1 ? 'a gagné ! ' : ''}${p.score} pts · ${p.kills} élim. · ${deaths(p)}`,
      }));
    }
    // L'écran de fin (podium, stats, XP) reste 14 s, puis retour au salon pour tout le monde.
    this.room.gbroadcast({ type: 'over', winner, team, teamRounds: this.teamRounds, scores: this.scores(), ms: END_MS });
    clearInterval(this.snapTimer);
    clearInterval(this.pingTimer);
    this.timers.push(setTimeout(() => this.room.endGame(results), END_MS));
  }

  onRejoin(id) { this.sendInit(id); }

  onLeave(id) {
    const p = this.players.get(id);
    this.players.delete(id);
    if (this.phase === 'over') return;
    const left = [...this.players.values()].filter((x) => this.connected(x));
    if (!left.some((x) => !x.bot)) return this.room.endGame(null); // plus aucun humain
    if (this.solo) return;
    this.room.gbroadcast({ type: 'left', id });
    if (this.M.teams) {
      // Une équipe vide : l'autre gagne la partie.
      for (const t of [0, 1]) {
        if (!left.some((x) => x.team === t)) {
          this.teamRounds[1 - t] = Math.max(this.teamRounds[1 - t], this.M.roundsToWin);
          return this.finish();
        }
      }
      if (p?.alive) this.checkRound();
    } else if (left.length === 1) {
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

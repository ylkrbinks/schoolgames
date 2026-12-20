// Turbo : course de karts en 3D, vue de derrière (1 à 8 joueurs + pilotes de l'ordinateur), 3 tours.
// Déroulement : vote du circuit (15 s au plus), compte à rebours, course, arrivée.
// Chaque navigateur calcule la physique de sa propre voiture et envoie sa position (20 fois par seconde) ;
// le serveur vérifie qu'elle est possible (vitesse, retour aux points de contrôle), compte lui-même les tours
// (c'est lui qui décide de l'arrivée), fait rouler les pilotes de l'ordinateur avec la même physique
// (public/js/games/course/bot.js) et renvoie l'état de tous les karts 20 fois par seconde.
import { TRACKS, buildTrack, locate, scProgress } from '../../public/js/games/course/tracks.js';
import { placeHazards } from '../../public/js/games/course/hazards.js';
import { pickItem } from '../../public/js/games/course/items.js';
import { rubber } from '../../public/js/games/course/catchup.js';
import { ROCKET, SHELLS, homing, homeAlong, rocketAt, rocketHits } from '../../public/js/games/course/rocket.js';
const SHELL_RATE = { carapace: 1000, chercheuse: 3000, royale: 12000 }; // ms entre deux lancers (anti-triche)
export const DODGE_S = 2; // banane lancée derrière : elle arrête les carapaces qui touchent dans les 2 s
import { createBot, botStep, gridSlot, lapStep, crateLanes, BOT_NAMES, BOT_LEVELS, levelSkill } from '../../public/js/games/course/bot.js';
import { sanitizeLook, JACKET_COLORS, PARTS } from '../../public/js/games/fps/skins.js';

export const TRACK_COUNT = TRACKS.length;
export const LAPS = 3;
const TICK_MS = 50; // 20 envois par seconde
const STEP = 1 / 60; // pas de la physique des pilotes de l'ordinateur
const VOTE_MS = 15000;
const COUNTDOWN_MS = 4000;
const FINISH_WAIT_MS = 30000; // après le 1er joueur arrivé, les autres ont 30 s pour finir
const MAX_RACE_MS = 7 * 60000;
const MAX_PAUSE_MS = 10 * 60000;
const MAX_KARTS = 8;
const DEFAULT_KARTS = 6; // on complète jusqu'à 6 karts avec l'ordinateur (réglable par l'hôte au vote)
// Anti-triche (audit #2) : budget de distance sur une fenêtre glissante d'une seconde, comptée à l'heure où
// chaque position a été prise (stamp : bornée par le serveur, jamais dans le futur ni plus d'1 s en arrière).
// Budget = 1,3 × la vitesse honnête maximale (méga turbo avec le bonus de rattrapage : ≈ 650 unités/s) + une
// marge fixe. Un réseau qui gèle puis livre tout d'un coup passe (les positions gardent leur heure) ; un
// tricheur ne dépasse pas ≈ 925 unités/s, quelle que soit sa cadence d'envoi (avant : 1 000 unités/s + 60 par
// message, soit ≈ 2 200 unités/s à 20 envois/s et 4 000 à 50/s).
export const HONEST_MAX = 650;
export const MAX_UNITS_PER_S = HONEST_MAX * 1.3;
export const POS_MARGIN = 80;
export const POS_BUDGET = MAX_UNITS_PER_S + POS_MARGIN; // unités sur toute fenêtre d'une seconde
const POS_WIN_MS = 1000;
const CP_AHEAD = 25; // un retour au point de contrôle peut avancer de 25 points au plus (départ)
const CUBE_R = 30, BOMB_R = 40;
const CRATE_BACK_MS = 10000; // une caisse cassée revient au bout de 10 s
export const CUBE_BACK_MS = 3500; // un cube pris se recharge : il revient pour tout le monde au bout de 3,5 s
const CRATE_NEAR = 260; // un joueur peut annoncer une caisse cassée jusqu'à cette distance (retard réseau compris)

const num = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null);
const r1 = (v) => Math.round(v * 10) / 10;
const shuffle = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const fmt = (ms) => { const s = ms / 1000; return `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`.replace('.', ','); };

// Bits de l'état visible d'un kart (« f ») : 1 dérapage, 2-4 palier de dérapage (×2), 8 turbo, 16 bouclier,
// 32 tête-à-queue, 64 figure, 128 méga turbo, 256 aspiration.
const F_BOOST = 8, F_SHIELD = 16, F_SPIN = 32, F_MEGA = 128;

export class CourseGame {
  constructor(room, ids, options = {}) {
    this.room = room;
    this.playerIds = [...ids];
    this.phase = 'vote';
    this.t0 = Date.now();
    this.votes = {};
    // contre-la-montre (lot 3.6) : seul, sans ordinateurs ni objets ; les tours se comptent comme d'habitude
    this.chrono = options.chrono === '1' && ids.length === 1;
    this.botCount = this.chrono ? 0 : Math.max(0, Math.min(MAX_KARTS - ids.length, DEFAULT_KARTS - ids.length));
    this.botLevel = 'normal'; // niveau de l'ordinateur (BOT_LEVELS), choisi par l'hôte au vote
    this.track = null; // indice du circuit
    this.trk = null; // circuit construit (géométrie)
    this.humans = new Map(); // id -> état suivi par le serveur
    this.bots = new Map(); // id -> pilote de l'ordinateur
    this.finished = []; // { id, time, best }
    this.startAt = 0;
    this.over = false;
    this.paused = 0;
    this.oils = new Map(); // id -> { x, y, z, by, at }
    this.oilSeq = 0;
    this.rockets = new Map(); // carapaces : id -> { k, by, at, … } (course/rocket.js)
    this.rocketSeq = 0;
    this.lastAct = new Map(); // anti-spam des objets : `${id}:${objet}` -> heure
    // Même personnage que dans l'Arène : apparence de l'écran Personnage, et sa couleur (kart + veste)
    // si personne ne l'a déjà prise, sinon la première libre.
    this.looks = {};
    this.colors = {};
    this.taken = new Set();
    this.playerIds.forEach((id, i) => {
      const look = sanitizeLook(room.lookOf?.(id));
      this.looks[id] = look;
      this.colors[id] = this.freeColor(look.couleur, i);
    });
  }

  freeColor(want, i) {
    let c = want;
    if (c == null || this.taken.has(c)) c = [...JACKET_COLORS.keys()].find((k) => !this.taken.has(k)) ?? i % JACKET_COLORS.length;
    this.taken.add(c);
    return c;
  }

  srvT() { return Date.now() - this.t0; }
  raceMs() { return Date.now() - this.startAt; }
  nameOf(id) { return this.bots.get(id)?.name ?? this.room.nameOf(id); }
  isRacer(id) { return this.humans.has(id) || this.bots.has(id); }
  isFinished(id) { return this.finished.some((f) => f.id === id); }
  connectedHumans() { return this.playerIds.filter((id) => this.room.players.has(id)); }

  start() {
    this.voteEnd = Date.now() + VOTE_MS;
    this.voteTimer = setTimeout(() => this.closeVote(), VOTE_MS);
    this.sendVote();
  }

  // ---------- vote du circuit ----------
  voteState() {
    return {
      type: 'vote',
      count: TRACK_COUNT,
      endsIn: Math.max(0, this.voteEnd - Date.now()),
      votes: this.votes,
      bots: this.botCount,
      level: this.botLevel,
      maxBots: this.chrono ? 0 : MAX_KARTS - this.playerIds.length,
      chrono: this.chrono,
      host: this.room.hostId,
      names: Object.fromEntries(this.playerIds.map((p) => [p, this.room.nameOf(p)])),
    };
  }
  sendVote(id) {
    if (id) this.room.gsend(id, this.voteState());
    else this.room.gbroadcast(this.voteState());
  }
  checkVotes() {
    const missing = this.connectedHumans().filter((id) => !(id in this.votes));
    if (missing.length === 0 && !this.voteClosing) {
      this.voteClosing = true;
      clearTimeout(this.voteTimer);
      this.voteTimer = setTimeout(() => this.closeVote(), 1200); // on voit le dernier vote une seconde
    }
  }
  closeVote() {
    if (this.phase !== 'vote' || this.over) return;
    // « Au hasard » (-1) compte comme un vote pour un circuit tiré au sort ; égalité : tirage parmi les ex æquo
    const tally = new Array(TRACK_COUNT).fill(0);
    for (const k of Object.values(this.votes)) tally[k >= 0 ? k : Math.floor(Math.random() * TRACK_COUNT)]++;
    const best = Math.max(...tally);
    const top = tally.map((v, i) => [v, i]).filter(([v]) => v === best).map(([, i]) => i);
    this.startRace(best > 0 ? top[Math.floor(Math.random() * top.length)] : Math.floor(Math.random() * TRACK_COUNT));
  }

  // ---------- départ ----------
  startRace(trackIndex) {
    this.phase = 'race';
    this.track = trackIndex;
    this.trk = buildTrack(TRACKS[trackIndex]);
    this.hz = placeHazards(this.trk);
    // caisses partagées (audit #12) : heure serveur (ms) où la caisse k revient ; 0 = en place
    this.crateUntil = this.hz.crates.map(() => 0);
    this.cubeUntil = this.trk.cubes.map(() => 0);
    this.lanes = crateLanes(this.trk, this.hz);
    this.startAt = Date.now() + COUNTDOWN_MS;
    // grille : l'ordinateur devant, les joueurs derrière (dans un ordre tiré au sort)
    const names = shuffle([...BOT_NAMES]);
    const botIds = [];
    for (let k = 0; k < this.botCount; k++) {
      const id = `bot${k + 1}`;
      botIds.push(id);
      this.looks[id] = randomLook();
      this.colors[id] = this.freeColor(this.looks[id].couleur, k);
    }
    this.grid = [...botIds, ...shuffle([...this.playerIds])];
    this.grid.forEach((id, slot) => {
      if (this.bots.has(id) || botIds.includes(id)) {
        const k = botIds.indexOf(id);
        // niveaux variés dans la fourchette du niveau choisi (Normal : de 0,9 à 0,98 de la vitesse max, avant l'élastique)
        const L = BOT_LEVELS[this.botLevel];
        const b = createBot(this.trk, slot, { skill: levelSkill(this.botLevel, k, this.botCount), drift: L.drift, brakeAng: L.brakeAng });
        b.slowK = L.slowK; b.itemDelay = L.item;
        Object.assign(b, { id, name: names[k % names.length], item: null, uses: 0, itemT: 0, rollT: 0, pending: null, recent: [], bombT: 0, bombGrace: 0, lapStart: this.startAt, best: 0 });
        this.bots.set(id, b);
      } else {
        const g = gridSlot(this.trk, slot);
        const [px, py] = this.trk.pts[g.i], [tx, ty] = this.trk.tangents[g.i];
        this.humans.set(id, {
          x: px - ty * g.lat, y: py + tx * g.lat, z: this.trk.h[g.i], a: Math.atan2(ty, tx), vx: 0, vy: 0, f: 0,
          ts: this.srvT(), last: Date.now(), idx: g.i, sc: false, scIdx: 0, lap: -1, cp1: false, cp2: false,
          lapStart: this.startAt, best: 0, strikes: 0, fixAt: 0, win: [], winSum: 0,
        });
      }
    });
    for (const id of this.playerIds) this.sendInit(id);
    this.lastSim = Date.now();
    this.simAcc = 0;
    this.tick = setInterval(() => this.update(), TICK_MS);
  }

  sendInit(id) {
    const h = this.humans.get(id);
    this.room.gsend(id, {
      type: 'init',
      track: this.track,
      laps: LAPS,
      chrono: this.chrono,
      grid: this.grid,
      bots: [...this.bots.keys()],
      names: Object.fromEntries(this.grid.map((p) => [p, this.nameOf(p)])),
      looks: this.looks,
      colors: this.colors,
      startIn: this.startAt - Date.now(),
      srvT: this.srvT(),
      me: h && h.lap > -1 ? [h.x, h.y, h.a, this.progress(id), h.z] : null,
      finished: this.finished.map((f) => ({ id: f.id, time: f.time })),
      oils: [...this.oils].map(([oid, o]) => [oid, o.x, o.y, o.z, o.k]),
      rockets: [...this.rockets].map(([rid, r]) => ({ id: rid, ...r })),
      crates: this.crateUntil.map((u, k) => [k, u]).filter(([, u]) => u > this.srvT()),
      cubes: this.cubeUntil.map((u, k) => [k, u]).filter(([, u]) => u > this.srvT()),
    });
  }

  progress(id) {
    if (this.isFinished(id)) return LAPS + 0.5;
    const s = this.humans.get(id) || this.bots.get(id);
    return s ? Math.max(0, s.lap + s.idx / this.trk.N) : 0;
  }
  posOf(id) { return this.humans.get(id) || this.bots.get(id) || null; }

  // ---------- boucle : ordinateur, carapaces, envoi de l'état ----------
  update() {
    if (this.over || this.phase !== 'race') return;
    const now = Date.now();
    if (this.paused) {
      if (now - this.paused > MAX_PAUSE_MS) this.end();
      return;
    }
    if (now - this.startAt > MAX_RACE_MS) { this.end(); return; }
    const racing = now >= this.startAt;
    // pas fixes de 1/60 s (au plus 10 d'un coup si le serveur a pris du retard)
    this.simAcc = Math.min(10 * STEP, this.simAcc + (now - this.lastSim) / 1000);
    this.lastSim = now;
    if (this.bots.size) {
      this.rubberBand();
      const others = [...this.bots.values(), ...this.humans.values()];
      const env = { racing, time: Math.max(0, (now - this.startAt) / 1000), others, hz: this.hz, crateLanes: this.lanes, crateOff: (k) => this.crateUntil[k] > this.srvT() };
      while (this.simAcc >= STEP) {
        this.simAcc -= STEP;
        for (const b of this.bots.values()) {
          for (const [e, v] of botStep(b, this.trk, STEP, env)) {
            if (e === 'lap') this.onLap(b.id, b);
            else if (e === 'crate') this.breakCrate(v, b.id);
          }
        }
      }
      if (racing) for (const b of this.bots.values()) this.botItems(b, TICK_MS / 1000);
    } else this.simAcc = 0;
    if (racing) this.rocketStep();
    this.broadcastCars();
  }

  // Élastique : l'ordinateur ralentit s'il est devant le meilleur joueur, accélère s'il est derrière,
  // proportionnellement à l'écart (voir catchup.js ; avant : des marches qui donnaient des à-coups).
  rubberBand() {
    let lead = -Infinity;
    for (const id of this.humans.keys()) if (this.room.players.has(id) && !this.isFinished(id)) lead = Math.max(lead, this.progress(id));
    for (const b of this.bots.values()) {
      if (b.finished || lead === -Infinity) { b.topMul = b.skill; b.boostOK = true; continue; }
      const d = Math.max(0, b.lap + b.idx / this.trk.N) - lead;
      const r = rubber(d); // devant (r < 1) : l'élastique est plus ou moins fort selon le niveau
      b.topMul = b.skill * (r < 1 ? 1 - (1 - r) * (b.slowK ?? 1) : r);
      b.boostOK = d < 0.15;
    }
  }

  broadcastCars() {
    const c = [];
    const t = this.srvT();
    for (const [id, h] of this.humans) {
      if (!this.room.players.has(id)) continue;
      c.push([id, Math.round(h.x), Math.round(h.y), Math.round(h.a * 100) / 100, Math.round(this.progress(id) * 1000) / 1000, r1(h.z), Math.round(h.vx), Math.round(h.vy), h.f, h.ts]);
    }
    for (const [id, b] of this.bots) {
      // dérapage de l'ordinateur visible chez tous (audit #11) : bit 1 + palier (bits 2-4)
      const dr = b.phys?.state === 'drift' ? 1 | (Math.min(3, b.phys.tier || 0) << 1) : 0;
      const f = dr | (b.boostT > 0 ? F_BOOST : 0) | (b.shieldT > 0 ? F_SHIELD : 0) | (b.spinT > 0 ? F_SPIN : 0) | (b.megaT > 0 ? F_MEGA : 0);
      c.push([id, Math.round(b.x), Math.round(b.y), Math.round(b.a * 100) / 100, Math.round(this.progress(id) * 1000) / 1000, r1(b.z), Math.round(b.vx), Math.round(b.vy), f, t]);
    }
    if (c.length) this.room.gbroadcast({ type: 'cars', t, c });
  }

  // Tour bouclé (joueur ou ordinateur) : temps du tour, arrivée au bout de 3 tours.
  onLap(id, s) {
    const now = Date.now();
    if (s.lap >= 1) {
      const ms = now - s.lapStart;
      s.lapStart = now;
      if (!s.best || ms < s.best) s.best = ms;
    }
    if (s.lap >= LAPS && !this.isFinished(id)) this.finish(id, s);
  }

  finish(id, s) {
    const time = this.raceMs();
    // impossible d'aller plus vite que le méga turbo pendant toute la course
    if (time < ((LAPS * this.trk.length) / 700) * 1000) return;
    s.finished = true;
    this.finished.push({ id, time, best: s.best });
    const place = this.finished.length;
    this.room.gbroadcast({ type: 'finish', id, name: this.nameOf(id), place, time, best: s.best, bot: this.bots.has(id) });
    if (this.humans.has(id) && !this.finishTimer) this.finishTimer = setTimeout(() => this.end(), FINISH_WAIT_MS);
    this.checkAllDone();
  }

  checkAllDone() {
    if (this.phase !== 'race') return;
    const racing = this.connectedHumans().filter((id) => !this.isFinished(id));
    if (racing.length === 0 && !this.endTimer) this.endTimer = setTimeout(() => this.end(), 5000);
  }

  end() {
    if (this.over) return;
    this.over = true;
    const label = (id) => this.nameOf(id) + (this.bots.has(id) ? ' (ordi)' : '');
    const rest = [...this.humans.keys(), ...this.bots.keys()]
      .filter((id) => !this.isFinished(id) && (this.bots.has(id) || this.room.players.has(id)))
      .sort((a, b) => this.progress(b) - this.progress(a));
    const results = [
      ...this.finished.map((f) => ({ name: label(f.id), info: fmt(f.time) + (f.best ? ` · meilleur tour ${fmt(f.best)}` : '') })),
      ...rest.map((id) => ({ name: label(id), info: 'pas fini' })),
    ];
    // Tableau des scores tout de suite : chaque navigateur le montre par-dessus la course qui continue.
    this.room.endGame(results);
  }

  // ---------- messages des joueurs ----------
  onMessage(id, d) {
    if (this.over || !d || typeof d !== 'object') return;
    if (this.phase === 'vote') {
      if (d.a === 'vote') {
        const k = Number.isInteger(d.k) && d.k >= -1 && d.k < TRACK_COUNT ? d.k : null;
        if (k === null) return;
        this.votes[id] = k;
        this.sendVote();
        this.checkVotes();
      } else if (d.a === 'bots' && id === this.room.hostId && !this.chrono) {
        const n = Number.isInteger(d.n) ? Math.max(0, Math.min(MAX_KARTS - this.playerIds.length, d.n)) : null;
        if (n === null) return;
        this.botCount = n;
        this.sendVote();
      } else if (d.a === 'level' && id === this.room.hostId) {
        if (typeof d.v !== 'string' || !Object.hasOwn(BOT_LEVELS, d.v)) return; // un texte seulement (pas un tableau)
        this.botLevel = d.v;
        this.sendVote();
      }
      return;
    }
    const h = this.humans.get(id);
    if (!h) return;
    if (d.a === 'pos' || d.a === 'finish') { this.onPos(id, h, d); return; }
    if (d.a === 'pause') { this.setPause(!!d.on); return; }
    if (Date.now() < this.startAt || this.isFinished(id) || this.chrono) return; // contre-la-montre : aucun objet
    // Objets des cubes surprise : le serveur vérifie la cadence et la position du kart.
    if (d.a === 'oil') {
      const x = num(d.x, -1e5, 1e5), y = num(d.y, -1e5, 1e5);
      if (x === null || y === null || Math.hypot(x - h.x, y - h.y) > 140 || !this.rate(id, 'oil', 500)) return;
      this.addOil(id, x, y, num(d.z, -50, 60) ?? h.z);
      return;
    }
    // Banane, lancée derrière : elle arrête d'abord les carapaces qui me touchent dans les DODGE_S secondes ;
    // sinon la peau reste sur la route (comme une flaque).
    if (d.a === 'banana') {
      if (!this.rate(id, 'banana', 500) || Date.now() < this.startAt || this.isFinished(id)) return;
      if (!this.dodge(id)) this.addOil(id, h.x - Math.cos(h.a) * 45, h.y - Math.sin(h.a) * 45, h.z, 'banane');
      return;
    }
    if (d.a === 'cube') {
      // cube pris par un joueur : seulement s'il est tout près (retard réseau compris)
      const k = Number.isInteger(d.k) ? d.k : -1, q = this.trk.cubes[k];
      if (!q || Math.hypot(q.x - h.x, q.y - h.y) > CUBE_R + 90 || Math.abs((q.h || 0) - h.z) > 6) return;
      this.takeCube(k, id);
      return;
    }
    if (d.a === 'crate') {
      // caisse cassée par un joueur : seulement s'il est près d'elle (le retard réseau compris) et en course
      const k = Number.isInteger(d.k) ? d.k : -1, c = this.hz.crates[k];
      if (!c || Date.now() < this.startAt || Math.hypot(c.x - h.x, c.y - h.y) > CRATE_NEAR || Math.abs((c.h || 0) - h.z) > 6) return;
      this.breakCrate(k, id);
      return;
    }
    if (d.a === 'oilHit') {
      const o = this.oils.get(d.id);
      if (!o || Math.hypot(o.x - h.x, o.y - h.y) > 120) return; // seulement si l'on est bien dessus
      this.oils.delete(d.id);
      this.room.gbroadcast({ type: 'oilGone', id: d.id });
      return;
    }
    if (d.a === 'zap') {
      if (!this.rate(id, 'zap', 5000)) return;
      this.zap(id);
      return;
    }
    if (d.a === 'rocket') {
      const k = SHELLS.includes(d.k) ? d.k : 'carapace';
      if (!this.rate(id, 'rocket-' + k, SHELL_RATE[k])) return;
      this.launchRocket(id, k, Number.isFinite(d.yaw) ? d.yaw : h.a);
      return;
    }
    if (d.a === 'rocketHit') { // carapace droite seulement : la chercheuse et la royale, c'est le serveur qui décide
      const r = this.rockets.get(d.id);
      if (!r || homing(r)) return;
      const t = (this.srvT() - r.at) / 1000;
      const near = [t, t - 0.25, t - 0.5].some((tt) => { const p = rocketAt(this.trk, r, tt); return Math.hypot(p.x - h.x, p.y - h.y) < 160; });
      if (!near) return;
      this.rockets.delete(d.id);
      this.room.gbroadcast({ type: 'rocketGone', id: d.id, hit: id });
      return;
    }
    // Bombe à retardement : on la refile à un kart qu'on touche. Le serveur vérifie que les deux
    // karts sont bien proches, que la cible est en course, et limite la cadence.
    if (d.a === 'bomb') {
      const to = d.to;
      if (to === id || !this.isRacer(to) || (this.humans.has(to) && !this.room.players.has(to))) return;
      if (this.isFinished(to)) return;
      const a = this.posOf(id), b = this.posOf(to);
      if (!a || !b || Math.hypot(a.x - b.x, a.y - b.y) > 160) return;
      if (!this.rate(id, 'bomb', 1000)) return;
      this.passBomb(id, to, Math.round((num(d.t, 2.5, 6) ?? 4) * 10) / 10);
    }
  }

  rate(id, what, ms) {
    const k = `${id}:${what}`, now = Date.now();
    if (now - (this.lastAct.get(k) || 0) < ms) return false;
    this.lastAct.set(k, now);
    return true;
  }

  // Position envoyée par un joueur : refusée si elle est impossible (trop loin de la précédente,
  // sauf retour à un point de contrôle qui n'est pas devant). Les tours sont comptés ici.
  onPos(id, h, d) {
    const x = num(d.x, -1e5, 1e5), y = num(d.y, -1e5, 1e5), a = num(d.ang, -1e3, 1e3);
    if (x === null || y === null || a === null) return;
    const z = num(d.z, -50, 60) ?? 0;
    const now = Date.now();
    const trk = this.trk, N = trk.N;
    // heure de la position, puis ce qui a déjà été parcouru dans la seconde qui la précède
    const ts = this.stamp(h, num(d.ct, 0, 1e12));
    const win = h.win || (h.win = []);
    while (win.length && win[0][0] <= ts - POS_WIN_MS) h.winSum -= win.shift()[1];
    if (!win.length) h.winSum = 0;
    const budget = POS_BUDGET - (h.winSum || 0);
    const dist = Math.hypot(x - h.x, y - h.y);
    let cpJump = null;
    if (dist > budget) {
      const cp = trk.cps.find((ci) => Math.hypot(x - trk.pts[ci][0], y - trk.pts[ci][1]) < 70);
      const ahead = cp === undefined ? Infinity : (cp - h.idx + N) % N;
      // un retour un peu en avant (départ) se paie sur le budget : sinon un tricheur rapide passerait
      // gratuitement de point de contrôle en point de contrôle
      const cost = cp !== undefined && ahead <= CP_AHEAD ? (ahead * trk.length) / N : 0;
      if (cp === undefined || (ahead > CP_AHEAD && ahead < N / 2) || cost > budget) {
        h.strikes++;
        // on remet le kart là où le serveur l'a vu en dernier (au plus deux fois par seconde)
        if (now - h.fixAt > 500) { h.fixAt = now; this.room.gsend(id, { type: 'fix', x: h.x, y: h.y, a: h.a, z: h.z }); }
        return;
      }
      cpJump = cp;
      if (cost) { win.push([ts, cost]); h.winSum = (h.winSum || 0) + cost; }
    } else { win.push([ts, dist]); h.winSum = (h.winSum || 0) + dist; }
    h.last = now;
    h.ts = ts;
    h.x = x; h.y = y; h.z = z; h.a = a;
    h.vx = num(d.vx, -2000, 2000) ?? 0;
    h.vy = num(d.vy, -2000, 2000) ?? 0;
    h.f = Number.isInteger(d.f) ? d.f & 511 : 0;
    // où est-il sur la piste ? (après un retour à un point de contrôle : recherche autour de ce point)
    const hint = cpJump !== null ? { idx: cpJump, sc: false, scIdx: 0 } : { idx: h.idx, sc: h.sc, scIdx: h.scIdx };
    const loc = locate(trk, x, y, z, hint);
    const prev = h.idx;
    if (loc.sc) { h.sc = true; h.scIdx = loc.nr.i; h.idx = scProgress(trk, loc.nr.i); } else { h.sc = false; h.idx = loc.nr.i; }
    if (now >= this.startAt && lapStep(h, prev, h.idx, N) === 1) this.onLap(id, h);
  }

  // Heure (serveur) à laquelle la position a été prise. Le joueur envoie l'heure de son propre ordinateur
  // (ct, en ms) : on la recale sur l'horloge du serveur avec l'écart le plus favorable (paquet le moins
  // retardé), suivi en douceur. Ainsi des positions prises toutes les 50 ms restent espacées de 50 ms
  // même si la connexion du joueur les apporte par à-coups ; les autres le voient rouler régulièrement.
  // Bornée entre la position précédente et maintenant (une fausse heure ne change que l'affichage).
  stamp(h, ct) {
    const t = this.srvT();
    if (ct === null) return t;
    const off = t - ct;
    if (h.cOff === undefined || Math.abs(off - h.cOff) > 1000) h.cOff = off;
    else h.cOff += (off - h.cOff) * (off < h.cOff ? 0.3 : 0.003);
    return Math.round(Math.min(t, Math.max(h.ts + 1, t - 1000, ct + h.cOff)));
  }

  setPause(on) {
    // pause seulement en solo (un seul joueur) : l'ordinateur et le chronomètre s'arrêtent
    if (this.connectedHumans().length !== 1) return;
    const now = Date.now();
    if (on && !this.paused) this.paused = now;
    else if (!on && this.paused) {
      const delta = now - this.paused;
      this.paused = 0;
      this.startAt += delta;
      for (const s of [...this.humans.values(), ...this.bots.values()]) s.lapStart += delta;
      for (const r of this.rockets.values()) r.at += delta;
      this.crateUntil = this.crateUntil.map((u) => (u > 0 ? u + delta : 0));
      this.cubeUntil = this.cubeUntil.map((u) => (u > 0 ? u + delta : 0));
      this.lastSim = now;
      for (const id of this.playerIds) this.room.gsend(id, { type: 'resume', startIn: this.startAt - now });
    }
  }

  // Caisse k cassée (par un joueur ou l'ordinateur) : elle disparaît pour tout le monde et revient 10 s après.
  // Déjà cassée : rien (deux karts qui la touchent ensemble ne la cassent qu'une fois).
  breakCrate(k, by) {
    const t = this.srvT();
    if (!(k >= 0 && k < this.crateUntil.length) || this.crateUntil[k] > t) return false;
    this.crateUntil[k] = t + CRATE_BACK_MS;
    this.room.gbroadcast({ type: 'crate', k, until: this.crateUntil[k], by });
    return true;
  }

  // Cube pris : il disparaît pour tout le monde et se recharge (CUBE_BACK_MS). Faux s'il était déjà pris.
  takeCube(k, by) {
    const t = this.srvT();
    if (this.cubeUntil[k] > t) return false;
    this.cubeUntil[k] = t + CUBE_BACK_MS;
    this.room.gbroadcast({ type: 'cube', k, until: this.cubeUntil[k], by });
    return true;
  }

  // ---------- objets ----------
  addOil(by, x, y, z, k = 'huile') {
    const oid = ++this.oilSeq;
    const o = { x: Math.round(x), y: Math.round(y), z: r1(z), by, at: Date.now(), k };
    this.oils.set(oid, o);
    if (this.oils.size > 24) this.oils.delete(this.oils.keys().next().value);
    this.room.gbroadcast({ type: 'oil', id: oid, x: o.x, y: o.y, z: o.z, by, k });
  }

  // Esquive : les carapaces qui toucheraient ce kart dans les DODGE_S secondes cassent sur la banane
  // (temps avant l'impact = distance / vitesse de rapprochement, la cible roule aussi).
  // Chercheuse / royale : celles qui le visent ; carapace droite : celle qui arrive sur lui (pas la sienne).
  dodge(id) {
    const s = this.posOf(id), trk = this.trk, now = this.srvT();
    if (!s) return false;
    let n = 0;
    for (const [rid, r] of this.rockets) {
      const t = (now - r.at) / 1000;
      let eta;
      if (homing(r)) {
        if (r.to !== id) continue;
        eta = ((this.progress(id) * trk.N - r.i - homeAlong(trk, t)) * (trk.length / trk.N)) / Math.max(200, ROCKET.homeSpeed - Math.hypot(s.vx || 0, s.vy || 0));
      } else {
        const p = rocketAt(trk, r, t);
        if (r.by === id || !p.alive) continue;
        const dx = s.x - p.x, dy = s.y - p.y, c = Math.cos(p.a), sn = Math.sin(p.a); // p.a : cap après les rebonds
        if (dx * c + dy * sn <= 0 || Math.abs(dy * c - dx * sn) > ROCKET.r + 40) continue; // pas sur sa ligne
        eta = Math.hypot(dx, dy) / Math.max(200, (r.sp || ROCKET.speed) - ((s.vx || 0) * c + (s.vy || 0) * sn));
      }
      if (eta > DODGE_S) continue;
      this.rockets.delete(rid);
      this.room.gbroadcast({ type: 'rocketGone', id: rid, hit: null, dodged: id });
      n++;
    }
    return n > 0;
  }

  // Éclair : tous les karts devant celui qui l'a lancé partent en tête-à-queue (les joueurs le gèrent chez eux).
  zap(from) {
    const p = this.progress(from);
    for (const b of this.bots.values()) {
      if (b.id === from || b.finished || this.progress(b.id) <= p) continue;
      this.hitBot(b, 0.8, 2.5);
    }
    this.room.gbroadcast({ type: 'zap', from, name: this.nameOf(from) });
  }

  hitBot(b, spin, slow = 0) {
    if (b.shieldT > 0) { b.shieldT = 0; return false; }
    b.spinT = Math.max(b.spinT, spin);
    b.slowT = Math.max(b.slowT, slow);
    return true;
  }

  // Chercheuse : vise le kart juste devant ; royale : le premier. Personne devant : elle part tout droit.
  launchRocket(by, k, yaw) {
    const s = this.posOf(by);
    if (!s) return;
    const p = this.progress(by), N = this.trk.N, W = this.trk.W;
    const ahead = [...this.humans.keys(), ...this.bots.keys()]
      .filter((o) => o !== by && !this.isFinished(o) && (this.bots.has(o) || this.room.players.has(o)) && this.progress(o) > p)
      .sort((a, b) => this.progress(a) - this.progress(b));
    const to = k === 'chercheuse' ? ahead[0] : k === 'royale' ? ahead.at(-1) : undefined;
    let r;
    if (to !== undefined) {
      const lat = locate(this.trk, s.x, s.y, s.z, { idx: s.idx, sc: false, scIdx: 0 }).nr.lat;
      r = { k, i: p * N + 2, lat: Math.round(Math.max(-W, Math.min(W, lat))), to };
    } else {
      // elle part plus vite que le kart qui la lance (sinon, en pleine vitesse, on la voit à peine s'éloigner)
      const fwd = Math.max(0, (s.vx || 0) * Math.cos(yaw) + (s.vy || 0) * Math.sin(yaw));
      r = { k: 'carapace', x: s.x, y: s.y, z: s.z, a: yaw, ix: s.idx, sp: Math.round(ROCKET.speed + Math.min(600, fwd)) };
    }
    r.by = by; r.at = this.srvT();
    const rid = ++this.rocketSeq;
    this.rockets.set(rid, r);
    this.room.gbroadcast({ type: 'rocket', id: rid, ...r, name: this.nameOf(by) });
  }

  // Les carapaces touchent l'ordinateur ici ; une carapace droite, les joueurs vérifient eux-mêmes s'ils sont touchés (rocketHit).
  rocketStep() {
    const now = this.srvT();
    for (const [rid, r] of this.rockets) {
      const t = (now - r.at) / 1000;
      if (homing(r)) {
        // elle touche sa cible quand elle la rattrape le long de la route (tours compris)
        const gone = t > ROCKET.homeLife || this.isFinished(r.to) || !this.posOf(r.to);
        if (!gone && r.i + homeAlong(this.trk, t) < this.progress(r.to) * this.trk.N) continue;
        const b = gone ? null : this.bots.get(r.to);
        if (b) this.hitBot(b, 1.2, 1.5);
        this.rockets.delete(rid);
        this.room.gbroadcast({ type: 'rocketGone', id: rid, hit: gone ? null : r.to, k: r.k });
        continue;
      }
      const p = rocketAt(this.trk, r, t);
      if (!p.alive) { this.rockets.delete(rid); continue; }
      for (const b of this.bots.values()) {
        if (b.finished || (b.id === r.by && t < ROCKET.safe) || !rocketHits(p, b.x, b.y, b.z)) continue;
        this.hitBot(b, 1.2, 1.5);
        this.rockets.delete(rid);
        this.room.gbroadcast({ type: 'rocketGone', id: rid, hit: b.id });
        break;
      }
    }
  }

  passBomb(from, to, t) {
    const b = this.bots.get(to);
    if (b) {
      if (b.shieldT > 0) b.shieldT = 0;
      else { b.item = 'bombe'; b.uses = 1; b.rollT = 0; b.bombT = Math.max(2.5, t); b.bombGrace = 1; }
    }
    this.room.gbroadcast({ type: 'bomb', from, to, t, name: this.nameOf(from), toName: this.nameOf(to) });
  }

  // L'ordinateur ramasse des objets aux cubes et s'en sert (avec un petit temps de réflexion).
  botItems(b, dt) {
    const trk = this.trk;
    if (b.finished) return;
    const ids = [...this.humans.keys(), ...this.bots.keys()].filter((o) => !this.humans.has(o) || this.room.players.has(o));
    // cubes surprise
    trk.cubes.forEach((q, c) => {
      if (Math.hypot(q.x - b.x, q.y - b.y) > CUBE_R || Math.abs((q.h || 0) - b.z) > 2.2 || !this.takeCube(c, b.id)) return;
      if (!b.item && b.rollT <= 0) {
        const rank = ids.filter((o) => this.progress(o) > this.progress(b.id)).length;
        const r = ids.length > 1 ? rank / (ids.length - 1) : 0.5;
        b.pending = pickItem(r < 0.34 ? 0 : r < 0.67 ? 1 : 2, false, b.recent);
        b.recent = [b.pending, b.recent[0]];
        b.rollT = 1.6;
      }
    });
    if (b.rollT > 0) {
      b.rollT -= dt;
      if (b.rollT <= 0) {
        const k = b.pending;
        const [i0, i1] = b.itemDelay || [0.8, 3.8];
        b.itemT = i0 + Math.random() * (i1 - i0);
        if (k === 'encre') {
          if (b.shieldT > 0) b.shieldT = 0;
          else b.wobT = 1.5; // encre : il voit mal, il zigzague un peu
        } else if (k === 'bombe') { b.item = 'bombe'; b.uses = 1; b.bombT = 6; b.bombGrace = 0.6; }
        else { b.item = k; b.uses = k === 'triple' ? 3 : 1; }
      }
    }
    // bombe : la refiler au premier kart touché, sinon elle explose
    if (b.item === 'bombe') {
      b.bombGrace -= dt;
      b.bombT -= dt;
      if (b.bombT <= 0) { b.item = null; b.uses = 0; this.hitBot(b, 1.4, 2); return; }
      if (b.bombGrace > 0) return;
      for (const id of ids) {
        if (id === b.id || this.isFinished(id)) continue;
        const o = this.posOf(id);
        if (Math.hypot(o.x - b.x, o.y - b.y) > BOMB_R || Math.abs((o.z || 0) - b.z) > 3) continue;
        b.item = null; b.uses = 0;
        this.passBomb(b.id, id, Math.round(b.bombT * 10) / 10);
        break;
      }
      return;
    }
    if (!b.item || b.spinT > 0) return;
    b.itemT -= dt;
    if (b.itemT > 0) return;
    const k = b.item;
    const p = this.progress(b.id);
    const rivals = ids.filter((o) => o !== b.id && !this.isFinished(o));
    const near = (lo, hi) => rivals.some((o) => { const q = this.progress(o) - p; return q > lo / trk.length && q < hi / trk.length; });
    let used = false;
    if (k === 'turbo' || k === 'triple') { if (b.straight || b.itemT < -4) { b.boostT = Math.max(b.boostT, 1.4); used = true; } }
    else if (k === 'mega') { if (b.straight || b.itemT < -4) { b.boostT = Math.max(b.boostT, 3); b.megaT = 3; used = true; } }
    else if (k === 'bouclier') { b.shieldT = 10; used = true; }
    else if (k === 'huile') {
      if (near(-600, 0) || b.itemT < -6) { this.addOil(b.id, b.x - Math.cos(b.a) * 45, b.y - Math.sin(b.a) * 45, b.z); used = true; }
    } else if (k === 'eclair') {
      if (rivals.some((o) => this.progress(o) > p)) { this.zap(b.id); used = true; } else if (b.itemT < -10) used = true;
    } else if (k === 'banane') {
      if (this.dodge(b.id)) used = true; // une carapace arrive : il esquive
      else if (near(-600, 0) || b.itemT < -8) { this.addOil(b.id, b.x - Math.cos(b.a) * 45, b.y - Math.sin(b.a) * 45, b.z, 'banane'); used = true; }
    } else if (SHELLS.includes(k)) {
      const ahead = near(0, 1500), behind = near(-400, 0);
      const go = k === 'carapace' ? ahead || behind : rivals.some((o) => this.progress(o) > p);
      if (go || b.itemT < -6) { this.launchRocket(b.id, k, !ahead && behind && k === 'carapace' ? b.a + Math.PI : b.a); used = true; }
    } else used = true;
    if (!used) return;
    b.uses -= 1;
    b.itemT = 0.6;
    if (b.uses <= 0) { b.item = null; b.uses = 0; }
  }

  onRejoin(id) {
    if (this.phase === 'vote') this.sendVote(id);
    else this.sendInit(id);
  }

  onLeave(id) {
    if (this.phase === 'vote') { delete this.votes[id]; this.sendVote(); this.checkVotes(); return; }
    if (!this.over && this.phase === 'race') this.checkAllDone();
  }

  destroy() {
    this.over = true;
    clearInterval(this.tick);
    clearTimeout(this.voteTimer);
    clearTimeout(this.finishTimer);
    clearTimeout(this.endTimer);
  }
}

// Apparence au hasard pour l'ordinateur (seulement des objets ordinaires, pas les rares)
function randomLook() {
  const raw = {};
  for (const p of PARTS) {
    const ok = p.items.map((it, i) => (!it.rarity || it.rarity === 'common' ? i : -1)).filter((i) => i >= 0);
    raw[p.key] = ok.length ? ok[Math.floor(Math.random() * ok.length)] : -1;
  }
  return sanitizeLook(raw);
}

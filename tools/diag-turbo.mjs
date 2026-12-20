#!/usr/bin/env node
// Turbo : bots de diagnostic. Lance le vrai serveur, puis des « testeurs » se connectent en WebSocket
// comme de vrais joueurs (même physique que le jeu, même code réseau : course/net.js) avec des
// connexions simulées (fibre, wifi, 4G avec des coupures). Ils font une vraie course contre
// l'ordinateur, ramassent et lancent des objets, se déconnectent et reviennent, et un tricheur
// essaie de tromper le serveur. À la fin : un bulletin (console + page HTML).
//
//   node tools/diag-turbo.mjs                 tous les circuits en même temps (≈ 4 min)
//   node tools/diag-turbo.mjs --track 2       un seul circuit
//   node tools/diag-turbo.mjs --testers 3 --bots 3 --out rapport.html
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { performance } from 'node:perf_hooks';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';
import { TRACKS, buildTrack, nearest } from '../public/js/games/course/tracks.js';
import { placeHazards } from '../public/js/games/course/hazards.js';
import { createBot, botStep, crateLanes } from '../public/js/games/course/bot.js';
import { respawn } from '../public/js/games/course/ride.js';
import { pickItem } from '../public/js/games/course/items.js';
import { topBonus } from '../public/js/games/course/catchup.js';
import { ROCKET, SHELLS, homing, rocketAt, rocketHits } from '../public/js/games/course/rocket.js';
import { POS_BUDGET } from '../server/games/course.js';
import { createClock, pushSample, sampleOther, displayTime } from '../public/js/games/course/net.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1] && !arr[i + 1].startsWith('--') ? arr[i + 1] : true]);
  return acc;
}, []));
const TRACK_LIST = args.track !== undefined && args.track !== 'all' ? [Number(args.track) % TRACKS.length] : TRACKS.map((_, i) => i);
const TESTERS = Math.max(1, Math.min(6, Number(args.testers) || 3));
const BOTS = Math.max(0, Math.min(8 - TESTERS, args.bots !== undefined ? Number(args.bots) : 3));
const OUT = args.out || path.join(process.cwd(), 'diag-turbo-rapport.html');
const PORT = 3200 + Math.floor(Math.random() * 600);
const LAPS = 3;
const STEP = 1 / 60;
const CUBE_R = 30, BOMB_R = 40, OIL_R = 26;

// Connexions simulées : délai de base, variation, et coupures (le TCP garde l'ordre : tout arrive d'un coup après)
const LINKS = [
  { name: 'fibre', base: 8, jitter: 4, spikeEvery: 0, spikeMs: 0 },
  { name: 'wifi', base: 25, jitter: 25, spikeEvery: 9000, spikeMs: 160 },
  { name: '4G', base: 55, jitter: 45, spikeEvery: 6000, spikeMs: 350 },
  { name: 'wifi chargé', base: 40, jitter: 60, spikeEvery: 4000, spikeMs: 250 },
];

const now = () => performance.now();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (arr, p) => { if (!arr.length) return 0; const s = [...arr].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]; };
const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
const fmtS = (ms) => (ms / 1000).toFixed(1).replace('.', ',') + ' s';
const KMH = 1 / 15 * 3.6; // unités/s -> km/h (1 unité = 1/15 m)

// ---------- lien réseau simulé (dans un sens) ----------
function makeLink(profile, deliver) {
  const queue = [];
  let last = 0, spikeUntil = 0, nextSpike = now() + (profile.spikeEvery ? profile.spikeEvery * Math.random() : Infinity);
  return (msg) => {
    const t = now();
    if (t > nextSpike) { spikeUntil = t + profile.spikeMs; nextSpike = t + profile.spikeEvery * (0.6 + Math.random() * 0.8); }
    let at = t + profile.base / 2 + Math.random() * profile.jitter / 2; // aller simple : la moitié du ping
    if (t < spikeUntil) at = Math.max(at, spikeUntil);
    at = Math.max(at, last);
    last = at;
    // une file dans l'ordre d'envoi, comme TCP (des minuteries séparées peuvent se doubler)
    queue.push([at, msg]);
    if (queue.length === 1) arm();
  };
  function arm() { setTimeout(flush, Math.max(0, queue[0][0] - now())); }
  function flush() {
    const t = now();
    while (queue.length && queue[0][0] <= t + 0.5) deliver(queue.shift()[1]);
    if (queue.length) arm();
  }
}

// ---------- serveur ----------
const serverLog = [];
function startServer() {
  return new Promise((resolve, reject) => {
    const p = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'pipe'] });
    const onData = (k) => (b) => { const s = b.toString(); serverLog.push([k, s]); if (s.includes('Serveur lancé')) resolve(p); };
    p.stdout.on('data', onData('out'));
    p.stderr.on('data', onData('err'));
    p.on('exit', (c) => reject(new Error('le serveur s\'est arrêté (' + c + ')')));
    setTimeout(() => reject(new Error('le serveur ne démarre pas')), 8000);
  });
}

// ---------- un client (testeur ou tricheur) ----------
class Client {
  constructor(name, link) {
    this.name = name;
    this.link = link;
    this.token = 'diag-' + Math.random().toString(36).slice(2, 12);
    this.handlers = [];
    this.inBytes = 0; this.outBytes = 0;
  }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
      this.ws = ws;
      this.up = makeLink(this.link, (s) => { if (ws.readyState === 1) ws.send(s); });
      const down = makeLink(this.link, (m) => { for (const h of this.handlers) h(m); });
      ws.on('message', (raw) => { this.inBytes += raw.length; let m; try { m = JSON.parse(raw); } catch { return; } down(m); });
      ws.on('open', () => resolve());
      ws.on('error', reject);
    });
  }
  send(m) { const s = JSON.stringify(m); this.outBytes += s.length; this.up(s); }
  g(d) { this.send({ t: 'g', d }); }
  on(h) { this.handlers.push(h); }
  wait(pred, ms = 20000) {
    return new Promise((resolve, reject) => {
      const h = (m) => { if (pred(m)) { this.handlers.splice(this.handlers.indexOf(h), 1); clearTimeout(to); resolve(m); } };
      const to = setTimeout(() => { this.handlers.splice(this.handlers.indexOf(h), 1); reject(new Error(`${this.name} : rien reçu à temps`)); }, ms);
      this.on(h);
    });
  }
  close() { try { this.ws.close(); } catch { /* déjà fermé */ } }
}

// ---------- un testeur : joue comme un joueur ----------
class Tester extends Client {
  constructor(room, k, link) {
    super(`Testeur ${room.k + 1}.${k + 1}`, link);
    this.room = room; this.k = k;
    this.clock = createClock();
    this.others = new Map(); // id -> { buf, x, y, ..., stats }
    this.hist = []; // vraie trajectoire [t, x, y]
    this.st = {
      fixes: 0, falls: 0, stuck: 0, crates: 0, critters: 0, laps: [], finished: false, finishMs: 0,
      carsAt: [], srvDt: [], items: {}, used: {}, rocketsHit: 0, oilsHit: 0, zapped: 0, bombs: 0, booms: 0, spins: 0,
      speeds: [], boostSteps: 0, steps: 0, rejoined: false, rejoinOk: null, wrongPlace: 0,
    };
    this.rockets = new Map(); this.oils = new Map();
    this.on((m) => this.onMsg(m));
  }
  onMsg(m) {
    if (m.t === 'joined') this.id = m.you;
    if (m.t === 'end') this.room.ended = true;
    if (m.t !== 'g') return;
    const d = m.d;
    const t = now();
    if (d.type === 'vote') {
      if (this.room.host === this && !this.botsSent) { this.botsSent = true; this.g({ a: 'bots', n: BOTS }); }
      if (!this.voted) { this.voted = true; this.g({ a: 'vote', k: this.room.track }); }
      this.room.voteSeen = true;
    } else if (d.type === 'init') this.onInit(d);
    else if (d.type === 'cars') {
      this.clock.update(d.t, t);
      this.st.carsAt.push(t);
      if (this.lastSrvT != null) this.st.srvDt.push(d.t - this.lastSrvT);
      this.lastSrvT = d.t;
      for (const [id, x, y, a, p, z = 0, vx = 0, vy = 0, f = 0, ts = d.t] of d.c) {
        if (this.room.watcher === this) this.room.field(id, p, f, vx, vy, t);
        if (id === this.id) continue;
        let o = this.others.get(id);
        if (!o) { o = { id, x, y, a, z, vx, vy, f, buf: [], s: { frames: 0, modes: {}, hitch: 0, hm: {}, jumps: 0, err: [], lag: [] } }; this.others.set(id, o); }
        o.p = p;
        pushSample(o, ts, x, y, a, z, vx, vy, f, this.clock.now(t));
      }
    } else if (d.type === 'fix') {
      this.st.fixes++;
      const b = this.b;
      if (b) { b.x = d.x; b.y = d.y; b.a = d.a; b.z = d.z || 0; b.vx = b.vy = 0; b.idx = nearest(this.trk, b.x, b.y).i; }
    } else if (d.type === 'crate') { (this.crateUntil || (this.crateUntil = []))[d.k] = d.until; this.st.crateMsgs = (this.st.crateMsgs || 0) + 1; }
    else if (d.type === 'rocket') this.rockets.set(d.id, { ...d });
    else if (d.type === 'rocketGone') { this.rockets.delete(d.id); if (d.hit === this.id && homing(d)) { this.st.rocketsHit++; this.spin(1.2, 1.5); } }
    else if (d.type === 'oil') this.oils.set(d.id, { x: d.x, y: d.y, z: d.z || 0, by: d.by, at: t });
    else if (d.type === 'oilGone') this.oils.delete(d.id);
    else if (d.type === 'zap') {
      if (d.from !== this.id && this.b && !this.st.finished) {
        const o = this.others.get(d.from);
        if (o && this.progress() > (o.p || 0)) { this.spin(0.8, 2.5); this.st.zapped++; }
      }
    } else if (d.type === 'bomb') {
      if (d.to === this.id && this.b && !this.st.finished) {
        if (this.b.shieldT > 0) this.b.shieldT = 0;
        else { this.item = 'bombe'; this.uses = 1; this.bombT = Math.max(2.5, d.t || 4); this.bombGrace = 1; this.st.bombs++; }
      }
    } else if (d.type === 'finish') {
      this.room.finishes.set(d.id, d);
      if (d.id === this.id) { this.st.place = d.place; this.st.srvTime = d.time; }
    }
  }
  onInit(d) {
    this.trk = this.room.trk || (this.room.trk = buildTrack(TRACKS[d.track]));
    this.room.trackGot = d.track;
    this.room.grid = d.grid; this.room.bots = new Set(d.bots);
    this.clock.set(d.srvT, now());
    this.startAt = now() + d.startIn;
    if (!this.hz) { this.hz = placeHazards(this.trk); this.lanes = crateLanes(this.trk, this.hz); }
    if (d.me && this.b) {
      // retour après une déconnexion : reprise au dernier point de contrôle (comme le jeu)
      const b = this.b, p = d.me[3], fr = p - Math.floor(p), idx = Math.min(this.trk.N - 1, Math.floor(fr * this.trk.N));
      b.lap = Math.floor(p); b.cp = 0;
      for (let k = 0; k < this.trk.cps.length; k++) if (this.trk.cps[k] <= idx) b.cp = k;
      respawn(b, this.trk);
      b.cp1 = b.idx > this.trk.N / 3; b.cp2 = b.idx > (2 * this.trk.N) / 3;
      b.vx = b.vy = 0;
      this.st.rejoinOk = Math.abs(b.lap - this.lapBefore) <= 1;
      return;
    }
    if (this.b) return;
    const slot = d.grid.indexOf(this.id);
    this.b = createBot(this.trk, slot, { skill: 0.93 + 0.03 * this.k });
    this.b.critCd = [];
    this.item = null; this.uses = 0; this.rollT = 0; this.recent = []; this.cubeCd = [];
    this.lapStart = this.startAt;
    this.nextSend = now();
  }
  progress() { const b = this.b; return this.st.finished ? LAPS + 0.5 : Math.max(0, b.lap + b.idx / this.trk.N); }
  spin(t, slow = 0) {
    const b = this.b;
    if (b.shieldT > 0) { b.shieldT = 0; return; }
    b.spinT = Math.max(b.spinT, t); b.slowT = Math.max(b.slowT, slow); this.st.spins++;
  }
  // un pas de physique (1/60 s)
  step(t) {
    const b = this.b;
    if (!b || this.offline) return;
    const racing = t >= this.startAt && !this.st.finished;
    const others = [...this.others.values()].filter((o) => o.buf.length);
    // comme un joueur : bonus de vitesse max selon la place (rattrapage, catchup.js)
    if (racing) { const p = this.progress(); let ahead = 0; for (const o of this.others.values()) if ((o.p || 0) > p) ahead++; b.topMul = b.skill * (1 + topBonus(1 + ahead)); }
    // caisses partagées (audit #12) : cassée tant que le serveur ne l'a pas remise ; la nôtre casse tout de suite
    const cu = this.crateUntil || (this.crateUntil = []), srv = this.clock.off === null ? 0 : this.clock.now(t);
    const crateOff = (k) => (cu[k] || 0) > srv || (this.crateMine?.[k] || 0) > t;
    const ev = botStep(b, this.trk, STEP, { racing, time: Math.max(0, (t - this.startAt) / 1000), others, hz: this.hz, crateLanes: this.lanes, crateOff });
    this.hist.push([t, b.x, b.y]);
    if (this.hist.length > 900) this.hist.splice(0, 300);
    if (racing) {
      this.st.steps++;
      if (b.boostT > 0) this.st.boostSteps++;
      if (this.st.steps % 6 === 0) this.st.speeds.push(Math.hypot(b.vx, b.vy));
      this.items(t);
    }
    for (const [k, v] of ev) {
      if (k === 'fall') this.st.falls++;
      else if (k === 'crate') {
        if (t - (this.lastCrate ?? -1e9) > 600) this.st.crates++; // un choc par contact
        this.lastCrate = t;
        (this.crateMine || (this.crateMine = []))[v] = t + 10000;
        this.g({ a: 'crate', k: v });
      }
      else if (k === 'critter') this.st.critters++;
      else if (k === 'lap' && racing) {
        if (v >= 1) { this.st.laps.push(t - this.lapStart); this.lapStart = t; }
        if (v >= LAPS && !this.st.finished) {
          this.st.finished = true; this.st.finishMs = t - this.startAt;
          this.sendPos('finish');
        }
      }
    }
    if (b.stuck > 2.4 && !this.stuckOn) { this.st.stuck++; this.stuckOn = true; } else if (b.stuck === 0) this.stuckOn = false;
  }
  items(t) {
    const b = this.b, trk = this.trk;
    trk.cubes.forEach((q, c) => {
      if ((this.cubeCd[c] || 0) > t) return;
      if (Math.hypot(q.x - b.x, q.y - b.y) > CUBE_R || Math.abs((q.h || 0) - b.z) > 2.2) return;
      this.cubeCd[c] = t + 3500;
      this.g({ a: 'cube', k: c }); // comme le vrai client : le cube disparaît chez les autres
      if (!this.item && this.rollT <= 0) {
        const n = 1 + this.others.size;
        const rank = [...this.others.values()].filter((o) => (o.p || 0) > this.progress()).length;
        const r = n > 1 ? rank / (n - 1) : 0.5;
        this.pending = pickItem(r < 0.34 ? 0 : r < 0.67 ? 1 : 2, n < 2, this.recent);
        this.recent = [this.pending, this.recent[0]];
        this.rollT = 1.6;
      }
    });
    if (this.rollT > 0) {
      this.rollT -= STEP;
      if (this.rollT <= 0) {
        const k = this.pending;
        this.st.items[k] = (this.st.items[k] || 0) + 1;
        if (k === 'encre') b.wobT = 1.5;
        else if (k === 'bombe') { this.item = 'bombe'; this.uses = 1; this.bombT = 6; this.bombGrace = 0.6; }
        else { this.item = k; this.uses = k === 'triple' ? 3 : 1; this.itemAt = t + 600 + Math.random() * 1500; }
      }
    }
    if (this.item === 'bombe') {
      this.bombGrace -= STEP; this.bombT -= STEP;
      if (this.bombT <= 0) { this.item = null; this.st.booms++; this.spin(1.4, 2); return; }
      if (this.bombGrace > 0) return;
      for (const [id, o] of this.others) {
        if (this.room.finishes.has(id) || Math.hypot(o.x - b.x, o.y - b.y) > BOMB_R || Math.abs((o.z ?? b.z) - b.z) > 3) continue;
        this.g({ a: 'bomb', to: id, t: this.bombT });
        this.use('bombe');
        this.item = null;
        break;
      }
    } else if (this.item && t > this.itemAt && b.spinT <= 0) {
      const k = this.item;
      if (k === 'turbo' || k === 'triple') b.boostT = Math.max(b.boostT, 1.4);
      else if (k === 'mega') { b.boostT = Math.max(b.boostT, 3); b.megaT = 3; }
      else if (k === 'bouclier') b.shieldT = 10;
      else if (k === 'banane') this.g({ a: 'banana' });
      else if (k === 'huile') this.g({ a: 'oil', x: b.x - Math.cos(b.a) * 45, y: b.y - Math.sin(b.a) * 45, z: b.z });
      else if (k === 'eclair') this.g({ a: 'zap' });
      else if (SHELLS.includes(k)) {
        const behind = [...this.others.values()].some((o) => { const q = (o.p || 0) - this.progress(); return q < 0 && q > -400 / trk.length; });
        this.g({ a: 'rocket', k, yaw: b.a + (k === 'carapace' && behind && Math.random() < 0.5 ? Math.PI : 0) });
      }
      this.use(k);
      this.uses -= 1; this.itemAt = t + 700;
      if (this.uses <= 0) { this.item = null; this.uses = 0; }
    }
    // carapaces droites et flaques qui me touchent (c'est le navigateur du joueur touché qui le dit au serveur ;
    // la chercheuse et la royale, c'est le serveur : message rocketGone)
    if (this.clock.off !== null) {
      const srv = this.clock.now(t);
      for (const [id, r] of this.rockets) {
        const tt = (srv - r.at) / 1000;
        if (homing(r) || (r.by === this.id && tt < ROCKET.safe)) continue;
        const p = rocketAt(trk, r, tt);
        if (!p.alive) { this.rockets.delete(id); continue; }
        if (!rocketHits(p, b.x, b.y, b.z)) continue;
        this.g({ a: 'rocketHit', id });
        this.rockets.delete(id);
        this.st.rocketsHit++;
        this.spin(1.2, 1.5);
      }
    }
    for (const [id, o] of this.oils) {
      if (o.by === this.id && t - o.at < 1000) continue;
      if (Math.hypot(o.x - b.x, o.y - b.y) < OIL_R && !b.air && Math.abs(o.z - b.z) < 2) {
        this.g({ a: 'oilHit', id });
        this.oils.delete(id);
        this.st.oilsHit++;
        this.spin(1.1);
      }
    }
  }
  use(k) { this.st.used[k] = (this.st.used[k] || 0) + 1; this.room.used[k] = (this.room.used[k] || 0) + 1; }
  flags() { const b = this.b; return (b.boostT > 0 ? 8 : 0) | (b.shieldT > 0 ? 16 : 0) | (b.spinT > 0 ? 32 : 0) | (b.megaT > 0 ? 128 : 0); }
  sendPos(a = 'pos') {
    const b = this.b;
    if (!b || this.offline) return;
    this.g({ a, x: Math.round(b.x * 10) / 10, y: Math.round(b.y * 10) / 10, ang: Math.round(b.a * 1000) / 1000, p: Math.round(this.progress() * 1000) / 1000, z: Math.round(b.z * 10) / 10, vx: Math.round(b.vx), vy: Math.round(b.vy), f: this.flags(), ct: Math.round(now()) });
  }
  // une image (60 par seconde) : ce que l'écran afficherait pour les autres karts
  frame(t, dtFrame) {
    if (this.clock.off === null || this.offline) return;
    const srvNow = this.clock.now(t);
    for (const o of this.others.values()) {
      const px = o.x, py = o.y;
      const mode = sampleOther(o, displayTime(o, srvNow, dtFrame));
      if (mode === 'none') continue;
      const s = o.s;
      if (this.room.offline.has(o.id) || this.room.finishes.has(o.id) || t < this.startAt + 500) { o.prevOk = false; continue; }
      s.frames++;
      s.modes[mode] = (s.modes[mode] || 0) + 1;
      const sp = Math.hypot(o.vx, o.vy);
      if (o.prevOk && mode !== 'snap' && sp > 150) {
        const vd = Math.hypot(o.x - px, o.y - py) / dtFrame;
        // le kart avance trop vite ou trop lentement d'une image à l'autre (une suite d'images = un à-coup)
        const bad = Math.abs(vd - sp) / sp > 0.5;
        if (bad && !o.inHitch) { s.hitch++; s.hm[mode] = (s.hm[mode] || 0) + 1; }
        o.inHitch = bad;
        if (vd > sp * 3) s.jumps++;
      }
      o.prevOk = mode !== 'snap';
      // précision : seulement pour les autres testeurs (on connaît leur vraie trajectoire)
      if (s.frames % 6 === 0) {
        const tr = this.room.testers.find((x) => x.id === o.id);
        if (tr && tr.hist.length > 60) {
          let best = Infinity, bestTau = 0;
          for (let tau = 0; tau <= 600; tau += 10) {
            const q = truthAt(tr.hist, t - tau);
            if (!q) continue;
            const e = Math.hypot(q[0] - o.x, q[1] - o.y);
            if (e < best) { best = e; bestTau = tau; }
          }
          if (best < Infinity) { s.err.push(best); s.lag.push(bestTau); }
        }
      }
    }
  }
}

function truthAt(hist, t) {
  let lo = 0, hi = hist.length - 1;
  if (hi < 1 || t < hist[0][0] || t > hist[hi][0]) return null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (hist[m][0] <= t) lo = m; else hi = m; }
  const A = hist[lo], B = hist[hi], u = (t - A[0]) / Math.max(1e-6, B[0] - A[0]);
  if (Math.hypot(B[1] - A[1], B[2] - A[2]) > 300) return null;
  return [A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u];
}

// ---------- une salle : N testeurs + l'ordinateur sur un circuit ----------
class Room {
  constructor(k, track) {
    this.k = k; this.track = track;
    this.testers = []; this.finishes = new Map(); this.used = {}; this.offline = new Set();
    this.order = []; this.overtakes = 0; this.held = 0; this.pairs = new Map(); this.fieldT = 0; this.boostF = 0; this.flagN = 0; this.spinIn = new Map(); this.spinsAll = 0;
    this.gaps = [];
  }
  // suivi de tout le peloton (vu par le premier testeur) : dépassements, écarts, turbos, tête-à-queue
  field(id, p, f, vx, vy, t) {
    this.flagN++;
    if (f & 8) this.boostF++;
    const was = this.spinIn.get(id) || false, is = !!(f & 32);
    if (is && !was) this.spinsAll++;
    this.spinIn.set(id, is);
    this.prog = this.prog || new Map();
    this.prog.set(id, p);
    if (t - this.fieldT > 250 && this.prog.size >= 2) {
      this.fieldT = t;
      const racing = [...this.prog].filter(([i, q]) => !this.finishes.has(i) && q > 0.05 && q < LAPS);
      const ord = racing.sort((a, b) => b[1] - a[1]).map(([i]) => i);
      // dépassements : paires de karts (présents avant et maintenant) dont l'ordre s'est inversé
      const before = new Map(this.order.map((i, n) => [i, n]));
      for (let i = 0; i < ord.length; i++) {
        for (let j = i + 1; j < ord.length; j++) {
          const a = before.get(ord[i]), b = before.get(ord[j]);
          if (a !== undefined && b !== undefined && a > b) this.overtakes++;
        }
      }
      // dépassements « tenus » : la nouvelle position tient au moins 2 s (les échanges en duel serré comptent une fois)
      for (let i = 0; i < ord.length; i++) {
        for (let j = i + 1; j < ord.length; j++) {
          const key = ord[i] < ord[j] ? ord[i] + '|' + ord[j] : ord[j] + '|' + ord[i];
          const s = this.pairs.get(key);
          if (!s) { this.pairs.set(key, { ahead: ord[i], since: t, pending: false, last: ord[i] }); continue; }
          if (s.ahead !== ord[i]) { s.ahead = ord[i]; s.since = t; s.pending = true; }
          else if (s.pending && t - s.since >= 2000) { s.pending = false; if (s.last !== s.ahead) this.held++; s.last = s.ahead; }
        }
      }
      this.order = ord;
      if (racing.length >= 2) {
        const ps = racing.map(([, q]) => q).sort((a, b) => b - a);
        this.gaps.push((ps[0] - ps[ps.length - 1]) * this.trkLen());
      }
    }
  }
  trkLen() { return this.trk ? this.trk.length : 1; }
}

// ---------- le tricheur : essaie de tromper le serveur ----------
async function cheaterRun() {
  const res = [];
  const c = new Client('Tricheur', LINKS[0]);
  await c.connect();
  const msgs = [];
  c.on((m) => msgs.push([now(), m]));
  c.send({ t: 'create', name: 'Tricheur', token: c.token });
  const j = await c.wait((m) => m.t === 'joined');
  const me = j.you;
  c.send({ t: 'select', gameId: 'course' });
  await sleep(150);
  c.send({ t: 'start' });
  await c.wait((m) => m.t === 'g' && m.d.type === 'vote');
  c.g({ a: 'bots', n: 99 });
  const v = await c.wait((m) => m.t === 'g' && m.d.type === 'vote' && m.d.bots !== 5);
  res.push(['Nombre d\'ordis borné (8 karts au plus)', v.d.bots <= 7, `demandé 99, accepté ${v.d.bots}`]);
  c.g({ a: 'bots', n: 0 });
  c.g({ a: 'vote', k: 99 });
  await sleep(300);
  const lastVote = msgs.filter(([, m]) => m.t === 'g' && m.d.type === 'vote').pop()[1].d;
  res.push(['Vote d\'un circuit qui n\'existe pas ignoré', !(me in lastVote.votes), '']);
  c.g({ a: 'vote', k: 0 });
  const init = (await c.wait((m) => m.t === 'g' && m.d.type === 'init')).d;
  const trk = buildTrack(TRACKS[init.track]);
  const startAt = now() + init.startIn;
  const slot = init.grid.indexOf(me);
  const b = createBot(trk, slot);
  const pos = (x, y, a = 'pos', extra = {}) => c.g({ a, x, y, ang: b.a, p: 0, z: b.z, vx: 0, vy: 0, f: 0, ...extra });
  // pendant le compte à rebours, objets interdits
  c.g({ a: 'rocket', dir: 1 });
  await sleep(startAt - now() + 400);
  pos(b.x, b.y);
  await sleep(120);
  const n0 = msgs.length;
  pos(b.x + 3000, b.y);
  await sleep(700);
  const fix = msgs.slice(n0).find(([, m]) => m.t === 'g' && m.d.type === 'fix');
  res.push(['Téléportation refusée (le serveur remet le kart en place)', !!fix, fix ? 'corrigé en ' + Math.round(fix[0] - msgs[n0 - 1][0]) + ' ms' : 'aucune correction']);
  // fausse arrivée
  pos(b.x, b.y, 'finish', { p: 3.5 });
  await sleep(600);
  res.push(['Fausse arrivée ignorée (le serveur compte les tours lui-même)', !msgs.some(([, m]) => m.t === 'g' && m.d.type === 'finish'), '']);
  // tricheur rapide (audit #2) : 50 positions/s le long de la piste, bien plus vite qu'un kart ; il repart de
  // chaque correction du serveur. On mesure la vitesse que le serveur retient durablement (de 1 s à 5 s).
  const seg = trk.length / trk.N;
  const srvPos = () => { for (let i = msgs.length - 1; i >= 0; i--) { const m = msgs[i][1]; if (m.t === 'g' && m.d.type === 'cars') { const e = m.d.c.find((q) => q[0] === me); if (e) return [...e, m.d.t]; } } return null; };
  for (const V of [2000, 1200]) {
    let fi = nearest(trk, b.x, b.y).i, fixSeen = msgs.length, fixes = 0;
    const t0 = now();
    let p1 = null;
    while (now() - t0 < 5000) {
      // correction reçue : le tricheur repart de là où le serveur l'a remis
      for (let i = fixSeen; i < msgs.length; i++) { const m = msgs[i][1]; if (m.t === 'g' && m.d.type === 'fix') { fi = nearest(trk, m.d.x, m.d.y).i; fixes++; } }
      fixSeen = msgs.length;
      fi += (V * 0.02) / seg;
      const q = trk.pts[Math.floor(fi) % trk.N];
      pos(q[0], q[1]);
      if (!p1 && now() - t0 >= 1000) p1 = srvPos();
      await sleep(20);
    }
    const p3 = srvPos();
    const along = p1 && p3 ? ((nearest(trk, p3[1], p3[2]).i - nearest(trk, p1[1], p1[2]).i + trk.N) % trk.N) * seg : NaN;
    const vAcc = along / Math.max(0.5, (p3?.at(-1) - p1?.at(-1)) / 1000); // entre les heures (serveur) des deux relevés
    res.push([`Tricheur rapide (${V} unités/s, 50 envois/s) : vitesse retenue ≤ ${Math.round(POS_BUDGET * 1.1)}`, vAcc <= POS_BUDGET * 1.1,
      `${Math.round(vAcc)} unités/s retenues (${Math.round(vAcc * KMH)} km/h ; honnête max ${Math.round(650 * KMH)} km/h) · ${fixes} correction(s)`]);
    // retour à la position retenue par le serveur, pour la suite
    const pz = srvPos(); if (pz) { b.x = pz[1]; b.y = pz[2]; }
    await sleep(1200);
  }
  // rafale de carapaces
  const n1 = msgs.length;
  for (let i = 0; i < 6; i++) c.g({ a: 'rocket', dir: 1 });
  await sleep(500);
  const rk = msgs.slice(n1).filter(([, m]) => m.t === 'g' && m.d.type === 'rocket').length;
  res.push(['Rafale de 6 carapaces : une seule acceptée', rk === 1, `${rk} acceptée(s)`]);
  const early = msgs.slice(0, n0).filter(([, m]) => m.t === 'g' && m.d.type === 'rocket').length;
  res.push(['Pas d\'objet avant « Partez ! »', early === 0, '']);
  // flaque posée à l'autre bout de la piste
  const n2 = msgs.length;
  c.g({ a: 'oil', x: b.x + 2000, y: b.y, z: 0 });
  await sleep(400);
  res.push(['Flaque posée de loin refusée', !msgs.slice(n2).some(([, m]) => m.t === 'g' && m.d.type === 'oil'), '']);
  // carapace « touchée » alors qu'elle est loin
  const rid = msgs.slice(n1).find(([, m]) => m.t === 'g' && m.d.type === 'rocket')?.[1].d.id;
  await sleep(1500);
  const n3 = msgs.length;
  if (rid) c.g({ a: 'rocketHit', id: rid });
  await sleep(400);
  res.push(['Carapace déclarée touchée de loin : refusée', !msgs.slice(n3).some(([, m]) => m.t === 'g' && m.d.type === 'rocketGone' && m.d.hit === me), '']);
  // pause en solo
  c.g({ a: 'pause', on: true });
  await sleep(1000);
  c.g({ a: 'pause', on: false });
  const rs = await c.wait((m) => m.t === 'g' && m.d.type === 'resume', 3000).catch(() => null);
  res.push(['Pause en solo : le serveur reprend et décale le chrono', !!rs, rs ? 'reprise reçue' : 'pas de reprise']);
  // messages abîmés
  c.g({ a: 'pos', x: 'abc', y: null, ang: Infinity });
  c.g(null);
  c.send({ t: 'g', d: { a: 'bomb', to: me } });
  await sleep(300);
  res.push(['Messages abîmés sans effet (le serveur tient)', c.ws.readyState === 1, '']);
  c.close();
  return res;
}

// ---------- déroulé ----------
async function main() {
  const t0 = Date.now();
  console.log(`Turbo : diagnostic sur ${TRACK_LIST.length} circuit(s), ${TESTERS} testeurs + ${BOTS} ordis par course, serveur sur le port ${PORT}…`);
  const srv = await startServer();
  const rooms = TRACK_LIST.map((tk, k) => new Room(k, tk));
  try {
    // salles et testeurs
    for (const room of rooms) {
      for (let k = 0; k < TESTERS; k++) {
        const t = new Tester(room, k, LINKS[(k + room.k) % LINKS.length]);
        room.testers.push(t);
        await t.connect();
      }
      room.host = room.testers[0];
      room.watcher = room.testers[0];
      room.host.send({ t: 'create', name: room.host.name, token: room.host.token });
      const j = await room.host.wait((m) => m.t === 'joined');
      room.code = j.code;
      for (const t of room.testers.slice(1)) { t.send({ t: 'join', code: room.code, name: t.name, token: t.token }); await t.wait((m) => m.t === 'joined'); }
      room.host.send({ t: 'select', gameId: 'course' });
      await sleep(200);
      room.host.send({ t: 'start' });
    }
    const cheat = cheaterRun().catch((e) => [['Tricheur', false, e.message]]);
    // boucle commune : physique 60 Hz, images 60 Hz, envoi 20 Hz
    let last = now(), acc = 0, nextFrame = now(), lastFrame = now();
    const all = rooms.flatMap((r) => r.testers);
    const loopStart = now();
    let lagSteps = 0, maxLoopGap = 0;
    await new Promise((resolve) => {
      const iv = setInterval(() => {
        const t = now();
        maxLoopGap = Math.max(maxLoopGap, t - last);
        acc += (t - last) / 1000; last = t;
        let n = 0;
        while (acc >= STEP && n < 10) { acc -= STEP; n++; for (const x of all) x.step(t); }
        if (n === 10) { lagSteps++; acc = 0; }
        if (t >= nextFrame) { const dtF = (t - lastFrame) / 1000; lastFrame = t; nextFrame += 1000 / 60; if (nextFrame < t) nextFrame = t; for (const x of all) x.frame(t, dtF); }
        for (const x of all) if (x.b && !x.st.finished && t >= x.nextSend) { x.nextSend += 50; if (x.nextSend < t) x.nextSend = t + 50; x.sendPos(); }
        // un testeur par salle se déconnecte au 2e tour et revient 2 s plus tard (avec le même jeton)
        for (const r of rooms) {
          const x = r.testers[TESTERS - 1];
          if (TESTERS >= 2 && x.b && !x.st.rejoined && x.b.lap === 1 && x.b.idx > x.trk.N / 2) {
            x.st.rejoined = true; x.offline = true; x.lapBefore = x.b.lap; r.offline.add(x.id);
            x.lastSrvT = null; x.st.carsAt.push(NaN); // le trou de la déconnexion voulue ne compte pas
            x.close();
            setTimeout(async () => {
              const id = x.id;
              x.handlers = [(m) => x.onMsg(m)];
              x.lastSrvT = null; x.st.carsAt.push(NaN); // (des messages encore en route ont pu arriver après la coupure)
              await x.connect();
              x.send({ t: 'join', code: r.code, name: x.name, token: x.token });
              const ok = await x.wait((m) => m.t === 'g' && m.d.type === 'init', 6000).then(() => true).catch(() => false);
              if (!ok) x.st.rejoinOk = false;
              x.offline = false; x.nextSend = now();
              setTimeout(() => r.offline.delete(id), 1500);
            }, 2000);
          }
        }
        if (rooms.every((r) => r.ended) || t - loopStart > 7 * 60000) { clearInterval(iv); resolve(); }
      }, 4);
    });
    const cheatRes = await cheat;
    report(rooms, cheatRes, { lagSteps, maxLoopGap, dur: Date.now() - t0 });
  } finally {
    for (const r of rooms) for (const t of r.testers) t.close();
    srv.kill();
  }
}

// ---------- bulletin ----------
function report(rooms, cheatRes, meta) {
  const sections = [];
  const add = (title, rows) => sections.push({ title, rows });
  // rows: [statut ('ok'|'warn'|'bad'|'info'), libellé, détail]
  const st = (ok, warn = false) => (ok ? 'ok' : warn ? 'warn' : 'bad');

  // 1. déroulé des courses
  const race = [];
  for (const r of rooms) {
    const name = TRACKS[r.track].name;
    const fin = r.testers.filter((t) => r.finishes.has(t.id));
    const botsFin = [...r.finishes.values()].filter((f) => f.bot).length;
    race.push([st(r.trackGot === r.track), `${name} : vote respecté`, r.trackGot === r.track ? '' : `circuit ${r.trackGot} au lieu de ${r.track}`]);
    race.push([st(fin.length === r.testers.length), `${name} : testeurs arrivés`, `${fin.length}/${r.testers.length} · ordis arrivés ${botsFin}/${r.bots?.size ?? 0}` + r.testers.filter((t) => !r.finishes.has(t.id)).map((t) => ` · ${t.name} pas arrivé : tour ${t.b ? t.b.lap + 1 : '?'}, point ${t.b?.idx ?? '?'}/${t.trk?.N ?? '?'}${t.st.finished ? ' (fini côté testeur)' : ''}${t.st.rejoined ? ' (s\'est reconnecté)' : ''}`).join('')]);
    race.push([st(!!r.ended), `${name} : fin de partie envoyée par le serveur`, '']);
    const rej = r.testers.find((t) => t.st.rejoined);
    if (rej) race.push([st(rej.st.rejoinOk === true && r.finishes.has(rej.id)), `${name} : déconnexion puis retour en course`, rej.st.rejoinOk ? 'repris au bon tour' : 'reprise ratée']);
  }
  add('Déroulé des courses', race);

  // 2. mécaniques vues par les testeurs
  const mech = [];
  const T = rooms.flatMap((r) => r.testers);
  const sum = (f) => T.reduce((a, t) => a + f(t), 0);
  const fixes = sum((t) => t.st.fixes);
  mech.push([st(fixes === 0), 'Anti-triche : aucun joueur honnête corrigé à tort', fixes ? `${fixes} correction(s) : ${T.filter((t) => t.st.fixes).map((t) => `${t.name} ${t.link.name} ×${t.st.fixes}`).join(', ')}` : '']);
  const falls = sum((t) => t.st.falls), stuck = sum((t) => t.st.stuck);
  mech.push([st(stuck === 0, stuck < 3), 'Karts coincés (retour forcé au point de contrôle)', `${stuck}`]);
  mech.push(['info', 'Chutes / sorties dans le vide', `${falls} en tout`]);
  const items = {}, used = {};
  for (const t of T) { for (const [k, v] of Object.entries(t.st.items)) items[k] = (items[k] || 0) + v; for (const [k, v] of Object.entries(t.st.used)) used[k] = (used[k] || 0) + v; }
  const nItems = Object.values(items).reduce((a, b) => a + b, 0);
  mech.push([st(nItems > 0), 'Cubes surprise ramassés', `${nItems} : ${Object.entries(items).map(([k, v]) => `${k} ${v}`).join(', ')}`]);
  mech.push([st(Object.keys(used).length > 0), 'Objets utilisés', Object.entries(used).map(([k, v]) => `${k} ${v}`).join(', ') || 'aucun']);
  mech.push(['info', 'Touchés par une carapace / une flaque / un éclair', `${sum((t) => t.st.rocketsHit)} / ${sum((t) => t.st.oilsHit)} / ${sum((t) => t.st.zapped)}`]);
  mech.push(['info', 'Bombes reçues / explosées', `${sum((t) => t.st.bombs)} / ${sum((t) => t.st.booms)}`]);
  mech.push(['info', 'Chocs caisses / Bougons', `${sum((t) => t.st.crates)} / ${sum((t) => t.st.critters)}`]);
  add('Mécaniques', mech);

  // 3. anti-triche
  add('Tricheur', cheatRes.map(([l, ok, d]) => [st(ok), l, d]));

  // 4. réseau
  const net = [];
  const srvDt = T.flatMap((t) => t.st.srvDt);
  net.push([st(pct(srvDt, 99) <= 80, pct(srvDt, 99) <= 120), 'Régularité du serveur (écart entre deux envois, cible 50 ms)', `médiane ${pct(srvDt, 50)} ms · 99 % < ${pct(srvDt, 99)} ms · max ${Math.max(0, ...srvDt)} ms`]);
  for (const L of LINKS) {
    const ts = T.filter((t) => t.link === L);
    if (!ts.length) continue;
    const gaps = ts.flatMap((t) => t.st.carsAt.slice(1).map((v, i) => v - t.st.carsAt[i])).filter(Number.isFinite);
    const dur = mean(ts.map((t) => (t.st.carsAt.at(-1) - t.st.carsAt[0]) / 1000)) || 1;
    net.push(['info', `Réception ${L.name} (ping ≈ ${L.base} ms ± ${L.jitter / 2})`, `trou max ${Math.round(Math.max(0, ...gaps))} ms · 99 % < ${Math.round(pct(gaps, 99))} ms · ${(mean(ts.map((t) => t.inBytes)) / dur / 1024).toFixed(1)} Ko/s reçus, ${(mean(ts.map((t) => t.outBytes)) / dur / 1024).toFixed(1)} Ko/s envoyés`]);
  }
  add('Réseau', net);

  // 5. fluidité des autres karts à l'écran
  const flu = [];
  for (const L of LINKS) {
    const ts = T.filter((t) => t.link === L);
    if (!ts.length) continue;
    const os = ts.flatMap((t) => [...t.others.values()].map((o) => o.s));
    const frames = os.reduce((a, s) => a + s.frames, 0) || 1;
    const m = {}; for (const s of os) for (const [k, v] of Object.entries(s.modes)) m[k] = (m[k] || 0) + v;
    const hitch = os.reduce((a, s) => a + s.hitch, 0), jumps = os.reduce((a, s) => a + s.jumps, 0);
    const perMin = (hitch / frames) * 3600; // à-coups par minute et par kart (60 images/s)
    const stale = ((m.stale || 0) / frames) * 100, extrap = ((m.extrap || 0) / frames) * 100;
    const err = os.flatMap((s) => s.err), lag = os.flatMap((s) => s.lag);
    flu.push([st(perMin < 3 && stale < 0.5, perMin < 10 && stale < 2), `Autres karts vus en ${L.name}`,
      `${perMin.toFixed(1).replace('.', ',')} à-coup(s)/min par kart (${Object.entries(os.reduce((acc, s) => { for (const [k, v] of Object.entries(s.hm)) acc[k] = (acc[k] || 0) + v; return acc; }, {})).map(([k, v]) => `${k} ${v}`).join(', ') || 'aucun'}) · prédiction ${extrap.toFixed(1).replace('.', ',')} % · figé ${stale.toFixed(2).replace('.', ',')} % · sauts ${jumps}` +
      (err.length ? ` · retard affiché ≈ ${Math.round(pct(lag, 50))} ms · écart ${(pct(err, 50) / 15).toFixed(2).replace('.', ',')} m (95 % < ${(pct(err, 95) / 15).toFixed(1).replace('.', ',')} m)` : '')]);
  }
  add('Fluidité à l\'écran (autres karts)', flu);

  // 6. dynamisme
  const dyn = [];
  for (const r of rooms) {
    const name = TRACKS[r.track].name;
    const laps = r.testers.flatMap((t) => t.st.laps);
    const fins = [...r.finishes.values()].map((f) => f.time).sort((a, b) => a - b);
    const spread = fins.length > 1 ? fins.at(-1) - fins[0] : 0;
    const raceMin = (fins.at(-1) || 1) / 60000;
    const speeds = r.testers.flatMap((t) => t.st.speeds);
    const boostPct = r.flagN ? (r.boostF / r.flagN) * 100 : 0;
    dyn.push(['info', `${name} : temps au tour`, laps.length ? `moyen ${fmtS(mean(laps))} · meilleur ${fmtS(Math.min(...laps))}` : '—']);
    dyn.push([st(spread < 25000, spread < 45000), `${name} : écart premier → dernier à l'arrivée`, fmtS(spread)]);
    dyn.push([st(r.overtakes / raceMin >= 2, r.overtakes / raceMin >= 0.7), `${name} : dépassements`, `${r.overtakes} (${(r.overtakes / raceMin).toFixed(1).replace('.', ',')}/min)`]);
    const hm = r.held / raceMin; // cible de l'audit : 5 à 15 par minute
    dyn.push([st(hm >= 5 && hm <= 15, hm >= 2 && hm <= 25), `${name} : dépassements tenus 2 s (cible 5–15/min)`, `${r.held} (${hm.toFixed(1).replace('.', ',')}/min)`]);
    dyn.push(['info', `${name} : vitesse des testeurs`, `moyenne ${Math.round(mean(speeds) * KMH)} km/h · pointe ${Math.round(pct(speeds, 99) * KMH)} km/h`]);
    dyn.push([st(boostPct > 8 && boostPct < 45, boostPct > 4), `${name} : temps passé en turbo`, `${boostPct.toFixed(0)} %`]);
    dyn.push(['info', `${name} : tête-à-queue (tout le peloton) · écart moyen 1er → dernier pendant la course`, `${r.spinsAll} · ${Math.round(mean(r.gaps) / 15)} m`]);
  }
  add('Dynamisme', dyn);

  // 7. santé
  const errs = serverLog.filter(([k, s]) => k === 'err' || /error|exception/i.test(s));
  add('Santé', [
    [st(errs.length === 0), 'Erreurs du serveur', errs.length ? errs.map(([, s]) => s.trim()).join(' | ').slice(0, 400) : 'aucune'],
    [st(meta.lagSteps === 0, meta.lagSteps < 5), 'Boucle des testeurs à l\'heure (mesures fiables)', `${meta.lagSteps} retard(s) · trou max ${Math.round(meta.maxLoopGap)} ms`],
    ['info', 'Durée du diagnostic', fmtS(meta.dur)],
  ]);

  // console
  const icon = { ok: '✅', warn: '⚠️ ', bad: '❌', info: '  ·' };
  let bad = 0, warn = 0, ok = 0;
  console.log('');
  for (const s of sections) {
    console.log(`── ${s.title}`);
    for (const [k, l, d] of s.rows) {
      if (k === 'bad') bad++; else if (k === 'warn') warn++; else if (k === 'ok') ok++;
      console.log(`${icon[k]} ${l}${d ? ' : ' + d : ''}`);
    }
  }
  console.log(`\nBilan : ${ok} OK, ${warn} à surveiller, ${bad} problème(s).`);
  // page HTML
  const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const html = `<!doctype html><html lang="fr"><meta charset="utf-8"><title>Turbo : diagnostic</title>
<style>body{font:15px/1.45 system-ui,sans-serif;background:#16141f;color:#eee;max-width:980px;margin:24px auto;padding:0 16px}
h1{font-size:24px}h2{font-size:17px;margin:22px 0 6px;color:#c8ff3d}table{width:100%;border-collapse:collapse}
td{padding:5px 8px;border-bottom:1px solid #2c2838;vertical-align:top}td.k{width:28px;text-align:center}
td.d{color:#aaa;font-size:13px}.sum{display:flex;gap:12px;margin:12px 0}.sum b{padding:6px 12px;border-radius:8px;background:#2c2838}
.ok{color:#7dff8a}.warn{color:#ffc84a}.bad{color:#ff6b6b}</style>
<h1>Turbo : diagnostic par bots</h1><p>${esc(new Date().toLocaleString('fr-FR'))} · ${TRACK_LIST.length} circuit(s) · ${TESTERS} testeurs + ${BOTS} ordis par course · connexions simulées : ${LINKS.map((l) => l.name).join(', ')}</p>
<div class="sum"><b class="ok">${ok} OK</b><b class="warn">${warn} à surveiller</b><b class="bad">${bad} problème(s)</b></div>
${sections.map((s) => `<h2>${esc(s.title)}</h2><table>${s.rows.map(([k, l, d]) => `<tr><td class="k ${k}">${{ ok: '✔', warn: '!', bad: '✘', info: '·' }[k]}</td><td>${esc(l)}</td><td class="d">${esc(d)}</td></tr>`).join('')}</table>`).join('')}`;
  writeFileSync(OUT, html);
  console.log(`Rapport : ${OUT}`);
  process.exitCode = bad ? 1 : 0;
}

main().catch((e) => { console.error(e); process.exit(2); });

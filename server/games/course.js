// Turbo : course de voitures en 3D, vue de derrière (1 à 8 joueurs), 3 tours.
// Chaque navigateur calcule la physique de sa propre voiture et envoie sa position ;
// le serveur la relaie aux autres 15 fois par seconde et gère départ / arrivée / classement.

export const TRACK_COUNT = 6; // doit correspondre à la liste des circuits dans public/js/games/course/tracks.js
import { sanitizeLook, JACKET_COLORS } from '../../public/js/games/fps/skins.js';

const LAPS = 3;
const TICK_MS = 1000 / 15;
const COUNTDOWN_MS = 4000;
const FINISH_WAIT_MS = 30000; // après le 1er arrivé, les autres ont 30 s pour finir
const MAX_RACE_MS = 6 * 60000;

const num = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null);

export class CourseGame {
  constructor(room, ids) {
    this.room = room;
    this.playerIds = [...ids];
    this.track = Math.floor(Math.random() * TRACK_COUNT);
    this.cars = new Map(); // id -> [x, y, angle, progression, altitude (m)]
    this.finished = []; // { id, time }
    this.startAt = 0;
    this.over = false;
    this.oils = new Map(); // flaques d'huile posées : id -> [x, y, altitude]
    this.oilSeq = 0;
    // Même personnage que dans l'Arène : apparence de l'écran Personnage, et sa couleur (kart + veste)
    // si personne ne l'a déjà prise, sinon la première libre.
    this.looks = {};
    this.colors = {};
    const taken = new Set();
    this.playerIds.forEach((id, i) => {
      const look = sanitizeLook(room.lookOf?.(id));
      let color = look.couleur;
      if (taken.has(color)) color = [...JACKET_COLORS.keys()].find((c) => !taken.has(c)) ?? i % JACKET_COLORS.length;
      taken.add(color);
      this.looks[id] = look;
      this.colors[id] = color;
    });
  }

  start() {
    this.startAt = Date.now() + COUNTDOWN_MS;
    for (const id of this.playerIds) this.sendInit(id);
    this.tick = setInterval(() => this.broadcastCars(), TICK_MS);
    this.maxTimer = setTimeout(() => this.end(), COUNTDOWN_MS + MAX_RACE_MS);
  }

  sendInit(id) {
    this.room.gsend(id, {
      type: 'init',
      track: this.track,
      laps: LAPS,
      grid: this.playerIds,
      names: Object.fromEntries(this.playerIds.map((p) => [p, this.room.nameOf(p)])),
      looks: this.looks,
      colors: this.colors,
      startIn: this.startAt - Date.now(),
      me: this.cars.get(id) || null,
      finished: this.finished.map((f) => ({ id: f.id, time: f.time })),
      oils: [...this.oils].map(([oid, [x, y, z]]) => [oid, x, y, z]),
    });
  }

  broadcastCars() {
    if (this.cars.size === 0) return;
    const c = [];
    for (const [id, s] of this.cars) c.push([id, ...s]);
    this.room.gbroadcast({ type: 'cars', c });
  }

  onMessage(id, d) {
    if (this.over) return;
    if (d.a === 'pos') {
      const x = num(d.x, -1e5, 1e5), y = num(d.y, -1e5, 1e5), a = num(d.ang, -1e3, 1e3), p = num(d.p, 0, LAPS + 1);
      if (x === null || y === null || a === null || p === null) return;
      const z = num(d.z, -50, 60) ?? 0; // altitude (ponts, sauts) : facultative, bornée
      this.cars.set(id, [Math.round(x), Math.round(y), Math.round(a * 100) / 100, Math.round(p * 1000) / 1000, Math.round(z * 10) / 10]);
      return;
    }
    // Objets des cubes surprise : le serveur ne fait que relayer.
    if (d.a === 'oil') {
      const x = num(d.x, -1e5, 1e5), y = num(d.y, -1e5, 1e5);
      if (x === null || y === null) return;
      const z = Math.round((num(d.z, -50, 60) ?? 0) * 10) / 10;
      const oid = ++this.oilSeq;
      this.oils.set(oid, [Math.round(x), Math.round(y), z]);
      if (this.oils.size > 24) this.oils.delete(this.oils.keys().next().value);
      this.room.gbroadcast({ type: 'oil', id: oid, x: Math.round(x), y: Math.round(y), z, by: id });
      return;
    }
    if (d.a === 'oilHit') {
      if (this.oils.delete(d.id)) this.room.gbroadcast({ type: 'oilGone', id: d.id });
      return;
    }
    if (d.a === 'zap') {
      const now = Date.now();
      if (now - (this.lastZap?.get(id) || 0) < 3000) return;
      (this.lastZap ||= new Map()).set(id, now);
      this.room.gbroadcast({ type: 'zap', from: id, name: this.room.nameOf(id) });
      return;
    }
    // Bombe à retardement : on la refile à un kart qu'on touche. Le serveur vérifie que les deux
    // karts sont bien proches, que la cible est en course, et limite la cadence.
    if (d.a === 'bomb') {
      const to = d.to;
      if (to === id || !this.playerIds.includes(to) || !this.room.players.has(to)) return;
      if (this.finished.some((f) => f.id === to)) return;
      const now = Date.now();
      if (now - (this.lastBomb?.get(id) || 0) < 1000) return;
      const a = this.cars.get(id), b = this.cars.get(to);
      if (!a || !b || Math.hypot(a[0] - b[0], a[1] - b[1]) > 160) return;
      (this.lastBomb ||= new Map()).set(id, now);
      const t = Math.round((num(d.t, 2.5, 6) ?? 4) * 10) / 10;
      this.room.gbroadcast({ type: 'bomb', from: id, to, t, name: this.room.nameOf(id), toName: this.room.nameOf(to) });
      return;
    }
    if (d.a === 'finish') {
      if (this.finished.some((f) => f.id === id)) return;
      const time = Date.now() - this.startAt;
      if (time < 15000) return; // impossible de finir aussi vite
      this.finished.push({ id, time });
      const place = this.finished.length;
      this.room.gbroadcast({ type: 'finish', id, name: this.room.nameOf(id), place, time });
      if (place === 1) this.finishTimer = setTimeout(() => this.end(), FINISH_WAIT_MS);
      this.checkAllDone();
    }
  }

  checkAllDone() {
    const racing = this.playerIds.filter((id) => this.room.players.has(id) && !this.finished.some((f) => f.id === id));
    if (racing.length === 0) setTimeout(() => this.end(), 2500);
  }

  end() {
    if (this.over) return;
    this.over = true;
    const fmt = (ms) => (ms / 1000).toFixed(2).replace('.', ',') + ' s';
    const rest = this.playerIds
      .filter((id) => this.room.players.has(id) && !this.finished.some((f) => f.id === id))
      .sort((a, b) => (this.cars.get(b)?.[3] ?? 0) - (this.cars.get(a)?.[3] ?? 0));
    const results = [
      ...this.finished.map((f) => ({ name: this.room.nameOf(f.id), info: fmt(f.time) })),
      ...rest.map((id) => ({ name: this.room.nameOf(id), info: 'pas fini' })),
    ];
    this.room.endGame(results);
  }

  onRejoin(id) { this.sendInit(id); }

  onLeave(id) {
    this.cars.delete(id);
    if (!this.over && this.finished.length > 0) this.checkAllDone();
  }

  destroy() {
    this.over = true;
    clearInterval(this.tick);
    clearTimeout(this.maxTimer);
    clearTimeout(this.finishTimer);
  }
}

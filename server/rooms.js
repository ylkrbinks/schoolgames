// Gestion des parties : codes à 5 chiffres, joueurs, hôte, lancement des jeux.
import { GAMES } from './games/index.js';

const rooms = new Map(); // code -> Room
const MAX_PLAYERS = 8;
const MAX_ROOMS = 5000;
const GRACE_MS = 20000; // temps laissé à un joueur déconnecté pour revenir
const AUTO_START_MS = 15000; // partie rapide : lancement automatique
const READY_MS = 5000; // tout le monde est prêt : compte à rebours avant le lancement
const CHAT_KEEP = 30; // derniers messages du salon gardés pour ceux qui arrivent

// Options d'un jeu (ex. Arène : mode et carte), choisies par l'hôte dans le salon.
function defaultOptions(gameId) {
  const def = GAMES[gameId];
  const o = {};
  for (const d of def.options ?? []) o[d.key] = d.choices[0][0];
  return def.fixOptions ? def.fixOptions(o, null) : o;
}
function limitsOf(gameId, options) {
  const def = GAMES[gameId];
  return def.limits ? def.limits(options) : { min: def.min, max: def.max };
}

const cleanName = (n) => String(n ?? '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
// Apparence du personnage (Arène, skins.js) : quelques petits numéros. Chaque jeu revérifie ce qui le concerne.
function cleanLook(l) {
  const out = {};
  if (!l || typeof l !== 'object' || Array.isArray(l)) return out;
  for (const [k, v] of Object.entries(l).slice(0, 10)) if (/^[a-z]{1,10}$/.test(k) && Number.isInteger(v) && v >= -1 && v < 100) out[k] = v;
  return out;
}
const cleanLevel = (l) => (Number.isInteger(l) && l >= 1 && l <= 999 ? l : 1);
const cleanChat = (t) => String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
const randomId = () => Math.random().toString(36).slice(2, 10);

function newCode() {
  for (;;) {
    const code = String(10000 + Math.floor(Math.random() * 90000));
    if (!rooms.has(code)) return code;
  }
}

class Room {
  constructor(code) {
    this.code = code;
    this.players = new Map(); // id -> { id, token, name, ws, connected, timer }
    this.hostId = null;
    this.gameId = 'cartes';
    this.options = defaultOptions('cartes');
    this.game = null;
    this.results = null;
    this.public = false; // partie rapide : ouverte à tous, lancement automatique
    this.autoAt = 0;
    this.autoTimer = null;
    this.autoKind = null; // 'auto' (partie rapide, 15 s) ou 'ready' (tout le monde est prêt, 5 s)
    this.chat = []; // [{ id, name, text } | { sys: true, text }]
  }

  // --- envoi de messages ---
  send(p, msg) {
    if (p && p.ws && p.ws.readyState === 1) p.ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  broadcast(msg) {
    const s = JSON.stringify(msg);
    for (const p of this.players.values()) this.send(p, s);
  }
  // Messages propres au jeu en cours (enveloppe { t: 'g', d: ... })
  gsend(id, data) { this.send(this.players.get(id), { t: 'g', d: data }); }
  gbroadcast(data) { this.broadcast({ t: 'g', d: data }); }
  nameOf(id) { return this.players.get(id)?.name ?? '???'; }
  lookOf(id) { return this.players.get(id)?.look ?? {}; }
  teamOf(id) { return this.players.get(id)?.team ?? -1; }
  isConnected(id) { return !!this.players.get(id)?.connected; }

  state() {
    return {
      t: 'room',
      code: this.code,
      hostId: this.hostId,
      gameId: this.gameId,
      options: this.options,
      optionDefs: optionDefs(this.gameId, this.options, this.public),
      limits: limitsOf(this.gameId, this.options),
      playing: !!this.game,
      gamePlayers: this.game ? this.game.playerIds : [],
      results: this.results,
      public: this.public,
      autoAt: this.autoAt ? this.autoAt - Date.now() : 0, // ms avant le lancement automatique
      players: [...this.players.values()].map((p) => ({ id: p.id, name: p.name, connected: p.connected, look: p.look, level: p.level, ready: p.ready, team: p.team })),
    };
  }
  sync() { this.scheduleAuto(); this.broadcast(this.state()); }
  connectedCount() { return [...this.players.values()].filter((p) => p.connected).length; }

  // Lancement automatique :
  // - tout le monde est prêt (au moins 2 en partie rapide) : compte à rebours de 5 s ;
  // - partie rapide : dès qu'on est au moins 2, la partie se lance toute seule après 15 s (l'hôte peut lancer avant).
  scheduleAuto() {
    const here = [...this.players.values()].filter((p) => p.connected);
    const n = here.length;
    const { min, max } = limitsOf(this.gameId, this.options);
    const fits = !this.game && n >= Math.max(1, min) && n <= max;
    const ready = fits && here.every((p) => p.ready) && (!this.public || n >= 2);
    const kind = ready ? 'ready' : this.public && fits && n >= 2 ? 'auto' : null;
    if (this.autoTimer && kind === this.autoKind) return;
    clearTimeout(this.autoTimer);
    this.autoTimer = null;
    this.autoAt = 0;
    this.autoKind = kind;
    if (!kind) return;
    const ms = kind === 'ready' ? READY_MS : AUTO_START_MS;
    this.autoAt = Date.now() + ms;
    this.autoTimer = setTimeout(() => { this.autoTimer = null; this.autoAt = 0; this.autoKind = null; if (!this.game) this.start(this.hostId); }, ms);
  }
  // Chat du salon (aussi les petites annonces : untel a rejoint, est parti)
  say(line) {
    this.chat.push(line);
    if (this.chat.length > CHAT_KEEP) this.chat.shift();
    this.broadcast({ t: 'chat', line });
  }
  unready() { for (const p of this.players.values()) p.ready = false; }

  // --- joueurs ---
  attach(ws, name, token, look, level) {
    let p = [...this.players.values()].find((x) => x.token === token);
    if (p) {
      // Le joueur revient (rechargement de page, wifi coupé...)
      clearTimeout(p.timer);
      if (p.ws && p.ws !== ws) { const old = p.ws; p.ws = null; try { old.close(4000, 'remplacé'); } catch {} }
    } else {
      if (this.players.size >= MAX_PLAYERS) return { error: 'La partie est pleine (8 joueurs max).' };
      p = { id: randomId(), token, ready: false, team: -1, lastChat: 0 };
      this.players.set(p.id, p);
      this.say({ sys: true, text: `${name} a rejoint le salon` });
      if (!this.hostId) this.hostId = p.id;
    }
    p.name = name;
    p.look = cleanLook(look);
    p.level = cleanLevel(level);
    p.ws = ws;
    p.connected = true;
    return { player: p };
  }

  disconnect(p) {
    p.connected = false;
    p.ws = null;
    clearTimeout(p.timer);
    p.timer = setTimeout(() => this.remove(p.id), GRACE_MS);
    this.game?.onDisconnect?.(p.id);
    this.sync();
  }

  remove(id) {
    const p = this.players.get(id);
    if (!p) return;
    clearTimeout(p.timer);
    this.players.delete(id);
    if (this.players.size) this.say({ sys: true, text: `${p.name} est parti` });
    if (this.players.size === 0) {
      clearTimeout(this.autoTimer);
      this.game?.destroy?.();
      rooms.delete(this.code);
      return;
    }
    if (this.hostId === id) {
      const next = [...this.players.values()].find((x) => x.connected) || [...this.players.values()][0];
      this.hostId = next.id;
    }
    this.game?.onLeave?.(id);
    this.sync();
  }

  // --- jeux ---
  start(byId) {
    if (byId !== this.hostId || this.game) return;
    const def = GAMES[this.gameId];
    const ids = [...this.players.values()].filter((p) => p.connected).map((p) => p.id);
    const { min, max } = limitsOf(this.gameId, this.options);
    if (ids.length < min) return { error: `Il faut au moins ${min} joueurs pour ${def.name}.` };
    if (ids.length > max) return { error: `${def.name} se joue à ${max} joueurs maximum dans ce mode.` };
    this.results = null;
    this.unready();
    this.game = new def.Game(this, ids, { ...this.options });
    this.broadcast({ t: 'start', gameId: this.gameId });
    this.sync();
    this.game.start();
  }

  // Appelé par un jeu quand il est terminé. results = [{ name, info }] du 1er au dernier.
  endGame(results) {
    if (!this.game) return;
    this.game.destroy?.();
    this.game = null;
    this.results = results ? { gameId: this.gameId, lines: results } : null;
    this.broadcast({ t: 'end' });
    this.sync();
  }
}

// Options du jeu proposées dans le salon (certaines dépendent des autres : Arène, cartes selon le mode)
// Partie rapide (salon public) : pas les options réservées aux salons privés (ordinateurs de Chromo)
function optionDefs(gameId, options, isPublic = false) {
  const g = GAMES[gameId];
  const defs = g.optionsFor?.(options ?? {}) ?? g.options ?? [];
  return isPublic ? defs.filter((d) => !d.privateOnly) : defs;
}

export function handleConnection(ws) {
  let room = null;
  let player = null;
  let budget = 120; // anti-spam : 120 messages max par seconde
  const refill = setInterval(() => { budget = 120; }, 1000);

  const reply = (msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
  const error = (msg) => reply({ t: 'error', msg });

  function enter(r, name, token, msg) {
    const res = r.attach(ws, name, token, msg.look, msg.level);
    if (res.error) return error(res.error);
    room = r;
    player = res.player;
    reply({ t: 'joined', code: r.code, you: player.id });
    reply({ t: 'chat', lines: r.chat });
    r.sync();
    if (r.game && r.game.playerIds.includes(player.id)) {
      reply({ t: 'start', gameId: r.gameId });
      r.game.onRejoin?.(player.id);
    }
  }

  ws.on('message', (raw) => {
    if (--budget < 0) return;
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg.t !== 'string') return;

    switch (msg.t) {
      case 'create':
      case 'join': {
        if (room) return;
        const name = cleanName(msg.name);
        const token = String(msg.token ?? '').slice(0, 40);
        if (!name) return error('Choisis un pseudo.');
        if (token.length < 8) return error('Erreur de connexion, recharge la page.');
        if (msg.t === 'create') {
          if (rooms.size >= MAX_ROOMS) return error('Trop de parties en cours, réessaie plus tard.');
          const r = new Room(newCode());
          rooms.set(r.code, r);
          enter(r, name, token, msg);
        } else {
          const r = rooms.get(String(msg.code ?? '').trim());
          if (!r) return error("Aucune partie avec ce code. Vérifie les 5 chiffres.");
          enter(r, name, token, msg);
        }
        return;
      }
      case 'quick': {
        // Partie rapide : on rejoint une partie publique de ce jeu qui attend des joueurs, sinon on en ouvre une.
        if (room) return;
        const name = cleanName(msg.name);
        const token = String(msg.token ?? '').slice(0, 40);
        if (!name) return error('Choisis un pseudo.');
        if (token.length < 8) return error('Erreur de connexion, recharge la page.');
        if (!GAMES[msg.gameId]) return;
        // Options voulues (Arène : mode, carte ; « x » = n'importe quelle carte), vérifiées contre la liste du jeu
        const valid = (defs, key, v) => v != null && defs.find((d) => d.key === key)?.choices.some((c) => c[0] === String(v));
        const want = {};
        const base = GAMES[msg.gameId].options ?? [];
        if (base.some((d) => d.key === 'mode')) want.mode = valid(base, 'mode', msg.options?.mode) ? String(msg.options.mode) : valid(base, 'mode', 'ffa') ? 'ffa' : defaultOptions(msg.gameId).mode; // Arène : chacun pour soi par défaut
        // la carte doit convenir au mode (taille)
        if (valid(optionDefs(msg.gameId, want), 'map', msg.options?.map)) want.map = String(msg.options.map);
        const fits = (r) => Object.entries(want).every(([k, v]) => r.options?.[k] === v);
        const open = [...rooms.values()]
          .filter((r) => r.public && r.gameId === msg.gameId && !r.game && fits(r) && r.connectedCount() < limitsOf(r.gameId, r.options).max)
          .sort((a, b) => b.connectedCount() - a.connectedCount())[0];
        if (open) return enter(open, name, token, msg);
        if (rooms.size >= MAX_ROOMS) return error('Trop de parties en cours, réessaie plus tard.');
        const r = new Room(newCode());
        r.public = true;
        r.gameId = msg.gameId;
        r.options = defaultOptions(msg.gameId);
        const fix = GAMES[msg.gameId].fixOptions;
        if (want.mode) { r.options.mode = want.mode; if (fix) r.options = fix(r.options, 'mode'); }
        if (want.map) r.options.map = want.map;
        else if (want.mode && GAMES[msg.gameId].randomMap) r.options.map = GAMES[msg.gameId].randomMap(want.mode); // carte au hasard parmi celles du mode
        rooms.set(r.code, r);
        enter(r, name, token, msg);
        return;
      }
      case 'ping':
        return reply({ t: 'pong' });
    }

    if (!room || !player || room.players.get(player.id) !== player) return;

    switch (msg.t) {
      case 'leave': {
        const r = room;
        room = null;
        r.remove(player.id);
        player = null;
        reply({ t: 'left' });
        break;
      }
      case 'select':
        if (player.id === room.hostId && !room.game && !room.public && GAMES[msg.gameId]) {
          if (room.gameId !== msg.gameId) { room.options = defaultOptions(msg.gameId); room.unready(); } // autre jeu : chacun revalide
          room.gameId = msg.gameId;
          room.sync();
        }
        break;
      case 'opt': {
        const defs = optionDefs(room.gameId, room.options, room.public);
        const d = defs.find((x) => x.key === msg.key);
        if (player.id !== room.hostId || room.game || !d) break;
        const v = String(msg.value);
        if (!d.choices.some((c) => c[0] === v)) break;
        const fix = GAMES[room.gameId].fixOptions;
        room.options = { ...room.options, [d.key]: v };
        if (fix) room.options = fix(room.options, d.key);
        room.unready(); // le mode ou la carte a changé : chacun revalide
        room.sync();
        break;
      }
      case 'start': {
        const res = room.start(player.id);
        if (res?.error) error(res.error);
        break;
      }
      case 'ready':
        if (room.game) break;
        player.ready = !!msg.on;
        room.sync();
        break;
      case 'team': {
        // Équipe voulue (-1 = au hasard), s'il reste de la place ; le jeu la respecte (assignTeams, shared.js)
        const t = Number(msg.team);
        if (room.game || ![-1, 0, 1].includes(t)) break;
        const cap = Math.ceil(limitsOf(room.gameId, room.options).max / 2);
        if (t >= 0 && [...room.players.values()].filter((p) => p !== player && p.team === t).length >= cap) break;
        player.team = t;
        room.sync();
        break;
      }
      case 'chat': {
        const text = cleanChat(msg.text);
        const now = Date.now();
        if (!text || now - player.lastChat < 700) break; // pas plus d'un message toutes les 0,7 s
        player.lastChat = now;
        room.say({ id: player.id, name: player.name, text });
        break;
      }
      case 'stop':
        // « Quitter avec le groupe » : tout le monde revient au salon (partie rapide : seulement l'hôte,
        // ou le dernier joueur encore connecté, par exemple quand l'hôte vient de partir).
        if (room.game && (player.id === room.hostId || !room.public || room.connectedCount() <= 1)) room.endGame(null);
        break;
      case 'g':
        if (room.game && room.game.playerIds.includes(player.id)) room.game.onMessage(player.id, msg.d || {});
        break;
    }
  });

  ws.on('close', () => {
    clearInterval(refill);
    if (room && player && player.ws === ws) room.disconnect(player);
  });
}

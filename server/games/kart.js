// Turbo (Ponpoko Kart) : course de karts en 3D, 1 à 8 joueurs, complétée par l'ordinateur, 3 tours.
// Déroulement : chacun choisit son personnage et vote pour un circuit, chargement, départ commun, arrivée.
// Chaque navigateur calcule son propre kart ; un seul (« pilote ») calcule aussi ceux de l'ordinateur.
// Le serveur vérifie les positions et la progression, décide des arrivées et relaie le reste.
export const PERSOS = { tanuki: 'Tanuki', kitsune: 'Renard', neko: 'Chat', shiba: 'Shiba', usagi: 'Lapin', kappa: 'Kappa', tengu: 'Tengu', oni: 'Oni' };
export const CIRCUITS = { inaka: 1090, sakura: 1400, matsuri: 950 }; // longueur en mètres (corde des points du tracé)
export const VITESSES = ['50cc', '100cc', '150cc'];
export const TOURS = 3;
const KARTS = 8;
const TICK_MS = 50;
const CHOIX_MS = 45000; // seul : pas de limite
const CHARGE_MS = 40000; // on n'attend pas plus longtemps un ordinateur lent
const INTRO_MS = 5000; // survol du circuit une fois tout le monde prêt
const DECOMPTE_MS = 3000;
const FIN_MS = 30000; // après le 1er joueur arrivé
const COURSE_MS = 8 * 60000;
// Anti-triche : vitesse maximale honnête ≈ 49 m/s (150cc, étoile et turbo cumulés), plus 20 % de marge.
export const V_MAX = 60;
const AVANCE_MAX = 90; // mètres d'un coup après un blocage du réseau
const OBJETS = new Set(['piege', 'tir', 'bassine', 'fin']);

const nb = (v, max) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;
const vec = (v, max) => Array.isArray(v) && v.length === 3 && v.every((n) => nb(n, max));
const melange = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const hasard = (a) => a[Math.floor(Math.random() * a.length)];
const temps = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(2).padStart(5, '0')}`.replace('.', ',');
// le plus voté ; à égalité, tirage au sort
function majorite(votes, choix) {
  const n = (c) => votes.filter((v) => v === c).length;
  const max = Math.max(...choix.map(n));
  return hasard(choix.filter((c) => n(c) === max));
}

// État d'un kart : [id, x, y, z, cap, vx, vy, vz, drapeaux, volant, progression (m), tour, s]
const BORNES = [2000, 2000, 2000, 1000, 120, 120, 120, 65535, 1, 20000, 10, 20000];
export const etatValide = (e) => Array.isArray(e) && e.length === 13 && typeof e[0] === 'string' && BORNES.every((max, i) => nb(e[i + 1], max));

export class KartGame {
  constructor(room, ids, options = {}) {
    this.room = room;
    this.playerIds = [...ids];
    this.avecOrdis = options.bots !== 'non';
    this.phase = 'choix';
    this.choix = {}; // id -> { perso, circuit, cc }
    this.karts = new Map(); // id -> { id, nom, perso, bot, etat, tours, avance, vu, temps }
    this.prets = new Set();
    this.caches = new Set(); // onglets en arrière-plan : leur navigateur ne calcule plus rien
    this.over = false;
  }

  humains() { return this.playerIds.filter((id) => this.room.isConnected(id)); }
  seul() { return this.playerIds.length === 1; }
  ecoule() { return (Date.now() - this.go) / 1000; }

  start() {
    this.finChoix = this.seul() ? 0 : Date.now() + CHOIX_MS;
    if (this.finChoix) this.minuteur = setTimeout(() => this.lancer(), CHOIX_MS);
    this.envoyerChoix();
  }
  etatChoix() {
    return { type: 'choix', reste: this.finChoix ? Math.max(0, this.finChoix - Date.now()) : 0, faits: Object.keys(this.choix), total: this.humains().length };
  }
  envoyerChoix() { this.room.gbroadcast(this.etatChoix()); }
  verifierChoix() {
    if (this.phase === 'choix' && this.humains().length && this.humains().every((id) => this.choix[id])) this.lancer();
  }

  // ---------- chargement ----------
  lancer() {
    if (this.phase !== 'choix' || this.over) return;
    clearTimeout(this.minuteur);
    this.phase = 'charge';
    const votes = Object.values(this.choix);
    this.circuit = majorite(votes.map((v) => v.circuit), Object.keys(CIRCUITS));
    this.cc = majorite(votes.map((v) => v.cc), VITESSES);
    const joueurs = this.playerIds.map((id) => ({ id, nom: this.room.nameOf(id), perso: this.choix[id]?.perso ?? hasard(Object.keys(PERSOS)), bot: false }));
    const pris = new Set(joueurs.map((j) => j.perso));
    const libres = melange(Object.keys(PERSOS)).sort((a, b) => pris.has(a) - pris.has(b));
    const ordis = this.avecOrdis ? libres.slice(0, KARTS - joueurs.length).map((perso, i) => ({ id: `ordi${i}`, nom: PERSOS[perso], perso, bot: true })) : [];
    for (const k of melange([...joueurs, ...ordis])) this.karts.set(k.id, { ...k, etat: null, avance: 0, vu: 0, temps: null });
    this.choisirPilote();
    this.room.gbroadcast(this.infos());
    this.minuteur = setTimeout(() => this.depart(), CHARGE_MS);
  }
  infos() {
    return {
      type: 'course', circuit: this.circuit, cc: this.cc, tours: TOURS, pilote: this.pilote,
      karts: [...this.karts.values()].map((k) => ({ id: k.id, nom: k.nom, perso: k.perso, bot: k.bot, temps: k.temps })),
    };
  }
  // Le navigateur qui conduit les ordinateurs : l'hôte si possible, sinon un joueur dont l'onglet est visible
  choisirPilote() {
    const la = this.humains();
    const bon = (id) => la.includes(id) && !this.caches.has(id);
    if (this.pilote && bon(this.pilote)) return;
    const suivant = [this.room.hostId, ...la].find(bon) ?? la[0] ?? null;
    if (suivant === this.pilote) return;
    this.pilote = suivant;
    if (this.phase === 'course') this.room.gbroadcast({ type: 'pilote', id: suivant });
  }
  verifierPrets() {
    if (this.phase !== 'charge' || !this.humains().every((id) => this.prets.has(id)) || this.introLancee) return;
    this.introLancee = true;
    clearTimeout(this.minuteur);
    this.minuteur = setTimeout(() => this.depart(), INTRO_MS);
  }

  // ---------- course ----------
  depart() {
    if (this.phase !== 'charge' || this.over) return;
    clearTimeout(this.minuteur);
    this.phase = 'course';
    this.go = Date.now() + DECOMPTE_MS;
    for (const k of this.karts.values()) k.vu = this.go;
    this.room.gbroadcast({ type: 'depart', dans: DECOMPTE_MS });
    this.tick = setInterval(() => this.diffuser(), TICK_MS);
    this.minuteurFin = setTimeout(() => this.finir(), COURSE_MS);
  }
  diffuser() {
    const e = [];
    for (const k of this.karts.values()) if (k.neuf) { e.push(k.etat); k.neuf = false; }
    if (e.length) this.room.gbroadcast({ type: 'etats', e });
  }
  // Un joueur ne parle que pour son kart ; le pilote, aussi pour ceux de l'ordinateur
  peutConduire(id, kartId) {
    const k = this.karts.get(kartId);
    return !!k && (kartId === id || (k.bot && id === this.pilote));
  }
  recevoirEtats(id, liste) {
    if (!Array.isArray(liste) || Date.now() < this.go) return;
    for (const e of liste.slice(0, KARTS)) {
      if (!etatValide(e) || !this.peutConduire(id, e[0])) continue;
      const k = this.karts.get(e[0]);
      const now = Date.now();
      // réserve de distance : elle se remplit à la vitesse maximale permise, chaque avancée la consomme
      k.reserve = Math.min(AVANCE_MAX, (k.reserve ?? AVANCE_MAX) + (V_MAX * (now - k.vu)) / 1000);
      k.vu = now;
      const progres = e[10] - k.avance;
      if (progres > k.reserve) { k.avance += k.reserve; k.reserve = 0; continue; } // rattrape à la vitesse permise après un blocage
      if (progres > 0) { k.reserve -= progres; k.avance = e[10]; }
      k.etat = e;
      k.neuf = true;
    }
  }
  recevoirArrivee(id, m) {
    const k = this.karts.get(m.id);
    if (!k || k.temps != null || !this.peutConduire(id, m.id)) return;
    if (k.avance < CIRCUITS[this.circuit] * TOURS - AVANCE_MAX) return; // pas assez de distance vue par le serveur
    const vrai = this.ecoule();
    // le temps du joueur est plus juste que celui du réseau, s'il reste crédible
    k.temps = nb(m.t, 3600) && Math.abs(m.t - vrai) < 2 ? m.t : vrai;
    this.room.gbroadcast({ type: 'arrivee', id: k.id, t: k.temps });
    if (!k.bot && !this.fin) this.fin = setTimeout(() => this.finir(), FIN_MS);
    this.verifierFin();
  }
  recevoirObjet(id, m) {
    const o = m.o;
    if (!o || typeof o !== 'object' || !OBJETS.has(o.k) || !this.peutConduire(id, o.by)) return;
    if (o.k !== 'bassine' && (typeof o.id !== 'string' || o.id.length > 40)) return;
    if (o.k === 'fin') { this.relayer(id, { type: 'objet', o: { k: 'fin', by: o.by, id: o.id } }); return; }
    // cadence : 5 objets d'avance au plus, puis un toutes les 2 s
    const k = this.karts.get(o.by), now = Date.now();
    k.objets = Math.min(5, (k.objets ?? 5) + (now - (k.objetVu ?? now)) / 2000);
    k.objetVu = now;
    if (k.objets < 1) return;
    let propre;
    if (o.k === 'bassine') {
      const devant = [...this.karts.values()].filter((x) => x !== k && x.temps == null && x.avance > k.avance).map((x) => x.id);
      propre = { k: 'bassine', by: o.by, c: devant };
    } else {
      if (!vec(o.p, 2000) || !vec(o.v, 120)) return;
      propre = { k: o.k, by: o.by, id: o.id, p: o.p, v: o.v };
      if (o.k === 'piege') propre.air = !!o.air;
      else { propre.t = o.t === 'shuriken' ? 'shuriken' : 'daruma'; propre.c = this.karts.has(o.c) ? o.c : null; }
    }
    k.objets -= 1;
    this.relayer(id, { type: 'objet', o: propre });
  }
  relayer(id, msg) { for (const p of this.playerIds) if (p !== id) this.room.gsend(p, msg); }

  // ---------- arrivée ----------
  verifierFin() {
    if (this.phase !== 'course' || this.terminee) return;
    if (this.humains().some((id) => { const k = this.karts.get(id); return k && !k.bot && k.temps == null; })) return;
    this.terminee = true;
    this.minuteurFin2 = setTimeout(() => this.finir(), 4500); // le temps de voir l'arrivée
  }
  finir() {
    if (this.over) return;
    // un ordinateur presque arrivé reçoit le temps qu'il aurait fait à son allure
    const t = this.ecoule(), total = CIRCUITS[this.circuit] * TOURS;
    for (const k of this.karts.values()) if (k.bot && k.temps == null && k.avance > total / 2) k.temps = Math.max(t, (t * total) / k.avance);
    const rang = [...this.karts.values()].sort((a, b) => (a.temps ?? Infinity) - (b.temps ?? Infinity) || b.avance - a.avance);
    this.room.endGame(rang.map((k) => ({ name: k.bot ? `${k.nom} (ordi)` : k.nom, info: k.temps == null ? 'Pas arrivé' : temps(k.temps) })));
  }

  onMessage(id, m) {
    if (this.over || !m) return;
    if (m.type === 'choix' && this.phase === 'choix') {
      if (!Object.hasOwn(PERSOS, m.perso) || !Object.hasOwn(CIRCUITS, m.circuit) || !VITESSES.includes(m.cc)) return;
      this.choix[id] = { perso: m.perso, circuit: m.circuit, cc: m.cc };
      this.envoyerChoix();
      this.verifierChoix();
    } else if (m.type === 'pret' && this.phase === 'charge') { this.prets.add(id); this.verifierPrets(); }
    else if (m.type === 'passer' && this.seul() && this.introLancee) this.depart();
    else if (m.type === 'cache') { this.caches[m.on ? 'add' : 'delete'](id); this.choisirPilote(); }
    else if (this.phase !== 'course') return;
    else if (m.type === 'etats') this.recevoirEtats(id, m.e);
    else if (m.type === 'arrivee') this.recevoirArrivee(id, m);
    else if (m.type === 'objet') this.recevoirObjet(id, m);
  }

  onRejoin(id) {
    this.caches.delete(id);
    if (this.phase === 'choix') { this.room.gsend(id, this.etatChoix()); return; }
    const reprise = this.phase === 'course' ? { t: this.ecoule(), etats: [...this.karts.values()].filter((k) => k.etat).map((k) => k.etat) } : null;
    this.choisirPilote();
    this.room.gsend(id, { ...this.infos(), reprise });
  }
  onDisconnect() { this.choisirPilote(); this.verifierChoix(); this.verifierPrets(); this.verifierFin(); }
  onLeave(id) {
    delete this.choix[id];
    this.playerIds = this.playerIds.filter((p) => p !== id);
    const k = this.karts.get(id);
    if (k && k.temps == null) { k.bot = true; this.room.gbroadcast({ type: 'ordi', id }); } // l'ordinateur termine sa course
    this.onDisconnect();
  }

  destroy() {
    this.over = true;
    clearInterval(this.tick);
    for (const t of [this.minuteur, this.minuteurFin, this.minuteurFin2, this.fin]) clearTimeout(t);
  }
}

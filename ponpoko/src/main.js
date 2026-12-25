// Point d'entrée : relie la course au site (public/js/games/kart.js) et au serveur (server/games/kart.js).
import { Game } from './core/Game.js';
import { STAGES } from './stages/index.js';
import { runMenus } from './core/Menus.js';
import { CHARACTERS } from './kart/characters.js';
import { createKartModel } from './kart/KartModel.js';
import { createGlider } from './kart/Glider.js';
import * as itemModels from './items/itemModels.js';
import { UI } from './ui/UI.js';
import { GameAudio } from './audio/Audio.js';

const el = (cls) => { const e = document.createElement('div'); e.className = cls; document.body.append(e); return e; };

// lien : { moi, envoyer(message), quitter(), pleinEcran() }
window.monterKart = (lien) => {
  const ui = new UI(document.body);
  const audio = new GameAudio();
  try { audio.setVolume({ master: JSON.parse(localStorage.getItem('ui-volume')).master }); } catch { /* volume jamais réglé sur le site */ }
  const game = new Game(document.getElementById('app'), { link: lien, ui, audio, stages: STAGES, characters: CHARACTERS, kartApi: { createKartModel, createGlider }, itemApi: itemModels });
  window.__game = game; // pour les tests automatiques
  const info = el('choix-info');
  let menu = null, echeance = 0, choisi = false;

  // le son ne démarre qu'après une touche ou un clic (règle des navigateurs)
  const debloquer = () => {
    audio.unlock();
    removeEventListener('pointerdown', debloquer, true);
    removeEventListener('keydown', debloquer, true);
  };
  addEventListener('pointerdown', debloquer, true);
  addEventListener('keydown', debloquer, true);
  document.addEventListener('visibilitychange', () => lien.envoyer({ type: 'cache', on: document.hidden }));

  const minuterie = setInterval(() => {
    if (!menu) return clearInterval(minuterie);
    const s = Math.ceil((echeance - performance.now()) / 1000);
    info.textContent = echeance && !choisi ? `${Math.max(0, s)} s pour choisir` : '';
    if (echeance && s <= 1) menu.done();
  }, 250);

  async function charger(m) {
    menu?.close();
    menu = null;
    info.remove();
    const def = STAGES.find((s) => s.id === m.circuit);
    const recuA = performance.now();
    ui.showLoading('Préparation du circuit…', { title: def.name });
    audio.stopMusic({ fadeOut: 0.4 });
    if (m.reprise) game.goAt = recuA - m.reprise.t * 1000; // retour en cours de partie
    await game.loadRace({ courseId: m.circuit, difficulty: m.cc, laps: m.tours, karts: m.karts, pilot: m.pilote === lien.moi });
    const race = game.race;
    for (const e of m.reprise?.etats ?? []) {
      const k = race.kart(e[0]);
      if (!k) continue;
      if (k.remote) k.unpack(e, performance.now());
      else { k.place(e[12], 0); k.raceDist = e[10]; k.lapCount = e[11]; }
    }
    for (const k of m.karts) if (k.temps != null) race.finishFromServer(k.id, k.temps);
    const attente = file;
    file = null;
    attente.forEach(message);
    ui.hideLoading();
  }

  let file = []; // messages de course reçus pendant le chargement
  function message(m) {
    if (m.type === 'choix') {
      echeance = m.reste ? performance.now() + m.reste : 0;
      menu ||= runMenus(game, {
        ui, audio, characters: CHARACTERS, stages: STAGES,
        onDone: (c) => { choisi = true; lien.envoyer({ type: 'choix', ...c }); if (m.total > 1) ui.showLoading('On attend les autres joueurs'); },
      });
      if (m.faits.includes(lien.moi) && !choisi) { choisi = true; ui.showLoading('On attend les autres joueurs'); } // page rechargée
    } else if (m.type === 'course') charger(m);
    else if (m.type === 'depart') game.startAt(performance.now() + m.dans);
    else if (file) file.push(m);
    else if (m.type === 'etats') {
      const now = performance.now();
      for (const e of m.e) { const k = game.race.kart(e[0]); if (k?.remote) k.unpack(e, now); }
    } else if (m.type === 'objet') game.race.items.receive(m.o);
    else if (m.type === 'arrivee') game.race.finishFromServer(m.id, m.t);
    else if (m.type === 'pilote') game.race.setPilot(m.id === lien.moi);
    else if (m.type === 'ordi') game.race.makeBot(game.race.kart(m.id));
  }
  return { message, fini: () => game.finish() };
};

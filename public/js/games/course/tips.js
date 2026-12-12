// Turbo : bulles d'aide au bon moment (audit #14) et noms des touches selon le clavier du joueur.
// Chaque bulle ne sort qu'une fois (retenue d'une course à l'autre) et jamais si le joueur a déjà fait le geste.

// Noms des touches. navigator.keyboard.getLayoutMap() (Chrome, Edge ; contexte sécurisé ; peut être refusé)
// donne la lettre réellement gravée à cet endroit (KeyW → « z » sur un clavier AZERTY) ; sinon on devine
// d'après la langue du navigateur (français → AZERTY).
const NAMED = { Space: 'Espace', ShiftLeft: 'Maj', ShiftRight: 'Maj', Enter: 'Entrée', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Échap' };
const AZERTY = { KeyW: 'Z', KeyA: 'Q', KeyQ: 'A', KeyZ: 'W', Semicolon: 'M' };
export function createKeyNames(nav = globalThis.navigator) {
  let layout = null;
  const azerty = /^fr\b/i.test(nav?.language || '');
  const api = {
    // nom affiché pour un code de touche (KeyboardEvent.code)
    name(code) {
      if (NAMED[code]) return NAMED[code];
      const got = layout?.get?.(code);
      if (got) return got.toUpperCase();
      if (azerty && AZERTY[code]) return AZERTY[code];
      return code.startsWith('Key') ? code.slice(3) : code.startsWith('Digit') ? code.slice(5) : code;
    },
    // lit la disposition réelle ; renvoie une promesse (vraie si la disposition a été lue)
    load() {
      const kb = nav?.keyboard;
      if (!kb?.getLayoutMap) return Promise.resolve(false);
      return kb.getLayoutMap().then((m) => { layout = m; return true; }, () => false);
    },
  };
  return api;
}

export const TIPS = {
  item: (k) => `Objet ! ${k('KeyE')} pour l'utiliser · ${k('KeyS')} + ${k('KeyE')} : vers l'arrière`,
  drift: (k) => `Virage serré : garde ${k('Space')} en tournant pour déraper, turbo à la sortie`,
  boost: (k) => `Jauge de boost pleine : ${k('ShiftLeft')} pour un coup de turbo`,
};
export const TIP_TIME = 4.5; // s à l'écran

export function createTips(store = null, key = 'turbo-tips') {
  let seen;
  try { seen = new Set(JSON.parse(store?.getItem(key) || '[]')); } catch { seen = new Set(); }
  const save = () => { try { store?.setItem(key, JSON.stringify([...seen])); } catch { /* stockage refusé */ } };
  const queue = [];
  let cur = null, t = 0;
  return {
    // le joueur sait déjà le faire : la bulle ne sortira pas
    learned(id) { if (!seen.has(id)) { seen.add(id); save(); } const i = queue.indexOf(id); if (i >= 0) queue.splice(i, 1); },
    // le bon moment pour cette bulle
    want(id) { if (!seen.has(id) && cur !== id && !queue.includes(id)) queue.push(id); },
    // à chaque image : renvoie la bulle à afficher (ou null)
    step(dt) {
      if (cur) { t -= dt; if (t <= 0) cur = null; }
      if (!cur && queue.length) { cur = queue.shift(); t = TIP_TIME; seen.add(cur); save(); }
      return cur;
    },
    get current() { return cur; },
    has(id) { return seen.has(id); },
  };
}

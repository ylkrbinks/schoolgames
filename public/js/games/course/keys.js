// Turbo : touches au choix du joueur (lot 3.5). Une touche par action, gardée dans le navigateur.
// Les flèches marchent toujours (en plus) ; Échap, F3 et F4 sont réservées.
export const ACTIONS = [
  ['up', 'Accélérer', 'KeyW'],
  ['down', 'Freiner, marche arrière', 'KeyS'],
  ['left', 'Tourner à gauche', 'KeyA'],
  ['right', 'Tourner à droite', 'KeyD'],
  ['drift', 'Déraper, figure en l’air', 'Space'],
  ['boost', 'Boost', 'ShiftLeft'],
  ['item', 'Utiliser l’objet', 'KeyE'],
  ['reset', 'Point de contrôle (garder)', 'KeyR'],
  ['cam', 'Changer de caméra', 'KeyC'],
  ['pause', 'Pause', 'KeyP'],
  ['help', 'Afficher l’aide', 'KeyH'],
];
export const DEFAULTS = Object.fromEntries(ACTIONS.map(([a, , c]) => [a, c]));
const FIXED = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
const RESERVED = new Set(['Escape', 'F3', 'F4', 'Tab', 'MetaLeft', 'MetaRight', ...Object.keys(FIXED)]);
const STORE = 'turbo-touches';

export function loadBinds(store = globalThis.localStorage) {
  let saved = {};
  try { saved = JSON.parse(store?.getItem(STORE) || '{}') || {}; } catch { /* réglage abîmé : défauts */ }
  const b = { ...DEFAULTS };
  const used = new Set();
  for (const [a] of ACTIONS) {
    const c = saved[a];
    if (typeof c === 'string' && !RESERVED.has(c) && !used.has(c)) b[a] = c;
    used.add(b[a]);
  }
  // un défaut qui retombe sur une touche déjà prise (réglage ancien ou modifié à la main) : retour aux défauts
  return new Set(Object.values(b)).size === ACTIONS.length ? b : { ...DEFAULTS };
}
export function saveBinds(b, store = globalThis.localStorage) {
  try { store?.setItem(STORE, JSON.stringify(b)); } catch { /* navigation privée : tant pis */ }
}

// code de touche → action (touches choisies + flèches ; Maj droite et Entrée gardent leur rôle tant qu'elles sont libres)
export function keymap(b) {
  const m = { ...FIXED };
  const extra = { ShiftRight: 'boost', Enter: 'item' };
  const taken = new Set(Object.values(b));
  for (const [c, a] of Object.entries(extra)) if (!taken.has(c) && b[a] === DEFAULTS[a]) m[c] = a;
  for (const [a, c] of Object.entries(b)) m[c] = a;
  return m;
}

// donner la touche `code` à l'action `action` ; refus si elle est réservée ou prise par une autre action
export function assign(b, action, code) {
  if (RESERVED.has(code)) return { ok: false, why: code.startsWith('Arrow') ? 'Les flèches marchent déjà toujours.' : 'Cette touche est réservée.' };
  const other = Object.keys(b).find((a) => a !== action && b[a] === code);
  if (other) return { ok: false, why: `Déjà prise : ${ACTIONS.find(([a]) => a === other)[1]}.` };
  return { ok: true, binds: { ...b, [action]: code } };
}

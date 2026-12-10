// Arène — bibliothèque d'icônes SVG (dessinées pour le jeu, aucune image externe).
// Règles communes : grille 24×24, trait 2,2, bouts et angles arrondis, remplissage léger (30 %) pour le volume.
//   icon('play')                 -> <svg class="ico ico--play ...">
//   modeArt('duel')              -> illustration en couleurs d'un mode (grille 64×64, contour foncé)
//   weaponArt('ar')              -> silhouette d'arme vue de profil (grille 96×32)
// Chaque icône a une petite animation au survol (ICON_ANIM) : la classe est ajoutée automatiquement.

const F = 'fill="currentColor" fill-opacity=".3"'; // remplissage léger
const S = 'fill="currentColor" stroke="none"'; // plein

// Engrenage et étoile : calculés pour rester parfaitement réguliers.
function gearPath(cx, cy, r1, r2, teeth) {
  const pts = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 4 < 2 ? r2 : r1;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return 'M' + pts.join('L') + 'Z';
}
function starPath(cx, cy, r1, r2, n = 5) {
  const pts = [];
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
    const r = i % 2 ? r2 : r1;
    pts.push(`${(cx + Math.cos(a) * r).toFixed(2)} ${(cy + Math.sin(a) * r).toFixed(2)}`);
  }
  return 'M' + pts.join('L') + 'Z';
}

export const ICONS = {
  // --- navigation ---
  play: `<path d="M8 5.2v13.6a1 1 0 0 0 1.5.86l10.8-6.8a1 1 0 0 0 0-1.72L9.5 4.34A1 1 0 0 0 8 5.2Z" ${F}/>`,
  loadout: `<circle cx="12" cy="12" r="7.5" ${F}/><circle cx="12" cy="12" r="2.2"/><path d="M12 2v4.5M12 17.5V22M2 12h4.5M17.5 12H22"/>`,
  character: `<path d="M4.5 21c0-4 3.4-6.8 7.5-6.8s7.5 2.8 7.5 6.8" ${F}/><path d="M7.6 9.2a4.4 4.4 0 0 1 8.8 0v1.3a4.4 4.4 0 0 1-8.8 0Z" ${F}/><path d="M7.8 9.6h8.4"/>`,
  shop: `<path d="M4.6 8.2h14.8l-1.3 11.2a1.8 1.8 0 0 1-1.8 1.6H7.7a1.8 1.8 0 0 1-1.8-1.6Z" ${F}/><path d="M8.8 10.5V6.8a3.2 3.2 0 0 1 6.4 0v3.7"/>`,
  quests: `<path d="M6 3.5h9.5L19 7v13.5H6Z" ${F}/><path d="M15 3.5V7.5h4"/><path d="m9 12 1.8 1.8L14.5 10M9.2 17.2h6"/>`,
  stats: `<rect x="3.5" y="12" width="4.2" height="8.5" rx="1" ${F}/><rect x="9.9" y="7" width="4.2" height="13.5" rx="1" ${F}/><rect x="16.3" y="3.5" width="4.2" height="17" rx="1" ${F}/>`,
  settings: `<path d="${gearPath(12, 12, 7.2, 9.6, 8)}" ${F}/><circle cx="12" cy="12" r="3"/>`,
  home: `<path d="M3.5 11 12 4l8.5 7v9.5h-6v-5.5h-5v5.5h-6Z" ${F}/>`,
  friends: `<circle cx="9" cy="8.5" r="3.4" ${F}/><path d="M2.8 20c0-3.4 2.8-5.7 6.2-5.7s6.2 2.3 6.2 5.7" ${F}/><path d="M15.5 5.6a3.2 3.2 0 0 1 0 6.1M17.6 14.6c2.2.6 3.6 2.6 3.6 5.4"/>`,
  user: `<circle cx="12" cy="8" r="4" ${F}/><path d="M4.5 20.5c0-4 3.4-6.5 7.5-6.5s7.5 2.5 7.5 6.5" ${F}/>`,
  users: `<circle cx="8" cy="8.5" r="3" ${F}/><circle cx="16" cy="8.5" r="3" ${F}/><path d="M2.5 19.5c0-3.1 2.4-5.2 5.5-5.2 1.6 0 3 .5 4 1.5 1-1 2.4-1.5 4-1.5 3.1 0 5.5 2.1 5.5 5.2"/>`,
  key: `<circle cx="7.5" cy="12" r="4.2" ${F}/><path d="M11.7 12H21M17.5 12v3.4M20.5 12v2.4"/>`,
  back: `<path d="M10 5 3.5 12l6.5 7"/><path d="M4 12h16.5"/>`,
  next: `<path d="m14 5 6.5 7-6.5 7"/><path d="M20 12H3.5"/>`,
  close: `<path d="M6 6l12 12M18 6 6 18"/>`,
  check: `<path d="m4.5 12.5 4.8 4.8L19.5 7"/>`,
  plus: `<path d="M12 5v14M5 12h14"/>`,
  minus: `<path d="M5 12h14"/>`,
  lock: `<rect x="4.8" y="10.2" width="14.4" height="10.3" rx="2.2" ${F}/><path d="M8.2 10.2V7.6a3.8 3.8 0 0 1 7.6 0v2.6M12 14.2v2.4"/>`,
  unlock: `<rect x="4.8" y="10.2" width="14.4" height="10.3" rx="2.2" ${F}/><path d="M8.2 10.2V7.6a3.8 3.8 0 0 1 7.3-1.4M12 14.2v2.4"/>`,
  logout: `<path d="M14 4.5H6.5a1.5 1.5 0 0 0-1.5 1.5v12a1.5 1.5 0 0 0 1.5 1.5H14" ${F}/><path d="M11 12h9.5M17 8.5l3.5 3.5-3.5 3.5"/>`,
  pause: `<rect x="6" y="4.5" width="4" height="15" rx="1.2" ${F}/><rect x="14" y="4.5" width="4" height="15" rx="1.2" ${F}/>`,
  refresh: `<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M19.5 4.2v4.6h-4.6"/>`,
  copy: `<rect x="8.5" y="8.5" width="11.5" height="12" rx="2" ${F}/><path d="M15.5 8.5V5.5a1.5 1.5 0 0 0-1.5-1.5H5.5A1.5 1.5 0 0 0 4 5.5V14a1.5 1.5 0 0 0 1.5 1.5h3"/>`,
  chat: `<path d="M4 5.5h16a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1h-9l-5 4v-4H4a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1Z" ${F}/><path d="M8 10.5h.01M12 10.5h.01M16 10.5h.01" stroke-width="3"/>`,
  // --- récompenses et profil ---
  star: `<path d="${starPath(12, 12.4, 9.6, 4.3)}" ${F}/>`,
  coin: `<circle cx="12" cy="12" r="8.8" ${F}/><circle cx="12" cy="12" r="5.6"/><path d="M12 9.4v5.2"/>`,
  gem: `<path d="M7 4h10l4 5.5L12 21 3 9.5Z" ${F}/><path d="M3 9.5h18M9.5 4 8 9.5l4 11.5 4-11.5L14.5 4"/>`,
  trophy: `<path d="M7 4h10v5a5 5 0 0 1-10 0Z" ${F}/><path d="M7 6H4.5v1.5A3 3 0 0 0 7.4 10.5M17 6h2.5v1.5a3 3 0 0 1-2.9 3M12 14v3.5M8 20.5h8M9.5 17.5h5v3h-5Z"/>`,
  crown: `<path d="M3.5 8 8 11.5 12 5l4 6.5L20.5 8l-1.8 10H5.3Z" ${F}/><path d="M5.5 21h13"/>`,
  medal: `<path d="M8 3h3l2 5M16 3h-3" /><circle cx="12" cy="14.5" r="6" ${F}/><path d="${starPath(12, 14.7, 3.3, 1.5)}"/>`,
  gift: `<rect x="3.5" y="9" width="17" height="4" rx="1" ${F}/><path d="M5 13v7.5h14V13M12 9v11.5M12 9c-1.5-3.5-5.5-4.5-6-2s3.5 2 6 2Zm0 0c1.5-3.5 5.5-4.5 6-2s-3.5 2-6 2Z"/>`,
  calendar: `<rect x="3.5" y="5" width="17" height="15.5" rx="2" ${F}/><path d="M3.5 10h17M8 3v4M16 3v4"/><path d="m9.5 15 1.8 1.8 3.5-3.5"/>`,
  sparkle: `<path d="M12 3c.8 4.6 2.4 6.2 7 7-4.6.8-6.2 2.4-7 7-.8-4.6-2.4-6.2-7-7 4.6-.8 6.2-2.4 7-7Z" ${F}/><path d="M19 16.5c.3 1.6.9 2.2 2.5 2.5-1.6.3-2.2.9-2.5 2.5-.3-1.6-.9-2.2-2.5-2.5 1.6-.3 2.2-.9 2.5-2.5Z"/>`,
  fire: `<path d="M12 21c-4 0-6.8-2.7-6.8-6.4 0-3.3 2.4-5.4 3.6-7.6.4 2 1.4 3 2.4 3.4 0-3.4 1.6-5.8 3.8-7.4-.2 3 1.4 4.8 2.8 6.6 1 1.3 1.8 2.9 1.8 5C19.6 18.3 16.4 21 12 21Z" ${F}/><path d="M12 21c-1.8 0-3-1.2-3-3 0-2 1.6-3 2.4-4.6.8 1.5 3.6 2.3 3.6 4.6 0 1.8-1.2 3-3 3Z"/>`,
  bolt: `<path d="M13.5 2.5 4.5 13.5h6.5l-1 8L19.5 10.5H13Z" ${F}/>`,
  // --- combat ---
  heart: `<path d="M12 20.3S3.5 15.4 3.5 9.2A4.7 4.7 0 0 1 12 6.4a4.7 4.7 0 0 1 8.5 2.8c0 6.2-8.5 11.1-8.5 11.1Z" ${F}/>`,
  shield: `<path d="M12 3 19.5 6v5.5c0 4.6-3.1 8-7.5 9.5-4.4-1.5-7.5-4.9-7.5-9.5V6Z" ${F}/><path d="M12 3v18"/>`,
  crosshair: `<circle cx="12" cy="12" r="7.5"/><path d="M12 2.5v5M12 16.5v5M2.5 12h5M16.5 12h5"/><circle cx="12" cy="12" r="1" ${S}/>`,
  skull: `<path d="M12 3.2c-4.6 0-7.8 3-7.8 7.2 0 2.4 1.1 4 2.8 5v3.4h10v-3.4c1.7-1 2.8-2.6 2.8-5 0-4.2-3.2-7.2-7.8-7.2Z" ${F}/><circle cx="9" cy="11" r="1.7" ${S}/><circle cx="15" cy="11" r="1.7" ${S}/><path d="M10.5 18.8v-2M13.5 18.8v-2"/>`,
  headshot: `<circle cx="12" cy="12" r="8.5"/><path d="M12 1.8v3.4M12 18.8v3.4M1.8 12h3.4M18.8 12h3.4"/><path d="M9.2 16.2v-1.5a2.8 2.8 0 0 1 5.6 0v1.5Z" ${F}/><circle cx="12" cy="10.3" r="2.2" ${F}/>`,
  ammo: `<path d="M6 9.5c0-2.5 1-4.5 2-5.5 1 1 2 3 2 5.5v10H6Z" ${F}/><path d="M14 9.5c0-2.5 1-4.5 2-5.5 1 1 2 3 2 5.5v10h-4Z" ${F}/><path d="M6 15.5h4M14 15.5h4"/>`,
  reload: `<path d="M4.5 12a7.5 7.5 0 0 1 13-5.1M19.5 12a7.5 7.5 0 0 1-13 5.1"/><path d="M17.8 3.5v3.7h-3.7M6.2 20.5v-3.7h3.7"/>`,
  target: `<circle cx="12" cy="12" r="8.5" ${F}/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" ${S}/>`,
  flag: `<path d="M5.5 21V3.5"/><path d="M5.5 4.5c4.5-2.5 7.5 2.5 13 0v8.5c-5.5 2.5-8.5-2.5-13 0Z" ${F}/>`,
  zone: `<ellipse cx="12" cy="18" rx="8.5" ry="3" ${F}/><path d="M12 18V4"/><path d="M12 4.5h7l-2 2.5 2 2.5h-7" ${F}/>`,
  swords: `<path d="M4 4l9.5 9.5M4 4h3.5l9 9M4 4v3.5l9 9"/><path d="M20 4l-9.5 9.5"/><path d="m14 17 3 3M17 14l3 3M15.5 15.5 21 21M8.5 15.5 3 21M7 17l-3 3"/>`,
  // --- infos et réglages ---
  signal: `<path d="M4 19.5v-2.5M9 19.5v-6M14 19.5V9.5M19 19.5v-14"/>`,
  clock: `<circle cx="12" cy="12" r="8.5" ${F}/><path d="M12 7.2V12l3.2 2.2"/>`,
  info: `<circle cx="12" cy="12" r="8.8" ${F}/><path d="M12 11v5.5"/><circle cx="12" cy="7.7" r="1.2" ${S}/>`,
  warning: `<path d="M10.4 4.2 2.8 17.6A1.8 1.8 0 0 0 4.4 20.3h15.2a1.8 1.8 0 0 0 1.6-2.7L13.6 4.2a1.8 1.8 0 0 0-3.2 0Z" ${F}/><path d="M12 9.5v4.5"/><circle cx="12" cy="17" r="1.2" ${S}/>`,
  eye: `<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" ${F}/><circle cx="12" cy="12" r="3"/>`,
  volume: `<path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4Z" ${F}/><path d="M16 9a4 4 0 0 1 0 6M18.6 6.4a7.6 7.6 0 0 1 0 11.2"/>`,
  mute: `<path d="M4 9.5h3.5L12.5 5v14l-5-4.5H4Z" ${F}/><path d="m16 9.5 5 5M21 9.5l-5 5"/>`,
  music: `<path d="M9 17.5V5.5l11-2v12"/><circle cx="6.5" cy="17.5" r="2.8" ${F}/><circle cx="17.5" cy="15.5" r="2.8" ${F}/>`,
  keyboard: `<rect x="2.5" y="6" width="19" height="12" rx="2" ${F}/><path d="M6 9.8h.01M9.5 9.8h.01M13 9.8h.01M16.5 9.8h.01M6 13.6h.01M18 13.6h.01M9 14h6" stroke-width="2.4"/>`,
  mouse: `<rect x="6.5" y="3" width="11" height="18" rx="5.5" ${F}/><path d="M12 3v6.5M6.5 9.5h11"/>`,
  monitor: `<rect x="2.5" y="4" width="19" height="12.5" rx="1.8" ${F}/><path d="M9 20.5h6M12 16.5v4"/>`,
  palette: `<path d="M12 3.2a8.8 8.8 0 0 0 0 17.6c1.3 0 1.8-.9 1.5-1.9-.4-1.3.3-2.4 1.8-2.4h2.2a3.3 3.3 0 0 0 3.3-3.3C20.8 7.6 16.8 3.2 12 3.2Z" ${F}/><circle cx="7.6" cy="11" r="1.3" ${S}/><circle cx="10.5" cy="7.2" r="1.3" ${S}/><circle cx="15" cy="7.8" r="1.3" ${S}/>`,
  shirt: `<path d="M8.5 3.5 3 6.5l2 4.5 2-.8V20.5h10V10.2l2 .8 2-4.5-5.5-3a3.5 3.5 0 0 1-7 0Z" ${F}/>`,
  helmet: `<path d="M4 15.5V12a8 8 0 0 1 16 0v3.5" ${F}/><path d="M3 15.5h18v2.5H3Z"/><path d="M8 12h8"/>`,
  glove: `<path d="M7 20.5v-6.5L4.8 10.6a1.4 1.4 0 0 1 2.3-1.6L8.5 11V5.2a1.3 1.3 0 0 1 2.6 0V10V4a1.3 1.3 0 0 1 2.6 0v6V5.2a1.3 1.3 0 0 1 2.6 0v6.3V7.4a1.3 1.3 0 0 1 2.6 0V15c0 3-2 5.5-5 5.5Z" ${F}/>`,
  globe: `<circle cx="12" cy="12" r="8.8" ${F}/><path d="M3.2 12h17.6M12 3.2c2.4 2.4 3.6 5.4 3.6 8.8s-1.2 6.4-3.6 8.8c-2.4-2.4-3.6-5.4-3.6-8.8S9.6 5.6 12 3.2Z"/>`,
  bot: `<rect x="4.5" y="7.5" width="15" height="12" rx="3" ${F}/><path d="M12 7.5V4M12 3.5h.01M2.5 12.5v3M21.5 12.5v3"/><circle cx="9" cy="13" r="1.5" ${S}/><circle cx="15" cy="13" r="1.5" ${S}/><path d="M9.5 16.8h5"/>`,
  map: `<path d="M3.5 6.2 9 4l6 2.2 5.5-2.2v13.8L15 20l-6-2.2-5.5 2.2Z" ${F}/><path d="M9 4v13.8M15 6.2V20"/>`,
  inspect: `<circle cx="10.5" cy="10.5" r="6.2" ${F}/><path d="m15.2 15.2 5.3 5.3"/><path d="M10.5 7.8v5.4M7.8 10.5h5.4"/>`,
  rotate: `<path d="M20 12c0 2.5-3.6 4.5-8 4.5S4 14.5 4 12s3.6-4.5 8-4.5c1.3 0 2.5.2 3.6.5"/><path d="m14 5.5 2 2.5-2.5 1.8"/>`,
};

// Animation de chaque icône au survol de son bouton (classe .anim-host sur le parent).
export const ICON_ANIM = {
  play: 'bounce', loadout: 'spin', crosshair: 'spin', settings: 'spin', refresh: 'spin', reload: 'spin', rotate: 'spin',
  shop: 'wiggle', quests: 'wiggle', gift: 'wiggle', lock: 'wiggle', key: 'wiggle', bot: 'wiggle', flag: 'wiggle', zone: 'wiggle',
  character: 'bounce', user: 'bounce', friends: 'bounce', users: 'bounce', home: 'bounce', helmet: 'bounce', shirt: 'bounce', glove: 'bounce',
  stats: 'pulse', star: 'pulse', coin: 'pulse', gem: 'pulse', heart: 'pulse', trophy: 'pulse', crown: 'pulse', medal: 'pulse', fire: 'pulse', bolt: 'pulse', sparkle: 'pulse', target: 'pulse', headshot: 'pulse', skull: 'wiggle',
  swords: 'swing', ammo: 'recoil', back: 'swing', next: 'swing', inspect: 'swing', palette: 'swing', music: 'swing', volume: 'pulse',
};

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function icon(name, cls = '', label = '') {
  const body = ICONS[name];
  if (!body) return '';
  const anim = ICON_ANIM[name] ? ` ico--${ICON_ANIM[name]}` : '';
  const a11y = label ? `role="img" aria-label="${esc(label)}"` : 'aria-hidden="true"';
  return `<svg class="ico ico--${name}${anim}${cls ? ' ' + cls : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${a11y}>${body}</svg>`;
}

// ---------- illustrations des modes (64×64, couleurs du design system, contour foncé) ----------
const O = '#1a0940'; // contour
const ol = `stroke="${O}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"`;
const blade = (rot, col) => `<g transform="rotate(${rot} 32 32)">
    <path d="M32 6c2.6 3 3.6 8 3.6 15v13h-7.2V21c0-7 1-12 3.6-15Z" fill="#eef3ff" ${ol}/>
    <path d="M32 9.5v22" stroke="#b9c3e6" stroke-width="2" stroke-linecap="round"/>
    <rect x="24" y="34" width="16" height="4.5" rx="2" fill="${col}" ${ol}/>
    <rect x="29" y="38.5" width="6" height="14" rx="2.5" fill="#3b2a6e" ${ol}/>
    <circle cx="32" cy="55" r="3.2" fill="${col}" ${ol}/>
  </g>`;
export const MODE_ART = {
  duel: `${blade(-38, '#ff4559')}${blade(38, '#ffb320')}
    <path d="M32 18l2.2 4.6 5-1-2.7 4.3 4 3.1-5 .6.3 5.1L32 31.6l-3.8 3.1.3-5.1-5-.6 4-3.1-2.7-4.3 5 1Z" fill="#fff36b" ${ol} class="art-spark"/>`,
  team: `<path d="M8 12l14-4 4 4v20c0 9-6 15-12 18-4-3-8-8-8-15V14Z" fill="#ff4559" ${ol} class="art-l"/>
    <path d="M14 19v15M9 26h10" stroke="#fff" stroke-width="3" stroke-linecap="round" class="art-l"/>
    <path d="M56 12l-14-4-4 4v20c0 9 6 15 12 18 4-3 8-8 8-15V14Z" fill="#2e8bff" ${ol} class="art-r"/>
    <circle cx="49" cy="28" r="6" fill="none" stroke="#fff" stroke-width="3" class="art-r"/>
    <path d="M32 22l3 6-3 6-3-6Z" fill="#fff36b" ${ol} class="art-spark"/>`,
  ffa: `<g class="art-ring"><circle cx="32" cy="34" r="20" fill="#7b2ff7" ${ol}/>
    <circle cx="32" cy="34" r="12" fill="none" stroke="#ff8cc6" stroke-width="3"/>
    <path d="M32 10v10M32 48v10M8 34h10M46 34h10" ${ol}/><path d="M32 10v10M32 48v10M8 34h10M46 34h10" stroke="#fff" stroke-width="1.5" stroke-linecap="round"/></g>
    <circle cx="32" cy="34" r="4" fill="#ff3d9a" ${ol}/>
    <path d="M20 16 24 6l8 6 8-6 4 10Z" fill="#ffd966" ${ol} class="art-crown"/>
    <circle cx="10" cy="54" r="4" fill="#b2a5e3" ${ol}/><circle cx="54" cy="54" r="4" fill="#b2a5e3" ${ol}/><circle cx="54" cy="12" r="3.5" fill="#b2a5e3" ${ol}/>`,
  dom: `<ellipse cx="32" cy="50" rx="24" ry="8" fill="#19cfff" ${ol} class="art-zone"/>
    <ellipse cx="32" cy="50" rx="14" ry="4.5" fill="none" stroke="#8ae9ff" stroke-width="2.5" stroke-dasharray="5 4" class="art-zone"/>
    <path d="M32 50V8" ${ol}/><path d="M32 50V8" stroke="#eef3ff" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M33 9h20l-5 7 5 7H33Z" fill="#36dd6e" ${ol} class="art-flag"/>`,
  ctf: `<path d="M16 58V6" ${ol}/><path d="M16 58V6" stroke="#eef3ff" stroke-width="1.5" stroke-linecap="round"/>
    <path d="M17 8c10-6 18 6 32 0v24c-14 6-22-6-32 0Z" fill="#ffb320" ${ol} class="art-flag"/>
    <path d="${starPath(32, 20, 6, 2.6)}" fill="#fff" ${ol}/>
    <ellipse cx="16" cy="58" rx="9" ry="3" fill="#ff6a2b" ${ol}/>`,
};
export function modeArt(id, cls = '') {
  return `<svg class="art art--${id}${cls ? ' ' + cls : ''}" viewBox="0 0 64 64" aria-hidden="true">${MODE_ART[id] || ''}</svg>`;
}

// ---------- silhouettes des armes (96×32, profil, canon vers la droite) ----------
// Dessinées d'après les modèles 3D du jeu (guns.js), pas d'après une arme réelle ou un autre jeu.
export const WEAPON_ART = {
  ar: `<path d="M3 12.5 15 10h6V8.6h38l2.2-2.2h6.4l1.4 2.2H84v2.4h9v3h-9V16H62l-3.6 1.2-2.2 9.6a1.4 1.4 0 0 1-1.4 1.1h-4.3a1 1 0 0 1-1-1.2L51 16.4h-8.4l-2.4 8.2a1.3 1.3 0 0 1-1.3.9h-3.6a1 1 0 0 1-1-1.2l1.6-7.9H22L13.5 21 3 21.5Z"/>`,
  smg: `<path d="M12 11.2h7V9h35.5l1.6-1.8h5.6l1.3 1.8h9v2.2h7v2.6h-7V16H50l-2.6 11a1.2 1.2 0 0 1-1.2.9h-3.8a.9.9 0 0 1-.9-1.1L44 16h-9l-2.2 7.4a1.2 1.2 0 0 1-1.1.8h-3.5a.9.9 0 0 1-.9-1.1L28.6 16H19l-7 2.5Z"/><path d="M12 11.8 4 12.6v4.6l8-.8" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>`,
  sniper: `<path d="M2 13 11 10.5l12-.3L24.5 9H73v2h21.5v2.4H73v2.2H47.6L45.8 22a1.2 1.2 0 0 1-1.2.9h-4a.9.9 0 0 1-.9-1.1l1.3-6.2H27L13 20.5 2 20Z"/><rect x="32" y="2.6" width="30" height="5.2" rx="2.4"/><path d="M38 7.8v1.2M56 7.8v1.2" stroke="currentColor" stroke-width="2.4"/>`,
  shotgun: `<path d="M2 13.5 13 11l11-.4V9h28v1h41v3.4H52l-2 2.2H36.5l-2.3 7.6a1.2 1.2 0 0 1-1.1.8h-3.5a.9.9 0 0 1-.9-1.1l1.6-7.3H24l-11 4.6-11 .3Z"/><rect x="58" y="13.4" width="25" height="4.8" rx="1.6"/><path d="M62 13.6v4.4M66 13.6v4.4M70 13.6v4.4M74 13.6v4.4M78 13.6v4.4" stroke="#1a0940" stroke-opacity=".45" stroke-width="1.2"/>`,
  pistol: `<path d="M28 7.5h42a1.5 1.5 0 0 1 1.5 1.5v5.5H50.5l-1.1 1.6-3.9 11.2a1.3 1.3 0 0 1-1.2.9h-7.1a1 1 0 0 1-1-1.3l3.6-11.6-1.3-.8H28a1.5 1.5 0 0 1-1.5-1.5V9A1.5 1.5 0 0 1 28 7.5Z"/><path d="M42.5 14.5c0 4 1.8 5.5 5 5.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
  knife: `<path d="M18.5 13.2 43.5 12.6v7.2l-25 .2a3.2 3.2 0 0 1 0-6.8Z"/><rect x="43.5" y="9.4" width="3.4" height="13.6" rx="1.4"/><path d="M47 12.6h25.5c6.5 0 12.8 1.5 16.5 3.4-4.2 2.8-10.5 4-18 4H47Z"/><path d="M24 13.4v6.4M30 13.2v6.6M36 13v6.8" stroke="#1a0940" stroke-opacity=".5" stroke-width="1.6"/>`,
};
export function weaponArt(id, cls = '') {
  return `<svg class="ico-weapon ico-weapon--${id}${cls ? ' ' + cls : ''}" viewBox="0 0 96 32" fill="currentColor" stroke="#1a0940" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true">${WEAPON_ART[id] || ''}</svg>`;
}

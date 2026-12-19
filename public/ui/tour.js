// « Comment jouer » : visite guidée de l'accueil. Chaque étape éclaire une zone de la page, y pose une pastille « i »
// et explique à quoi elle sert. Les zones cachées (ex. le prénom déjà donné) sont sautées.
const STEPS = [
  { sel: '#pseudo', title: 'Ton prénom', text: 'Écris ton prénom puis « Continuer ». Pas d’inscription : il sert juste à ce que tes potes te reconnaissent.' },
  { sel: '#quick-list', title: 'Choisis un jeu', text: 'Le jeu au centre est celui choisi. Clique sur une image ou sur les flèches pour changer : Chromo (cartes), Bombe à mots, Turbo (karts) et Arène (tir, sur ordinateur).' },
  { sel: '.studio-name', title: 'Le jeu choisi', text: 'Son nom et sa règle en une phrase. Les commandes détaillées s’affichent dans le jeu.' },
  { sel: '#btn-play', title: 'Jouer tout de suite', text: 'Partie rapide : tu rejoins une partie ouverte du jeu choisi, ou une nouvelle s’ouvre. Des ordinateurs complètent s’il manque des joueurs.' },
  { sel: '#btn-to-join', title: 'Rejoindre des potes', text: 'Un pote t’a donné un code à 5 chiffres ? Clique ici et tape-le pour arriver dans sa partie.' },
  { sel: '[data-tab="amis"]', title: 'Jouer entre potes', text: 'Dans « Amis », crée une partie privée : tu reçois un code et un lien à envoyer. Tu choisis ensuite le jeu et ses options dans le salon.' },
  { sel: '[data-tab="params"]', title: 'Paramètres', text: 'Ton prénom, le volume, moins d’animations, le mode économie pour les PC peu puissants, et des couleurs pour daltoniens.' },
  { sel: '#me-chip', title: 'C’est toi', text: 'Clique sur ton prénom pour le changer à tout moment.' },
  { sel: '#btn-sound', title: 'Les sons', text: 'Coupe ou remets les sons de l’interface.' },
  { sel: null, title: 'Et ensuite ?', text: 'Tu arrives dans le salon : tu vois les joueurs, tu peux discuter, et la partie démarre quand tout le monde est prêt. En jeu, Échap ouvre la pause (commandes, réglages, quitter).' },
];

const visible = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';

export function mountTour(home) {
  const btn = document.createElement('button');
  btn.className = 'tour-btn';
  btn.type = 'button';
  btn.innerHTML = '<span class="tour-i" aria-hidden="true">i</span>Comment jouer';
  home.appendChild(btn);

  let layer = null, steps = [], at = 0;
  const close = () => {
    if (!layer) return;
    layer.remove(); layer = null;
    removeEventListener('resize', place); removeEventListener('keydown', onKey, true);
    btn.focus();
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(at + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(at - 1); }
    else if (e.key === 'Tab') { // le focus reste dans la bulle
      const f = [...layer.querySelectorAll('.tour-card button')].filter((b) => !b.hidden);
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
    }
  };

  function place() {
    const s = steps[at], el = s.sel && document.querySelector(s.sel);
    const hole = layer.querySelector('.tour-hole'), dot = layer.querySelector('.tour-dot'), card = layer.querySelector('.tour-card');
    const vw = innerWidth, vh = innerHeight;
    if (!el) { // étape sans zone : bulle au centre, tout l'écran assombri
      hole.style.cssText = `left:${vw / 2}px;top:${vh / 2}px;width:0;height:0`;
      dot.hidden = true;
      card.style.left = `${Math.max(12, (vw - card.offsetWidth) / 2)}px`;
      card.style.top = `${Math.max(12, (vh - card.offsetHeight) / 2)}px`;
      return;
    }
    const r = el.getBoundingClientRect(), pad = 8;
    const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
    const w = Math.min(vw - 4, r.right + pad) - x, h = Math.min(vh - 4, r.bottom + pad) - y;
    hole.style.cssText = `left:${x}px;top:${y}px;width:${w}px;height:${h}px`;
    dot.hidden = false;
    dot.style.left = `${x + w - 12}px`; dot.style.top = `${y - 12}px`;
    // bulle sous la zone s'il y a la place, sinon au-dessus ; toujours dans l'écran
    const cw = card.offsetWidth, ch = card.offsetHeight;
    const below = y + h + 14 + ch < vh;
    card.style.top = `${below ? y + h + 14 : Math.max(12, y - 14 - ch)}px`;
    card.style.left = `${Math.min(vw - cw - 12, Math.max(12, x + w / 2 - cw / 2))}px`;
  }

  function go(i) {
    if (i < 0) return;
    if (i >= steps.length) { close(); return; }
    at = i;
    const s = steps[at], card = layer.querySelector('.tour-card');
    card.querySelector('.tour-count').textContent = `${at + 1} / ${steps.length}`;
    card.querySelector('.tour-title').textContent = s.title;
    card.querySelector('.tour-text').textContent = s.text;
    card.querySelector('[data-prev]').hidden = at === 0;
    const next = card.querySelector('[data-next]');
    next.textContent = at === steps.length - 1 ? 'J’ai compris' : 'Suivant';
    if (s.sel) document.querySelector(s.sel).scrollIntoView?.({ block: 'nearest' });
    place();
    next.focus();
  }

  btn.addEventListener('click', () => {
    if (layer) return;
    steps = STEPS.filter((s) => !s.sel || visible(document.querySelector(s.sel)));
    layer = document.createElement('div');
    layer.className = 'tour';
    layer.innerHTML = `<div class="tour-hole"></div><span class="tour-dot tour-i" aria-hidden="true">i</span>
      <div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-describedby="tour-text">
        <div class="tour-head"><span class="tour-i" aria-hidden="true">i</span><b class="tour-title" id="tour-title"></b><span class="tour-count"></span></div>
        <p class="tour-text" id="tour-text" aria-live="polite"></p>
        <div class="tour-acts"><button type="button" class="btn btn--ghost btn--sm" data-close>Passer</button><span></span>
          <button type="button" class="btn btn--ghost btn--sm" data-prev>Précédent</button><button type="button" class="btn btn--sm" data-next>Suivant</button></div>
      </div>`;
    layer.querySelector('[data-close]').onclick = close;
    layer.querySelector('[data-prev]').onclick = () => go(at - 1);
    layer.querySelector('[data-next]').onclick = () => go(at + 1);
    layer.querySelector('.tour-hole').onclick = () => go(at + 1); // clic sur la zone éclairée : étape suivante
    document.body.appendChild(layer);
    addEventListener('resize', place);
    addEventListener('keydown', onKey, true);
    go(0);
  });
  return btn;
}

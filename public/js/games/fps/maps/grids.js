// Arène : cartes compactes à étages, dessinées sur une grille (une lettre = un carré de 2,4 m).
// Principe : trois chemins qui se croisent, des angles tous les quelques mètres, des cachettes et du relief
// (estrades, balcons, passerelles) ; jamais plus d'une trentaine de mètres à découvert (tests/cartes-grille.test.mjs).
// On n'écrit que la moitié nord : la moitié sud est la même, tournée d'un demi-tour (terrain équitable).
//
// Pleins    #  %  =  blocs (trois matériaux, trois hauteurs)   o  passage couvert (plafond à 2,8 m)   f  mur avec fenêtre de tir
// Étages    u  estrade 1,2 m    U  balcon 2,4 m    B  passerelle à 2,4 m (on passe dessous)
// Pentes    > < ^ v  du sol à 1,2 m    ) ( n y  de 1,2 à 2,4 m    (elles montent vers la droite, la gauche, le nord, le sud)
// Abris     c  caisse   C  caisse haute   w  muret   b  tonneaux   j  jarre   s  étal   k  charrette   p  palmier en bac
//           P  pilier   h  haie   t  arbre          (posés à la hauteur du sol voisin)
// Eau       W  bassin ou canal (profondeur : style.depth)   H  pont à 1,2 m au-dessus de l'eau (on passe dessous en barque… ou à pied)
//           } { i !  pentes du fond du canal vers le quai (vers la droite, la gauche, le nord, le sud)     e  estrade basse (0,45 m)
// Joueurs   a  départ rouge (les bleus sont en face)   x  autre départ (chacun pour soi)   +  soin        .  sol
const CELL = 2.4, STEP = 1.2, TOP = 2.4, ROOF = 2.8, LOW = 0.45;
const TURN = { '>': '<', '<': '>', '^': 'v', v: '^', ')': '(', '(': ')', n: 'y', y: 'n', '}': '{', '{': '}', i: '!', '!': 'i', a: 'A' };
const RAMP = { '>': ['+x', 0], '<': ['-x', 0], '^': ['-z', 0], v: ['+z', 0], ')': ['+x', 1], '(': ['-x', 1], n: ['-z', 1], y: ['+z', 1], '}': ['+x', -1], '{': ['-x', -1], i: ['-z', -1], '!': ['+z', -1] };
const FLOOR = { '.': 0, e: LOW, u: STEP, U: TOP };
const WET = 'WH}{i!'; // cases creusées
// objet au centre de sa case : [matériau, largeur, hauteur, profondeur]
const PROP = { c: ['crate', 1.3, 1.2, 1.3], C: ['crate', 1.6, 2.2, 1.6], b: ['barrels', 1.2, 1.2, 1.2], j: ['jar', 0.9, 1, 0.9], s: ['stall', 1.9, 1.1, 1.1], k: ['cart', 1.4, 1.2, 1.9], p: ['planter', 1.4, 0.6, 1.4],
  P: ['pillar', 1.2, 4.6, 1.2], h: ['hedge', 2.2, 1.1, 1.1], t: ['arbre', 0.9, 4.4, 0.9] };
const NEAR = [[0, -1], [0, 1], [-1, 0], [1, 0]];

export function fromGrid(half, style) {
  const rows = [...half, ...half.slice().reverse().map((r) => [...r].reverse().map((ch) => TURN[ch] || ch).join(''))];
  const nx = rows[0].length, nz = rows.length;
  if (rows.some((r) => r.length !== nx)) throw new Error(`grille : lignes de longueurs différentes (${half.map((r) => r.length)})`);
  const X = (c) => (c - nx / 2) * CELL, Z = (r) => (r - nz / 2) * CELL;
  const hx = (nx * CELL) / 2, hz = (nz * CELL) / 2, H = CELL / 2;
  const boxes = [], water = [], depth = style.depth ?? STEP;
  const start = { a: [], A: [], x: [] }, pickups = [];
  // Objets, départs et murets : leur case prend l'étage le plus fréquent autour d'elle.
  const things = [];
  const geo = rows.map((r, i) => [...r].map((ch, k) => {
    if (!PROP[ch] && !start[ch] && ch !== '+' && ch !== 'w') return ch;
    const around = NEAR.map(([a, b]) => rows[i + a]?.[k + b]).filter((n) => n in FLOOR);
    const floor = ['.', 'e', 'u', 'U'].sort((p, q) => around.filter((n) => n === q).length - around.filter((n) => n === p).length)[0];
    things.push([ch, i, k, FLOOR[floor]]);
    return floor;
  }));
  // Plus grands rectangles de cases semblables : same(lettre) dit lesquelles vont ensemble, use reçoit chaque rectangle.
  const rects = (same, use) => {
    const used = geo.map((r) => r.map(() => false));
    for (let r = 0; r < nz; r++) for (let c = 0; c < nx; c++) {
      const k = same(geo[r][c]);
      if (used[r][c] || k === null) continue;
      let w = 1, d = 1;
      while (c + w < nx && same(geo[r][c + w]) === k && !used[r][c + w]) w++;
      while (r + d < nz && [...Array(w).keys()].every((j) => same(geo[r + d][c + j]) === k && !used[r + d][c + j])) d++;
      for (let i = 0; i < d; i++) for (let j = 0; j < w; j++) used[r + i][c + j] = true;
      use(k, X(c), Z(r), X(c + w), Z(r + d));
    }
  };
  // Sol, creusé là où il y a de l'eau
  rects((ch) => WET.includes(ch), (wet, x0, z0, x1, z1) => {
    if (!wet) boxes.push([x0, -depth - 1, z0, x1, 0, z1, style.ground]);
    else { boxes.push([x0, -depth - 1, z0, x1, -depth, z1, style.bed ?? 'stone']); water.push([x0, z0, x1, z1, -depth * 0.55]); }
  });
  rects((ch) => (ch === '.' || ch === 'W' ? null : ch), (ch, x0, z0, x1, z1) => {
    const [mat, high] = style.solid['#'];
    const put = (y0, y1, m, dir) => boxes.push(dir ? [x0, y0, z0, x1, y1, z1, m, dir] : [x0, y0, z0, x1, y1, z1, m]);
    if (RAMP[ch]) {
      const [dir, k] = RAMP[ch];
      if (k > 0) put(0, STEP, style.plat);
      if (k < 0) put(-depth, 0, style.bed ?? 'stone', dir);
      else put(k * STEP, (k + 1) * STEP, style.plat, dir);
    } else if (ch === 'u') put(0, STEP, style.plat);
    else if (ch === 'e') put(0, LOW, style.plat);
    else if (ch === 'H') put(STEP - 0.25, STEP, style.bridge);
    else if (ch === 'U') put(0, TOP, style.deck);
    else if (ch === 'B') put(TOP - 0.25, TOP, style.bridge);
    else if (ch === 'o') put(ROOF, high - 0.6, mat);
    else if (ch === 'f') { put(0, 1.05, mat); put(2.15, high - 0.3, mat); }
    else if (style.solid[ch]) put(0, style.solid[ch][1], style.solid[ch][0]);
    else throw new Error(`grille : lettre inconnue « ${ch} »`);
  });
  // Parapets des balcons et passerelles, côté vide ; une ouverture de temps en temps pour sauter en bas.
  for (let r = 0; r < nz; r++) for (let c = 0; c < nx; c++) {
    const here = geo[r][c], at = here === 'H' ? STEP : TOP;
    if (here !== 'U' && here !== 'B' && here !== 'H') continue;
    for (const [a, b] of NEAR) {
      const n = geo[r + a]?.[c + b], x = X(c), z = Z(r), T = 0.18;
      if (!(n in FLOOR || (n === 'W' && here !== 'U')) || n === 'U' || (here === 'U' && (Math.min(r, nz - 1 - r) + Math.min(c, nx - 1 - c)) % 3 === 0)) continue;
      boxes.push([b > 0 ? x + CELL - T : x, at, a > 0 ? z + CELL - T : z, b < 0 ? x + T : x + CELL, at + 0.85, a < 0 ? z + T : z + CELL, style.low]);
    }
  }
  for (const [ch, r, c, y] of things) {
    const x = X(c) + CELL / 2, z = Z(r) + CELL / 2;
    if (start[ch]) start[ch].push([x, y, z, Math.atan2(x, z)]); // on regarde vers le centre
    else if (ch === '+') pickups.push({ kind: 'soin', pos: [x, y, z], respawn: 25000 });
    else if (ch === 'w') {
      const along = rows[r][c - 1] === 'w' || rows[r][c + 1] === 'w' || (rows[r - 1]?.[c] !== 'w' && rows[r + 1]?.[c] !== 'w');
      boxes.push(along ? [x - H, y, z - 0.25, x + H, y + 1.1, z + 0.25, style.low] : [x - 0.25, y, z - H, x + 0.25, y + 1.1, z + H, style.low]);
    } else {
      // une caisse haute se colle au mur voisin : cachette d'un côté, passage de l'autre
      const [m, w, h, d] = PROP[ch], [dz, dx] = (ch === 'C' && NEAR.find(([a, b]) => style.solid[geo[r + a]?.[c + b]] && geo[r - a]?.[c - b] in FLOOR)) || [0, 0];
      const px = x + dx * (H - w / 2), pz = z + dz * (H - d / 2);
      boxes.push([px - w / 2, y, pz - d / 2, px + w / 2, y + h, pz + d / 2, m]);
      if (ch === 'p') boxes.push([x - 0.18, y, z - 0.18, x + 0.18, y + 4.6, z + 0.18, 'trunk']);
    }
  }
  boxes.push(...(style.extra ?? []));
  return { cell: CELL, water, bounds: [-hx + CELL, -hz + CELL, hx - CELL, hz - CELL], boxes, pickups, spawns: { a: start.a, b: start.A, ffa: [...start.a, ...start.A, ...start.x] } };
}

const SOUK = { ground: 'sand', plat: 'step', deck: 'step', bridge: 'plank', low: 'stuccoB', solid: { '#': ['stuccoA', 6.2], '%': ['stuccoB', 7.4], '=': ['stuccoC', 5.4] },
  extra: [[-1.5, 5.4, -11.1, 1.5, 17, -8.1, 'minaret']] };
const FORT = { ground: 'pave', plat: 'step', deck: 'stone', bridge: 'plank', low: 'stone', solid: { '#': ['stone', 6.4], '%': ['wall', 8], '=': ['stone', 4.4] },
  extra: [[-2.4, 6.4, -2.4, 2.4, 15, 2.4, 'donjon']] };
const QUAI = { ground: 'asphalt', plat: 'concrete', deck: 'concrete', bridge: 'plank', low: 'concrete', solid: { '#': ['brick', 6.6], '%': ['winB', 9], '=': ['c1', 5.2] },
  extra: [[-4.4, 6.6, -9.2, -0.4, 14, -5.2, 'citerne']] };
const COUR = { ground: 'pave', plat: 'step', deck: 'step', bridge: 'plank', low: 'stuccoA', solid: { '#': ['stuccoA', 6], '%': ['brick', 7], '=': ['stuccoC', 5.4] },
  extra: [[4.8, 6, -9.6, 9.6, 10.5, -4.8, 'coupole']] };
const NEIGE = { ground: 'snow', plat: 'plank', deck: 'plank', bridge: 'plank', low: 'log', solid: { '#': ['log', 6], '%': ['rock', 8], '=': ['stone', 5] },
  extra: [[5.4, 6, -9, 9, 11, -5.4, 'beffroi']] };
const RUINE = { ground: 'grass', plat: 'step', deck: 'step', bridge: 'plank', low: 'mossy', solid: { '#': ['mossy', 6], '%': ['stone', 7.6], '=': ['stone', 5] },
  extra: [[0.6, 6, -9, 4.2, 14, -5.4, 'idol']] };

// `extra` : un repère unique par carte, visible de loin et hors de portée. Sur les nouvelles cartes il est au centre,
// sur les autres il est posé sur un toit d'un seul côté : on sait ainsi toujours de quel côté on est.
// Blocs en plus au centre : quatre pieds, et le corps hors de portée.
const legs = (at, w, y0, y1, m) => [-1, 1].flatMap((a) => [-1, 1].map((b) => [a * at - w / 2, y0, b * at - w / 2, a * at + w / 2, y1, b * at + w / 2, m]));
const JAPON = { ground: 'gravier', plat: 'dalle', deck: 'dalle', bridge: 'plank', low: 'laque', depth: 0.45, bed: 'galets', solid: { '#': ['blanc', 5.2], '%': ['enceinte', 5.8], '=': ['treillis', 4.3] },
  extra: [[-6.6, 5.3, -6.6, 6.6, 18, 6.6, 'pagode'], [-6.6, 4.6, -6.6, 6.6, 5.3, -5.4, 'laque'], [-6.6, 4.6, 5.4, 6.6, 5.3, 6.6, 'laque']] };
const VENISE = { ground: 'dallage', plat: 'marbre', deck: 'marbre', bridge: 'marbre', low: 'marbre', bed: 'quai', solid: { '#': ['facade', 7], '%': ['facade', 8], '=': ['arcade', 4.6] },
  extra: [...legs(2.71, 0.7, 0, 5.4, 'marbre'), [-1.15, -1.2, -1.15, 1.15, 5.4, 1.15, 'marbre'], [-3.2, 5.4, -3.2, 3.2, 21, 3.2, 'horloge']] };
const FOIRE = { ground: 'planches', plat: 'estrade', deck: 'estrade', bridge: 'estrade', low: 'barriere', solid: { '#': ['toileR', 5.4], '%': ['palissade', 5.6], '=': ['toileB', 4.4], M: ['manege', 4.4] },
  extra: [[-7, 4.4, -7, 7, 8, 7, 'chapiteau']] };

export const GRID_MAPS = [
  {
    id: 'souk', name: 'Souk', size: 'moyenne', theme: 'desert', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa.#####.....###UUUU(<..x..%',
      '%aa..ooooo..C...oo...U...b...%',
      '%a...#####.c....###..n....Cj.%',
      '%....########.##.##.C^...s...%',
      '%.C..##....##o##...#C..#.....%',
      '%.##.oo..C.f.......ooC.#..####',
      '%.##.##.C..##.==...##...C.oo.%',
      '%....####.###C==...###..c.##.%',
      '%C...##uu<......C..#.C....w..%',
      '%.#o####y#.......C#oo...c.w..%',
      '%..xo+UUUUUUBPBBBB####...#...%',
    ], SOUK),
  },
  {
    id: 'citadelle', name: 'Citadelle', size: 'moyenne', theme: 'desert', modes: ['equipes', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa.##UUUUUUU(<..##......x%',
      '%aa..oo......U....oo..P....%',
      '%a.P.##..C...U..P.##.....P.%',
      '%....####o####f####..##o####',
      '%o#o##.......CP...P.P...#..%',
      '%..o...P..>>uuu##....=..o..%',
      '%..o......##uuu..===P=..#.P%',
      '%P.#..C...#.y....P...=.##..%',
      '%..#..##..#.UUUU......P.f..%',
      '%..f.+##....U##U....P...#..%',
    ], FORT),
  },
  {
    id: 'entrepots', name: 'Entrepôts', size: 'moyenne', theme: 'city', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa.######UUUUU(<.####..x.%',
      '%aa..o.........U....oo...C.%',
      '%a.C.#.C...==..U..C.###....%',
      '%....#.....==.......#.#...##',
      '%=..###o#####f##.####.##o###',
      '%=.......C......C...o....C.%',
      '%..C.####...##.....###.==..%',
      '%....#..u<..##.==...##.==..%',
      '%.##.o.Cn...C..==..........%',
      '%.x..#+.UUUUBBBBC###.C.##.C%',
    ], QUAI),
  },
  {
    id: 'cour', name: 'La Cour', size: 'petite', theme: 'desert', modes: ['duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%',
      '%a..##......##UUU(<%',
      '%...oo...C..oo..U..%',
      '%...##......##.C.C.%',
      '%..###f##.####....x%',
      '%...........##.##.##',
      '%.C.#..>)UUU..C.oo.%',
    ], COUR),
  },
  {
    id: 'refuge', name: 'Refuge', size: 'moyenne', theme: 'snow', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa..###.C.C.####...UUU(<.%',
      '%aa...oooP.C.Poo...C.UUU...%',
      '%a....oo...##.##.C.....C...%',
      '%.C##.###.c##.####....C..x.%',
      '%..##.###.......##.C.##o####',
      '%#.o...C..>>uuu.oo...##....%',
      '%#..#.###.CCuuu.##...ooC...%',
      '%..##.#....#y##.##..C##..C.%',
      '%.c...f....#UU#..b...##....%',
      '%.x.##..C.+#UUBB..##....#..%',
    ], NEIGE),
  },
  {
    id: 'ruines', name: 'Ruines', size: 'moyenne', theme: 'jungle', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa.##....UUU(<...###..x%',
      '%aa..oo.C..UUU...C.oo..C.%',
      '%a.c.##.........##.##....%',
      '%....###f###oo####.##....%',
      '%.C.......C...........####',
      '%##.###.C.##.##..C.##....%',
      '%...###...##.##.##.oo....%',
      '%...oo...>uuuuuu##.##..C.%',
      '%.CC##.+..u)UU(u..##.....%',
    ], RUINE),
  },
  {
    id: 'pagode', name: 'Pagode', size: 'moyenne', theme: 'japon', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%x......##.....#UUU(<..##..%',
      '%...t...oo..t..#UUU....ooP.%',
      '%.......##.===.oo.==.t.##..%',
      '%##o#...##f#####..P....P...%',
      '%...#..P#....P...===...##o##',
      '%...#...o.P..WWWW.=....#...%',
      '%..=oo..#....WWWW.=h...o...%',
      '%..=##..#..PP..PP..=...#.P=%',
      '%aa=...==...BBBB.===...#..=%',
      '%aa..##...>)B##B....P..f..=%',
    ], JAPON),
  },
  {
    id: 'canaux', name: 'Canaux', size: 'moyenne', theme: 'venise', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%x....##....#..WW..#BBBBB#...%',
      '%.....oo..P.o..WW=ooBBBBBo...%',
      '%..P..##....#.>HH<.#P.n.P#...%',
      '%.....##.####.=WW..#..^..o...%',
      '%##o####.#....=WW}=..P..##o##%',
      '%...o....P....{WW==##........%',
      '%...#..##....=WWW==oo...P....%',
      '%aa=#=.oo..P.=WW.=w##....#####',
      '%aa....##.P..=WW.....===.#...%',
      '%..=...#.w=..>HH<..P...P.o...%',
    ], VENISE),
  },
  {
    id: 'fete', name: 'Fête foraine', size: 'moyenne', theme: 'foire', modes: ['ffa', 'equipes', 'duel'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%x.....#UUUUU(<..#....##...%',
      '%..=...#UUUUU.===o..P.oo...%',
      '%..=...o.........#....##.P.%',
      '%..=...##==oo==#o#....##...%',
      '%##o##.#....P.P...P....##o##',
      '%...#..o......=..===...#...%',
      '%..P#.P#...=w.=..w.....o.P.%',
      '%...o..#.P.=..=.....===#...%',
      '%aa.#......=eeee==.P...#...%',
      '%aa....P...eeMMee===...f.+.%',
    ], FOIRE),
  },
];

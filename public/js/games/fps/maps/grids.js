// Arène : cartes compactes à étages, dessinées sur une grille (une lettre = un carré de 2,4 m).
// Principe : trois chemins qui se croisent, des angles tous les quelques mètres, des cachettes et du relief
// (estrades, balcons, passerelles) ; jamais plus d'une trentaine de mètres à découvert (tests/cartes-grille.test.mjs).
// On n'écrit que la moitié nord : la moitié sud est la même, tournée d'un demi-tour (terrain équitable).
//
// Pleins    #  %  =  blocs (trois matériaux, trois hauteurs)   o  passage couvert (plafond à 2,8 m)   f  mur avec fenêtre de tir
// Étages    u  estrade 1,2 m    U  balcon 2,4 m    B  passerelle à 2,4 m (on passe dessous)
// Pentes    > < ^ v  du sol à 1,2 m    ) ( n y  de 1,2 à 2,4 m    (elles montent vers la droite, la gauche, le nord, le sud)
// Abris     c  caisse   C  caisse haute   w  muret   b  tonneaux   j  jarre   s  étal   k  charrette   p  palmier en bac
//           (posés à la hauteur du sol voisin)
// Joueurs   a  départ rouge (les bleus sont en face)   x  autre départ (chacun pour soi)   +  soin        .  sol
const CELL = 2.4, STEP = 1.2, TOP = 2.4, ROOF = 2.8;
const TURN = { '>': '<', '<': '>', '^': 'v', v: '^', ')': '(', '(': ')', n: 'y', y: 'n', a: 'A' };
const RAMP = { '>': ['+x', 0], '<': ['-x', 0], '^': ['-z', 0], v: ['+z', 0], ')': ['+x', 1], '(': ['-x', 1], n: ['-z', 1], y: ['+z', 1] };
const FLOOR = { '.': 0, u: STEP, U: TOP };
// objet au centre de sa case : [matériau, largeur, hauteur, profondeur]
const PROP = { c: ['crate', 1.3, 1.2, 1.3], C: ['crate', 1.6, 2.2, 1.6], b: ['barrels', 1.2, 1.2, 1.2], j: ['jar', 0.9, 1, 0.9], s: ['stall', 1.9, 1.1, 1.1], k: ['cart', 1.4, 1.2, 1.9], p: ['planter', 1.4, 0.6, 1.4] };
const NEAR = [[0, -1], [0, 1], [-1, 0], [1, 0]];

export function fromGrid(half, style) {
  const rows = [...half, ...half.slice().reverse().map((r) => [...r].reverse().map((ch) => TURN[ch] || ch).join(''))];
  const nx = rows[0].length, nz = rows.length;
  if (rows.some((r) => r.length !== nx)) throw new Error(`grille : lignes de longueurs différentes (${half.map((r) => r.length)})`);
  const X = (c) => (c - nx / 2) * CELL, Z = (r) => (r - nz / 2) * CELL;
  const hx = (nx * CELL) / 2, hz = (nz * CELL) / 2, H = CELL / 2;
  const boxes = [[-hx, -1, -hz, hx, 0, hz, style.ground]];
  const start = { a: [], A: [], x: [] }, pickups = [];
  // Objets, départs et murets : leur case prend l'étage le plus fréquent autour d'elle.
  const things = [];
  const geo = rows.map((r, i) => [...r].map((ch, k) => {
    if (!PROP[ch] && !start[ch] && ch !== '+' && ch !== 'w') return ch;
    const around = NEAR.map(([a, b]) => rows[i + a]?.[k + b]).filter((n) => n in FLOOR);
    const floor = ['.', 'u', 'U'].sort((p, q) => around.filter((n) => n === q).length - around.filter((n) => n === p).length)[0];
    things.push([ch, i, k, FLOOR[floor]]);
    return floor;
  }));
  const used = geo.map((r) => r.map(() => false));
  for (let r = 0; r < nz; r++) for (let c = 0; c < nx; c++) {
    const ch = geo[r][c];
    if (used[r][c] || ch === '.') continue;
    // plus grand rectangle de la même lettre depuis cette case
    let w = 1, d = 1;
    while (geo[r][c + w] === ch && !used[r][c + w]) w++;
    while (r + d < nz && [...Array(w).keys()].every((k) => geo[r + d][c + k] === ch && !used[r + d][c + k])) d++;
    for (let i = 0; i < d; i++) for (let k = 0; k < w; k++) used[r + i][c + k] = true;
    const x0 = X(c), z0 = Z(r), x1 = X(c + w), z1 = Z(r + d), [mat, high] = style.solid['#'];
    const put = (y0, y1, m, dir) => boxes.push(dir ? [x0, y0, z0, x1, y1, z1, m, dir] : [x0, y0, z0, x1, y1, z1, m]);
    if (RAMP[ch]) {
      const [dir, k] = RAMP[ch];
      if (k) put(0, STEP, style.plat);
      put(k * STEP, (k + 1) * STEP, style.plat, dir);
    } else if (ch === 'u') put(0, STEP, style.plat);
    else if (ch === 'U') put(0, TOP, style.deck);
    else if (ch === 'B') put(TOP - 0.25, TOP, style.bridge);
    else if (ch === 'o') put(ROOF, high - 0.6, mat);
    else if (ch === 'f') { put(0, 1.05, mat); put(2.15, high - 0.3, mat); }
    else if (style.solid[ch]) put(0, style.solid[ch][1], style.solid[ch][0]);
    else throw new Error(`grille : lettre inconnue « ${ch} »`);
  }
  // Parapets des balcons et passerelles, côté vide ; une ouverture de temps en temps pour sauter en bas.
  for (let r = 0; r < nz; r++) for (let c = 0; c < nx; c++) {
    if (geo[r][c] !== 'U' && geo[r][c] !== 'B') continue;
    for (const [a, b] of NEAR) {
      const n = geo[r + a]?.[c + b], x = X(c), z = Z(r), T = 0.18;
      if (!(n in FLOOR) || n === 'U' || (geo[r][c] === 'U' && (Math.min(r, nz - 1 - r) + Math.min(c, nx - 1 - c)) % 3 === 0)) continue;
      boxes.push([b > 0 ? x + CELL - T : x, TOP, a > 0 ? z + CELL - T : z, b < 0 ? x + T : x + CELL, TOP + 0.85, a < 0 ? z + T : z + CELL, style.low]);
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
  return { cell: CELL, bounds: [-hx + CELL, -hz + CELL, hx - CELL, hz - CELL], boxes, pickups, spawns: { a: start.a, b: start.A, ffa: [...start.a, ...start.A, ...start.x] } };
}

const SOUK = { ground: 'sand', plat: 'step', deck: 'step', bridge: 'plank', low: 'stuccoB', solid: { '#': ['stuccoA', 6.2], '%': ['stuccoB', 7.4], '=': ['stuccoC', 5.4] } };
const FORT = { ground: 'pave', plat: 'step', deck: 'stone', bridge: 'plank', low: 'stone', solid: { '#': ['stone', 6.4], '%': ['wall', 8], '=': ['stuccoA', 5.4] } };
const QUAI = { ground: 'asphalt', plat: 'concrete', deck: 'concrete', bridge: 'plank', low: 'concrete', solid: { '#': ['brick', 6.6], '%': ['winB', 9], '=': ['c1', 5.2] } };
const COUR = { ground: 'pave', plat: 'step', deck: 'step', bridge: 'plank', low: 'stuccoA', solid: { '#': ['stuccoA', 6], '%': ['brick', 7], '=': ['stuccoC', 5.4] } };
const NEIGE = { ground: 'snow', plat: 'plank', deck: 'plank', bridge: 'plank', low: 'log', solid: { '#': ['log', 6], '%': ['rock', 8], '=': ['stone', 5] } };
const RUINE = { ground: 'grass', plat: 'step', deck: 'step', bridge: 'plank', low: 'mossy', solid: { '#': ['mossy', 6], '%': ['stone', 7.6], '=': ['stone', 5] } };

export const GRID_MAPS = [
  {
    id: 'souk', name: 'Souk', size: 'moyenne', theme: 'desert', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa.#####..bC.###UUUU(<..xcC%',
      '%aa..ooooo..C...oo...U...b...%',
      '%a...#####.c.C..###..n.ww.Cj.%',
      '%C.c.########.##.##.C^...s...%',
      '%.C..##.j.c##o##...#Cc.#....C%',
      '%.##.oo..C.f.....c.ooC.#..####',
      '%.##.##.C..##.==.j.##...C.oo.%',
      '%c...####.###C==...###..c.##j%',
      '%C.b.##uu<...c..C..#.C....w..%',
      '%.######y#.b...C.C#oo...cCw..%',
      '%..xo+UUUUUUBBBBBB####.C.#...%',
    ], SOUK),
  },
  {
    id: 'citadelle', name: 'Citadelle', size: 'moyenne', theme: 'desert', modes: ['equipes', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa.###UUUUUUU(<..#UUUUUUU..xC%',
      '%aa...ooCCb..C...c.#U..j.n.....%',
      '%a.C.####..Cww...###U.C..^...b.%',
      '%....#####f####o####oo##...##..%',
      '%.#####C......C.CCC.....C.##.###',
      '%...b.#.>>uuuuC.C.o.C.##...#.j.%',
      '%.C...o....uu.###.#.c.##.b.o...%',
      '%.CC#####C.##.#.c.#.##.#####CC.%',
      '%##o##.C..j##..>)U##...c.###.#.%',
      '%.c...b..###..b..UU#.c.......#.%',
      '%..x..#+....##.BBUUB.#..C......%',
    ], FORT),
  },
  {
    id: 'entrepots', name: 'Entrepôts', size: 'moyenne', theme: 'city', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa.######UUUUU(<.####..xc%',
      '%aa..o..Cc.....U..C.oo...C.%',
      '%a.C.#.C...==..U.bC.###.c..%',
      '%....#.....==.......#.#...##',
      '%==.###o#####f##.####.##o###',
      '%==.C....Cb..j..C...o...cC.%',
      '%..C.####.C.##.....###.==..%',
      '%....#..u<..##.==...##.==.b%',
      '%.##.o.Cn..cC..==.C........%',
      '%Cxc.#+.UUUUBBBBC###.C.##.C%',
    ], QUAI),
  },
  {
    id: 'cour', name: 'La Cour', size: 'petite', theme: 'desert', modes: ['duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%',
      '%a..##...j..##UUU(<%',
      '%.cCoo.C.C..oo..U.b%',
      '%...##...c..##.C.C.%',
      '%b.###f##.####..c.x%',
      '%.C...c.....##.##.##',
      '%.C.#..>)UUU..C.oo.%',
    ], COUR),
  },
  {
    id: 'refuge', name: 'Refuge', size: 'moyenne', theme: 'snow', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa..###.C.C.####b..UUU(<.%',
      '%aa.c.###.bC..oo...C.UUU.c.%',
      '%a...Coo...##.##.C..C..C.b.%',
      '%.C##.###.c##.####.ww.C..x.%',
      '%..##.###....Cb.##.C.#######',
      '%#.o..cC..>>uuu.ooCcC##.C..%',
      '%#.##.###.CCuuu.##.C.ooC...%',
      '%..##.#..c.#y##.##.CC##.bCc%',
      '%.c...f....#UU#..b..c##..w.%',
      '%.x.##..C.+#UUBB..##....#..%',
    ], NEIGE),
  },
  {
    id: 'ruines', name: 'Ruines', size: 'moyenne', theme: 'jungle', modes: ['equipes', 'duel', 'ffa'],
    ...fromGrid([
      '%%%%%%%%%%%%%%%%%%%%%%%%%%',
      '%aaa.##..c.UUU(<.b.###..x%',
      '%aaC.oo.C..UUU...C.oo..C.%',
      '%a.c.##.C.......##.##....%',
      '%....###f###oo####.##.c..%',
      '%.C.j.....C.......j...####',
      '%##.###.C.##.##..C.##....%',
      '%...###...##.##.##.oo.b..%',
      '%.bCoo..c>uuuuuu##.##..C.%',
      '%.CC##.+..u)UU(u..##...j.%',
    ], RUINE),
  },
];

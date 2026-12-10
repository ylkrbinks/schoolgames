// Station Fantôme : station de métro moderne aux couleurs vives, en intérieur.
// Données partagées navigateur / serveur (aucune dépendance à Three.js).
//
// Repère : x de -26 (ouest) à 26 (est), z de -15 (sud) à 15 (nord). y = 0 au niveau des quais.
// Niveaux : fosse des rails -1,5 · quais, couloirs et salles 0 · toit du wagon 1,25 · mezzanine 3,6.
// Plafond à 7,5 m. Marches de 0,3 m au plus.
//
// Plan (vu de dessus, nord en haut) :
//   z 15  ┌──────────────────────────────────────────────────────────────┐
//         │ NW*   hall ouest  │ galerie de service (tunnel nord)  │ hall est   *NE │
//   z 12.8│ [réserve]   ║     ├─vestiaires─┼─SALLE TECH─┼─salle repos─┤ [groupe] ▲esc │
//   z 7   │═══passerelle═══  corniche nord (z 5..7)                   ═══════════════│
//   z 5   │ ~~~~~~~~ fosse : voie 2 (wagon éventré x -8..8) ~~~~~~~~~~~~~~~~~~~~~~~~│
//   z 0.8 │ ~~~~~~~~ fosse : voie 1 (passage du train de fret) ~~~~~~~~~~~~~~~~~~~~~│
//   z -2  │ ▓▓ niche de sécurité sous le bord du quai (accroupi) ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│
//   z -3.4│ QUAI CENTRAL : piliers tous les 6 m (x = ±3, ±9, ±15, ±21)              │
//   z -12.2│ couloir des guichets (tunnel sud)                                     │
//   z -15 └ SW* ─────────────────────────────────────────────────────────── SE* ┘
//         x -26                                0                              x 26

const MEZZ = 3.6; // dessus de la mezzanine
const SLAB = 3.35; // dessous de la dalle de la mezzanine (plafond des salles)
const CEIL = 7.5;
const PIT = -1.5;

function buildStation() {
  const B = [];
  const box = (x0, y0, z0, x1, y1, z1, m, dir) => {
    const b = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), m];
    if (dir) b.push(dir);
    B.push(b);
  };
  // Volée de marches pleines (contremarches de 0,3 m au plus) qui monte de y0 à y1 dans la direction dir.
  // start : coordonnée de la première marche (la plus basse) sur l'axe de la volée ; [a0, a1] : largeur.
  // La dernière marche est le palier d'arrivée (déjà construit), on ne pose donc que n - 1 blocs.
  const flight = (dir, start, a0, a1, y0, y1, depth = 0.38, m = 'step') => {
    const n = Math.ceil((y1 - y0) / 0.3 - 1e-6), rise = (y1 - y0) / n, s = dir[0] === '-' ? -1 : 1;
    for (let k = 1; k < n; k++) {
      const u0 = start + s * (k - 1) * depth, u1 = start + s * k * depth, top = y0 + rise * k;
      if (dir[1] === 'x') box(u0, y0, a0, u1, top, a1, m);
      else box(a0, y0, u0, a1, top, u1, m);
    }
  };
  // Mur le long de x (à z fixe) percé d'ouvertures {a, b, y0, y1}.
  const wallX = (z0, z1, x0, x1, y0, y1, holes, m) => {
    let cur = x0;
    for (const h of [...holes].sort((p, q) => p.a - q.a)) {
      if (h.a > cur) box(cur, y0, z0, h.a, y1, z1, m);
      if (h.y0 > y0) box(h.a, y0, z0, h.b, h.y0, z1, m);
      if (h.y1 < y1) box(h.a, h.y1, z0, h.b, y1, z1, m);
      cur = h.b;
    }
    if (x1 > cur) box(cur, y0, z0, x1, y1, z1, m);
  };
  const wallZ = (x0, x1, z0, z1, y0, y1, holes, m) => {
    let cur = z0;
    for (const h of [...holes].sort((p, q) => p.a - q.a)) {
      if (h.a > cur) box(x0, y0, cur, x1, y1, h.a, m);
      if (h.y0 > y0) box(x0, y0, h.a, x1, h.y0, h.b, m);
      if (h.y1 < y1) box(x0, h.y1, h.a, x1, y1, h.b, m);
      cur = h.b;
    }
    if (z1 > cur) box(x0, y0, cur, x1, y1, z1, m);
  };
  const doorway = (a, b, y0, top) => ({ a, b, y0, y1: top });

  // ================= ENVELOPPE =================
  // Plafond (ne projette pas d'ombre : la lumière « tombe » des néons)
  box(-27, CEIL, -16, 27, CEIL + 0.5, 16, 'ceil');
  // Murs ouest et est, percés par les bouches du tunnel ferroviaire (toute la largeur de la fosse).
  for (const s of [-1, 1]) {
    const xa = s * 26, xb = s * 26.5;
    box(xa, -2, -15.5, xb, CEIL, -3.4, 'tunnelW');
    box(xa, -2, 5, xb, CEIL, 15.5, 'tunnelW');
    box(xa, 3.2, -3.4, xb, CEIL, 5, 'tunnelW'); // linteau au-dessus de la bouche
    box(xa, -2, -3.4, xb, 3.2, 5, 'void'); // la bouche : on ne s'enfonce pas dans le tunnel (le train, lui, passe)
  }
  box(-26, 0, -15.5, 26, CEIL, -15, 'tunnelW'); // mur sud (fond du couloir des guichets)
  box(-26, 0, 15, 26, CEIL, 15.5, 'tileW'); // mur nord

  // ================= SOLS =================
  // Fosse des rails (ballast)
  box(-26, -2, -3.4, 26, PIT, 5, 'ballast');
  // Moitié sud (quai + couloir des guichets) : deux encoches d'escaliers de secours vers la fosse.
  box(-26, -2, -15, -10, 0, -3.4, 'quai');
  box(-8.4, -2, -15, 7.6, 0, -3.4, 'quai');
  box(9.2, -2, -15, 26, 0, -3.4, 'quai');
  box(-10, -2, -15, -8.4, 0, -4.92, 'quai');
  box(7.6, -2, -15, 9.2, 0, -4.92, 'quai');
  // Bord du quai en surplomb (dalle de 25 cm) : dessous, la niche de sécurité (accroupi) qui protège du train.
  box(-26, -0.25, -3.4, -10, 0, -2, 'edge');
  box(-8.4, -0.25, -3.4, 7.6, 0, -2, 'edge');
  box(9.2, -0.25, -3.4, 26, 0, -2, 'edge');
  // Escaliers de secours : du quai (0) au fond de la fosse (-1,5), en descendant vers le nord.
  flight('-z', -3.4, -10, -8.4, PIT, 0, 0.38);
  flight('-z', -3.4, 7.6, 9.2, PIT, 0, 0.38);
  // Garde-corps autour des encoches (sur le quai)
  box(-10.12, 0, -4.92, -10, 1, -2, 'railing');
  box(-8.4, 0, -4.92, -8.28, 1, -2, 'railing');
  box(7.48, 0, -4.92, 7.6, 1, -2, 'railing');
  box(9.2, 0, -4.92, 9.32, 1, -2, 'railing');

  // Moitié nord (corniche + salles + halls + galerie) : trou de la trappe technique (x -3,6..-2,4).
  box(-26, -2, 5, -3.6, 0, 15, 'ledge');
  box(-2.4, -2, 5, 26, 0, 15, 'ledge');
  box(-3.6, -2, 9.1, -2.4, 0, 15, 'ledge');
  box(-3.6, -2, 5, -2.4, PIT, 7.7, 'ballast'); // fond du conduit de la trappe
  box(-3.6, -0.25, 5, -2.4, 0, 7.3, 'hatch'); // plafond du conduit (dalle de la corniche, grille au sol)
  // Escalier de la trappe : du conduit (-1,5) à la salle technique (0), en montant vers le nord.
  flight('+z', 7.7, -3.6, -2.4, PIT, 0, 0.35);
  box(-3.75, 0, 7.3, -3.6, 1, 9.1, 'railing');
  box(-2.4, 0, 7.3, -2.25, 1, 9.1, 'railing');
  // Escaliers de la fosse vers la corniche nord (hors de la voie du train et hors du wagon).
  flight('+z', 3.48, -15.8, -14.2, PIT, 0);
  flight('+z', 3.48, 12.2, 13.8, PIT, 0);
  flight('+z', 3.48, 21.2, 22.8, PIT, 0);

  // ================= COULOIR DES GUICHETS (tunnel sud, z -15..-12.5) =================
  // Mur carrelé entre le couloir et le quai, quatre passages.
  const southDoors = [[-22.5, -20.5], [-7, -5.4], [5.4, 7], [20.5, 22.5]].map(([a, b]) => doorway(a, b, 0, 2.4));
  wallX(-12.5, -12.2, -26, 26, 0, CEIL, southDoors, 'tileW');
  box(-26, 3.2, -15, 26, CEIL, -12.5, 'tunnelW'); // voûte du couloir (masse pleine au-dessus)
  // Au milieu : guichet fermé et distributeurs de billets en quinconce (aucune ligne de vue d'un bout à l'autre).
  box(-3, 0, -15, -1, 2.6, -13.5, 'kiosk');
  box(1, 0, -13.5, 3, 2.2, -12.5, 'ticketm');
  // Abris bas dans le couloir
  box(-15.6, 0, -15, -14.4, 1, -14.4, 'bin');
  box(-19.4, 0, -13.2, -18.2, 1.1, -12.5, 'crate');
  box(12.6, 0, -13.1, 13.8, 1, -12.5, 'bin');
  box(17.6, 0, -15, 18.8, 1.1, -14.2, 'crate');
  box(-10.6, 0, -15, -9.4, 0.9, -14.5, 'bench');
  box(9.4, 0, -15, 10.6, 0.9, -14.5, 'bench');

  // ================= QUAI CENTRAL (z -12.2..-2) =================
  // Piliers tous les 6 m
  for (const x of [-21, -15, -9, -3, 3, 9, 15, 21]) box(x - 0.4, 0, -8.2, x + 0.4, CEIL, -7.4, 'pillar');
  // Bancs dos à dos entre les piliers (abris bas)
  for (const x of [-18, -12, 12, 18]) box(x - 1.2, 0, -8.25, x + 1.2, 1, -7.35, 'bench');
  // Plan du réseau au centre (abri haut)
  box(-1.1, 0, -8.15, 1.1, 2.3, -7.45, 'mapboard');
  // Distributeurs automatiques contre le mur du couloir (abris hauts)
  box(-18.6, 0, -12.2, -17.4, 2, -11.4, 'vending');
  box(2.6, 0, -12.2, 3.8, 2, -11.4, 'vending');
  box(16.6, 0, -12.2, 17.8, 2, -11.4, 'vending');
  // Près du bord : chariot à bagages, éboulis du plafond, poubelles, barrière de chantier (abris bas)
  box(-20, 0, -4.6, -18.6, 1.1, -3.8, 'cart');
  box(-5.2, 0, -5, -2.8, 0.9, -3.8, 'rubble');
  box(1.6, 0, -4.6, 2.2, 1, -4, 'bin');
  box(13, 0, -4.2, 15, 1, -3.9, 'barrier');
  box(19.8, 0, -4.6, 20.4, 1, -4, 'bin');
  // Caisses contre le mur du couloir et aux extrémités
  box(10.3, 0, -12.2, 11.5, 1.2, -11, 'crate');
  box(-14.2, 0, -12.2, -13, 1.2, -11, 'crate');
  box(23.2, 0, -5.4, 24.4, 1.1, -4.2, 'crate');
  box(-25.8, 0, -12.2, -25.2, 1.1, -11.4, 'validator');
  box(25.2, 0, -12.2, 25.8, 1.1, -11.4, 'validator');

  // Escalier ouest vers la passerelle (du quai à la mezzanine, 12 marches de 0,3 m)
  flight('+z', -9.18, -24.6, -22.6, 0, MEZZ, 0.38);
  // Passerelle au-dessus du quai, de la fosse et de la corniche (le train passe dessous)
  box(-24.6, SLAB, -5, -22.6, MEZZ, 7, 'grate');
  box(-24.6, MEZZ, -5, -24.48, MEZZ + 1, 7, 'railing');
  box(-22.72, MEZZ, -5, -22.6, MEZZ + 1, 7, 'railing');

  // ================= FOSSE (y -1,5) =================
  // Wagon éventré sur la voie 2 (x -8..8, z 1,2..4) : plancher à -1,2, toit à 1,25.
  const WY0 = -1.2, WY1 = 1.1;
  box(-8, PIT, 1.2, 8, WY0, 4, 'wagonDeck');
  // Flanc sud (côté voie 1) : deux portes, une grande déchirure au milieu, fenêtres sans vitres.
  const side = (z0, z1, x0, x1, doors) => {
    let cur = x0;
    for (const [a, b, rip] of doors) {
      // panneau plein en bas, fenêtres (y 0..0,85), bandeau en haut, montants tous les 2,3 m
      if (a > cur) {
        box(cur, WY0, z0, a, 0, z1, 'wagon');
        box(cur, 0.85, z0, a, WY1, z1, 'wagon');
        for (let x = cur; x < a - 0.1; x += 2.3) box(x, 0, z0, Math.min(a, x + 0.2), 0.85, z1, 'wagon');
        box(a - 0.2, 0, z0, a, 0.85, z1, 'wagon');
      }
      if (!rip) box(a, 0.9, z0, b, WY1, z1, 'wagon'); // au-dessus de la porte
      cur = b;
    }
    if (x1 > cur) {
      box(cur, WY0, z0, x1, 0, z1, 'wagon');
      box(cur, 0.85, z0, x1, WY1, z1, 'wagon');
      for (let x = cur; x < x1 - 0.1; x += 2.3) box(x, 0, z0, Math.min(x1, x + 0.2), 0.85, z1, 'wagon');
      box(x1 - 0.2, 0, z0, x1, 0.85, z1, 'wagon');
    }
  };
  side(1.2, 1.32, -8, 8, [[-4.65, -3.35], [-1.6, 0.6, true], [3.35, 4.65]]);
  side(3.88, 4, -8, 8, [[-0.65, 0.65]]);
  // Bout ouest : porte d'intercirculation ; bout est arraché (wagon éventré), il n'en reste qu'un moignon.
  box(-8, WY0, 1.32, -7.88, WY1, 2, 'wagon');
  box(-8, WY0, 3.2, -7.88, WY1, 3.88, 'wagon');
  box(-8, 0.9, 2, -7.88, WY1, 3.2, 'wagon');
  box(7.88, WY0, 1.32, 8, WY1, 1.7, 'wagon');
  // Toit, percé au milieu (on tombe dans le wagon par le trou)
  box(-8, WY1, 1.2, -1, WY1 + 0.15, 4, 'wagonRoof');
  box(1, WY1, 1.2, 8, WY1 + 0.15, 4, 'wagonRoof');
  box(-1, WY1, 1.2, 1, WY1 + 0.15, 2, 'wagonRoof');
  box(-1, WY1, 3.2, 1, WY1 + 0.15, 4, 'wagonRoof');
  // Intérieur : banquettes, cloison renversée
  box(-7, WY0, 3.4, -4.5, -0.75, 3.88, 'seat');
  box(-3, WY0, 3.4, -1.2, -0.75, 3.88, 'seat');
  box(1.8, WY0, 3.4, 3.4, -0.75, 3.88, 'seat');
  box(5.2, WY0, 3.4, 7, -0.75, 3.88, 'seat');
  box(-7, WY0, 1.32, -5.2, -0.75, 1.8, 'seat');
  box(5.4, WY0, 1.32, 7, -0.75, 1.8, 'seat');
  box(1.4, WY0, 1.6, 1.55, -0.2, 2.9, 'wagon');
  // Autres abris dans la fosse, sur la voie 2 (la voie 1 reste libre pour le train)
  box(-20, PIT, 2.2, -18.8, -0.3, 3.4, 'crate');
  box(16.8, PIT, 2, 17.8, -0.5, 3, 'drum');
  box(-12, PIT, 1.8, -10.6, -0.6, 3.6, 'crate');

  // ================= CORNICHE NORD (z 5..7) =================
  box(-11.6, 0, 5.6, -10.6, 1, 6.6, 'drum');
  box(4.5, 0, 5.8, 5.7, 1.1, 7, 'crate');
  box(-19.2, 0, 6.2, -18.4, 2, 7, 'cabinet');
  box(18.4, 0, 6.2, 19.2, 2, 7, 'cabinet');

  // ================= SALLES SOUS LA MEZZANINE (z 7..12,8) =================
  // Mur côté corniche : porte des vestiaires, petite fenêtre de la salle technique (on ne passe pas), porte de la salle de repos.
  wallX(7, 7.3, -14.3, 14.3, 0, SLAB, [doorway(-10.7, -9.3, 0, 2.3), doorway(-1, 1, 1.4, 2.1), doorway(9.3, 10.7, 0, 2.3)], 'roomW');
  // Mur côté galerie : une porte par salle (la salle technique n'a que celle-là, plus la trappe).
  wallX(12.5, 12.8, -14.3, 14.3, 0, SLAB, [doorway(-8.7, -7.3, 0, 2.3), doorway(2, 3.4, 0, 2.3), doorway(7.3, 8.7, 0, 2.3)], 'roomW');
  box(-14.3, 0, 7.3, -14, SLAB, 12.5, 'roomW');
  box(14, 0, 7.3, 14.3, SLAB, 12.5, 'roomW');
  box(-5.3, 0, 7.3, -5, SLAB, 12.5, 'roomW');
  box(5, 0, 7.3, 5.3, SLAB, 12.5, 'roomW');
  // Vestiaires (x -14..-5,3) : casiers, banc
  box(-13.95, 0, 8, -13.45, 2, 12, 'locker');
  box(-5.8, 0, 8.6, -5.3, 2, 11.2, 'locker');
  box(-11, 0, 9.6, -8, 0.5, 10.1, 'bench');
  // Salle technique (x -5..5) : transformateur, armoires, pupitre, trappe vers les rails
  box(-1.2, 0, 10.6, 1.2, 2.2, 12.5, 'transformer');
  box(3.9, 0, 7.3, 5, 2.1, 9, 'cabinet');
  box(-5, 0, 10, -4.3, 2.1, 12.5, 'cabinet');
  box(1.8, 0, 7.3, 3.2, 1, 7.9, 'console');
  // Salle de repos (x 5,3..14) : table, canapé, frigo, comptoir
  box(9, 0, 9.5, 11, 0.8, 10.7, 'table');
  box(12.6, 0, 8, 13.9, 0.9, 10.4, 'sofa');
  box(5.3, 0, 11.6, 6.1, 1.9, 12.5, 'fridge');
  box(5.3, 0, 8, 5.9, 0.95, 10, 'counter');

  // ================= GALERIE DE SERVICE (tunnel nord, z 12,8..15) =================
  // Deux groupes électrogènes en quinconce : pas de ligne de vue d'un bout à l'autre.
  box(-2.5, 0, 13.85, -0.5, 2.2, 15, 'generator');
  box(4.5, 0, 12.8, 6.5, 2.2, 13.95, 'generator');
  box(-10.6, 0, 14, -9.6, 1, 15, 'drum');
  box(11.8, 0, 12.8, 13, 1, 13.6, 'crate');

  // ================= HALLS AUX DEUX BOUTS (nord) =================
  // Hall ouest : réserve de caisses (cache le coin d'apparition nord-ouest), poteaux de la mezzanine
  box(-26, 0, 7.6, -22.8, 2.4, 10.8, 'crateStack');
  box(-18.3, 0, 9.2, -17.7, SLAB, 9.8, 'column');
  box(-18.3, 0, 12.6, -17.7, SLAB, 13.2, 'column');
  box(-16.4, 0, 13.8, -15.2, 1.2, 15, 'crate');
  // Hall est : groupe de secours (cache le coin nord-est), escalier vers la mezzanine
  box(22.8, 0, 7.6, 26, 2.4, 10.8, 'generator');
  box(15.7, 0, 12.6, 16.3, SLAB, 13.2, 'column');
  box(15.2, 0, 7.4, 16.4, 1.2, 8.6, 'crate');
  flight('-x', 22.18, 9.5, 11.5, 0, MEZZ, 0.38);

  // ================= MEZZANINE DE CONTRÔLE (y 3,6, x -26..18, z 7..15) =================
  box(-26, SLAB, 7, 18, MEZZ, 15, 'grate');
  // Garde-corps (abri bas) : passage pour la passerelle et pour l'escalier est
  box(-26, MEZZ, 7, -24.6, MEZZ + 1, 7.12, 'railing');
  box(-22.6, MEZZ, 7, 18, MEZZ + 1, 7.12, 'railing');
  box(17.88, MEZZ, 7.12, 18, MEZZ + 1, 9.5, 'railing');
  box(17.88, MEZZ, 11.5, 18, MEZZ + 1, 15, 'railing');
  // Poste de contrôle vitré (vitres brisées : on tire par les fenêtres), deux portes
  wallX(11.5, 11.65, -5, 5, MEZZ, MEZZ + 2.6, [doorway(-4, 4, MEZZ + 1, MEZZ + 2.1)], 'booth');
  wallZ(-5, -4.85, 11.65, 15, MEZZ, MEZZ + 2.6, [doorway(12.6, 13.8, MEZZ, MEZZ + 2.3)], 'booth');
  wallZ(4.85, 5, 11.65, 15, MEZZ, MEZZ + 2.6, [doorway(12.6, 13.8, MEZZ, MEZZ + 2.3)], 'booth');
  box(-5, MEZZ + 2.6, 11.5, 5, MEZZ + 2.75, 15, 'boothRoof');
  box(-3.5, MEZZ, 14.2, 3.5, MEZZ + 0.9, 15, 'desk');
  // Abris de la mezzanine : pupitres (bas), casiers, armoire, caisses (hauts)
  box(-12.5, MEZZ, 7.4, -10.5, MEZZ + 1, 8.2, 'console');
  box(8.5, MEZZ, 7.4, 10.5, MEZZ + 1, 8.2, 'console');
  box(-19, MEZZ, 14.4, -17.8, MEZZ + 2, 15, 'locker');
  box(-16, MEZZ, 10, -15.2, MEZZ + 2, 11.2, 'cabinet');
  box(12, MEZZ, 13.6, 13.4, MEZZ + 1.6, 15, 'crate');
  box(-21, MEZZ, 9, -19.8, MEZZ + 0.9, 10.2, 'crate');
  box(14.6, MEZZ, 9.2, 15.4, MEZZ + 1, 10.4, 'drum');

  return B;
}

// 4 coins d'apparition (2 points par coin pour ne pas apparaître l'un sur l'autre).
// yaw : 0 = regarde vers -z (sud), PI = vers +z (nord), -PI/2 = vers +x (est), PI/2 = vers -x (ouest).
const E = -Math.PI / 2, W = Math.PI / 2;
const SPAWN_SW = [[-24.8, 0, -13.75, E], [-23.2, 0, -14.3, E]];
const SPAWN_SE = [[24.8, 0, -13.75, W], [23.2, 0, -14.3, W]];
const SPAWN_NW = [[-24.6, 0, 13.6, E], [-24.4, 0, 11.9, E]];
const SPAWN_NE = [[24.6, 0, 13.6, W], [24.4, 0, 11.9, W]];

export const STATION = {
  id: 'station',
  name: 'Station Fantôme',
  size: 'petite',
  theme: 'metro',
  view: 'station', // rendu dédié (fps/maps/station.view.js)
  modes: ['ffa', 'equipes', 'duel'],
  bounds: [-26, -15, 26, 15],
  boxes: buildStation(),
  // Équipes : le sud (quai) contre le nord (mezzanine). Chacun pour soi : les quatre coins.
  spawns: {
    a: [...SPAWN_SW, ...SPAWN_SE],
    b: [...SPAWN_NW, ...SPAWN_NE],
    ffa: [...SPAWN_SW, ...SPAWN_SE, ...SPAWN_NW, ...SPAWN_NE],
  },
  // Bonus : risque / récompense.
  //  - puissance : dans la salle technique (1 porte + 1 trappe : on peut s'y faire coincer)
  //  - armure : au milieu de la voie 1 (le train passe dessus, et la mezzanine voit tout)
  //  - soins : dans le wagon, au guichet (couloir sud) et dans la galerie de service (nord)
  pickups: [
    { kind: 'puissance', pos: [0.6, 0, 8.7], respawn: 45000 },
    { kind: 'armure', pos: [0, PIT, -0.55], respawn: 30000 },
    { kind: 'soin', pos: [4.2, -1.2, 2.8], respawn: 20000 },
    { kind: 'soin', pos: [0, 0, -13.5], respawn: 20000 },
    { kind: 'soin', pos: [10.5, 0, 13.9], respawn: 20000 },
  ],
  // Emplacements réservés aux futurs modes (domination, capture de drapeau).
  zones: {
    domination: [
      { id: 'zone_domination_A', name: 'Mezzanine', pos: [-8, MEZZ, 10], r: 3.5 },
      { id: 'zone_domination_B', name: 'Wagon', pos: [0, -1.2, 2.6], r: 3 },
      { id: 'zone_domination_C', name: 'Salle technique', pos: [0, 0, 9.5], r: 3 },
    ],
    drapeaux: [
      { id: 'base_drapeau_1', pos: [-24.3, 0, -10.7] },
      { id: 'base_drapeau_2', pos: [24.3, 0, -7.5] },
    ],
  },
  // Dangers gérés par le serveur (horloge commune à tous les joueurs).
  hazards: [
    // Train de fret toutes les 40 s sur la voie 1, annoncé 3 s avant (sirène + gyrophares).
    // Boîte mortelle : la voie 1 sur toute la longueur ; seule la partie occupée par le train tue (x de la queue à la tête).
    { type: 'train', every: 40000, first: 40000, warn: 3000, speed: 30, length: 44, box: [-26, PIT, -1.85, 26, 2.6, 0.75] },
    // Coupure de courant : 5 s de noir (éclairage de secours rouge) toutes les 30 s.
    { type: 'blackout', every: 30000, first: 22000, dur: 5000 },
  ],
  lights: { max: 4, shadows: 'directional' },
  fog: { color: 0x101a2a, near: 28, far: 100 },
  skyColor: 0x0d1626,
};

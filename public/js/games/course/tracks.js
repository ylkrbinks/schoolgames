// Turbo : tracés des circuits et calculs de piste (purs, sans DOM : testables dans Node).
// Le circuit est une ligne fermée de points (x, y) en « unités » (15 unités = 1 m). Chaque point porte aussi
// une altitude h (mètres), un dévers (pente transversale, sans unité), un type de sol, et le type de bord de
// chaque côté : mur visible ('w'), mur invisible ('i'), ou vide ('d' : on tombe, zone de danger).
// Les anciens circuits n'ont ni relief ni options : tout vaut 0 / asphalte / mur, comme avant.

export const S = 1 / 15; // 15 unités = 1 m
export const SCALE = 3.0;
export const STEP = 25; // distance entre deux points du tracé (unités)
export const W_DEFAULT = 120; // demi-largeur de route (8 m)
export const BAND_DEFAULT = 80; // bas-côté entre la route et le mur
export const KERB = 14; // largeur des vibreurs (unités)

// ---------------------------------------------------------------------------------------------
// Circuits. pts : [x, y] (anciens) ou [x, y, h (m), dévers 0..0.2 (le côté extérieur du virage monte)].
// Les options désignent des portions par leur position u le long des points de contrôle (3.5 = à mi-chemin
// entre le point 3 et le point 4).
//   surf : [[u0, u1, 'dirt']]           sol de terre (tient moins, un peu plus lent)
//   bridge : [[u0, u1]]                 pont (pas de remblai, des piles)
//   tunnel : [[u0, u1]]                 tunnel (voûte, lampes)
//   kick : [[u, longueur m, hauteur m]] tremplin dont la lèvre est en u ; zone d'atterrissage balisée après
//   gap : [[u0, u1]]                    vide (pas de sol) : il faut sauter par-dessus
//   edge : [[u0, u1, côté (1 | -1), 'w' | 'i' | 'd']]  type de bord (côté 1 = à gauche dans le sens de la course)
//   pads : [[u, décalage latéral (-1..1)]]  plaques de boost
//   cubes : [u, ...]                    rangées de cubes surprise
//   shortcut : raccourci (voir buildShortcut)
// ---------------------------------------------------------------------------------------------
export const TRACKS = [
  {
    name: 'Bourg-les-Moulins', theme: 0,
    // facile : la grand-rue du bourg, la colline des moulins, un pont qui enjambe la grand-rue, deux tremplins
    pts: [[0, 0, 0, 0], [620, 0, 0, 0], [1120, -40, 0, 0.06], [1480, -280, 0.8, 0.1], [1580, -650, 2.5, 0.06], [1380, -990, 4.2, 0.1],
      [950, -1100, 5.8, 0.06], [560, -900, 6.8, 0.08], [410, -520, 7, 0], [450, -150, 7.2, 0], [500, 220, 7, 0],
      [480, 590, 5.5, 0.06], [310, 900, 3.8, 0.12], [-60, 930, 2.4, 0.12], [-250, 640, 1.6, 0.1], [-540, 640, 1, 0.12], [-700, 360, 0.7, 0.12], [-440, 50, 0.4, 0.08]],
    opt: {
      bridge: [[8.6, 9.6]],
      kick: [[6.55, 12, 1.3], [11.55, 10, 1.2]],
      pads: [[0.7, 0], [3.5, -0.4], [9.9, 0]],
      cubes: [1.7, 6.6, 10.5, 14.2, 17.5],
      town: [[0.15, 1.6, 0], [13.6, 15.2, 1], [2, 4.5, -1, 4], [6.5, 8.3, 1, 5], [10.4, 13.4, 0, 4], [16.3, 17.9, 0, 3]],
      marks: [[1.0, 1, 'church', 60], [5.2, 1, 'windmill'], [6.2, -1, 'windmill', 200], [11.8, -1, 'barn'], [3.2, 1, 'windmill', 400]],
      mounds: 26,
      fields: 22,
      hamlets: [[-250, 330, 8], [1050, -500, 5], [1900, -300, 6], [-1000, 500, 6], [700, 1300, 6], [200, -900, 5]],
    },
    shortcut: { from: 2.1, to: 5.75, pts: [[1270, -330, 1.8], [1080, -790, 4.4]], W: 75, band: 25, edge: 'w', kick: [[1.75, 10, 1.4]], gap: [[1.86, 2.08]], pads: [[0.9, 0]] },
  },
  {
    name: 'Ravin des Pépites', theme: 1,
    // facile à moyen : la rue de la ville minière, montée en lacets sur le plateau, pont de bois au-dessus
    // de la route, descente avec un tremplin ; raccourci par-dessus le ravin (il faut de la vitesse)
    pts: [[0, 0, 0, 0], [650, 0, 0, 0], [1050, 100, 0.4, 0.08], [1180, 400, 1.4, 0.12], [1000, 680, 2.6, 0.12],
      [680, 700, 3.6, 0.1], [480, 500, 4.6, 0.1], [250, 420, 5.6, 0], [0, 560, 6.6, 0.08], [-100, 880, 7.2, 0.1],
      [180, 1150, 7.4, 0.06], [600, 1220, 6.4, 0], [1000, 1220, 4.6, 0], [1350, 1150, 2.6, 0.06], [1600, 900, 1.2, 0.1],
      [1620, 550, 0.6, 0.08], [1520, 200, 1.2, 0], [1350, -150, 1, 0.06], [900, -320, 0.4, 0.1], [450, -330, 0, 0.06],
      [60, -340, 0.4, 0.08], [-250, -340, 0.6, 0.1], [-385, -285, 0.7, 0.1], [-440, -160, 0.7, 0.1], [-380, -40, 0.6, 0.1], [-245, 5, 0.4, 0.06]],
    opt: {
      kick: [[11.7, 12, 1.4]],
      pads: [[0.6, 0], [12.4, 0.3], [19.2, -0.3]],
      cubes: [1.6, 7.6, 13.2, 16.8, 19.8],
      surf: [[5.2, 8.6, 'dirt']],
      town: [[0.2, 1.6, 0], [18.2, 20.2, 1, 2], [13.2, 15.5, -1, 4]],
      hamlets: [[600, 250, 6], [1250, 650, 5], [500, -700, 6]],
      marks: [[1.2, -1, 'watertower'], [8.5, -1, 'minehead'], [15, 1, 'watertower', 300], [20.5, -1, 'minehead', 200]],
      mounds: 18,
    },
    shortcut: { from: 7.3, to: 10.6, pts: [[200, 700, 6.6], [300, 950, 7]], W: 70, band: 20, edge: 'd', kick: [[2.2, 10, 1.5]], gap: [[2.32, 2.55]], pads: [[1.2, 0]] }
  },
  {
    name: 'Station des Cimes', theme: 2,
    // moyen : la rue des chalets, des lacets jusqu'au sommet (8,5 m), un tunnel dans la roche, une longue
    // descente avec un grand saut, un pont au-dessus de la ligne de départ
    pts: [[0, 0, 0, 0], [700, 0, 0, 0], [1100, 120, 0.5, 0.08], [1250, 420, 1.5, 0.12], [1050, 650, 2.5, 0.14],
      [800, 700, 3.5, 0.1], [650, 950, 4.5, 0.12], [850, 1200, 5.5, 0.1], [1250, 1200, 6.5, 0.06], [1600, 950, 7.5, 0.06],
      [1800, 560, 8.5, 0.06], [1880, 100, 8.5, 0.1], [1530, -230, 8, 0.12], [1080, -330, 7.6, 0.1], [650, -620, 7, 0.12],
      [320, -330, 6.6, 0.1], [300, 200, 6, 0], [250, 500, 4.5, 0.08], [0, 650, 3, 0.1], [-300, 500, 1.5, 0.1],
      [-400, 200, 0.5, 0.06], [-250, 20, 0, 0.06]],
    opt: {
      tunnel: [[10.4, 11.2]],
      bridge: [[15.0, 16.35]],
      kick: [[13.4, 12, 1.5], [18.6, 10, 1.2]],
      pads: [[0.6, 0], [9.3, 0.3], [12.5, 0]],
      cubes: [1.7, 6.5, 9.5, 12, 17.2],
      town: [[0.2, 1.6, 0], [18.8, 20.6, 0, 2], [3.5, 6.5, -1, 4], [7, 9.5, 1, 5]],
      hamlets: [[1200, 700, 6], [-100, 350, 5], [1250, 150, 6], [500, 1450, 5]],
      marks: [[1.0, 1, 'hotel', 80], [8.2, -1, 'church', 100], [13.5, 1, 'hotel', 200], [20, 1, 'church', 300]],
      mounds: 20,
    },
    shortcut: { from: 8.75, to: 12.2, pts: [[1570, 600, 8.3], [1530, 200, 8.4]], W: 70, band: 20, edge: 'w', kick: [[1.75, 10, 1.4]], gap: [[1.85, 2.03]], pads: [[1.05, 0]] },
  },
  {
    name: 'Port-Soleil', theme: 3,
    // moyen : départ sur le quai du port, lacets jusqu'en haut de la falaise (9 m), route des crêtes,
    // descente par un tunnel, puis une jetée au-dessus de la mer
    pts: [[0, 1350, 0.5, 0], [600, 1350, 0.5, 0], [1100, 1300, 0.5, 0.06], [1400, 1050, 1.5, 0.1], [1450, 700, 3, 0.12],
      [1200, 500, 4.5, 0.14], [900, 550, 5.5, 0.12], [750, 300, 6.5, 0.12], [950, 50, 7.5, 0.1], [1350, -100, 8.5, 0.06],
      [1600, -400, 9, 0.06], [1350, -700, 9, 0.06], [800, -650, 8.5, 0], [300, -550, 8, 0], [-150, -400, 7, 0.06],
      [-450, -100, 5.5, 0.1], [-500, 300, 4, 0.08], [-350, 650, 2.5, 0.1], [-550, 950, 1.5, 0.1], [-700, 1250, 0.8, 0.06],
      [-850, 1580, 1.6, 0], [-650, 1860, 2.1, 0], [-300, 1800, 2.1, 0], [-250, 1500, 1.1, 0.03]],
    sea: [[-3000, 1660], [4000, 1660], [4000, 5000], [-3000, 5000]],
    opt: {
      bridge: [[19.75, 22.7]],
      tunnel: [[15.2, 16.0]],
      kick: [[13.6, 12, 1.4], [17.6, 10, 1.2]],
      pads: [[0.7, 0], [9.5, 0.3], [21, 0]],
      cubes: [1.7, 7.4, 12.6, 18.4, 22.5],
      town: [[0.15, 2.3, -1], [12.2, 14.2, 0, 2], [3.2, 6.5, 1, 3], [16.5, 19.2, 0, 2.5]],
      hamlets: [[1050, 850, 6], [-150, 200, 6], [700, -1000, 5], [1900, -100, 5]],
      marks: [[13.0, 1, 'church', 100], [7.5, -1, 'windmill', 150], [10.3, 1, 'church', 200], [16.6, -1, 'windmill', 150]],
      isles: [[-1150, 2150, 'ship', 25, 1.6], [500, 1980, 'ship', 25, 1.3]],
      mounds: 14,
    },
    shortcut: { from: 3.9, to: 8.6, pts: [[1330, 330, 5.8], [1160, 120, 6.6]], W: 70, band: 20, edge: 'w', kick: [[1.6, 10, 1.4]], gap: [[1.68, 1.85]], surf: 'dirt' },
  },
  {
    name: 'Mesa du Couchant', theme: 4, W: 110, band: 60,
    // moyen : départ dans la grand-rue du village en adobe, montée en lacets sur la mesa (9 m), viaduc entre deux
    // mesas, raccourci au-dessus d'une crevasse, saut au bord de la falaise, tunnel dans l'éperon rocheux, retour par l'oued
    pts: [[0, 0, 0, 0], [600, 0, 0, 0], [1000, -80, 0.3, 0.06], [1300, -320, 1.2, 0.1], [1350, -650, 2.5, 0.12],
      [1100, -850, 3.8, 0.12], [750, -800, 5, 0.1], [550, -1050, 6.2, 0.12], [700, -1350, 7.4, 0.1], [1100, -1450, 8.4, 0.06],
      [1550, -1350, 9, 0], [2150, -1100, 9, 0.1], [2350, -600, 8.6, 0.08], [2000, -180, 6, 0.06], [1700, 150, 4.2, 0.06],
      [1350, 400, 3.2, 0.1], [900, 500, 2.4, 0.06], [500, 700, 2, 0.1], [100, 650, 1.5, 0.1], [-250, 450, 1, 0.08],
      [-400, 150, 0.4, 0.06], [-300, 20, 0, 0.06]],
    opt: {
      surf: [[15.2, 18.6, 'dirt']],
      bridge: [[9.1, 10.2]],
      tunnel: [[13.3, 13.9]],
      kick: [[12.45, 12, 1.4], [17.3, 10, 1.2]],
      pads: [[0.6, 0], [8.3, 0.3], [14.4, -0.3]],
      cubes: [1.7, 6.5, 11.4, 16.2, 19.8],
      town: [[0.15, 1.6, 0], [18.6, 20.8, 1, 2.5], [2.2, 4.2, -1, 4], [15.5, 17.2, 1, 3]],
      hamlets: [[600, -450, 6], [1250, 900, 5], [-300, 900, 5], [2400, -800, 4]],
      marks: [[1.2, -1, 'mission', 80], [7.6, -1, 'arch', 150], [12.9, 1, 'watertower', 100], [17.8, -1, 'mission', 300], [4.8, 1, 'arch', 250]],
      mounds: 12,
    },
    shortcut: { from: 10.5, to: 12.95, pts: [[1990, -1050, 9], [2030, -600, 8.2]], W: 70, band: 20, edge: 'w', kick: [[1.6, 10, 1.5]], gap: [[1.72, 1.92]], pads: [[0.9, 0]] },
  },
  {
    name: 'Néon-City', theme: 5, W: 100, band: 40,
    // difficile : étroit ; pont sur le canal, chicane, bretelle en hélice qui monte au périphérique aérien (10 m)
    // en repassant au-dessus d'elle-même, viaduc au-dessus du canal, saut à la descente, tunnel sous les tours
    pts: [[0, 0, 0, 0], [550, 0, 0, 0], [900, 60, 0, 0.04], [1150, -80, 0, 0.04], [1400, 0, 0.5, 0.06],
      [1600, 250, 2, 0.1], [1550, 550, 4, 0.12], [1300, 650, 6, 0.12], [1100, 450, 7.5, 0.1], [1250, 180, 9, 0.06],
      [1600, 20, 10, 0.06], [1900, -250, 10, 0.08], [1800, -620, 9.5, 0.08], [1400, -750, 8, 0], [950, -700, 6, 0],
      [600, -560, 3.5, 0.06], [300, -700, 1.5, 0.08], [-50, -650, 0.5, 0.08], [-400, -500, 0, 0.06], [-550, -250, 0, 0.06],
      [-300, -20, 0, 0.04]],
    canal: [[960, -1400], [1040, -1400], [1040, 1400], [960, 1400]],
    opt: {
      bridge: [[2.15, 2.75], [8.8, 15]],
      tunnel: [[18.2, 19.1]],
      kick: [[15.3, 10, 1.2]],
      pads: [[0.5, 0], [3.6, -0.3], [10.4, 0], [16.8, 0]],
      cubes: [1.6, 6.2, 9.6, 12.2, 17.5],
      isles: [[1370, 340, 'tower', 20]],
    },
    shortcut: { from: 9.95, to: 13.3, pts: [[1690, -260, 10.4], [1580, -530, 9.6]], W: 65, band: 15, edge: 'w', kick: [[1.45, 10, 1.4]], gap: [[1.58, 1.86]], pads: [[0.9, 0]] },
  },
  {
    name: 'Lac aux Lanternes', theme: 6, W: 115, band: 60,
    // facile à moyen : rue du village, lacets dans la colline aux cerisiers, saut du belvédère, puis long ponton
    // en S sur le lac autour de la pagode ; raccourci : la vieille jetée, sans barrière et coupée en deux
    pts: [[0, 0, 0, 0], [600, 0, 0, 0], [1060, -60, 0.4, 0.06], [1380, -320, 2.5, 0.12], [1330, -690, 5.5, 0.12],
      [980, -820, 8, 0.1], [700, -620, 10, 0.12], [380, -560, 11.5, 0.1], [190, -850, 12.6, 0.12], [-120, -1080, 13, 0.08],
      [-520, -1030, 12, 0.06], [-800, -760, 9.5, 0.08], [-1080, -520, 6.3, 0.06], [-1420, -300, 3.4, 0.1], [-1560, 80, 1.8, 0.08],
      [-1400, 440, 1.6, 0.1], [-1040, 560, 1.6, 0.08], [-820, 1000, 1.6, 0.08], [-400, 1060, 1.6, 0.1], [-230, 580, 1.4, 0.08],
      [-380, 260, 1.4, 0.08], [-250, 30, 1.1, 0.07]],
    sea: [[-1900, -60], [-700, -60], [-560, 160], [-560, 420], [-40, 420], [40, 1300], [-1900, 1300]],
    opt: {
      kick: [[10.6, 12, 1.4], [13.1, 10, 1.1]],
      pads: [[0.7, 0], [7.4, 0], [14.9, 0.2]],
      cubes: [1.7, 6.6, 11.9, 17.4, 20.6],
      town: [[0.2, 2.3, 0], [8.8, 11.2, 0, 2], [13.2, 14.0, 0, 1.5], [19.8, 21.8, 0]],
      hamlets: [[700, -260, 6], [-700, -420, 5], [250, 700, 5]],
      isles: [[-620, 780, 'pagoda', 34, 1.7]],
      marks: [[3.4, -1, 'gate', 40], [8.4, -1, 'gate', 60], [11.6, 1, 'gate', 60]],
      mounds: 14,
    },
    shortcut: { from: 14.2, to: 18.7, pts: [[-1270, 150, 1.6], [-880, 240, 1.6], [-520, 520, 1.6]], W: 70, band: 16, edge: 'd', kick: [[3.1, 9, 1.3]], gap: [[3.2, 3.38]], pads: [[2.5, 0]] },
  },
  {
    name: 'Vallée Praline', theme: 7, W: 125, band: 70,
    // facile : grande boucle qui grimpe autour du gâteau géant et repasse au-dessus du départ, saut de la gaufre,
    // esses de réglisse, raccourci derrière le hameau : grand saut au-dessus du vide
    pts: [[0, 0, 0, 0], [620, 0, 0, 0], [1150, 10, 0.5, 0.06], [1560, -180, 2, 0.12], [1680, -560, 4.2, 0.12],
      [1450, -900, 6.4, 0.12], [1050, -960, 8.4, 0.12], [760, -720, 10, 0.1], [720, -340, 10.8, 0.04], [720, 60, 10.6, 0],
      [740, 440, 9.6, 0.04], [960, 760, 7.2, 0.1], [920, 1120, 5, 0.12], [560, 1260, 3.6, 0.1], [240, 1040, 2.6, 0.12],
      [60, 700, 2, 0.1], [-260, 560, 1.7, 0.1], [-500, 800, 1.4, 0.12], [-820, 960, 1.1, 0.12], [-1080, 720, 0.9, 0.12],
      [-1000, 360, 0.7, 0.1], [-740, 20, 0.3, 0.08], [-420, -90, 0, 0.04]],
    opt: {
      bridge: [[8.2, 9.8]],
      kick: [[10.35, 12, 1.5], [20.7, 10, 1.1]],
      pads: [[0.6, 0], [7.9, 0], [13.1, 0.3]],
      cubes: [1.6, 6.3, 12.4, 18.2, 21.9],
      town: [[0.2, 2.2, 0], [11, 12.6, 0, 2], [16.3, 18, 0, 2], [20.8, 22.8, 0]],
      hamlets: [[1250, 420, 6], [-150, -500, 6], [500, 800, 5]],
      isles: [[1200, -490, 'cake', 50, 1.7]],
      marks: [[10.6, 1, 'icecream', 100], [14.6, 1, 'icecream', 150], [19.2, 1, 'icecream', 100]],
      mounds: 16,
    },
    shortcut: { from: 13.3, to: 17.9, pts: [[200, 1290, 3], [-250, 1200, 2]], W: 75, band: 25, edge: 'w', kick: [[2.55, 10, 1.4]], gap: [[2.65, 2.86]], pads: [[1.9, 0]] },
  },
  {
    name: 'Île du Volcan', theme: 8, W: 110, band: 55,
    // moyen à difficile : plage, montée en lacets dans la jungle, corniche autour du cratère, tunnel dans le flanc,
    // pont au-dessus de la rivière de lave, épingle du temple ; raccourci : sauter la coulée
    pts: [[0, 0, 0.3, 0], [580, 0, 0.3, 0], [1050, -40, 0.5, 0.06], [1400, -240, 2.5, 0.12], [1330, -580, 5.5, 0.14],
      [1560, -880, 8.5, 0.12], [1880, -1160, 11.5, 0.08], [1860, -1560, 14.5, 0.12], [1480, -1760, 16.5, 0.1], [1040, -1700, 18, 0.06],
      [640, -1820, 18, 0.08], [240, -1700, 17, 0.1], [120, -1320, 14.5, 0.08], [-120, -1020, 12, 0.1], [-520, -1040, 9.5, 0.12],
      [-760, -760, 7, 0.12], [-560, -480, 5, 0.12], [-660, -220, 2.8, 0.12], [-560, 60, 0.9, 0.12], [-270, 10, 0.3, 0.04]],
    sea: [[-3200, 330], [4200, 330], [4200, 4200], [-3200, 4200]],
    canal: [[700, 400], [640, -260], [700, -760], [790, -760], [740, -260], [800, 400]],
    opt: {
      bridge: [[1.02, 1.5]],
      tunnel: [[8.75, 9.4]],
      kick: [[10.5, 12, 1.4], [14.4, 10, 1.2]],
      pads: [[0.6, 0], [6.1, 0], [12.4, 0]],
      cubes: [1.6, 5.4, 8.3, 11.3, 16.9],
      town: [[0.1, 1.0, 0], [2.0, 3.0, 0, 2], [13.6, 15.5, 0, 2.5], [18.5, 19.8, 0]],
      hamlets: [[-300, -330, 5], [1500, 60, 5]],
      isles: [[800, -1120, 'volcano', 80]],
      marks: [[16.2, 1, 'temple', 0], [3.3, -1, 'temple', 60]],
      mounds: 10,
    },
    shortcut: { from: 4.95, to: 8.2, pts: [[1490, -1150, 11.6], [1420, -1450, 14.6]], W: 70, band: 20, edge: 'd', kick: [[2.35, 10, 1.4]], gap: [[2.45, 2.7]], pads: [[1.4, 0]] },
  },
];

// ---------------------------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------------------------
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Courbe lissée (Catmull-Rom) puis points régulièrement espacés de STEP. Chaque point : [x, y, h, dévers, u].
function resample(ctrl, closed) {
  const n = ctrl.length;
  const get = (i) => (closed ? ctrl[(i + n) % n] : ctrl[clamp(i, 0, n - 1)]);
  const segs = closed ? n : n - 1;
  const cr = (a, b, c, d, t) => {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
  };
  const dense = [];
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let k = 0; k < 30; k++) {
      const t = k / 30;
      dense.push([cr(p0[0], p1[0], p2[0], p3[0], t), cr(p0[1], p1[1], p2[1], p3[1], t),
        cr(p0[2], p1[2], p2[2], p3[2], t), lerp(p1[3], p2[3], t), i + t]);
    }
  }
  if (!closed) dense.push([...ctrl[n - 1].slice(0, 4), n - 1]);
  const out = [dense[0]];
  let carry = 0;
  const M = closed ? dense.length : dense.length - 1;
  for (let i = 1; i <= M; i++) {
    const a = dense[i - 1];
    let b = dense[closed ? i % dense.length : i];
    if (closed && i === dense.length) b = [...b.slice(0, 4), n]; // u continue au-delà du dernier point
    const d0 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let s = 0;
    while (carry + (d0 - s) >= STEP) {
      s += STEP - carry;
      carry = 0;
      const f = s / d0;
      out.push(a.map((v, j) => lerp(v, b[j], f)));
    }
    carry += d0 - s;
  }
  if (closed) {
    const l = out[out.length - 1];
    if (Math.hypot(l[0] - out[0][0], l[1] - out[0][1]) < STEP * 0.5) out.pop();
  } else {
    const last = dense[dense.length - 1];
    if (carry > STEP * 0.35) out.push(last); else out[out.length - 1] = last;
  }
  for (const p of out) if (p[4] >= n) p[4] -= n;
  return out;
}

// Construit un chemin (piste fermée ou raccourci ouvert) à partir de ses points de contrôle déjà à l'échelle.
function makePath(ctrl, closed, opt = {}) {
  const raw = resample(ctrl, closed);
  const N = raw.length;
  const pts = raw.map((p) => [p[0], p[1]]);
  const h = raw.map((p) => p[2] || 0);
  const bankMag = raw.map((p) => p[3] || 0);
  const us = raw.map((p) => p[4]);
  const wrap = (i) => (closed ? (i + N) % N : clamp(i, 0, N - 1));
  const tangents = pts.map((p, i) => {
    const q = pts[wrap(i + 1)], o = pts[wrap(i - 1)];
    const dx = q[0] - o[0], dy = q[1] - o[1], l = Math.hypot(dx, dy) || 1;
    return [dx / l, dy / l];
  });
  const s = [0];
  for (let i = 1; i < N; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const length = s[N - 1] + (closed ? Math.hypot(pts[0][0] - pts[N - 1][0], pts[0][1] - pts[N - 1][1]) : 0);
  // dévers : signe donné par la courbure (l'extérieur du virage monte), lissé le long de la piste
  const signed = pts.map((_, i) => {
    const [ax, ay] = tangents[wrap(i - 4)], [bx, by] = tangents[wrap(i + 4)];
    const c = ax * by - ay * bx;
    return -bankMag[i] * clamp(c / 0.2, -1, 1);
  });
  const bank = signed.map((_, i) => {
    let a = 0, k = 0;
    for (let d = -6; d <= 6; d++) { const j = wrap(i + d); a += signed[j]; k++; }
    return a / k;
  });
  // En dévers, le bord intérieur descend : on remonte la route pour qu'il reste au-dessus du sol (sinon l'herbe la recouvre)
  if (closed) {
    const half = ((opt.W || W_DEFAULT) + (opt.band ?? BAND_DEFAULT)) * S, at = (a, i) => a[wrap(i)], win = [-6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6];
    const need = h.map((v, i) => Math.max(0, Math.abs(bank[i]) * half - v));
    const wide = need.map((_, i) => Math.max(...win.map((d) => at(need, i + d))));
    for (let i = 0; i < N; i++) h[i] += win.reduce((q, d) => q + at(wide, i + d), 0) / win.length; // montée en douceur
  }
  // u -> indice
  const idxOfU = (u) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < N; i++) {
      let d = Math.abs(us[i] - u);
      if (closed) d = Math.min(d, ctrl.length - d);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  const range = (u0, u1, fn) => {
    const i0 = idxOfU(u0), i1 = idxOfU(u1);
    const len = closed ? (i1 - i0 + N) % N : i1 - i0;
    for (let k = 0; k <= len; k++) fn(wrap(i0 + k));
  };
  const surf = new Array(N).fill(0); // 0 asphalte, 1 terre
  const bridge = new Array(N).fill(false), tunnel = new Array(N).fill(false), voids = new Array(N).fill(false);
  const edge = { 1: new Array(N).fill(opt.edge || 'w'), [-1]: new Array(N).fill(opt.edge || 'w') };
  for (const [u0, u1, kind] of opt.surf || []) range(u0, u1, (i) => { surf[i] = kind === 'dirt' ? 1 : 0; });
  if (opt.surfAll === 'dirt') surf.fill(1);
  for (const [u0, u1] of opt.bridge || []) range(u0, u1, (i) => { bridge[i] = true; });
  for (const [u0, u1] of opt.tunnel || []) range(u0, u1, (i) => { tunnel[i] = true; });
  for (const [u0, u1] of opt.gap || []) range(u0, u1, (i) => { voids[i] = true; });
  for (const [u0, u1, side, kind] of opt.edgeRanges || []) range(u0, u1, (i) => { edge[side][i] = kind; });
  // tremplins : rampe qui monte jusqu'à la lèvre, puis le sol retombe d'un coup
  const kicks = [];
  for (const [u, lenM, hM] of opt.kick || []) {
    const lip = idxOfU(u);
    let i = lip, first = lip;
    while (true) {
      const back = (s[lip] - s[i] + length) % length || 0;
      if (back > lenM / S) break;
      h[i] += hM * (1 - back / (lenM / S));
      first = i;
      const ni = wrap(i - 1);
      if (ni === i) break;
      i = ni;
    }
    kicks.push({ lip, first, h: hM, len: lenM });
  }
  return {
    closed, pts, tangents, N, h, bank, s, length, surf, bridge, tunnel, void: voids, edge, kicks, idxOfU, us,
    W: opt.W || W_DEFAULT, band: opt.band ?? BAND_DEFAULT,
  };
}

// Raccourci : part du point `from` de la piste et la rejoint au point `to` (indices de la piste),
// en passant par ses propres points (x, y, h). Ses options (kick, gap) ont un u compté sur ses points de contrôle,
// dont les deux premiers sont ajoutés automatiquement (0 = départ sur la piste, 1 = juste après).
function buildShortcut(main, sc) {
  const iFrom = main.idxOfU(sc.from), iTo = main.idxOfU(sc.to);
  const P = (i, ahead) => {
    const [x, y] = main.pts[i], [tx, ty] = main.tangents[i];
    return [x + tx * ahead, y + ty * ahead, main.h[i], 0];
  };
  const ctrl = [P(iFrom, 0), P(iFrom, 160), ...sc.pts.map(([x, y, h]) => [x * SCALE, y * SCALE, h, 0]), P(iTo, -160), P(iTo, 0)];
  const path = makePath(ctrl, false, { W: sc.W, band: sc.band, edge: sc.edge, kick: sc.kick, gap: sc.gap, surfAll: sc.surf });
  path.from = iFrom;
  path.to = iTo;
  path.pads = (sc.pads || []).map(([u, off]) => ({ i: path.idxOfU(u), off: off * path.W * 0.6, len: 4, hw: 30 }));
  // Là où le raccourci est encore (ou déjà) sur la piste, il en prend exactement la hauteur : une seule surface,
  // pas de marche entre les deux. Transition douce sur la largeur du couloir.
  const half = main.W + main.band;
  for (let i = 0; i < path.N; i++) {
    const near = i < path.N / 2 ? iFrom : iTo;
    const nr = nearest(main, path.pts[i][0], path.pts[i][1], near, 40);
    // à l'arrivée, le raccourci peut rejoindre la piste de biais : on raccorde plus tôt pour que ses côtés,
    // qui atteignent le couloir de la piste avant son axe, soient déjà à la bonne hauteur
    const w = clamp((nr.dist - half) / (half * (i < path.N / 2 ? 0.7 : 1.2)), 0, 1);
    if (w >= 1) continue;
    const hm = heightAt(main, nr.j, nr.t, clamp(nr.lat, -half, half));
    path.h[i] = lerp(hm, path.h[i], w);
    // même dévers que la piste à cet endroit : sinon une marche apparaît sur les côtés du couloir commun
    const [ax, ay] = path.tangents[i], [bx, by] = main.tangents[nr.j];
    path.bank[i] = lerp(Math.sign(ax * bx + ay * by || 1) * main.bank[nr.j], path.bank[i], w);
  }
  // Raccourci qui arrive de biais : son bord côté piste entre dans le couloir de la piste avant son axe.
  // On penche alors la chaussée du raccourci (dévers) pour que ce bord soit à la hauteur de la piste.
  const sHalf = path.W + path.band;
  for (let i = 0; i < path.N; i++) {
    const near = i < path.N / 2 ? iFrom : iTo;
    const [tx, ty] = path.tangents[i];
    let best = null;
    for (const side of [1, -1]) {
      const L = side * sHalf, ex = path.pts[i][0] - ty * L, ey = path.pts[i][1] + tx * L;
      const nr = nearest(main, ex, ey, near, 40);
      if (nr.dist < half && (!best || nr.dist < best.nr.dist)) best = { L, nr };
    }
    if (!best) continue;
    const he = heightAt(main, best.nr.j, best.nr.t, best.nr.lat);
    const edge = path.h[i] + path.bank[i] * best.L * S;
    if (Math.abs(he - edge) < 0.05) continue;
    path.bank[i] = clamp((he - path.h[i]) / (best.L * S), -0.08, 0.08);
  }
  // les bouts du raccourci sont sur la piste : pas de bord à ses deux extrémités
  return path;
}

export function buildTrack(def) {
  const ctrl = def.pts.map((p) => [p[0] * SCALE, p[1] * SCALE, p[2] || 0, p[3] || 0]);
  const o = def.opt || {};
  const edgeRanges = (o.edge || []).map((e) => e);
  const t = makePath(ctrl, true, { ...o, edgeRanges, W: def.W, band: def.band });
  const { N, pts, tangents } = t;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  t.box = { minX, minY, maxX, maxY };
  t.sc = def.shortcut ? buildShortcut(t, def.shortcut) : null;
  // eau (décor et chutes) : mer au bord de la Côte, canal de la Ville
  const sc2 = (poly) => (poly ? poly.map(([x, y]) => [x * SCALE, y * SCALE]) : null);
  t.sea = sc2(def.sea);
  t.canal = sc2(def.canal);
  t.name = def.name;
  t.town = o.town || null; // rues bordées de maisons : [[u0, u1, côté]]
  t.hamlets = o.hamlets || null; // hameaux : [[x, y, nombre de maisons]]
  t.isles = o.isles || null; // grand repère posé à un endroit choisi, même sur l'eau : [[x, y, genre, rayon m, échelle]]
  t.marks = o.marks || null; // monuments : [[u, côté, 'windmill' | 'church' | …, recul]]
  t.mounds = o.mounds || 0; // nombre de buttes dans la campagne
  t.fields = o.fields || 0; // nombre de champs cultivés
  t.theme = def.theme;
  const W = t.W;
  // Plaques d'accélération
  const pads = [];
  if (o.pads) {
    for (const [u, off] of o.pads) pads.push({ i: t.idxOfU(u), off: off * W * 0.6, len: 4, hw: 36 });
  } else {
    // anciens circuits : sur les portions bien droites, espacées le long du tour
    const OFFS = [0, -W * 0.45, W * 0.45];
    for (let i = 30; i < N - 20 && pads.length < 4; i++) {
      if (pads.length && i - pads[pads.length - 1].i < N / 5) continue;
      let bend = 0;
      for (let k = 1; k <= 14; k++) {
        const [ax, ay] = tangents[i], [bx, by] = tangents[(i + k) % N];
        bend = Math.max(bend, Math.abs(ax * by - ay * bx));
      }
      if (bend < 0.06) pads.push({ i, off: OFFS[pads.length % 3], len: 4, hw: 36 });
    }
  }
  t.pads = pads;
  // Rangées de cubes surprise en travers de la route
  const cubes = [];
  const rows = o.cubes ? o.cubes.map((u) => t.idxOfU(u)) : [0.1, 0.36, 0.62, 0.86].map((f) => Math.floor(N * f));
  for (let i of rows) {
    while (pads.some((p) => Math.abs(p.i - i) < 8)) i = (i + 6) % N;
    const [x, y] = pts[i], [tx, ty] = tangents[i];
    for (const of of [-0.6, -0.2, 0.2, 0.6]) cubes.push({ i, x: x - ty * of * W, y: y + tx * of * W, h: heightAt(t, i, 0, of * W) });
  }
  t.cubes = cubes;
  // Points de contrôle (retour après une chute) : environ tous les 10e du tour, jamais sur un vide ni un tremplin
  const cps = [];
  const nCp = 10;
  for (let k = 0; k < nCp; k++) {
    let i = Math.floor((k / nCp) * N);
    let guard = 0;
    while (guard++ < N && (t.void[i] || t.kicks.some((q) => inRange(i, q.first - 4, q.lip + 30, N)) || t.bridge[i] !== t.bridge[(i + 3) % N])) i = (i + 1) % N;
    if (!cps.includes(i)) cps.push(i);
  }
  t.cps = cps.sort((a, b) => a - b);
  return t;
}

const inRange = (i, a, b, N) => ((i - a + N) % N) <= ((b - a + N) % N);

// Hauteur de la piste au point i, à une distance latérale lat (unités, positive à gauche) : altitude + dévers.
export function heightAt(path, i, t = 0, lat = 0) {
  const j = path.closed ? (i + 1) % path.N : Math.min(path.N - 1, i + 1);
  return lerp(path.h[i], path.h[j], t) + lerp(path.bank[i], path.bank[j], t) * lat * S;
}

// Point le plus proche d'un chemin (recherche autour de l'indice précédent si fourni : indispensable aux
// croisements en 8, où le dessus et le dessous de la piste ont les mêmes x, y).
export function nearest(path, x, y, around = null, win = 16) {
  const { pts, N, closed } = path;
  let best = -1, bestD = Infinity;
  const check = (i) => {
    const d = (pts[i][0] - x) ** 2 + (pts[i][1] - y) ** 2;
    if (d < bestD) { bestD = d; best = i; }
  };
  if (around === null) for (let i = 0; i < N; i++) check(i);
  else if (closed) for (let k = -win; k <= win; k++) check((around + k + N) % N);
  else for (let i = Math.max(0, around - win); i <= Math.min(N - 1, around + win); i++) check(i);
  // projection sur le segment voisin pour une distance précise
  let px = pts[best][0], py = pts[best][1], bestSeg = Infinity, sj = best, st = 0;
  const segs = closed ? [(best - 1 + N) % N, best] : [best - 1, best].filter((j) => j >= 0 && j < N - 1);
  for (const j of segs) {
    const a = pts[j], b = pts[closed ? (j + 1) % N : j + 1];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const tt = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1), 0, 1);
    const qx = a[0] + dx * tt, qy = a[1] + dy * tt;
    const d = (qx - x) ** 2 + (qy - y) ** 2;
    if (d < bestSeg) { bestSeg = d; px = qx; py = qy; sj = j; st = tt; }
  }
  const [tx, ty] = path.tangents[sj];
  const lat = (x - px) * -ty + (y - py) * tx; // > 0 : à gauche dans le sens de la course
  return { i: best, j: sj, t: st, dist: Math.sqrt(bestSeg), px, py, lat };
}

// Point le plus proche parmi ceux d'altitude voisine (pour le décor : un pont ne cache pas la route du dessous).
export function nearestLayer(path, x, y, h, tol = 3) {
  let best = -1, bd = Infinity;
  for (let i = 0; i < path.N; i++) {
    if (Math.abs(path.h[i] - h) > tol) continue;
    const d = (path.pts[i][0] - x) ** 2 + (path.pts[i][1] - y) ** 2;
    if (d < bd) { bd = d; best = i; }
  }
  return { i: best, dist: Math.sqrt(bd) };
}

// Distance au circuit (piste ou raccourci), sans tenir compte de l'altitude.
export function distAll(track, x, y) {
  let d = nearest(track, x, y).dist;
  if (track.sc) d = Math.min(d, nearest(track.sc, x, y).dist);
  return d;
}

// Sol sous un point repéré par nearest() sur un chemin : altitude en mètres, ou null s'il n'y a rien
// (vide d'un saut, au-delà d'un bord « vide »).
export function groundOn(path, nr) {
  const k = path.closed ? (nr.j + 1) % path.N : Math.min(path.N - 1, nr.j + 1);
  const v = nr.t < 0.5 ? path.void[nr.j] : path.void[k];
  if (v) return null;
  const half = path.W + path.band;
  if (nr.dist > half - 2) {
    const side = nr.lat >= 0 ? 1 : -1;
    if (path.edge[side][nr.t < 0.5 ? nr.j : k] === 'd') return null;
  }
  const lat = clamp(nr.lat, -half, half);
  return heightAt(path, nr.j, nr.t, lat);
}

// Où est la voiture ? Choisit entre la piste et le raccourci (celui qui la contient, à l'altitude la plus proche).
// hint = { idx (indice sur la piste), sc (sur le raccourci ?), scIdx }. Renvoie le chemin choisi, sa projection,
// le sol, et si la voiture est dans le couloir autorisé (sinon : mur, ou chute si le bord est un vide).
export function locate(track, x, y, z, hint, carR = 17) {
  const cands = [];
  const m = nearest(track, x, y, hint.idx);
  cands.push({ path: track, nr: m, sc: false });
  const sc = track.sc;
  if (sc) {
    const n2 = nearest(sc, x, y, hint.sc ? hint.scIdx : null, 20);
    cands.push({ path: sc, nr: n2, sc: true });
  }
  for (const c of cands) {
    c.limit = c.path.W + c.path.band - carR;
    c.inside = c.nr.dist <= c.limit;
    c.ground = groundOn(c.path, c.nr);
    const hRef = heightAt(c.path, c.nr.j, c.nr.t, clamp(c.nr.lat, -c.limit, c.limit));
    c.hRef = hRef;
    // sur le raccourci, ses deux bouts se confondent avec la piste : on préfère la piste
    c.score = (c.inside ? 0 : 1000 + c.nr.dist - c.limit) + Math.abs(z - hRef) * 8 + (c.sc ? 4 : 0);
  }
  cands.sort((a, b) => a.score - b.score);
  const best = cands[0];
  best.insideAny = cands.some((c) => c.inside && Math.abs(z - c.hRef) < 4);
  return best;
}

// Indice « de progression » sur la piste pour une position sur le raccourci.
export function scProgress(track, scIdx) {
  const sc = track.sc;
  const span = (sc.to - sc.from + track.N) % track.N;
  return (sc.from + Math.round((span * scIdx) / Math.max(1, sc.N - 1))) % track.N;
}

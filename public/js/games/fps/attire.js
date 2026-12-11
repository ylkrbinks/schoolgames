// Pièces du personnage communes à l'Arène (fps/avatar.js) et au pilote des karts (course/build.js) :
// cheveux, coiffes et motifs de veste. Mêmes formes, mêmes couleurs : le joueur reconnaît son personnage
// d'un jeu à l'autre.
// Mesures pour une tête de 0,5 m posée en y = 0 (dessus de la tête en y = 0,51), visage vers -z.
// box(parent, largeur, hauteur, profondeur, matériau, x, y, z, arrondi) crée le pavé (fourni par chaque jeu).
// mats : { team, teamDark, white, dark, olive, tan, gold, glass, hair }.
export const HEAD = 0.5;

// Cheveux : nuque, tempes et, sans couvre-chef (ou sous un bandeau), le dessus et une frange.
export function buildHair(group, hat, mats, box) {
  const top = hat === 'none' || hat === 'bandana' || hat === 'mask' || hat === 'goggles';
  box(group, 0.52, 0.3, 0.06, mats.hair, 0, 0.36, 0.255, 0.02); // nuque
  for (const sx of [-1, 1]) box(group, 0.03, 0.2, 0.34, mats.hair, sx * 0.255, 0.4, 0.05, 0.01); // tempes
  if (!top) return;
  box(group, 0.52, 0.08, 0.52, mats.hair, 0, 0.54, 0, 0.03); // dessus
  box(group, 0.5, 0.07, 0.04, mats.hair, 0, 0.465, -0.255, 0.012); // frange
  box(group, 0.16, 0.05, 0.04, mats.hair, -0.13, 0.42, -0.258, 0.012); // mèche
}

// Couvre-chef. hat : none, cap, beanie, mask, pilot, crown, bush, bandana, helmet ; goggles (kart : lunettes sur le front).
export function buildHat(acc, hat, mats, box) {
  const { team, teamDark, white, dark, olive, tan, gold, glass } = mats;
  const top = HEAD + 0.01;
  if (hat === 'none') return;
  if (hat === 'goggles') {
    // Lunettes de pilote relevées sur le front
    box(acc, 0.53, 0.05, 0.53, dark, 0, top - 0.1, 0, 0.012);
    for (const x of [-0.11, 0.11]) box(acc, 0.17, 0.11, 0.06, glass, x, top - 0.1, -0.27, 0.03);
  } else if (hat === 'cap') {
    // Casquette aux couleurs de la veste, visière vers l'avant
    box(acc, 0.54, 0.14, 0.54, team, 0, top + 0.02, 0, 0.05);
    box(acc, 0.5, 0.03, 0.26, teamDark, 0, top - 0.04, -0.36, 0.012);
    box(acc, 0.06, 0.03, 0.06, white, 0, top + 0.1, 0, 0.01);
  } else if (hat === 'beanie') {
    // Bonnet à revers + pompon
    box(acc, 0.54, 0.2, 0.54, team, 0, top + 0.03, 0, 0.06);
    box(acc, 0.56, 0.08, 0.56, teamDark, 0, top - 0.08, 0, 0.02);
    box(acc, 0.14, 0.12, 0.14, white, 0, top + 0.18, 0, 0.05);
  } else if (hat === 'mask') {
    // Masque de ninja : bandeau sur le front + bas du visage couvert, les yeux restent visibles
    box(acc, 0.53, 0.1, 0.53, dark, 0, top - 0.09, 0, 0.012);
    box(acc, 0.53, 0.2, 0.53, dark, 0, top - 0.4, 0, 0.012);
    box(acc, 0.08, 0.2, 0.04, dark, 0.05, top - 0.17, 0.28, 0.01).rotation.z = 0.35;
  } else if (hat === 'pilot') {
    // Casque de pilote : coque blanche, visière bleue
    box(acc, 0.58, 0.2, 0.58, white, 0, top + 0.02, 0, 0.07);
    box(acc, 0.6, 0.1, 0.6, white, 0, top - 0.12, 0.02, 0.03);
    box(acc, 0.48, 0.13, 0.03, glass, 0, top - 0.17, -0.3, 0.012);
    box(acc, 0.06, 0.06, 0.5, team, 0, top + 0.13, 0, 0.012);
  } else if (hat === 'crown') {
    // Couronne dorée
    box(acc, 0.53, 0.1, 0.53, gold, 0, top + 0.03, 0, 0.012);
    for (const [x, z] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2], [0, -0.2], [0, 0.2], [-0.2, 0], [0.2, 0]]) box(acc, 0.08, 0.12, 0.08, gold, x, top + 0.13, z, 0.01);
    box(acc, 0.07, 0.07, 0.02, glass, 0, top + 0.03, -0.272, 0.008);
  } else if (hat === 'bush') {
    // Chapeau de brousse à large bord
    box(acc, 0.76, 0.04, 0.76, tan, 0, top - 0.02, 0, 0.015);
    box(acc, 0.5, 0.16, 0.5, tan, 0, top + 0.06, 0, 0.03);
    box(acc, 0.52, 0.05, 0.52, olive, 0, top + 0.01, 0, 0.012);
  } else if (hat === 'bandana') {
    // Bandana : bandeau aux couleurs de l'équipe, nœud derrière
    box(acc, 0.52, 0.08, 0.52, team, 0, top - 0.11, 0, 0.012);
    box(acc, 0.1, 0.18, 0.04, team, 0.06, top - 0.2, 0.28, 0.01).rotation.z = 0.3;
    box(acc, 0.1, 0.16, 0.04, team, -0.06, top - 0.21, 0.28, 0.01).rotation.z = -0.4;
  } else {
    // Casque militaire
    box(acc, 0.56, 0.16, 0.56, olive, 0, top + 0.04, 0, 0.05);
    box(acc, 0.6, 0.05, 0.6, olive, 0, top - 0.03, 0.01, 0.015);
    box(acc, 0.16, 0.08, 0.03, dark, 0, top + 0.02, -0.29, 0.01); // support de lunettes
  }
}

// Motif sur le devant de la veste. torsoH : hauteur du torse ; z : devant de la veste ; sideX : demi-largeur.
export function buildMotif(group, kind, mats, box, torsoH = 0.7, z = -0.177, sideX = 0.302) {
  const { white, teamDark, dark, gold, olive } = mats;
  const T = torsoH;
  if (kind === 'badge') {
    box(group, 0.14, 0.14, 0.02, white, -0.15, T - 0.22, z, 0.01);
    box(group, 0.08, 0.08, 0.022, teamDark, -0.15, T - 0.22, z - 0.001, 0.008);
  } else if (kind === 'stripes') {
    for (const x of [-0.09, 0.09]) box(group, 0.06, T - 0.2, 0.02, white, x, T / 2 + 0.02, z, 0.008);
  } else if (kind === 'sash') {
    // Cartouchière en diagonale, avec des cartouches dorées
    const s = box(group, 0.1, T * 1.23, 0.03, dark, 0, T / 2 + 0.03, z, 0.01);
    s.rotation.z = 0.72;
    for (let i = -2; i <= 2; i++) {
      const b = box(group, 0.075, 0.045, 0.03, gold, -i * 0.11 * Math.sin(0.72), T / 2 + 0.03 + i * 0.11 * Math.cos(0.72), z - 0.012, 0.008);
      b.rotation.z = 0.72;
    }
  } else if (kind === 'chevron') {
    for (let i = 0; i < 3; i++) {
      const y = T - 0.2 - i * 0.1;
      box(group, 0.2, 0.045, 0.02, white, -0.075, y, z, 0.008).rotation.z = -0.5;
      box(group, 0.2, 0.045, 0.02, white, 0.075, y, z, 0.008).rotation.z = 0.5;
    }
  } else if (kind === 'camo') {
    // Taches sombres et claires, devant et sur les côtés
    const k = T / 0.7;
    const spots = [[-0.18, 0.5, 0.16, 0.1], [0.12, 0.58, 0.2, 0.08], [0.02, 0.32, 0.14, 0.12], [-0.12, 0.18, 0.18, 0.08], [0.2, 0.22, 0.12, 0.12], [-0.02, 0.44, 0.1, 0.06]];
    spots.forEach(([x, y, w, hh], i) => box(group, w, hh, 0.02, i % 2 ? olive : dark, x, y * k, z, 0.008));
    for (const sx of [-1, 1]) {
      box(group, 0.02, 0.12, 0.14, dark, sx * sideX, 0.45 * k, -0.05, 0.008);
      box(group, 0.02, 0.1, 0.12, olive, sx * sideX, 0.22 * k, 0.07, 0.008);
    }
  } else if (kind === 'bolt') {
    // Éclair doré en trois traits
    const k = T / 0.7;
    box(group, 0.08, 0.24 * k, 0.02, gold, 0.05, 0.52 * k, z, 0.008).rotation.z = -0.45;
    box(group, 0.16, 0.05, 0.02, gold, 0.0, 0.4 * k, z, 0.008);
    box(group, 0.08, 0.24 * k, 0.02, gold, -0.05, 0.28 * k, z, 0.008).rotation.z = -0.45;
  }
}

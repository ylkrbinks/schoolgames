// Étalonnage commun à toutes les cartes de l'Arène : couleurs plus nuancées.
// On rapproche chaque couleur (matériaux et textures dessinées sur canvas) de sa luminosité,
// ce qui retire l'effet « couleurs criardes » sans assombrir la scène.
// sat = part de couleur conservée (1 = inchangé, 0 = noir et blanc).

function desatCanvas(img, sat) {
  if (!img || !img.getContext || !img.width) return;
  const g = img.getContext('2d');
  const data = g.getImageData(0, 0, img.width, img.height);
  const a = data.data;
  for (let i = 0; i < a.length; i += 4) {
    const l = 0.299 * a[i] + 0.587 * a[i + 1] + 0.114 * a[i + 2];
    a[i] = l + (a[i] - l) * sat;
    a[i + 1] = l + (a[i + 1] - l) * sat;
    a[i + 2] = l + (a[i + 2] - l) * sat;
  }
  g.putImageData(data, 0, 0);
}
function desatColor(c, sat) {
  const l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  c.setRGB(l + (c.r - l) * sat, l + (c.g - l) * sat, l + (c.b - l) * sat);
}

// À appeler une fois la scène construite, avant le premier affichage.
// skip : matériaux à laisser intacts (repères de gameplay, couleurs animées).
export function nuance(scene, sat = 0.72, skip = new Set()) {
  const mats = new Set(), imgs = new Set();
  scene.traverse((o) => {
    const list = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of list) if (!skip.has(m) && !m.isShaderMaterial) mats.add(m);
  });
  for (const m of mats) {
    if (m.color) desatColor(m.color, sat);
    if (m.emissive) desatColor(m.emissive, sat);
    const img = m.map?.image;
    if (img && !imgs.has(img)) { imgs.add(img); desatCanvas(img, sat); m.map.needsUpdate = true; }
  }
}

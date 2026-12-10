// Rig : matériaux partagés (flat shading + léger liseré de lumière « rim ») et géométrie de base.
// Un matériau par couleur, partagé par toutes les mains, bras et personnages : peu d'objets à créer,
// et changer de skin revient à changer de référence de matériau, sans rien reconstruire.
import * as THREE from '../../../../vendor/three.min.js';

// Réglage global du liseré (le rendu du viewmodel pourra le renforcer à l'étape 4).
export const RIM = {
  color: { value: new THREE.Color(0xdfe8ff) },
  strength: { value: 0.22 },
  power: { value: 2.6 },
};

const CACHE = new Map();

// Matériau mat, à facettes, avec liseré. kind : 'skin' | 'cloth' | 'leather' | 'plate' | 'nail'
const KINDS = {
  skin: { roughness: 0.72, metalness: 0 },
  cloth: { roughness: 0.95, metalness: 0 },
  leather: { roughness: 0.6, metalness: 0 },
  plate: { roughness: 0.42, metalness: 0.35 },
  nail: { roughness: 0.4, metalness: 0 },
  glow: { roughness: 0.5, metalness: 0 },
};

export function rigMaterial(color, kind = 'skin') {
  const key = kind + ':' + new THREE.Color(color).getHexString();
  let m = CACHE.get(key);
  if (m) return m;
  const k = KINDS[kind] ?? KINDS.skin;
  m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: k.roughness, metalness: k.metalness });
  if (kind === 'glow') { m.emissive = new THREE.Color(color); m.emissiveIntensity = 1.4; }
  m.onBeforeCompile = (shader) => {
    shader.uniforms.rimColor = RIM.color;
    shader.uniforms.rimStrength = RIM.strength;
    shader.uniforms.rimPower = RIM.power;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 rimColor;\nuniform float rimStrength;\nuniform float rimPower;')
      .replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n  float rimF = pow(1.0 - saturate(abs(dot(normal, normalize(vViewPosition)))), rimPower);\n  totalEmissiveRadiance += rimColor * rimF * rimStrength;',
      );
  };
  m.customProgramCacheKey = () => 'rig-rim';
  CACHE.set(key, m);
  return m;
}

// Couleur éclaircie / assombrie (pour les ongles, les coutures, les ombres de tissu).
export function shade(color, k) {
  const c = new THREE.Color(color);
  if (k >= 0) c.lerp(new THREE.Color(0xffffff), k);
  else c.multiplyScalar(1 + k);
  return c.getHex();
}

// ---------- géométrie : pavé chanfreiné (44 triangles) ----------
// Pavé de taille w (x) × h (y) × d (z), arêtes coupées de c, centré sur l'origine.
// taper : facteur d'échelle (x, y) appliqué à la face avant (z négatif), pour affiner un doigt vers le bout.
const GEO = new Map();
export function chamferBox(w, h, d, c = 0.003, taper = 1) {
  const key = [w, h, d, c, taper].map((v) => v.toFixed(5)).join('|');
  let g = GEO.get(key);
  if (g) return g;
  c = Math.min(c, w / 2.2, h / 2.2, d / 2.2);
  const X = w / 2, Y = h / 2, Z = d / 2;
  // Trois sommets par coin : décalé sur la face x, sur la face y, sur la face z.
  const corner = {};
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const t = sz < 0 ? taper : 1;
    const P = (x, y, z) => new THREE.Vector3(x * t, y * t, z);
    corner[`${sx}${sy}${sz}`] = {
      x: P(sx * X, sy * (Y - c), sz * (Z - c)),
      y: P(sx * (X - c), sy * Y, sz * (Z - c)),
      z: P(sx * (X - c), sy * (Y - c), sz * Z),
    };
  }
  const C = (sx, sy, sz) => corner[`${sx}${sy}${sz}`];
  const pos = [];
  const tri = (a, b, cc) => {
    // Orientation vers l'extérieur (le pavé est convexe et centré).
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(cc, a));
    const mid = new THREE.Vector3().add(a).add(b).add(cc);
    if (n.dot(mid) < 0) pos.push(a, cc, b); else pos.push(a, b, cc);
  };
  const quad = (a, b, cc, dd) => { tri(a, b, cc); tri(a, cc, dd); };
  const S = [-1, 1];
  // 6 faces
  for (const s of S) {
    quad(C(s, -1, -1).x, C(s, 1, -1).x, C(s, 1, 1).x, C(s, -1, 1).x);
    quad(C(-1, s, -1).y, C(1, s, -1).y, C(1, s, 1).y, C(-1, s, 1).y);
    quad(C(-1, -1, s).z, C(1, -1, s).z, C(1, 1, s).z, C(-1, 1, s).z);
  }
  // 12 arêtes
  for (const a of S) for (const b of S) {
    quad(C(a, b, -1).x, C(a, b, 1).x, C(a, b, 1).y, C(a, b, -1).y); // arêtes le long de z
    quad(C(a, -1, b).x, C(a, 1, b).x, C(a, 1, b).z, C(a, -1, b).z); // le long de y
    quad(C(-1, a, b).y, C(1, a, b).y, C(1, a, b).z, C(-1, a, b).z); // le long de x
  }
  // 8 coins
  for (const sx of S) for (const sy of S) for (const sz of S) { const k = C(sx, sy, sz); tri(k.x, k.y, k.z); }
  g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos.flatMap((v) => [v.x, v.y, v.z]), 3));
  g.computeVertexNormals(); // non indexée : normales par face (facettes nettes)
  GEO.set(key, g);
  return g;
}

// Mesh pavé chanfreiné posé en (x, y, z).
export function part(w, h, d, mat, x = 0, y = 0, z = 0, c = 0.003, taper = 1) {
  const m = new THREE.Mesh(chamferBox(w, h, d, c, taper), mat);
  m.position.set(x, y, z);
  return m;
}

// Bonus à ramasser (soin, armure, puissance) : objet flottant qui tourne, socle lumineux au sol.
// Quand le bonus a été pris, il ne reste que le socle éteint jusqu'à sa réapparition.
import * as THREE from '../../../vendor/three.min.js';

export const PICKUP_INFO = {
  soin: { name: 'Soin', color: 0x3ee07a, text: '+50 PV' },
  armure: { name: 'Armure', color: 0x4aa8ff, text: 'Armure +50' },
  puissance: { name: 'Puissance', color: 0xc04dff, text: 'Puissance ×1,35 · 15 s' },
};

function glow(color) {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const col = new THREE.Color(color);
  const rgb = `${Math.round(col.r * 255)},${Math.round(col.g * 255)},${Math.round(col.b * 255)}`;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, `rgba(${rgb},0.9)`);
  grd.addColorStop(0.4, `rgba(${rgb},0.35)`);
  grd.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function model(kind, mat, dark) {
  const g = new THREE.Group();
  const add = (geo, m = mat, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
  if (kind === 'soin') {
    // Croix épaisse sur une petite trousse blanche
    add(new THREE.BoxGeometry(0.5, 0.36, 0.22), new THREE.MeshLambertMaterial({ color: 0xf2f2ea }));
    add(new THREE.BoxGeometry(0.3, 0.09, 0.24), mat, 0, 0, 0.01);
    add(new THREE.BoxGeometry(0.09, 0.3, 0.24), mat, 0, 0, 0.01);
    add(new THREE.BoxGeometry(0.18, 0.05, 0.05), dark, 0, 0.21, 0);
  } else if (kind === 'armure') {
    // Plaque hexagonale bombée
    const hex = new THREE.CylinderGeometry(0.3, 0.3, 0.1, 6);
    hex.rotateX(Math.PI / 2);
    add(hex);
    const rim = new THREE.TorusGeometry(0.3, 0.035, 6, 6);
    add(rim, dark);
    add(new THREE.BoxGeometry(0.06, 0.32, 0.12), new THREE.MeshLambertMaterial({ color: 0xe8f4ff }));
  } else {
    // Cristal (deux pyramides) entouré d'un anneau
    add(new THREE.OctahedronGeometry(0.26, 0));
    const ring = add(new THREE.TorusGeometry(0.42, 0.03, 6, 24), dark);
    ring.rotation.x = Math.PI / 2;
    g.userData.ring = ring;
  }
  return g;
}

export function createPickups(scene, list, initial) {
  const items = list.map((p, i) => {
    const info = PICKUP_INFO[p.kind] || PICKUP_INFO.soin;
    const mat = new THREE.MeshBasicMaterial({ color: info.color });
    const dark = new THREE.MeshLambertMaterial({ color: new THREE.Color(info.color).multiplyScalar(0.45) });
    const root = new THREE.Group();
    root.position.set(...p.pos);
    // Socle : disque sombre + anneau lumineux
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.08, 20), new THREE.MeshLambertMaterial({ color: 0x1c1f22 }));
    base.position.y = 0.04;
    root.add(base);
    const ringMat = new THREE.MeshBasicMaterial({ color: info.color, transparent: true, opacity: 0.9 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.03, 6, 28), ringMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.085;
    root.add(ring);
    const obj = model(p.kind, mat, dark);
    obj.position.y = 1;
    root.add(obj);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(info.color), depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
    halo.scale.setScalar(1.6);
    halo.position.y = 1;
    root.add(halo);
    scene.add(root);
    return { root, obj, halo, ringMat, on: initial ? !!initial[i] : true, phase: i * 1.7 };
  });
  const set = (i, on) => { const it = items[i]; if (it) it.on = on; };
  let t = 0;
  const update = (dt) => {
    t += dt;
    for (const it of items) {
      it.obj.visible = it.halo.visible = it.on;
      it.ringMat.opacity = it.on ? 0.9 : 0.15;
      if (!it.on) continue;
      it.obj.rotation.y = t * 1.6 + it.phase;
      it.obj.position.y = 1 + Math.sin(t * 2.2 + it.phase) * 0.12;
      it.halo.position.y = it.obj.position.y;
      if (it.obj.userData.ring) it.obj.userData.ring.rotation.z = t * 3;
    }
  };
  const dispose = () => { for (const it of items) scene.remove(it.root); };
  return { set, update, dispose };
}

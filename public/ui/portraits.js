// Arène — portraits des joueurs pour le salon : le vrai personnage 3D (avec son apparence), rendu une seule fois
// en petite image puis gardé en mémoire. Un seul moteur 3D pour tous les portraits.
import * as THREE from '../vendor/three.min.js';
import { createAvatar } from '../js/games/fps/avatar.js';
import { sanitizeLook } from '../js/games/fps/skins.js';

const SIZE = 192;
let renderer = null, scene = null, camera = null;
const cache = new Map(); // clé -> adresse de l'image

function setup() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  renderer.setSize(SIZE, SIZE, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xe6dcff, 0x3a1a70, 1.7));
  const key = new THREE.DirectionalLight(0xfff4e6, 2.4);
  key.position.set(-2, 3.5, -4);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xff3d9a, 1.8);
  rim.position.set(3, 2.5, 3);
  scene.add(rim);
  camera = new THREE.PerspectiveCamera(24, 1, 0.1, 20);
  camera.position.set(0.15, 1.55, -2.7);
  camera.lookAt(0, 1.42, 0);
}

// color : couleur de la veste (nombre 0xRRGGBB). Renvoie l'adresse d'une image PNG.
export function portrait(look, color, name = 'Joueur') {
  const l = sanitizeLook(look);
  const k = JSON.stringify(l) + color + '|' + name; // teint et cheveux « automatiques » viennent du pseudo
  if (cache.has(k)) return cache.get(k);
  if (!renderer) setup();
  const av = createAvatar(color, name, l);
  av.root.traverse((o) => { if (o.isSprite) o.visible = false; });
  av.root.rotation.y = -0.38; // de trois quarts
  av.setAim(-0.75); // arme baissée : on voit bien le visage et la tenue
  av.animate(0, 0);
  scene.add(av.root);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL('image/png');
  scene.remove(av.root);
  av.dispose();
  cache.set(k, url);
  return url;
}

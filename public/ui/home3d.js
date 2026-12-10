// Arène — scène 3D de l'accueil : le personnage du joueur (veste, arme) sur un socle lumineux,
// pose de repos qui respire, caméra qui suit un peu la souris, éclairage coloré et particules.
// Coupée en mode économie ; figée (une seule image) si les animations sont réduites.
import * as THREE from '../vendor/three.min.js';
import { createAvatar } from '../js/games/fps/avatar.js';
import { JACKET_COLORS, loadLook } from '../js/games/fps/skins.js';

export function mountHero(canvas, { name, look = loadLook(), weapon = 0, still = false, lowPower = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 60);
  const target = new THREE.Vector3(0, 1.05, 0);

  // ---------- éclairage coloré : clé chaude devant, contre-jours rose et cyan ----------
  scene.add(new THREE.HemisphereLight(0xcab8ff, 0x2a1060, 1.4));
  const key = new THREE.DirectionalLight(0xfff1dc, 2.6);
  key.position.set(-2.5, 4, -4);
  scene.add(key);
  const rimPink = new THREE.DirectionalLight(0xff3d9a, 3.2);
  rimPink.position.set(3, 2.5, 3);
  scene.add(rimPink);
  const rimCyan = new THREE.DirectionalLight(0x19cfff, 3);
  rimCyan.position.set(-3.5, 1.5, 2.5);
  scene.add(rimCyan);

  // ---------- socle + anneau lumineux ----------
  const stage = new THREE.Group();
  scene.add(stage);
  const base = new THREE.Mesh(
    new THREE.CylinderGeometry(0.95, 1.05, 0.18, 48),
    new THREE.MeshStandardMaterial({ color: 0x3a1a8c, roughness: 0.45, metalness: 0.1 }),
  );
  base.position.y = -0.09;
  stage.add(base);
  const top = new THREE.Mesh(
    new THREE.CylinderGeometry(0.9, 0.9, 0.02, 48),
    new THREE.MeshStandardMaterial({ color: 0x5b2fd6, roughness: 0.35, emissive: 0x2a0e70, emissiveIntensity: 0.6 }),
  );
  top.position.y = 0.0;
  stage.add(top);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0x19cfff, transparent: true, opacity: 0.9 });
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.025, 8, 80), ringMat);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.0;
  stage.add(ring);
  // halo au sol (disque dégradé)
  const haloTex = radialTexture('rgba(25,207,255,0.55)', 'rgba(123,47,247,0)');
  const halo = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), new THREE.MeshBasicMaterial({ map: haloTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = -0.17;
  stage.add(halo);

  // ---------- le personnage ----------
  const avatar = createAvatar(JACKET_COLORS[look.couleur], name || 'Joueur', look);
  avatar.setWeapon(weapon);
  avatar.root.traverse((o) => { if (o.isSprite) o.visible = false; }); // pas d'étiquette de pseudo ici
  const baseYaw = -0.45; // de trois quarts, face à la caméra (le personnage regarde vers -z)
  avatar.root.rotation.y = baseYaw;
  scene.add(avatar.root);

  // ---------- particules qui montent doucement ----------
  const N = lowPower ? 50 : 140;
  const pos = new Float32Array(N * 3), col = new Float32Array(N * 3), speed = new Float32Array(N);
  const palette = [0xffb320, 0xff3d9a, 0x19cfff, 0xb46bff, 0xffffff].map((c) => new THREE.Color(c));
  for (let i = 0; i < N; i++) {
    resetParticle(i, true);
    const c = palette[i % palette.length];
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  function resetParticle(i, anyY) {
    const a = Math.random() * Math.PI * 2, r = 0.6 + Math.random() * 2.6;
    pos[i * 3] = Math.cos(a) * r;
    pos[i * 3 + 1] = anyY ? Math.random() * 3.2 : -0.2;
    pos[i * 3 + 2] = Math.sin(a) * r * 0.6 + 0.6;
    speed[i] = 0.12 + Math.random() * 0.35;
  }
  const pGeo = new THREE.BufferGeometry();
  pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  pGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const dotTex = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
  const particles = new THREE.Points(pGeo, new THREE.PointsMaterial({
    size: 0.07, map: dotTex, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true,
  }));
  particles.visible = !lowPower; // mode économie : pas de particules
  scene.add(particles);

  // ---------- cadrage : le personnage au centre de la zone libre ----------
  let shiftX = 0;
  function resize() {
    const w = canvas.clientWidth || window.innerWidth, h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // écran étroit : on recule un peu pour que tout le personnage tienne
    camera.fov = w / h < 1.2 ? 34 : 26;
    camera.updateProjectionMatrix();
    shiftX = 0;
    render();
  }

  // ---------- parallaxe : la caméra suit légèrement la souris ----------
  const mouse = { x: 0, y: 0 }, cam = { x: 0, y: 0 };
  const onMove = (e) => {
    mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
    mouse.y = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener('pointermove', onMove, { passive: true });

  let t = 0, last = performance.now(), raf = 0, spinT = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    // respiration : buste qui gonfle à peine, arme qui monte et descend
    const br = Math.sin(t * 1.7);
    avatar.root.scale.set(1, 1 + br * 0.006, 1 + br * 0.004);
    avatar.setAim(-0.08 + br * 0.025);
    avatar.animate(0, dt);
    // petit tour sur lui-même quand on clique dessus
    spinT = Math.max(0, spinT - dt);
    const spin = spinT > 0 ? (1 - easeOut(spinT / 1.1)) * Math.PI * 2 : 0;
    avatar.root.rotation.y = baseYaw + Math.sin(t * 0.45) * 0.07 + spin;
    ring.material.opacity = 0.65 + Math.sin(t * 2.4) * 0.25;
    ring.scale.setScalar(1 + Math.sin(t * 2.4) * 0.015);
    for (let i = 0; i < N; i++) {
      pos[i * 3 + 1] += speed[i] * dt;
      pos[i * 3] += Math.sin(t + i) * 0.04 * dt;
      if (pos[i * 3 + 1] > 3.4) resetParticle(i, false);
    }
    pGeo.attributes.position.needsUpdate = true;
    cam.x += (mouse.x - cam.x) * Math.min(1, dt * 3);
    cam.y += (mouse.y - cam.y) * Math.min(1, dt * 3);
    render();
  }
  function render() {
    camera.position.set(shiftX + cam.x * 0.55, 1.55 - cam.y * 0.25, -7.2);
    camera.lookAt(target.x + shiftX, target.y, target.z);
    renderer.render(scene, camera);
  }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  resize();
  if (still) render();
  else raf = requestAnimationFrame(frame);

  // Clic sur le personnage : il fait un tour et un petit geste.
  const ray = new THREE.Raycaster();
  function tryPoke(clientX, clientY) {
    const r = canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObject(avatar.root, true).length > 0;
    if (hit && !still && spinT <= 0) { spinT = 1.1; avatar.fire(true); }
    return hit;
  }

  return {
    tryPoke,
    // Apparence changée dans l'écran Personnage
    setLook(l) { avatar.setLook(l); avatar.setColor(JACKET_COLORS[l.couleur]); if (still) render(); },
    setStill(on) {
      if (on) { cancelAnimationFrame(raf); raf = 0; render(); } else if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
    },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('pointermove', onMove);
      avatar.dispose();
      scene.traverse((o) => { o.geometry?.dispose(); if (o.material && o !== avatar.root) o.material.dispose?.(); });
      haloTex.dispose(); dotTex.dispose();
      renderer.dispose();
    },
  };
}

const easeOut = (k) => 1 - (1 - Math.max(0, Math.min(1, k))) ** 3;

function radialTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, inner);
  grd.addColorStop(1, outer);
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

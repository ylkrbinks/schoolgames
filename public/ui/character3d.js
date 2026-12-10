// Arène — aperçu 3D de l'écran Personnage : ton personnage sur un socle, qu'on fait tourner à la souris.
// Poses : repos (respire), victoire (sautille, arme levée), salut (fait coucou de la main gauche).
// Mode économie : basse définition, pas d'anticrénelage ; animations réduites : une seule image par changement.
import * as THREE from '../vendor/three.min.js';
import { createAvatar } from '../js/games/fps/avatar.js';
import { JACKET_COLORS } from '../js/games/fps/skins.js';

export function mountCharacter(canvas, { name, look, still = false, lowPower = false } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowPower, alpha: true, powerPreference: 'low-power' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowPower ? 1 : 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  const target = new THREE.Vector3(0, 1.08, 0);

  // Lumières : douce de face (on voit bien les couleurs choisies) + contre-jours rose et cyan
  scene.add(new THREE.HemisphereLight(0xe6dcff, 0x3a1a70, 1.6));
  const key = new THREE.DirectionalLight(0xfff4e6, 2.4);
  key.position.set(-2, 3.5, -4);
  scene.add(key);
  const rimPink = new THREE.DirectionalLight(0xff3d9a, 2.4);
  rimPink.position.set(3, 2.5, 3);
  scene.add(rimPink);
  const rimCyan = new THREE.DirectionalLight(0x19cfff, 2.2);
  rimCyan.position.set(-3.5, 1.5, 2.5);
  scene.add(rimCyan);

  // Socle
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.18, 48), new THREE.MeshStandardMaterial({ color: 0x3a1a8c, roughness: 0.45 }));
  base.position.y = -0.09;
  scene.add(base);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.02, 48), new THREE.MeshStandardMaterial({ color: 0x5b2fd6, roughness: 0.35, emissive: 0x2a0e70, emissiveIntensity: 0.6 }));
  scene.add(top);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.0, 0.025, 8, 80), new THREE.MeshBasicMaterial({ color: 0x19cfff, transparent: true, opacity: 0.85 }));
  ring.rotation.x = Math.PI / 2;
  scene.add(ring);

  // Le personnage (sans étiquette de pseudo)
  const avatar = createAvatar(JACKET_COLORS[look.couleur], name || 'Joueur', look);
  avatar.root.traverse((o) => { if (o.isSprite) o.visible = false; });
  scene.add(avatar.root);
  const BASE_YAW = -0.45; // de trois quarts
  let yaw = BASE_YAW, yawVel = 0;

  function resize() {
    const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }
  function render() {
    // Recul pour que le personnage (2,5 m avec le socle et la coiffe) tienne en hauteur comme en largeur
    const tanH = Math.tan((camera.fov * Math.PI) / 360);
    const dist = Math.max(1.55 / tanH, 1.25 / (tanH * camera.aspect));
    camera.position.set(0, 1.35, -dist);
    camera.lookAt(target);
    renderer.render(scene, camera);
  }

  // Rotation à la souris / au doigt, avec un peu d'élan
  let drag = null;
  const onDown = (e) => { drag = { x: e.clientX, t: performance.now() }; canvas.setPointerCapture?.(e.pointerId); canvas.classList.add('is-grabbing'); };
  const onMove = (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, now = performance.now();
    yaw += dx * 0.012;
    yawVel = (dx * 0.012) / Math.max(0.008, (now - drag.t) / 1000);
    drag = { x: e.clientX, t: now };
    if (still) { avatar.root.rotation.y = yaw; render(); }
  };
  const onUp = () => { drag = null; canvas.classList.remove('is-grabbing'); };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  let pose = 'idle', poseT = 0;
  function applyPose(t) {
    const br = Math.sin(t * 1.7);
    avatar.root.position.y = 0;
    if (pose === 'victory') {
      // petits sauts de joie, poing gauche levé, arme tenue à une main
      avatar.root.position.y = Math.abs(Math.sin(poseT * 4.2)) * 0.2;
      avatar.setAim(0.15);
      avatar.setWave(true, 0.25 + Math.sin(poseT * 8.4) * 0.1);
    } else if (pose === 'wave') {
      avatar.setAim(-0.35);
      avatar.setWave(true, -0.15 + Math.sin(poseT * 7) * 0.35);
    } else {
      avatar.setAim(-0.08 + br * 0.025);
      avatar.setWave(false);
    }
    avatar.root.scale.set(1, 1 + br * 0.006, 1 + br * 0.004);
  }

  let t = 0, last = performance.now(), raf = 0;
  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) { last = now; return; }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    poseT += dt;
    if (!drag) {
      yaw += yawVel * dt;
      yawVel *= Math.exp(-dt * 4);
    }
    avatar.root.rotation.y = yaw;
    applyPose(t);
    avatar.animate(0, dt);
    ring.material.opacity = 0.6 + Math.sin(t * 2.4) * 0.25;
    render();
  }

  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  avatar.root.rotation.y = yaw;
  applyPose(0);
  avatar.animate(0, 0);
  resize();
  if (!still) raf = requestAnimationFrame(frame);

  // En image fixe, la pose est figée à un moment parlant (en l'air pour la victoire, main levée pour le salut).
  const still1 = () => { if (!still) return; poseT = pose === 'victory' ? 0.37 : 0.22; applyPose(0); avatar.animate(0, 0); render(); };

  return {
    setLook(l) { avatar.setLook(l); avatar.setColor(JACKET_COLORS[l.couleur]); if (still) render(); },
    setPose(p) { pose = p; poseT = 0; still1(); },
    resetView() { yaw = BASE_YAW; yawVel = 0; if (still) { avatar.root.rotation.y = yaw; render(); } },
    dispose() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      avatar.dispose();
      scene.traverse((o) => { if (o !== avatar.root && !avatar.root.getObjectById(o.id)) { o.geometry?.dispose(); o.material?.dispose?.(); } });
      renderer.dispose();
    },
  };
}

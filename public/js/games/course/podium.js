// Turbo : podium de fin de course. Les 3 premiers montent sur la boîte (2e à gauche, 1er au centre,
// 3e à droite), avec le personnage de l'Arène (même apparence que dans le kart), et célèbrent :
// le 1er saute avec la coupe, le 2e salue des deux bras, le 3e applaudit. Pluie de confettis,
// canons à confettis à l'arrivée du 1er, caméra qui glisse lentement.
// Scène à part (pas le circuit) : rendue par le même renderer que la course.
import * as THREE from '../../../vendor/three.min.js';
import { RoundedBoxGeometry } from '../../../vendor/three-addons.js';
import { lookStyle } from '../fps/skins.js';
import { buildHair, buildHat, buildMotif } from '../fps/attire.js';

const LEG = 0.65, TORSO = 0.7, HEAD = 0.5;
// x de chaque place (vue de face : 2e à gauche, 3e à droite), hauteur de la boîte, couleur, moment d'apparition (s)
const STEPS = {
  1: { x: 0, h: 1.5, color: 0xffc23d, at: 1.5 },
  2: { x: -2.05, h: 1.0, color: 0xcfd8e6, at: 0.9 },
  3: { x: 2.05, h: 0.65, color: 0xe0904f, at: 0.4 },
};
const CONFETTI_COLORS = [0xff4d6d, 0xffd23f, 0x4ade80, 0x4c8bff, 0xb46bff, 0xff8a3d, 0x3de0e0, 0xffffff];
const N_CONFETTI = 520;

const rb = (w, h, d, r = 0.04) => new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2));
const ease = (x) => { const t = Math.min(1, Math.max(0, x)); return 1 - Math.pow(1 - t, 3); };
// petit rebond à l'apparition (dépasse un peu puis revient)
const pop = (x) => { const t = Math.min(1, Math.max(0, x)); return t === 1 ? 1 : 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2); };

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Personnage debout (mêmes mesures que l'Arène), bras sur pivots d'épaule pour célébrer.
function buildFigure(color, look, name, owned) {
  const st = lookStyle(look, name);
  const std = (c, r = 0.8, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra }); owned.push(m); return m; };
  const team = std(color, 0.6);
  const teamDark = std(new THREE.Color(color).multiplyScalar(0.55), 0.75);
  const skin = std(st.skin, st.skinMetal ? 0.3 : 0.75, { metalness: st.skinMetal * 0.4 });
  const pants = std(st.pants, 0.9);
  const shoes = std(st.shoes, 0.7);
  const white = std(0xf2f3f6, 0.6);
  const dark = std(0x17191e, 0.7);
  const hair = std(st.hair, 0.85);
  const eyes = new THREE.MeshBasicMaterial({ color: st.eyes }); owned.push(eyes);
  const glove = st.glove === 'skin' ? skin : st.glove === 'team' ? teamDark : std(st.glove, st.gloveMetal ? 0.3 : 0.7, { metalness: st.gloveMetal * 0.4 });
  const mats = { team, teamDark, white, dark, olive: std(0x4f5a3a), tan: std(0xb39468, 0.85), hair,
    gold: std(0xffc23d, 0.3, { metalness: 0.35, emissive: 0x6a4300, emissiveIntensity: 0.35 }),
    glass: std(0x19cfff, 0.15, { metalness: 0.3, emissive: 0x0a4a66, emissiveIntensity: 0.5 }) };
  const box = (parent, w, h, d, mat, x, y, z, r = 0.02) => {
    const m = new THREE.Mesh(r ? rb(w, h, d, r) : new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  };
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const legs = [-0.15, 0.15].map((x) => {
    const hip = new THREE.Group();
    hip.position.set(x, LEG, 0);
    body.add(hip);
    box(hip, 0.25, LEG - 0.1, 0.25, pants, 0, -(LEG - 0.1) / 2, 0, 0.025);
    if (st.stripe != null) box(hip, 0.02, LEG - 0.16, 0.05, std(st.stripe, 0.6), Math.sign(x) * 0.126, -(LEG - 0.1) / 2, 0, 0.008);
    box(hip, 0.26, 0.1, 0.32, shoes, 0, -LEG + 0.05, -0.035, 0.025);
    box(hip, 0.265, 0.025, 0.325, white, 0, -LEG + 0.0125, -0.035, 0.01);
    return hip;
  });
  const torso = new THREE.Group();
  torso.position.y = LEG;
  body.add(torso);
  box(torso, 0.6, TORSO, 0.35, team, 0, TORSO / 2, 0, 0.04);
  box(torso, 0.61, 0.08, 0.36, dark, 0, 0.06, 0, 0.015);
  box(torso, 0.62, 0.1, 0.36, teamDark, 0, TORSO - 0.05, 0, 0.02);
  const motif = new THREE.Group();
  torso.add(motif);
  buildMotif(motif, st.motif, mats, box, TORSO);
  // écharpe de pilote (comme dans le kart)
  box(torso, 0.5, 0.09, 0.4, white, 0, TORSO + 0.02, 0, 0.03);
  const head = new THREE.Group();
  head.position.y = LEG + TORSO;
  body.add(head);
  box(head, HEAD, HEAD, HEAD, skin, 0, HEAD / 2 + 0.01, 0, 0.04);
  for (const x of [-0.1, 0.1]) box(head, 0.07, 0.1, 0.01, eyes, x, 0.29, -HEAD / 2 - 0.002, 0);
  // grand sourire
  const mouth = box(head, 0.18, 0.06, 0.01, dark, 0, 0.14, -HEAD / 2 - 0.002, 0);
  const hat = st.hat === 'auto' ? 'goggles' : st.hat;
  const hairG = new THREE.Group(), acc = new THREE.Group();
  head.add(hairG, acc);
  buildHair(hairG, hat, mats, box);
  buildHat(acc, hat, mats, box);
  // bras : pivot à l'épaule, pendants (vers -y) au repos
  const arms = [-1, 1].map((sx) => {
    const p = new THREE.Group();
    p.position.set(sx * 0.39, LEG + TORSO - 0.1, 0);
    body.add(p);
    box(p, 0.18, 0.42, 0.18, team, 0, -0.21, 0, 0.025);
    box(p, 0.185, 0.08, 0.185, teamDark, 0, -0.44, 0, 0.015);
    box(p, 0.15, 0.14, 0.15, glove, 0, -0.55, 0, 0.03);
    return p;
  });
  return { root, body, legs, arms, head, mouth };
}

function buildTrophy(owned) {
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc23d, roughness: 0.25, metalness: 0.6, emissive: 0x6a4300, emissiveIntensity: 0.45 });
  owned.push(gold);
  const g = new THREE.Group();
  const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.1, 0.28, 14, 1, true), gold);
  cup.material.side = THREE.DoubleSide;
  cup.position.y = 0.3;
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.14, 8), gold);
  stem.position.y = 0.11;
  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.13, 0.05, 12), gold);
  foot.position.y = 0.025;
  g.add(cup, stem, foot);
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.02, 6, 12, Math.PI), gold);
    h.position.set(sx * 0.2, 0.32, 0);
    h.rotation.z = sx > 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(h);
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// Étiquette au-dessus de chaque personnage : place, pseudo, temps
function label(text, sub, color, owned) {
  const t = canvasTex(512, 160, (g, w) => {
    g.font = '700 58px Fredoka, Rajdhani, system-ui, sans-serif';
    const tw = Math.min(480, g.measureText(text).width + 60);
    g.fillStyle = 'rgba(14,12,34,0.82)';
    g.beginPath(); g.roundRect(w / 2 - tw / 2, 8, tw, 84, 18); g.fill();
    g.fillStyle = color;
    g.fillRect(w / 2 - tw / 2 + 18, 84, tw - 36, 6);
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, w / 2, 52, 450);
    if (sub) {
      g.font = '600 40px Rajdhani, system-ui, sans-serif';
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.strokeStyle = 'rgba(14,12,34,0.8)'; g.lineWidth = 8;
      g.strokeText(sub, w / 2, 128); g.fillText(sub, w / 2, 128);
    }
  });
  const m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false });
  owned.push(t, m);
  const s = new THREE.Sprite(m);
  s.scale.set(2.3, 0.72, 1);
  s.renderOrder = 5;
  return s;
}

// entries : [{ place, name, color, look, time (texte), me }] ; sound : effets du kart (fanfare)
export function createPodium(entries, { sound = null } = {}) {
  const owned = [];
  const scene = new THREE.Scene();
  scene.background = canvasTex(4, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h);
    gr.addColorStop(0, '#2a1a6e'); gr.addColorStop(0.55, '#7a4bd6'); gr.addColorStop(1, '#ff9ec7');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  owned.push(scene.background);
  scene.fog = new THREE.Fog(0x7a4bd6, 18, 40);
  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x4a3a7a, 1.4));
  const sun = new THREE.DirectionalLight(0xfff3e0, 2.4);
  sun.position.set(4, 10, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -4, near: 1, far: 30 });
  scene.add(sun);
  const rim = new THREE.DirectionalLight(0xff9ec7, 1.2);
  rim.position.set(-6, 5, -6);
  scene.add(rim);

  const stdM = (c, r = 0.7, extra = {}) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: r, ...extra }); owned.push(m); return m; };
  const mesh = (geo, mat, x, y, z, shadow = true) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = shadow; m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  // scène ronde avec un liseré, sol au loin
  mesh(new THREE.CylinderGeometry(7, 7.3, 0.3, 48), stdM(0x2b2160, 0.8), 0, -0.15, 0, false);
  mesh(new THREE.TorusGeometry(7.05, 0.07, 6, 64), stdM(0xffd23f, 0.4, { emissive: 0x664400, emissiveIntensity: 0.6 }), 0, 0.01, 0, false).rotation.x = Math.PI / 2;
  const floor = mesh(new THREE.CircleGeometry(40, 32), stdM(0x3b2c7c, 1), 0, -0.3, 0, false);
  floor.rotation.x = -Math.PI / 2;
  // fond : grand panneau à damier « ARRIVÉE » sur deux piliers
  const banner = canvasTex(1024, 256, (g, w, h) => {
    const n = 32, sq = w / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#15161c' : '#f3f1ea'; g.fillRect(i * sq, j * sq, sq, sq); g.fillRect(i * sq, h - (j + 1) * sq, sq, sq); }
    g.fillStyle = '#ff4d6d'; g.fillRect(0, sq * 2, w, h - sq * 4);
    g.font = '700 96px Fredoka, Rajdhani, system-ui, sans-serif';
    g.letterSpacing = '10px';
    g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('ARRIVÉE', w / 2, h / 2 + 4);
  });
  const bannerMat = stdM(0xffffff, 0.6, { map: banner });
  owned.push(banner);
  mesh(new THREE.BoxGeometry(8.6, 2.15, 0.2), bannerMat, 0, 5.75, -3.2);
  for (const sx of [-1, 1]) {
    mesh(rb(0.45, 6.85, 0.45, 0.08), stdM(0xf3f1ea, 0.5), sx * 4.6, 3.42, -3.2);
    mesh(new THREE.SphereGeometry(0.34, 16, 12), stdM(0xffd23f, 0.3, { metalness: 0.3, emissive: 0x664400, emissiveIntensity: 0.5 }), sx * 4.6, 7.1, -3.2);
  }
  // guirlandes de fanions entre les piliers
  const flagGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-0.17, 0, 0, 0.17, 0, 0, 0, -0.36, 0], 3));
  flagGeo.computeVertexNormals();
  owned.push(flagGeo);
  for (const [y0, sag] of [[4.5, 0.7], [4.0, 1.05]]) {
    for (let i = 0; i <= 16; i++) {
      const u = i / 16, x = -4.4 + u * 8.8;
      const f = new THREE.Mesh(flagGeo, stdM(CONFETTI_COLORS[i % 7], 0.7, { side: THREE.DoubleSide }));
      f.position.set(x, y0 - Math.sin(u * Math.PI) * sag, -2.95);
      scene.add(f);
    }
  }

  // boîtes du podium avec leur numéro
  const people = [];
  for (const e of entries) {
    const S = STEPS[e.place];
    if (!S) continue;
    const numTex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.font = '700 190px Fredoka, Rajdhani, system-ui, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = 'rgba(0,0,0,0.25)'; g.shadowOffsetY = 8;
      g.fillText(String(e.place), w / 2, h / 2 + 10);
    });
    owned.push(numTex);
    const block = new THREE.Group();
    block.position.set(S.x, 0, 0);
    scene.add(block);
    const bm = new THREE.Mesh(rb(1.9, S.h, 1.7, 0.08), stdM(S.color, 0.45, { metalness: 0.15 }));
    bm.position.y = S.h / 2; bm.castShadow = bm.receiveShadow = true;
    const top = new THREE.Mesh(rb(1.96, 0.1, 1.76, 0.04), stdM(0xf3f1ea, 0.5));
    top.position.y = S.h; top.receiveShadow = true;
    const num = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(1, S.h * 0.85), Math.min(1, S.h * 0.85)), new THREE.MeshBasicMaterial({ map: numTex, transparent: true }));
    owned.push(num.material);
    num.position.set(0, S.h / 2, 0.856);
    block.add(bm, top, num);
    // personnage : regarde la caméra (+z)
    const fig = buildFigure(e.color, e.look, e.name, owned);
    fig.root.position.set(S.x, S.h + 0.05, 0.1);
    fig.root.rotation.y = Math.PI;
    fig.root.scale.setScalar(0.001);
    scene.add(fig.root);
    const tag = label(e.name + (e.me ? ' (toi)' : ''), e.time || '', '#' + new THREE.Color(e.color).getHexString(), owned);
    tag.position.set(S.x, S.h + 2.55, 0.1);
    tag.material.opacity = 0;
    scene.add(tag);
    let trophy = null;
    if (e.place === 1) {
      // coupe tenue à bout de bras (repère du bras : la main est vers -y, on la retourne)
      trophy = buildTrophy(owned);
      trophy.position.set(0, -0.6, 0);
      trophy.rotation.z = Math.PI;
      fig.arms[1].add(trophy);
    }
    people.push({ ...e, S, fig, tag, trophy, phase: e.place * 1.7, shown: false });
  }

  // ---------- confettis : petits rectangles qui tournent en tombant ----------
  const cGeo = new THREE.PlaneGeometry(0.11, 0.06);
  const cMat = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  owned.push(cGeo, cMat);
  const conf = new THREE.InstancedMesh(cGeo, cMat, N_CONFETTI);
  conf.frustumCulled = false;
  const P = [];
  const col = new THREE.Color();
  for (let i = 0; i < N_CONFETTI; i++) {
    col.setHex(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
    conf.setColorAt(i, col);
    P.push({
      p: new THREE.Vector3((Math.random() - 0.5) * 14, 9 + Math.random() * 22, -2 + Math.random() * 6),
      v: new THREE.Vector3(0, -1.2 - Math.random(), 0),
      r: new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      w: new THREE.Vector3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9),
      ph: Math.random() * 6.28,
    });
  }
  scene.add(conf);
  const dummy = new THREE.Object3D();
  function cannon(side) {
    // un canon de chaque côté : gerbe vers le centre et vers le haut
    let n = 0;
    for (const q of P) {
      if (n >= 120 || Math.random() < 0.6) continue;
      n++;
      q.p.set(side * 4.3, 0.6, 1.2 + Math.random() * 0.8);
      q.v.set(-side * (1.5 + Math.random() * 3.5), 8 + Math.random() * 6, (Math.random() - 0.3) * 2.5);
    }
  }

  let t = 0;
  const music = sound && sound.fanfare ? sound : null;
  return {
    scene,
    camera,
    resize(w, h) { camera.aspect = w / Math.max(1, h); camera.fov = camera.aspect < 1 ? 62 : 42; camera.updateProjectionMatrix(); },
    update(dt) {
      t += dt;
      // caméra : glisse en se rapprochant, léger balancement
      const k = ease(t / 3.5);
      camera.position.set(Math.sin(t * 0.35) * 1.1 * k + (1 - k) * -2.5, 4.4 - k * 1.2, 14.5 - k * 4.2);
      camera.lookAt(0, 2.55 - k * 0.1, 0);
      for (const e of people) {
        const a = t - e.S.at;
        if (a < 0) continue;
        if (!e.shown) {
          e.shown = true;
          if (e.place === 1) { cannon(-1); cannon(1); music?.fanfare(); }
          else music?.chime?.(e.place === 2 ? 2 : 1);
        }
        const s = pop(a / 0.45);
        e.fig.root.scale.setScalar(Math.max(0.001, s));
        e.tag.material.opacity = Math.min(1, Math.max(0, (a - 0.3) / 0.4));
        const F = e.fig, w = t * 6 + e.phase;
        const [aL, aR] = F.arms;
        if (e.place === 1) {
          // saute avec la coupe au-dessus de la tête
          const jump = Math.max(0, Math.sin(w * 0.75));
          F.body.position.y = jump * 0.42;
          F.legs[0].rotation.x = F.legs[1].rotation.x = -jump * 0.5;
          F.legs[0].rotation.z = -jump * 0.18; F.legs[1].rotation.z = jump * 0.18;
          aR.rotation.z = 2.95 - jump * 0.1; // la coupe bien haut
          aL.rotation.z = -2.3 - Math.sin(w * 1.5) * 0.4; // poing levé qui tape l'air
          e.trophy.rotation.y = Math.sin(t * 2) * 0.4;
          F.head.rotation.x = -0.15 - jump * 0.1;
        } else if (e.place === 2) {
          // salue des deux bras, petits rebonds
          F.body.position.y = Math.abs(Math.sin(w * 0.9)) * 0.12;
          aL.rotation.z = -2.3 + Math.sin(w * 1.3) * 0.45;
          aR.rotation.z = 2.3 + Math.sin(w * 1.3 + 1.5) * 0.45;
          F.head.rotation.z = Math.sin(w * 0.65) * 0.12;
        } else {
          // applaudit : bras devant, mains qui se rejoignent
          F.body.position.y = Math.abs(Math.sin(w * 0.6)) * 0.06;
          const clap = (Math.sin(w * 2.4) + 1) / 2;
          aL.rotation.x = aR.rotation.x = 1.2;
          aL.rotation.z = 0.1 + clap * 0.55; aR.rotation.z = -0.1 - clap * 0.55;
          F.head.rotation.x = Math.sin(w * 0.6) * 0.08;
        }
        F.mouth.scale.y = 1 + Math.abs(Math.sin(w * 0.9)) * 1.5; // rit
      }
      // confettis
      for (let i = 0; i < N_CONFETTI; i++) {
        const q = P[i];
        q.v.y = Math.max(-1.9, q.v.y - 7 * dt);
        q.v.x *= 1 - Math.min(1, 1.3 * dt); q.v.z *= 1 - Math.min(1, 1.3 * dt);
        q.p.x += (q.v.x + Math.sin(t * 2.2 + q.ph) * 0.55) * dt;
        q.p.y += q.v.y * dt;
        q.p.z += q.v.z * dt;
        if (q.p.y < -0.2) { q.p.set((Math.random() - 0.5) * 14, 9 + Math.random() * 4, -2 + Math.random() * 6); q.v.set(0, -1.2 - Math.random(), 0); }
        q.r.x += q.w.x * dt; q.r.y += q.w.y * dt; q.r.z += q.w.z * dt;
        dummy.position.copy(q.p);
        dummy.rotation.copy(q.r);
        dummy.updateMatrix();
        conf.setMatrixAt(i, dummy.matrix);
      }
      conf.instanceMatrix.needsUpdate = true;
    },
    render(renderer) { renderer.render(scene, camera); },
    dispose() {
      scene.traverse((o) => { if (o.isMesh || o.isInstancedMesh) o.geometry?.dispose(); });
      for (const x of owned) x.dispose?.();
      conf.dispose();
    },
  };
}

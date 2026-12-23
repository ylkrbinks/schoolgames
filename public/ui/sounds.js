// Sons enregistrés du site (public/sounds, crédits dans SOURCES.txt) : chargés avant le premier clic, joués par Web Audio.
const buffers = new Map(); // nom → AudioBuffer (absent tant qu'il charge)
const asked = new Set();
let decoder = null;

export function loadSounds(names) {
  const C = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!C) return;
  decoder ??= new C(1, 1, 44100); // décode sans attendre un geste du joueur
  for (const n of names) {
    if (asked.has(n)) continue;
    asked.add(n);
    fetch(`/sounds/${n.includes('.') ? n : `${n}.mp3`}`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then((b) => decoder.decodeAudioData(b))
      .then((b) => buffers.set(n, b))
      .catch(() => asked.delete(n)); // réseau coupé : on réessaiera au prochain chargement
  }
}

// Joue un son dans `out`. Rend la source (pour une boucle) ou null s'il n'est pas prêt.
export function playSample(ctx, out, name, { vol = 1, rate = 1, loop = false } = {}) {
  const buffer = buffers.get(name);
  if (!buffer) return null;
  const s = ctx.createBufferSource(), g = ctx.createGain();
  s.buffer = buffer; s.playbackRate.value = rate; s.loop = loop;
  g.gain.value = vol;
  s.connect(g).connect(out);
  s.start();
  return s;
}

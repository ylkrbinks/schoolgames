// Turbo : musique de course composée par le code (Web Audio), une par circuit, sans fichier audio.
// Boucle de 8 mesures (A puis B) : basse, arpèges, mélodie et batterie synthétisées. Au dernier tour,
// le tempo accélère un peu.
const SONGS = [
  // tempo, accords (fondamentale MIDI + mineur ?), timbre de la mélodie
  { tempo: 132, chords: [[53, 0], [55, 0], [57, 1], [52, 1]], lead: 'square' }, // prairie
  { tempo: 124, chords: [[57, 1], [53, 0], [55, 0], [52, 0]], lead: 'sawtooth' }, // canyon
  { tempo: 120, chords: [[50, 1], [55, 0], [48, 0], [57, 1]], lead: 'triangle' }, // givre
  { tempo: 136, chords: [[48, 0], [55, 0], [57, 1], [53, 0]], lead: 'square' }, // côte
  { tempo: 128, chords: [[52, 1], [48, 0], [55, 0], [50, 0]], lead: 'sawtooth' }, // coucher de soleil
  { tempo: 140, chords: [[57, 1], [55, 0], [53, 0], [55, 0]], lead: 'square' }, // ville néon
  { tempo: 118, chords: [[57, 1], [52, 1], [53, 0], [55, 0]], lead: 'triangle' }, // lanternes
  { tempo: 138, chords: [[48, 0], [57, 1], [53, 0], [55, 0]], lead: 'triangle' }, // bonbons
  { tempo: 130, chords: [[50, 1], [48, 0], [58, 0], [57, 0]], lead: 'sawtooth' }, // volcan
];
// motifs sur 16 doubles-croches : indice de note de l'accord (0, 1, 2 = fondamentale, tierce, quinte ; 3 = octave), -1 = silence
const LEAD_A = [0, -1, 2, -1, 1, -1, 2, 3, -1, 2, -1, 1, 0, -1, -1, -1];
const LEAD_B = [3, -1, 3, 2, -1, 1, 2, -1, 0, -1, 1, -1, 2, -1, 1, -1];
const ARP = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2, 1];
const BASS = [0, -1, -1, 0, -1, -1, 3, -1, 0, -1, -1, 0, -1, 2, -1, -1];
const hz = (m) => 440 * 2 ** ((m - 69) / 12);

export function createMusic(ctx, out) {
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(out);
  // bruit blanc pour la batterie
  const nb = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const ch = nb.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  let song = SONGS[0], timer = 0, next = 0, step = 0, vol = 0.5, fast = false, playing = false;

  function tone(type, f, t, dur, g, attack = 0.005) {
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.type = type;
    o.frequency.value = f;
    v.gain.setValueAtTime(0.0001, t);
    v.gain.exponentialRampToValueAtTime(g, t + attack);
    v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(v).connect(master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }
  function noise(t, dur, g, freq, type = 'highpass') {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), v = ctx.createGain();
    s.buffer = nb;
    f.type = type; f.frequency.value = freq;
    v.gain.setValueAtTime(g, t);
    v.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(v).connect(master);
    s.start(t);
    s.stop(t + dur + 0.02);
  }
  function kick(t) {
    const o = ctx.createOscillator(), v = ctx.createGain();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    v.gain.setValueAtTime(0.5, t);
    v.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(v).connect(master);
    o.start(t); o.stop(t + 0.2);
  }
  const chordNote = ([root, minor], k) => root + [0, minor ? 3 : 4, 7, 12][k];

  function playStep(i, t, len) {
    const bar = Math.floor(i / 16) % 8, s = i % 16;
    const chord = song.chords[bar % 4];
    const partB = bar >= 4;
    // batterie
    if (s % 8 === 0 || (partB && s === 10)) kick(t);
    if (s === 4 || s === 12) noise(t, 0.12, 0.18, 1800, 'bandpass');
    if (s % 2 === 0) noise(t, 0.03, 0.05, 7000);
    // basse
    const b = BASS[s];
    if (b >= 0) tone('triangle', hz(chordNote(chord, b) - 24), t, len * 1.8, 0.22);
    // arpège doux
    tone('triangle', hz(chordNote(chord, ARP[s]) + 12), t, len * 0.9, 0.035);
    // mélodie
    const m = (partB ? LEAD_B : LEAD_A)[s];
    if (m >= 0) tone(song.lead, hz(chordNote(chord, m) + 12), t, len * 1.6, song.lead === 'square' ? 0.045 : 0.06, 0.01);
  }

  function schedule() {
    const len = 60 / (song.tempo * (fast ? 1.1 : 1)) / 4;
    while (next < ctx.currentTime + 0.2) {
      playStep(step, next, len);
      next += len;
      step++;
    }
  }

  return {
    start(track = 0) {
      song = SONGS[track % SONGS.length];
      if (playing) return;
      playing = true;
      step = 0;
      next = ctx.currentTime + 0.1;
      master.gain.setTargetAtTime(vol * 0.5, ctx.currentTime, 0.3);
      timer = setInterval(schedule, 50);
      schedule();
    },
    stop() {
      playing = false;
      clearInterval(timer);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
    },
    setVolume(v) { vol = v; if (playing) master.gain.setTargetAtTime(vol * 0.5, ctx.currentTime, 0.1); },
    setFast(on) { fast = on; },
    get playing() { return playing; },
    dispose() { clearInterval(timer); try { master.disconnect(); } catch { /* déjà débranché */ } },
  };
}

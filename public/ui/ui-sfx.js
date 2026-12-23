// Arène — sons d'interface (enregistrés, voir sounds.js) et musique de menu (générée par le code).
// sfx.play('hover' | 'click' | 'confirm' | 'back' | 'error' | 'unlock' | 'tick' | 'join' | 'leave' | 'count' | 'go' | 'whoosh')
// music.start() / music.stop() : petite boucle générée (accords + basse + arpège), volume doux.
// Volumes : setVolume('master' | 'ui' | 'music', 0..1). Le contexte audio ne démarre qu'après un clic (règle des navigateurs).

import { loadSounds, playSample } from './sounds.js';

let ctx = null;
const bus = {};
const vol = { master: 0.8, ui: 0.7, music: 0.35 };
try { Object.assign(vol, JSON.parse(localStorage.getItem('ui-volume') || '{}')); } catch { /* réglages par défaut */ }

function ac() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return null;
  ctx = new C();
  bus.master = ctx.createGain();
  bus.master.connect(ctx.destination);
  // un compresseur doux évite que les sons s'additionnent trop fort
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  comp.connect(bus.master);
  bus.ui = ctx.createGain(); bus.ui.connect(comp);
  bus.music = ctx.createGain(); bus.music.connect(comp);
  applyVolume();
  return ctx;
}
function applyVolume() {
  if (!ctx) return;
  bus.master.gain.value = vol.master;
  bus.ui.gain.value = vol.ui;
  bus.music.gain.value = vol.music;
}
export function setVolume(k, v) {
  vol[k] = Math.max(0, Math.min(1, v));
  localStorage.setItem('ui-volume', JSON.stringify(vol));
  applyVolume();
}
export const getVolume = (k) => vol[k];

// Une note : oscillateur avec attaque rapide et décroissance exponentielle.
function tone(out, { f, f2, type = 'sine', at = 0, dur = 0.12, v = 0.2, attack = 0.005 }) {
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}
let noiseBuf = null;
function noise(out, { at = 0, dur = 0.1, v = 0.1, type = 'bandpass', f = 2000, f2, q = 1 }) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + at;
  const s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q;
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(v, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(fl).connect(g).connect(out);
  s.start(t, Math.random() * 0.5);
  s.stop(t + dur + 0.02);
}

// nom → [fichier, volume]
const SOUNDS = {
  hover: ['survol', 0.12], click: ['clic', 0.5], confirm: ['valider', 0.5], back: ['retour', 0.45], error: ['erreur', 0.5],
  unlock: ['debloque', 0.6], tick: ['cran', 0.3], join: ['arrive', 0.45], leave: ['part', 0.35], count: ['bip', 0.5], go: ['depart', 0.6], whoosh: ['souffle', 0.35],
};
loadSounds(Object.values(SOUNDS).map(([f]) => f));

let lastHover = 0;
export const sfx = {
  enabled: localStorage.getItem('ui-sfx') !== '0',
  play(name) {
    if (!this.enabled || !SOUNDS[name]) return;
    if (name === 'hover') { const n = performance.now(); if (n - lastHover < 45) return; lastHover = n; }
    if (!ac()) return;
    try { playSample(ctx, bus.ui, SOUNDS[name][0], { vol: SOUNDS[name][1] }); } catch { /* pas de son */ }
  },
  setEnabled(on) { this.enabled = on; localStorage.setItem('ui-sfx', on ? '1' : '0'); },
};

// ---------- musique de menu générée ----------
// 112 BPM, 4 accords (do - sol - la mineur - fa), basse, arpège pentatonique, charleston léger.
const CHORDS = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]];
const PENTA = [0, 2, 4, 7, 9];
const midi = (n) => 440 * 2 ** ((n - 69) / 12);
let timer = 0, nextT = 0, step = 0, musicGain = null;
function scheduleStep(t) {
  const bar = Math.floor(step / 16) % 4, s = step % 16;
  const ch = CHORDS[bar], out = musicGain;
  const at = t - ctx.currentTime;
  if (s === 0) { // nappe douce
    for (const n of ch) {
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      o.type = 'sawtooth'; o.frequency.value = midi(n - 12);
      f.type = 'lowpass'; f.frequency.value = 900;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.03, t + 0.4); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.1);
      o.connect(f).connect(g).connect(out); o.start(t); o.stop(t + 2.2);
    }
  }
  if (s % 4 === 0) tone(out, { f: midi(ch[0] - 24), type: 'triangle', at, dur: 0.3, v: 0.12 }); // basse
  if (s % 2 === 0) { // arpège
    const n = ch[0] + PENTA[(s / 2 + bar) % 5] + (s >= 8 ? 12 : 0);
    tone(out, { f: midi(n), type: 'square', at, dur: 0.12, v: 0.025 });
  }
  if (s % 4 === 2) noise(out, { at, dur: 0.05, v: 0.025, type: 'highpass', f: 7000 }); // charleston
}
export const music = {
  playing: false,
  enabled: localStorage.getItem('ui-music') !== '0',
  start() {
    if (this.playing || !this.enabled || !ac()) return;
    this.playing = true;
    musicGain = ctx.createGain();
    musicGain.gain.setValueAtTime(0.0001, ctx.currentTime);
    musicGain.gain.exponentialRampToValueAtTime(1, ctx.currentTime + 1.5);
    musicGain.connect(bus.music);
    nextT = ctx.currentTime + 0.1;
    const spb = 60 / 112 / 4; // durée d'une double croche
    timer = setInterval(() => {
      while (nextT < ctx.currentTime + 0.25) { scheduleStep(nextT); nextT += spb; step++; }
    }, 60);
  },
  stop() {
    if (!this.playing) return;
    this.playing = false;
    clearInterval(timer);
    const g = musicGain;
    g.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.25);
    setTimeout(() => g.disconnect(), 1500);
  },
  setEnabled(on) { this.enabled = on; localStorage.setItem('ui-music', on ? '1' : '0'); if (on) this.start(); else this.stop(); },
};

// Sons enregistrés : chaque nom demandé par le code a son fichier, chaque fichier sert, et le serveur annonce le bon type.
import assert from 'assert';
import fs from 'fs';
import { spawn } from 'child_process';

const files = fs.readdirSync('public/sounds').filter((f) => f !== 'SOURCES.txt');
const has = (n) => files.includes(n.includes('.') ? n : `${n}.mp3`);
const read = (f) => fs.readFileSync(`public/${f}`, 'utf8');
const all = (text, re) => [...text.matchAll(re)].map((m) => m[1]);
const fx = read('js/games/course/fx.js'), fps = read('js/games/fps.js');
const loaded = all(fx.match(/loadSounds\(\[(.*?)\]\)/s)[1], /'([^']+)'/g);
const used = new Set([
  ...loaded,
  ...all(read('ui/ui-sfx.js').match(/const SOUNDS = \{(.*?)\};/s)[1], /\['([^']+)'/g),
  ...all(fps + read('js/games/fps/weapons.js'), /file: '([^']+)'/g),
]);
for (const n of used) assert.ok(has(n), `fichier manquant : ${n}`);
for (const n of all(fx + read('js/games/course.js'), /\b(?:sound\.)?(?:play|loop)\('([^']+)'/g)) assert.ok(loaded.includes(n), `Turbo joue « ${n} » sans le charger`);
for (const f of files) assert.ok(used.has(f) || used.has(f.replace('.mp3', '')), `fichier jamais joué : ${f}`);

const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: 4377 }, stdio: 'ignore' });
try {
  let r = null;
  for (let i = 0; i < 40 && !r; i++) { await new Promise((ok) => setTimeout(ok, 100)); r = await fetch('http://localhost:4377/sounds/boum.mp3').catch(() => null); }
  assert.equal(r?.headers.get('content-type'), 'audio/mpeg');
  assert.equal((await fetch('http://localhost:4377/sounds/moteur.wav')).headers.get('content-type'), 'audio/wav');
} finally { srv.kill(); }
console.log(`Sons : ${used.size} sons, tous présents et servis`);

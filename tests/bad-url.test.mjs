// Une adresse mal formée doit donner 400 sans faire tomber le serveur.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';

const PORT = 4799;
const srv = spawn(process.execPath, ['server/index.js'], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
const raw = (path) => new Promise((ok, ko) => {
  const s = net.connect(PORT, '127.0.0.1', () => s.end(`GET ${path} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`));
  let d = ''; s.on('data', (c) => (d += c)); s.on('end', () => ok(d.split(' ')[1])); s.on('error', ko);
});
try {
  for (let i = 0; i < 50; i++) { try { await raw('/health'); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  assert.equal(await raw('/%E0'), '400');
  assert.equal(await raw('/%'), '400');
  assert.equal(await raw('//'), '400');
  assert.equal(await raw('/health'), '200', 'le serveur répond encore');
  console.log('ok adresses mal formées : 400, serveur toujours debout');
} finally { srv.kill(); }

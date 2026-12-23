// Serveur principal : sert le site (dossier public/) et gère les parties en WebSocket sur /ws.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';
import { WebSocketServer } from 'ws';
import { handleConnection } from './rooms.js';
import { originOf } from './origin.js';

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

// Fichiers texte compressés (gzip) une seule fois puis gardés en mémoire.
const COMPRESS = new Set(['.html', '.js', '.css', '.svg', '.json', '.txt', '.webmanifest']);
const cache = new Map();
function readFile(full, gzip, cb) {
  fs.stat(full, (err, st) => {
    if (err || !st.isFile()) return cb(err || new Error('not a file'));
    const key = full + (gzip ? ':gz' : '');
    const hit = cache.get(key);
    if (hit && hit.mtime === st.mtimeMs) return cb(null, hit.data);
    fs.readFile(full, (err2, data) => {
      if (err2) return cb(err2);
      const out = gzip ? zlib.gzipSync(data, { level: 9 }) : data;
      cache.set(key, { mtime: st.mtimeMs, data: out });
      cb(null, out);
    });
  });
}

const server = http.createServer((req, res) => {
  // Adresse mal formée (« // », « /%E0 ») : on répond 400 au lieu de faire tomber le serveur.
  let url, filePath;
  try {
    url = new URL(req.url, 'http://localhost');
    filePath = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }

  // Petit point d'entrée pour vérifier que le serveur est réveillé.
  if (url.pathname === '/health') {
    res.writeHead(200, { 'Content-Type': 'text/plain', 'Access-Control-Allow-Origin': '*' });
    res.end('ok');
    return;
  }

  if (filePath.endsWith('/')) filePath += 'index.html';
  const full = path.resolve(PUBLIC_DIR, '.' + filePath);
  if (!full.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end();
    return;
  }

  const ext = path.extname(full);
  const type = TYPES[ext] || 'application/octet-stream';
  const gzipOk = /\bgzip\b/.test(req.headers['accept-encoding'] || '') && COMPRESS.has(ext);
  // Les pages HTML portent %ORIGIN% (aperçu des liens : l'image doit avoir une adresse complète).
  const isHtml = ext === '.html';
  readFile(full, gzipOk && !isHtml, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Page introuvable');
      return;
    }
    if (isHtml) {
      data = Buffer.from(data.toString('utf8').replaceAll('%ORIGIN%', originOf(req)));
      if (gzipOk) data = zlib.gzipSync(data, { level: 6 });
    }
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', Vary: 'Accept-Encoding' };
    if (gzipOk) headers['Content-Encoding'] = 'gzip';
    res.writeHead(200, headers);
    res.end(data);
  });
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  handleConnection(ws);
});

// Ping régulier : garde les connexions ouvertes et détecte les joueurs partis.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 25000);

server.listen(PORT, () => {
  console.log(`Serveur lancé : http://localhost:${PORT}`);
});

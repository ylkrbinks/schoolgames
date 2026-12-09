// Connexion WebSocket au serveur, avec reconnexion automatique.
const handlers = new Map();
let ws = null;
let connected = false;
let retry = 0;
let onOpenCb = null;
let statusCb = () => {};

function url() {
  const base = window.SERVER_URL || location.origin;
  return base.replace(/^http/, 'ws').replace(/\/$/, '') + '/ws';
}

export function on(type, fn) { handlers.set(type, fn); }
export function onOpen(fn) { onOpenCb = fn; }
export function onStatus(fn) { statusCb = fn; }
export function isConnected() { return connected; }

export function send(msg) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(msg));
}

export function connect() {
  statusCb('connecting');
  ws = new WebSocket(url());
  ws.onopen = () => {
    connected = true;
    retry = 0;
    statusCb('ok');
    onOpenCb?.();
  };
  ws.onmessage = (e) => {
    let msg;
    try { msg = JSON.parse(e.data); } catch { return; }
    handlers.get(msg.t)?.(msg);
  };
  ws.onclose = (e) => {
    connected = false;
    ws = null;
    if (e.code === 4000) { statusCb('replaced'); return; } // ouvert dans un autre onglet
    statusCb('connecting');
    retry = Math.min(retry + 1, 6);
    setTimeout(connect, 400 * retry);
  };
}

// Servidor do Tombo Royale: HTTP estático + WebSocket autoritativo para rodadas.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { configure, connect, handle, disconnect } from '../shared/room.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;
configure({ lobbyWait: +process.env.LOBBY_WAIT || 20000, forceMap: process.env.FORCE_MAP || null, forceMode: process.env.FORCE_MODE || null });

// ------------------------------------------------------------ HTTP estático
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };
const ROUTES = [
  ['/lib/', path.join(ROOT, 'node_modules/three/build/')],
  ['/addons/', path.join(ROOT, 'node_modules/three/examples/jsm/')],
  ['/shared/', path.join(ROOT, 'shared/')],
  ['/tools/', path.join(ROOT, 'tools/')],
  ['/', path.join(ROOT, 'public/')],
];
const server = http.createServer((req, res) => {
  let url = decodeURIComponent(req.url.split('?')[0]);
  if (url === '/') url = '/index.html';
  if (url === '/health') { res.end('ok'); return; }
  for (const [prefix, dir] of ROUTES) {
    if (!url.startsWith(prefix)) continue;
    const file = path.join(dir, url.slice(prefix.length));
    if (!file.startsWith(dir)) break;
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404); res.end('não encontrado'); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
    return;
  }
  res.writeHead(404); res.end();
});

// ------------------------------------------------------------------ Salas
// --------------------------------------------------------------- WebSocket
const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });
wss.on('connection', (ws) => {
  const c = connect(ws);
  ws.on('message', (raw) => handle(c, String(raw)));
  ws.on('close', () => disconnect(c));
});

server.listen(PORT, () => console.log(`Tombo Royale rodando em http://localhost:${PORT}`));

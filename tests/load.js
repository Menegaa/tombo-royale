// 21 clientes WebSocket entram na fila pública: 20 devem cair na mesma sala e o 21º em outra.
// Depois todos enviam estado a 30 Hz durante a rodada para medir o servidor.
import WebSocket from 'ws';
import { decodeSnap } from '../shared/net.js';
const URL = process.argv[2] || 'ws://localhost:3000';
const clients = [];
for (let i = 0; i < 21; i++) {
  const ws = new WebSocket(URL);
  const c = { ws, room: null, rounds: 0, snaps: 0, maxPl: 0, p: null };
  ws.on('open', () => setTimeout(() => ws.send(JSON.stringify({ t: 'join', name: 'Carga' + i })), i * 30));
  ws.on('message', (d, bin) => {
    const m = bin ? decodeSnap(new Uint8Array(d).slice().buffer) : JSON.parse(d);
    if (m.t === 'lobby') { c.room = m.code; c.lobbyN = m.players.length; }
    if (m.t === 'round') { c.rounds++; c.ids = m.ids.length; c.p = [0, 0.6, 0]; }
    if (m.t === 's') { c.snaps++; c.bytes = (c.bytes || 0) + d.length; c.maxPl = Math.max(c.maxPl, m.pl.length); }
  });
  clients.push(c);
}
setInterval(() => { for (const c of clients) if (c.p && c.ws.readyState === 1) c.ws.send(JSON.stringify({ t: 'st', p: c.p, y: 0, a: 0 })); }, 33);
setTimeout(() => {
  const byRoom = {};
  for (const c of clients) byRoom[c.room] = (byRoom[c.room] || 0) + 1;
  console.log('salas:', byRoom);
  console.log('jogadores por rodada (sala cheia):', clients[0].ids, '| snapshots recebidos:', clients[0].snaps, '| máx jogadores num snapshot:', clients[0].maxPl, '| bytes/snapshot:', Math.round(clients[0].bytes / clients[0].snaps));
  console.log('21º cliente: rodada com', clients[20].ids, 'jogadores');
  const ok = Object.values(byRoom).includes(20) && clients[0].ids === 20;
  console.log(ok ? 'OK' : 'FALHA');
  process.exit(ok ? 0 : 1);
}, 16000);

// Servidor do Tombo Royale: HTTP estático + WebSocket autoritativo para rodadas.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { buildMap, POOLS } from '../shared/maps.js';
import { World, newPlayer, stepPlayer, animCode, TILE_DELAY } from '../shared/physics.js';
import { BotBrain, botName } from '../shared/bots.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 3000;
const MAX_PLAYERS = 20;
const LOBBY_WAIT = +process.env.LOBBY_WAIT || 20000;
const TICK = 50; // 20 Hz
const INTRO_MS = 6000; // apresentação + contagem

// ------------------------------------------------------------ HTTP estático
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.json': 'application/json' };
const ROUTES = [
  ['/lib/', path.join(ROOT, 'node_modules/three/build/')],
  ['/addons/', path.join(ROOT, 'node_modules/three/examples/jsm/')],
  ['/shared/', path.join(ROOT, 'shared/')],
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
let nextId = 1;
const rooms = new Map();
const now = () => Date.now();
const COLORS = ['#ff5d8f', '#ffb84d', '#ffe14d', '#7ee081', '#4dd4ff', '#6b8cff', '#b26bff', '#ff7bd5', '#4dffc3', '#ff6b4d', '#c8ff4d', '#ffffff'];

function send(c, msg) { if (c.ws && c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); }
function code4() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function info(c) { return { id: c.id, name: c.name, color: c.color, color2: c.color2, hat: c.hat, eyes: c.eyes, bot: !!c.bot }; }

class Room {
  constructor(code, isPublic) {
    this.code = code; this.isPublic = isPublic;
    this.members = new Map(); // todos (humanos + bots)
    this.state = 'waiting'; this.countdown = null; this.fillBots = true;
    this.round = null; this.roundIdx = 0; this.usedMaps = new Set();
    this.timer = setInterval(() => this.tick(), TICK);
  }
  humans() { return [...this.members.values()].filter(c => !c.bot); }
  broadcast(msg) { const s = JSON.stringify(msg); for (const c of this.members.values()) if (c.ws && c.ws.readyState === 1) c.ws.send(s); }
  lobbyInfo() {
    const host = this.humans()[0];
    return { t: 'lobby', code: this.code, isPublic: this.isPublic, state: this.state, players: [...this.members.values()].filter(c => !c.bot).map(info), countdown: this.countdown ? Math.max(0, this.countdown - now()) : null, fillBots: this.fillBots, host: host && host.id, max: MAX_PLAYERS };
  }
  join(c) {
    c.room = this; this.members.set(c.id, c);
    if (this.state === 'waiting') {
      if (!this.countdown) this.countdown = now() + LOBBY_WAIT;
      if (this.humans().length >= MAX_PLAYERS) this.countdown = Math.min(this.countdown, now() + 3000);
      this.broadcast(this.lobbyInfo());
    } else {
      // Entrou com partida em andamento: espectador até a próxima.
      c.spectator = true;
      send(c, this.lobbyInfo());
      if (this.round) send(c, this.roundMsg());
    }
  }
  leave(c) {
    this.members.delete(c.id);
    if (this.round && this.round.alive.has(c.id)) this.eliminate(c.id, true);
    if (this.humans().length === 0) { this.destroy(); return; }
    if (this.state === 'waiting') this.broadcast(this.lobbyInfo());
  }
  destroy() { clearInterval(this.timer); rooms.delete(this.code); }

  startMatch() {
    this.state = 'playing'; this.countdown = null; this.roundIdx = 0; this.usedMaps.clear();
    for (const c of [...this.members.values()]) if (c.bot) this.members.delete(c.id);
    const humans = this.humans();
    for (const h of humans) h.spectator = false;
    let participants = humans.slice(0, MAX_PLAYERS);
    if (this.fillBots) {
      const names = shuffle([...Array(24).keys()]);
      for (let i = participants.length; i < MAX_PLAYERS; i++) {
        const b = { id: nextId++, bot: true, name: botName(names[i % 24]), color: COLORS[Math.floor(Math.random() * COLORS.length)], color2: COLORS[Math.floor(Math.random() * COLORS.length)], hat: Math.floor(Math.random() * 6), eyes: Math.floor(Math.random() * 3), brain: new BotBrain(Math.floor(Math.random() * 1e9)) };
        this.members.set(b.id, b); participants.push(b);
      }
    }
    this.matchPlayers = participants.map(info);
    this.broadcast({ t: 'match', players: this.matchPlayers });
    this.nextRound(participants.map(c => c.id));
  }

  pickRound(n) {
    let mode;
    if (n <= 3 || this.roundIdx >= 3) mode = 'final';
    else if (this.roundIdx === 0) mode = 'race';
    else if (this.roundIdx === 1) mode = (n >= 6 ? ['race', 'survival', 'hunt', 'team'] : ['race', 'survival', 'hunt'])[Math.floor(Math.random() * (n >= 6 ? 4 : 3))];
    else mode = n >= 6 && Math.random() < 0.25 ? 'team' : Math.random() < 0.6 ? 'survival' : 'race';
    if (process.env.FORCE_MODE && mode !== 'final') mode = process.env.FORCE_MODE;
    let pool = POOLS[mode].filter(id => !this.usedMaps.has(id));
    if (!pool.length) pool = POOLS[mode];
    if (process.env.FORCE_MAP && mode !== 'final') pool = [process.env.FORCE_MAP];
    const id = pool[Math.floor(Math.random() * pool.length)];
    this.usedMaps.add(id);
    let quota;
    if (mode === 'final') quota = 1;
    else if (mode === 'hunt') quota = Math.max(1, Math.round(n * 0.55));
    else quota = Math.max(1, Math.min(n - 1, Math.round(n * (n > 10 ? 0.65 : 0.6))));
    return { id, quota };
  }

  nextRound(ids) {
    const n = ids.length;
    const { id, quota } = this.pickRound(n);
    const seed = Math.floor(Math.random() * 1e9);
    const map = buildMap(id, seed);
    const world = new World(map);
    const order = shuffle(ids.slice());
    const spawns = {};
    order.forEach((pid, i) => { spawns[pid] = i % map.spawns.length; });
    const startAt = now() + INTRO_MS;
    this.round = {
      idx: this.roundIdx, mapId: id, seed, map, world, quota, startAt, endAt: startAt + map.duration * 1000,
      mode: map.mode, finalType: map.finalType, ids, spawns, alive: new Set(ids), qualified: [], eliminated: [],
      flags: new Set(), flagImmune: new Map(), ended: false, lastT: 0, teams: null, paint: new Map(),
    };
    if (map.mode === 'team') {
      const k = n >= 9 ? 3 : 2, teams = {};
      shuffle(ids.slice()).forEach((pid, i) => { teams[pid] = i % k; });
      this.round.teams = teams; this.round.nTeams = k;
      this.round.quota = n - Math.floor(n / k);
    }
    if (map.mode === 'hunt') {
      for (const pid of shuffle(ids.slice()).slice(0, quota)) this.round.flags.add(pid);
    }
    for (const pid of ids) {
      const c = this.members.get(pid);
      if (!c) continue;
      c.grabbedBy = null; c.grabbing = null; c.state = null; c.cp = -1;
      const sp = map.spawns[spawns[pid]];
      c.p = sp.slice(); c.yaw = 0; c.a = 0;
      if (c.bot) { c.pl = newPlayer(sp, 0); c.brain.reset(); c.botFallT = 0; }
    }
    this.broadcast(this.roundMsg());
  }
  roundMsg() {
    const r = this.round;
    return { t: 'round', idx: r.idx, mapId: r.mapId, seed: r.seed, startAt: r.startAt, endAt: r.endAt, quota: r.quota, mode: r.mode, finalType: r.finalType, ids: r.ids, spawns: r.spawns, players: this.matchPlayers, flags: [...r.flags], tiles: [...r.world.tileFall], teams: r.teams, nTeams: r.nTeams, paint: [...r.paint], qualified: r.qualified, eliminated: r.eliminated, now: now() };
  }

  qualify(pid) {
    const r = this.round;
    if (!r || r.ended || !r.alive.has(pid)) return;
    r.alive.delete(pid); r.qualified.push(pid);
    this.release(pid);
    this.broadcast({ t: 'q', id: pid, place: r.qualified.length });
    if (r.mode === 'final' && r.finalType === 'race') this.endRound();
    else if (r.mode === 'race' && r.qualified.length >= r.quota) this.endRound();
  }
  eliminate(pid, quit = false) {
    const r = this.round;
    if (!r || r.ended || !r.alive.has(pid)) return;
    r.alive.delete(pid); r.eliminated.push(pid);
    this.release(pid);
    this.broadcast({ t: 'elim', id: pid, quit });
    if ((r.mode === 'survival' || r.finalType === 'survival') && r.alive.size <= r.quota) this.endRound();
    if (r.mode === 'race' && r.alive.size === 0) this.endRound();
  }
  release(pid) {
    for (const c of this.members.values()) {
      if (c.grabbing === pid || (c.id === pid && c.grabbing != null)) {
        const tgt = this.members.get(c.grabbing);
        if (tgt) tgt.grabbedBy = null;
        this.broadcast({ t: 'grab', a: c.id, b: c.grabbing, on: false });
        c.grabbing = null;
      }
    }
  }
  tryGrab(c, tid) {
    const r = this.round;
    if (!r || r.ended || !r.alive.has(c.id) || !r.alive.has(tid) || c.grabbing != null) return;
    const t = this.members.get(tid);
    if (!t || !t.p || !c.p || t.grabbedBy != null) return;
    if (Math.hypot(t.p[0] - c.p[0], t.p[1] - c.p[1], t.p[2] - c.p[2]) > 2.6) return;
    c.grabbing = tid; c.grabT = now(); t.grabbedBy = c.id;
    this.broadcast({ t: 'grab', a: c.id, b: tid, on: true });
    if (r.mode === 'hunt' && r.flags.has(tid) && !r.flags.has(c.id) && (r.flagImmune.get(tid) || 0) < now()) {
      r.flags.delete(tid); r.flags.add(c.id); r.flagImmune.set(c.id, now() + 2500);
      this.broadcast({ t: 'flags', ids: [...r.flags], from: tid, to: c.id });
      setTimeout(() => { if (c.grabbing === tid) { this.release(c.id); } }, 300);
    }
  }
  ungrab(c) {
    if (c.grabbing == null) return;
    const t = this.members.get(c.grabbing);
    if (t) t.grabbedBy = null;
    this.broadcast({ t: 'grab', a: c.id, b: c.grabbing, on: false });
    c.grabbing = null;
  }
  touchTile(tid) {
    const r = this.round;
    if (!r || r.world.tileFall.has(tid)) return;
    const t = (now() - r.startAt) / 1000;
    if (t < 0) return;
    const at = t + TILE_DELAY;
    r.world.tileFall.set(tid, at);
    this.broadcast({ t: 'tile', id: tid, at });
  }

  paint(pid, tid) {
    const r = this.round;
    if (!r || r.ended || r.mode !== 'team' || !r.alive.has(pid) || now() < r.startAt) return;
    const o = r.map.objects[tid];
    if (!o || !o.paint) return;
    const tm = r.teams[pid];
    if (r.paint.get(tid) === tm) return;
    r.paint.set(tid, tm);
    this.broadcast({ t: 'paint', id: tid, team: tm });
  }
  endRound() {
    const r = this.round;
    if (!r || r.ended) return;
    r.ended = true;
    for (const c of this.members.values()) { if (c.grabbing != null) this.ungrab(c); }
    let next;
    if (r.mode === 'team') {
      const score = Array(r.nTeams).fill(0);
      for (const tm of r.paint.values()) score[tm]++;
      const present = [...new Set([...r.alive].map(id => r.teams[id]))];
      let lose = present.length ? present[0] : 0;
      for (const tm of present) if (score[tm] < score[lose] || (score[tm] === score[lose] && Math.random() < 0.5)) lose = tm;
      for (const id of [...r.alive]) (r.teams[id] === lose ? r.eliminated : r.qualified).push(id);
      r.score = score; r.lose = lose;
      next = r.qualified.slice();
    } else if (r.mode === 'hunt') {
      const q = [...r.alive].filter(id => r.flags.has(id));
      for (const id of [...r.alive]) if (!r.flags.has(id)) r.eliminated.push(id);
      r.qualified.push(...q);
      next = r.qualified.slice();
    } else if (r.mode === 'survival') {
      r.qualified.push(...r.alive);
      next = r.qualified.slice();
    } else if (r.mode === 'race') {
      r.eliminated.push(...r.alive);
      next = r.qualified.slice();
    } else { // final
      let winner = null;
      if (r.finalType === 'race') winner = r.qualified[0] ?? null;
      else winner = r.alive.size ? [...r.alive][Math.floor(Math.random() * r.alive.size)] : r.eliminated[r.eliminated.length - 1];
      if (r.finalType === 'survival' && r.alive.size) r.qualified.push(...r.alive);
      next = winner != null ? [winner] : [];
      r.winner = winner;
    }
    r.alive.clear();
    this.broadcast({ t: 'rend', qualified: r.qualified, eliminated: r.eliminated, final: r.mode === 'final', winner: r.winner ?? null, score: r.score || null, lose: r.lose ?? null });
    this.roundIdx++;
    setTimeout(() => {
      if (!rooms.has(this.code)) return;
      if (r.mode === 'final' || next.length <= 1) {
        const w = r.mode === 'final' ? r.winner : next[0];
        const wc = w != null ? this.members.get(w) : null;
        this.broadcast({ t: 'mend', winner: w ?? null, name: wc ? wc.name : (this.matchPlayers.find(p => p.id === w)?.name || null) });
        this.round = null;
        setTimeout(() => this.backToLobby(), 9000);
      } else {
        this.nextRound(next);
      }
    }, 4500);
  }
  backToLobby() {
    if (!rooms.has(this.code)) return;
    for (const c of [...this.members.values()]) if (c.bot) this.members.delete(c.id);
    this.state = 'waiting'; this.round = null;
    this.countdown = now() + LOBBY_WAIT;
    this.broadcast(this.lobbyInfo());
  }

  tick() {
    const tn = now();
    if (this.state === 'waiting') {
      if (this.countdown && tn >= this.countdown && this.humans().length) this.startMatch();
      return;
    }
    const r = this.round;
    if (!r || r.ended) return;
    const t = (tn - r.startAt) / 1000;
    // Soltar agarrões longos
    for (const c of this.members.values()) if (c.grabbing != null && tn - c.grabT > 2500) this.ungrab(c);
    if (t >= 0) this.simBots(r, t);
    // Snapshot
    const pl = [];
    for (const id of r.alive) {
      const c = this.members.get(id);
      if (!c || !c.p) continue;
      pl.push([id, +c.p[0].toFixed(2), +c.p[1].toFixed(2), +c.p[2].toFixed(2), +(c.yaw || 0).toFixed(2), c.a || 0, (c.grabbedBy != null ? 1 : 0) | (r.flags.has(id) ? 2 : 0)]);
    }
    this.broadcast({ t: 's', st: tn, pl });
    // Fim por tempo
    if (tn >= r.endAt) this.endRound();
    else if ((r.mode === 'hunt' || r.mode === 'team') && r.alive.size === 0) this.endRound();
    else if (r.mode === 'final' && r.finalType === 'survival' && r.alive.size <= 1) this.endRound();
  }

  simBots(r, t1) {
    const bots = [...r.alive].map(id => this.members.get(id)).filter(c => c && c.bot);
    if (!bots.length) return;
    const t0 = r.lastT || Math.max(0, t1 - TICK / 1000);
    const steps = Math.max(1, Math.min(6, Math.round((t1 - t0) * 60)));
    const dt = (t1 - t0) / steps;
    if (dt <= 0) return;
    const others = [...r.alive].map(id => this.members.get(id)).filter(c => c && c.p).map(c => ({ id: c.id, p: c.p }));
    const map = r.map;
    for (let s = 0; s < steps; s++) {
      const t = t0 + dt * (s + 1);
      r.world.update(t, dt);
      for (const b of bots) {
        if (!r.alive.has(b.id)) continue;
        const pl = b.pl;
        if (b.botFallT > 0) { b.botFallT -= dt; continue; }
        pl.grabbed = b.grabbedBy != null;
        pl.grabbing = b.grabbing != null;
        let inp = { mx: 0, mz: 0 };
        if (s === 0) { b.lastInp = b.brain.think(pl, r.world, t, dt * steps, { flags: r.flags, id: b.id, others, teams: r.teams, paint: r.paint }); inp = b.lastInp; }
        else inp = { mx: b.lastInp.mx, mz: b.lastInp.mz };
        if (s === 0 && b.lastInp.grab != null && b.grabbing == null) this.tryGrab(b, b.lastInp.grab);
        if (b.grabbing != null && s === 0 && (!b.lastInp.grab || Math.random() < 0.05)) this.ungrab(b);
        stepPlayer(pl, inp, r.world, dt, others.filter(o => o.id !== b.id).map(o => o.p), {
          onZone: (z) => {
            if (z.zone === 'cp' && z.cp > b.cp) b.cp = z.cp;
            else if (z.zone === 'finish' && r.mode === 'race') this.qualify(b.id);
            else if (z.zone === 'crown' && r.finalType === 'race') this.qualify(b.id);
          },
          onTile: (o) => this.touchTile(o.id),
          onPaint: (o) => this.paint(b.id, o.id),
          onFall: () => this.botFell(b, r),
        });
        b.p = pl.p; b.yaw = pl.yaw; b.a = animCode(pl);
      }
    }
    r.lastT = t1;
  }
  botFell(b, r) {
    const map = r.map;
    if (map.mode === 'race' || map.finalType === 'race') {
      const c = b.cp >= 0 ? map.cps[b.cp] : null;
      const sp = c ? [c[0] + (Math.random() - 0.5) * c[3], c[1], c[2] + (Math.random() - 0.5) * c[4]] : map.spawns[r.spawns[b.id]];
      b.pl = newPlayer(sp, 0); b.brain.reset(); b.botFallT = 0.4;
    } else if (map.mode === 'hunt' || map.mode === 'team') {
      b.pl = newPlayer(map.spawns[Math.floor(Math.random() * map.spawns.length)], 0); b.botFallT = 0.4;
    } else this.eliminate(b.id);
  }
}

function findPublicRoom() {
  for (const r of rooms.values()) if (r.isPublic && r.state === 'waiting' && r.humans().length < MAX_PLAYERS) return r;
  let code; do code = code4(); while (rooms.has(code));
  const r = new Room(code, true); rooms.set(code, r); return r;
}

// --------------------------------------------------------------- WebSocket
const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });
wss.on('connection', (ws) => {
  const c = { id: nextId++, ws, name: 'Jogador', color: COLORS[0], color2: COLORS[4], hat: 0, eyes: 0, room: null, p: null, yaw: 0, a: 0 };
  send(c, { t: 'welcome', id: c.id });
  ws.on('message', (raw) => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    const room = c.room, r = room && room.round;
    switch (m.t) {
      case 'ping': send(c, { t: 'pong', c: m.c, s: now() }); break;
      case 'join': {
        if (room) room.leave(c);
        c.name = String(m.name || 'Jogador').replace(/[<>]/g, '').slice(0, 16) || 'Jogador';
        c.color = /^#[0-9a-f]{6}$/i.test(m.color) ? m.color : COLORS[0];
        c.color2 = /^#[0-9a-f]{6}$/i.test(m.color2) ? m.color2 : COLORS[4];
        c.hat = Math.max(0, Math.min(7, m.hat | 0)); c.eyes = Math.max(0, Math.min(2, m.eyes | 0));
        let target;
        const code = String(m.code || '').toUpperCase().slice(0, 4);
        if (m.create) { let k; do k = code4(); while (rooms.has(k)); target = new Room(k, false); rooms.set(k, target); target.countdown = null; }
        else if (code) {
          target = rooms.get(code);
          if (!target) { send(c, { t: 'err', msg: 'Sala ' + code + ' não encontrada.' }); return; }
          if (target.humans().length >= MAX_PLAYERS) { send(c, { t: 'err', msg: 'Sala cheia (20 jogadores).' }); return; }
        } else target = findPublicRoom();
        target.join(c);
        if (m.create) { target.countdown = null; target.broadcast(target.lobbyInfo()); }
        break;
      }
      case 'leave': if (room) { room.leave(c); c.room = null; } break;
      case 'start':
        if (room && room.state === 'waiting' && room.humans()[0] === c) { room.countdown = now() + 3000; room.broadcast(room.lobbyInfo()); }
        break;
      case 'cfg':
        if (room && room.state === 'waiting' && room.humans()[0] === c) { room.fillBots = !!m.fillBots; room.broadcast(room.lobbyInfo()); }
        break;
      case 'st':
        if (r && r.alive.has(c.id) && Array.isArray(m.p) && m.p.length === 3 && m.p.every(Number.isFinite)) {
          c.p = m.p; c.yaw = +m.y || 0; c.a = m.a | 0;
        }
        break;
      case 'fin':
        if (r && !r.ended && c.p && now() > r.startAt + 3000) {
          const want = r.mode === 'race' ? 'finish' : r.finalType === 'race' ? 'crown' : null;
          if (want && r.map.objects.some(o => o.zone === want && Math.hypot(o.p[0] - c.p[0], o.p[1] - c.p[1], o.p[2] - c.p[2]) < 9)) room.qualify(c.id);
        }
        break;
      case 'fell':
        if (r && (r.mode === 'survival' || r.finalType === 'survival') && now() > r.startAt) room.eliminate(c.id);
        break;
      case 'tile': if (r && r.alive.has(c.id) && Number.isInteger(m.id)) room.touchTile(m.id); break;
      case 'paint': if (r && Number.isInteger(m.id)) room.paint(c.id, m.id); break;
      case 'grab': if (r && Number.isInteger(m.id)) room.tryGrab(c, m.id); break;
      case 'ungrab': if (room) room.ungrab(c); break;
      case 'emote': if (room) room.broadcast({ t: 'emote', id: c.id, e: Math.max(0, Math.min(3, m.e | 0)) }); break;
      case 'chat': if (room) room.broadcast({ t: 'chat', id: c.id, name: c.name, msg: String(m.msg || '').replace(/[<>]/g, '').slice(0, 80) }); break;
    }
  });
  ws.on('close', () => { if (c.room) c.room.leave(c); });
});

server.listen(PORT, () => console.log(`Tombo Royale rodando em http://localhost:${PORT}`));

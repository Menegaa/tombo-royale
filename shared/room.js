// Lógica de salas e rodadas. Roda no servidor Node e, no modo solo, no próprio navegador.
import { buildMap, POOLS } from './maps.js';
import { World, newPlayer, stepPlayer, animCode, TILE_DELAY, applyShove, applyDrag, raceRespawn } from './physics.js';
import { BotBrain, botName } from './bots.js';
import { encodeSnap } from './net.js';

const MAX_PLAYERS = 20;
const TICK = 33; // ~30 Hz: snapshots mais frequentes = menos atraso entre jogadores
const INTRO_MS = 6000; // apresentação + contagem
const SPIN_MS = 4500; // roleta de mapas antes da apresentação
const CFG = { lobbyWait: 20000, forceMap: null, forceMode: null };
export function configure(o) { Object.assign(CFG, o); }
const LOBBY_WAIT_ = () => CFG.lobbyWait;

let nextId = 1;
const rooms = new Map();
const now = () => Date.now();
const COLORS = ['#ff5d8f', '#ffb84d', '#ffe14d', '#7ee081', '#4dd4ff', '#6b8cff', '#b26bff', '#ff7bd5', '#4dffc3', '#ff6b4d', '#c8ff4d', '#ffffff'];

function send(c, msg) { if (c.ws && c.ws.readyState === 1) c.ws.send(JSON.stringify(msg)); }
function code4() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 4; i++) s += A[Math.floor(Math.random() * A.length)]; return s; }
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function info(c) { return { id: c.id, name: c.name, color: c.color, color2: c.color2, hat: c.hat, eyes: c.eyes, bot: !!c.bot }; }

export class Room {
  constructor(code, isPublic) {
    this.code = code; this.isPublic = isPublic;
    this.members = new Map(); // todos (humanos + bots)
    this.state = 'waiting'; this.countdown = null; this.botsTo = 10;
    this.scoring = 'elim'; this.roundsCfg = 5; this.scores = new Map();
    this.round = null; this.roundIdx = 0; this.usedMaps = new Set();
    this.timer = setInterval(() => this.tick(), TICK);
  }
  humans() { return [...this.members.values()].filter(c => !c.bot); }
  broadcast(msg) { const s = JSON.stringify(msg); for (const c of this.members.values()) if (c.ws && c.ws.readyState === 1) c.ws.send(s); }
  // Snapshot binário; quem está com a fila de saída cheia pula este (dado velho só atrasa o próximo).
  broadcastBin(buf) { for (const c of this.members.values()) if (c.ws && c.ws.readyState === 1 && !(c.ws.bufferedAmount > 32768)) c.ws.send(buf); }
  lobbyInfo() {
    const host = this.humans()[0];
    return { t: 'lobby', code: this.code, isPublic: this.isPublic, state: this.state, players: [...this.members.values()].filter(c => !c.bot).map(info), countdown: this.countdown ? Math.max(0, this.countdown - now()) : null, bots: this.botsTo, scoring: this.scoring, rounds: this.roundsCfg, host: host && host.id, max: MAX_PLAYERS };
  }
  join(c) {
    c.room = this; this.members.set(c.id, c);
    if (this.state === 'waiting') {
      if (!this.countdown) this.countdown = now() + LOBBY_WAIT_();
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

  // Precisa de pelo menos 2 participantes (humanos + bots), senão a partida acaba na hora.
  canStart() { return Math.max(this.humans().length, Math.min(MAX_PLAYERS, this.botsTo)) >= 2; }
  startMatch() {
    this.state = 'playing'; this.countdown = null; this.roundIdx = 0; this.usedMaps.clear();
    for (const c of [...this.members.values()]) if (c.bot) this.members.delete(c.id);
    const humans = this.humans();
    for (const h of humans) h.spectator = false;
    let participants = humans.slice(0, MAX_PLAYERS);
    if (this.botsTo > participants.length) {
      const names = shuffle([...Array(24).keys()]);
      for (let i = participants.length; i < Math.min(MAX_PLAYERS, this.botsTo); i++) {
        const b = { id: nextId++, bot: true, name: botName(names[i % 24]), color: COLORS[Math.floor(Math.random() * COLORS.length)], color2: COLORS[Math.floor(Math.random() * COLORS.length)], hat: Math.floor(Math.random() * 6), eyes: Math.floor(Math.random() * 3), brain: new BotBrain(Math.floor(Math.random() * 1e9)) };
        this.members.set(b.id, b); participants.push(b);
      }
    }
    this.matchPlayers = participants.map(info);
    this.scores = new Map(participants.map(c => [c.id, 0])); this.lastMode = null;
    this.broadcast({ t: 'match', players: this.matchPlayers });
    this.nextRound(participants.map(c => c.id));
  }

  get points() { return this.scoring === 'points'; }
  pickRound(n) {
    let mode;
    if (this.points) {
      if (this.roundIdx >= this.roundsCfg - 1) mode = 'final';
      else {
        let opts = (n >= 4 ? ['race', 'race', 'survival', 'hunt', 'zone', 'team'] : ['race', 'race', 'survival', 'hunt', 'zone']).filter(m => m !== this.lastMode && POOLS[m].some(id => !this.usedMaps.has(id)));
        if (!opts.length) opts = ['race', 'survival'];
        mode = this.roundIdx === 0 ? 'race' : opts[Math.floor(Math.random() * opts.length)];
      }
      this.lastMode = mode;
    } else if (n <= 3 || this.roundIdx >= 3) mode = 'final';
    else if (this.roundIdx === 0) mode = 'race';
    else if (this.roundIdx === 1) { const o = n >= 6 ? ['race', 'survival', 'hunt', 'zone', 'team'] : ['race', 'survival', 'hunt', 'zone']; mode = o[Math.floor(Math.random() * o.length)]; }
    else mode = n >= 6 && Math.random() < 0.25 ? 'team' : Math.random() < 0.6 ? 'survival' : 'race';
    if (CFG.forceMode && mode !== 'final') mode = CFG.forceMode;
    let pool = POOLS[mode].filter(id => !this.usedMaps.has(id));
    if (!pool.length) pool = POOLS[mode];
    if (CFG.forceMap && (mode !== 'final' || CFG.forceMode === 'final')) pool = [CFG.forceMap];
    const id = pool[Math.floor(Math.random() * pool.length)];
    this.usedMaps.add(id);
    let quota;
    if (this.points) quota = mode === 'hunt' ? Math.max(1, Math.ceil(n * 0.5)) : n;
    else if (mode === 'zone') quota = Math.max(1, Math.round(n * 0.55));
    else if (mode === 'final') quota = 1;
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
    const startAt = now() + SPIN_MS + INTRO_MS;
    this.round = {
      idx: this.roundIdx, mapId: id, seed, map, world, quota, startAt, endAt: startAt + map.duration * 1000,
      mode: map.mode, finalType: map.finalType, ids, spawns, alive: new Set(ids), qualified: [], eliminated: [],
      flags: new Set(), flagImmune: new Map(), ended: false, lastT: 0, teams: null, paint: new Map(),
      points: this.points, mult: this.points && map.mode === 'final' ? 2 : 1, down: new Map(), aliveT: new Map(), holdT: new Map(), zoneT: new Map(), ztLast: 0, lastTick: 0,
    };
    if (this.points && (map.mode === 'survival' || map.finalType === 'survival')) this.round.endAt = startAt + Math.min(map.duration, 70) * 1000;
    if (map.mode === 'team') {
      const k = n >= 9 ? 3 : 2, teams = {};
      shuffle(ids.slice()).forEach((pid, i) => { teams[pid] = i % k; });
      this.round.teams = teams; this.round.nTeams = k;
      if (!this.points) this.round.quota = n - Math.floor(n / k);
    }
    if (map.mode === 'hunt') {
      for (const pid of shuffle(ids.slice()).slice(0, quota)) this.round.flags.add(pid);
    }
    if (map.finalType === 'hunt') this.round.flags.add(shuffle(ids.slice())[0]);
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
    return { t: 'round', idx: r.idx, mapId: r.mapId, seed: r.seed, startAt: r.startAt, endAt: r.endAt, quota: r.quota, mode: r.mode, finalType: r.finalType, ids: r.ids, spawns: r.spawns, players: this.matchPlayers, flags: [...r.flags], tiles: [...r.world.tileFall], teams: r.teams, nTeams: r.nTeams, paint: [...r.paint], qualified: r.qualified, eliminated: r.eliminated, now: now(), scoring: this.scoring, mult: r.mult, rounds: this.roundsCfg, totals: [...this.scores], spinEnd: r.startAt - INTRO_MS };
  }

  qualify(pid) {
    const r = this.round;
    if (!r || r.ended || !r.alive.has(pid)) return;
    r.alive.delete(pid); r.qualified.push(pid);
    this.release(pid);
    this.broadcast({ t: 'q', id: pid, place: r.qualified.length });
    if (r.points) {
      if (r.alive.size === 0) this.endRound();
      else if (r.qualified.length >= Math.ceil(r.ids.length / 2) && r.endAt > now() + 25000) { r.endAt = now() + 25000; this.broadcast({ t: 'endAt', endAt: r.endAt }); }
      return;
    }
    if (r.mode === 'final' && r.finalType === 'race') this.endRound();
    else if (r.mode === 'race' && r.qualified.length >= r.quota) this.endRound();
  }
  eliminate(pid, quit = false) {
    const r = this.round;
    if (!r || r.ended || !r.alive.has(pid)) return;
    r.alive.delete(pid); r.eliminated.push(pid);
    this.release(pid);
    this.broadcast({ t: 'elim', id: pid, quit });
    if (r.points) { if (r.alive.size === 0) this.endRound(); return; }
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
    if ((r.mode === 'hunt' || r.finalType === 'hunt') && r.flags.has(tid) && !r.flags.has(c.id) && (r.flagImmune.get(tid) || 0) < now()) {
      r.flags.delete(tid); r.flags.add(c.id); r.flagImmune.set(c.id, now() + 2500);
      this.broadcast({ t: 'flags', ids: [...r.flags], from: tid, to: c.id });
      setTimeout(() => { if (c.grabbing === tid) { this.release(c.id); } }, 300);
    }
  }
  shove(c, tid) {
    const r = this.round, tn = now();
    if (!r || r.ended || tn < r.startAt || !r.alive.has(c.id) || !r.alive.has(tid) || (c.shoveCd || 0) > tn) return;
    const t = this.members.get(tid);
    if (!t || !t.p || !c.p) return;
    const dx = t.p[0] - c.p[0], dz = t.p[2] - c.p[2];
    if (Math.hypot(dx, dz) > 3.6 || Math.abs(t.p[1] - c.p[1]) > 2) return;
    c.shoveCd = tn + 1200;
    if (c.grabbing === tid) this.ungrab(c);
    this.broadcast({ t: 'shove', a: c.id, b: tid, d: [+dx.toFixed(2), +dz.toFixed(2)] });
    if (t.bot && t.pl) applyShove(t.pl, dx, dz);
    if (c.bot && c.pl) c.pl.shoveT = 0.3;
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
  fell(pid) { // modo pontos: cai, some por 2 s e volta
    const r = this.round;
    if (!r || r.ended || !r.alive.has(pid)) return;
    r.down.set(pid, now() + 2000);
  }
  roundPoints(r) {
    const pts = new Map(r.ids.map(id => [id, 0]));
    const n = r.ids.length;
    if (r.mode === 'race' || r.finalType === 'race') {
      r.qualified.forEach((id, i) => pts.set(id, Math.round(3 + 17 * (n - 1 - i) / Math.max(1, n - 1))));
    } else if (r.mode === 'survival' || r.finalType === 'survival') {
      const dur = (r.endAt - r.startAt) / 1000;
      for (const [id, s] of r.aliveT) pts.set(id, Math.round(20 * Math.min(1, s / dur)));
    } else if (r.mode === 'zone') {
      const rank = [...r.zoneT].filter(x => x[1] > 0.5).sort((a, b) => b[1] - a[1]);
      rank.forEach(([id], i) => pts.set(id, Math.round(3 + 15 * (n - 1 - i) / Math.max(1, n - 1))));
    } else if (r.finalType === 'hunt') {
      const dur = (r.endAt - r.startAt) / 1000;
      for (const [id, s] of r.holdT) pts.set(id, Math.round(20 * Math.min(1, s / dur)));
      for (const id of r.flags) pts.set(id, (pts.get(id) || 0) + 10);
    } else if (r.mode === 'hunt') {
      const dur = (r.endAt - r.startAt) / 1000;
      for (const [id, s] of r.holdT) pts.set(id, Math.round(15 * Math.min(1, s / dur)));
      for (const id of r.flags) pts.set(id, (pts.get(id) || 0) + 5);
    } else if (r.mode === 'team') {
      const score = Array(r.nTeams).fill(0);
      for (const tm of r.paint.values()) score[tm]++;
      const order = score.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).map(x => x[1]);
      const val = [15, 8, 3];
      for (const id of r.ids) pts.set(id, val[order.indexOf(r.teams[id])] ?? 0);
      r.score = score; r.lose = order[order.length - 1];
    }
    for (const [id, v] of pts) pts.set(id, v * r.mult);
    return pts;
  }
  endRoundPoints(r) {
    const pts = this.roundPoints(r);
    for (const [id, v] of pts) if (this.scores.has(id)) this.scores.set(id, this.scores.get(id) + v);
    const ranking = [...this.scores].sort((a, b) => b[1] - a[1]);
    const last = this.roundIdx >= this.roundsCfg - 1;
    r.alive.clear();
    this.broadcast({ t: 'rend', scoring: 'points', points: [...pts], totals: ranking, idx: r.idx, rounds: this.roundsCfg, final: last, mult: r.mult, qualified: [], eliminated: [], score: r.score || null, lose: r.lose ?? null });
    this.roundIdx++;
    setTimeout(() => {
      if (!rooms.has(this.code)) return;
      const ids = r.ids.filter(id => this.members.has(id));
      if (last || ids.length === 0) {
        const w = ranking[0] ? ranking[0][0] : null;
        this.broadcast({ t: 'mend', winner: w, name: this.matchPlayers.find(p => p.id === w)?.name || null, ranking, scoring: 'points' });
        this.round = null;
        setTimeout(() => this.backToLobby(), 12000);
      } else this.nextRound(ids);
    }, 6500);
  }
  endRound() {
    const r = this.round;
    if (!r || r.ended) return;
    r.ended = true;
    for (const c of this.members.values()) { if (c.grabbing != null) this.ungrab(c); }
    if (r.points) return this.endRoundPoints(r);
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
    } else if (r.mode === 'zone') {
      const order = [...r.alive].sort((a, b) => (r.zoneT.get(b) || 0) - (r.zoneT.get(a) || 0) || Math.random() - 0.5);
      r.qualified.push(...order.slice(0, r.quota)); r.eliminated.push(...order.slice(r.quota));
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
      else if (r.finalType === 'hunt') winner = [...r.flags][0] ?? ([...r.alive][0] ?? null);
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
    this.countdown = now() + LOBBY_WAIT_();
    this.broadcast(this.lobbyInfo());
  }

  tick() {
    const tn = now();
    if (this.state === 'waiting') {
      if (this.countdown && tn >= this.countdown && this.humans().length) {
        if (this.canStart()) this.startMatch();
        else { this.countdown = this.isPublic ? tn + 15000 : null; this.broadcast(this.lobbyInfo()); }
      }
      return;
    }
    const r = this.round;
    if (!r || r.ended) return;
    const t = (tn - r.startAt) / 1000;
    // Soltar agarrões longos
    for (const c of this.members.values()) if (c.grabbing != null && tn - c.grabT > 2500) this.ungrab(c);
    if (t >= 0) this.simBots(r, t);
    if (r.points && t >= 0) {
      const dt = r.lastTick ? (tn - r.lastTick) / 1000 : 0; r.lastTick = tn;
      for (const id of r.alive) {
        if ((r.down.get(id) || 0) > tn) continue;
        r.aliveT.set(id, (r.aliveT.get(id) || 0) + dt);
        if (r.flags.has(id)) r.holdT.set(id, (r.holdT.get(id) || 0) + dt);
      }
    }
    // Zona: soma o tempo de quem está dentro dela
    if (r.map.zoneAt && t >= 0) {
      const dt = r.zLast ? (tn - r.zLast) / 1000 : 0; r.zLast = tn;
      const z = r.map.zoneAt(t);
      for (const id of r.alive) {
        const c = this.members.get(id);
        if (!c || !c.p || (r.down.get(id) || 0) > tn) continue;
        if (Math.hypot(c.p[0] - z[0], c.p[2] - z[2]) < z[3] && c.p[1] > z[1] - 0.5 && c.p[1] < z[1] + z[4]) r.zoneT.set(id, (r.zoneT.get(id) || 0) + dt);
      }
      if (tn - r.ztLast > 500) { r.ztLast = tn; this.broadcast({ t: 'zt', z: [...r.zoneT].map(([id, s]) => [id, +s.toFixed(1)]) }); }
    }
    // Snapshot (binário: ~19 bytes por jogador em vez de ~45 em JSON)
    const pl = [];
    for (const id of r.alive) {
      const c = this.members.get(id);
      if (!c || !c.p || (r.down.get(id) || 0) > tn) continue;
      pl.push(c);
    }
    this.broadcastBin(encodeSnap(tn, pl, r));
    // Fim por tempo
    if (tn >= r.endAt) this.endRound();
    else if ((r.mode === 'hunt' || r.mode === 'team' || r.mode === 'zone') && r.alive.size === 0) this.endRound();
    else if (!r.points && r.mode === 'final' && r.finalType === 'survival' && r.alive.size <= 1) this.endRound();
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
        if (s === 0 && b.lastInp.shove != null) this.shove(b, b.lastInp.shove);
        if (b.grabbedBy != null) { const g = this.members.get(b.grabbedBy); if (g && g.p) applyDrag(pl, g.p, dt); }
        if (b.grabbing != null && s === 0 && (!b.lastInp.grab || Math.random() < 0.05)) this.ungrab(b);
        stepPlayer(pl, inp, r.world, dt, others.filter(o => o.id !== b.id).map(o => o.p), {
          onZone: (z) => {
            if (z.zone === 'cp' && z.cp > b.cp) b.cp = z.cp;
            else if (z.zone === 'finish' && r.mode === 'race') this.qualify(b.id);
            else if (z.zone === 'crown' && r.finalType === 'race' && r.points) this.qualify(b.id);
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
      const sp = raceRespawn(map, b.cp, r.world.t, map.spawns[r.spawns[b.id]]);
      b.pl = newPlayer(sp, 0); b.brain.reset(); b.botFallT = 0.4;
    } else if (map.mode === 'hunt' || map.mode === 'team' || map.mode === 'zone' || map.finalType === 'hunt') {
      b.pl = newPlayer(map.spawns[Math.floor(Math.random() * map.spawns.length)], 0); b.botFallT = 0.4;
    } else if (r.points) {
      let sp = map.spawns[Math.floor(Math.random() * map.spawns.length)];
      if (map.arena && map.arena.tiles) {
        const fresh = r.world.crumbles.filter(o => o.on && !r.world.tileFall.has(o.id));
        if (fresh.length) { const o = fresh[Math.floor(Math.random() * fresh.length)]; sp = [o.wp[0], o.wp[1] + 1.2, o.wp[2]]; }
      }
      b.pl = newPlayer(sp, 0); b.brain.reset(); b.botFallT = 2; b.p = b.pl.p;
      this.fell(b.id);
    } else this.eliminate(b.id);
  }
}

export function findPublicRoom() {
  for (const r of rooms.values()) if (r.isPublic && r.state === 'waiting' && r.humans().length < MAX_PLAYERS) return r;
  let code; do code = code4(); while (rooms.has(code));
  const r = new Room(code, true); rooms.set(code, r); return r;
}


// Conecta um cliente. ws: objeto com readyState e send(string).
export function connect(ws) {
  const c = { id: nextId++, ws, name: 'Jogador', color: COLORS[0], color2: COLORS[4], hat: 0, eyes: 0, room: null, p: null, yaw: 0, a: 0 };
  send(c, { t: 'welcome', id: c.id });
  return c;
}
export function disconnect(c) { if (c.room) c.room.leave(c); }
export function handle(c, raw) {
    let m; try { m = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return; }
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
        if (room && room.state === 'waiting' && room.humans()[0] === c && room.canStart()) { room.countdown = now() + 3000; room.broadcast(room.lobbyInfo()); }
        break;
      case 'cfg':
        if (room && room.state === 'waiting' && room.humans()[0] === c) { if ([0, 10, 20].includes(m.bots)) room.botsTo = m.bots;
          if (m.scoring === 'elim' || m.scoring === 'points') room.scoring = m.scoring;
          if ([3, 5, 7].includes(m.rounds)) room.roundsCfg = m.rounds;
          room.broadcast(room.lobbyInfo()); }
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
        if (r && (r.mode === 'survival' || r.finalType === 'survival') && now() > r.startAt) { if (r.points) room.fell(c.id); else room.eliminate(c.id); }
        break;
      case 'tile': if (r && r.alive.has(c.id) && Number.isInteger(m.id)) room.touchTile(m.id); break;
      case 'paint': if (r && Number.isInteger(m.id)) room.paint(c.id, m.id); break;
      case 'grab': if (r && Number.isInteger(m.id)) room.tryGrab(c, m.id); break;
      case 'ungrab': if (room) room.ungrab(c); break;
      case 'shove': if (r && Number.isInteger(m.id)) room.shove(c, m.id); break;
      case 'emote': if (room) room.broadcast({ t: 'emote', id: c.id, e: Math.max(0, Math.min(3, m.e | 0)) }); break;
      case 'chat': if (room) room.broadcast({ t: 'chat', id: c.id, name: c.name, msg: String(m.msg || '').replace(/[<>]/g, '').slice(0, 80) }); break;
    }
}

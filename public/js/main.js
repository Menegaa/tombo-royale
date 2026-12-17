// Cliente do Tombo Royale.
import * as THREE from 'three';
import { createRenderer, MapView } from './render.js';
import { makeCharacter, animate, HATS, EYES } from './character.js';
import { initAudio, sfx, startMusic, toggleMusic } from './audio.js';
import { buildMap, POOLS } from '../shared/maps.js';
import { World, newPlayer, stepPlayer, animCode, TILE_DELAY, mod, applyShove, applyDrag, raceRespawn, killYAt } from '../shared/physics.js';
import { BotBrain } from '../shared/bots.js';
import { decodeSnap } from '../shared/net.js';

const $ = (id) => document.getElementById(id);
const { scene, camera, sun, renderer } = createRenderer($('game'));
const COLORS = ['#ff5d8f', '#ffb84d', '#ffe14d', '#7ee081', '#4dd4ff', '#6b8cff', '#b26bff', '#ff7bd5', '#4dffc3', '#ff6b4d', '#c8ff4d', '#ffffff'];
const MODE_LABEL = { race: 'CORRIDA', survival: 'SOBREVIVÊNCIA', hunt: 'CAÇA', zone: 'ZONA', team: 'TIME', final: 'FINAL' };
const MODE_COLOR = { race: '#4d9dff', survival: '#ff6b4d', hunt: '#ffb800', zone: '#ff8a1c', team: '#2fbf71', final: '#b26bff' };
const crownHunt = (g) => g.map.finalType === 'hunt';
const zoneRank = (g) => { const arr = [...g.zoneT].sort((a, b) => b[1] - a[1]); const i = arr.findIndex(x => x[0] === myId); return { me: g.zoneT.get(myId) || 0, pos: i >= 0 ? i + 1 : arr.length + 1 }; };
const TEAM_COLORS = ['#ff4d6d', '#3d8bff', '#3ccf6e'], TEAM_NAMES = ['Vermelho', 'Azul', 'Verde'];
const isTouch = 'ontouchstart' in window;
const evlog = [];

// ---------------------------------------------------------------- Perfil
const prof = Object.assign({ name: '', color: COLORS[Math.floor(Math.random() * 8)], color2: COLORS[4], hat: 1, eyes: 0 }, (() => { try { return JSON.parse(localStorage.getItem('tr_prof') || '{}'); } catch { return {}; } })());
const saveProf = () => { try { localStorage.setItem('tr_prof', JSON.stringify(prof)); } catch {} };
$('name').value = prof.name;
function swatches(el, key) {
  el.innerHTML = '';
  for (const c of COLORS) {
    const s = document.createElement('div'); s.className = 'swatch' + (prof[key] === c ? ' sel' : ''); s.style.background = c;
    s.onclick = () => { prof[key] = c; saveProf(); swatches(el, key); rebuildPreview(); sfx.click(); };
    el.appendChild(s);
  }
}
swatches($('colors'), 'color'); swatches($('colors2'), 'color2');
function refreshNames() { $('hatName').textContent = HATS[prof.hat]; $('eyesName').textContent = EYES[prof.eyes]; }
refreshNames();
document.querySelectorAll('.arrow').forEach(b => b.onclick = () => {
  const k = b.dataset.k, n = k === 'hat' ? HATS.length : EYES.length;
  prof[k] = mod(prof[k] + +b.dataset.d, n); saveProf(); refreshNames(); rebuildPreview(); sfx.click();
});
$('name').oninput = () => { prof.name = $('name').value; saveProf(); };

// -------------------------------------------------------------- Prévia
let preview = null;
const previewGroup = new THREE.Group(); scene.add(previewGroup);
function buildPreviewScene() {
  previewGroup.clear();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), new THREE.MeshBasicMaterial({ color: '#9fd8ff', side: THREE.BackSide }));
  previewGroup.add(sky);
  const plat = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.2, 1, 40), new THREE.MeshStandardMaterial({ color: '#ffd166' }));
  plat.position.y = -0.5; plat.receiveShadow = true; previewGroup.add(plat);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(3.05, 0.15, 8, 48), new THREE.MeshStandardMaterial({ color: '#ff7bd5' }));
  ring.rotation.x = Math.PI / 2; previewGroup.add(ring);
  for (let i = 0; i < 40; i++) {
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.3 + Math.random() * 0.6, 10, 8), new THREE.MeshStandardMaterial({ color: COLORS[i % COLORS.length] }));
    const a = Math.random() * 6.28, d = 8 + Math.random() * 20; b.position.set(Math.cos(a) * d, -4 + Math.random() * 14, Math.sin(a) * d - 8);
    b.userData.fl = Math.random() * 6; previewGroup.add(b);
  }
  scene.fog = null;
  rebuildPreview();
}
function rebuildPreview() {
  if (preview) previewGroup.remove(preview);
  preview = makeCharacter({ ...prof });
  preview.scale.setScalar(1.6);
  previewGroup.add(preview);
}
function updatePreview(dt, tt) {
  if (!preview) return;
  preview.rotation.y = Math.sin(tt * 0.6) * 0.6 + 0.2;
  animate(preview, 0, 0, dt);
  for (const b of previewGroup.children) if (b.userData.fl !== undefined) b.position.y += Math.sin(tt + b.userData.fl) * 0.01;
  const wide = innerWidth > 900;
  camera.position.set(wide ? -2.6 : 0, 2.2, 7); camera.lookAt(wide ? -2.6 : 0, 1.1, 0);
  preview.position.x = 0;
  sun.position.set(5, 12, 8); sun.target.position.set(0, 0, 0);
}
buildPreviewScene();

// ----------------------------------------------------------------- Rede
let ws = null, myId = null, offset = 0, bestRtt = 1e9, pingTimer = null;
let lobby = null, matchPlayers = new Map(), G = null, screen = 'menu', lastJoin = null;
const serverNow = () => Date.now() + offset;
function send(m) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(m)); }
// Modo solo: as regras do servidor rodam aqui mesmo, contra 19 bots.
const SOLO = window.TOMBO_SOLO || /[?&]solo/.test(location.search);
// Mantém o servidor acordado em hospedagens grátis que dormem sem tráfego HTTP (ex.: Render).
if (!SOLO) setInterval(() => { if (ws && ws.readyState === 1) fetch('health', { cache: 'no-store' }).catch(() => {}); }, 4 * 60 * 1000);
let soloRoom = null;
class LocalSocket {
  constructor(R) {
    this.readyState = 1; this.R = R;
    const pipe = { readyState: 1, bufferedAmount: 0, send: (d) => queueMicrotask(() => this.onmessage && this.onmessage({ data: d })) };
    this.c = R.connect(pipe);
    setTimeout(() => this.onopen && this.onopen());
  }
  send(d) { queueMicrotask(() => this.R.handle(this.c, d)); }
  close() {}
}
async function connect(join) {
  lastJoin = join;
  if (ws && ws.readyState === 1) { send(join); return; }
  if (SOLO) {
    soloRoom ||= await import('../shared/room.js');
    soloRoom.configure({ lobbyWait: 4000 });
    ws = new LocalSocket(soloRoom);
  } else { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host); ws.binaryType = 'arraybuffer'; }
  ws.onopen = () => {
    send(join); bestRtt = 1e9;
    clearInterval(pingTimer);
    const ping = () => send({ t: 'ping', c: Date.now() });
    ping(); pingTimer = setInterval(() => { bestRtt *= 1.1; ping(); }, 1000);
    for (let i = 1; i < 5; i++) setTimeout(ping, i * 150);
  };
  ws.onmessage = (e) => handle(typeof e.data === 'string' ? JSON.parse(e.data) : decodeSnap(e.data));
  ws.onclose = () => { clearInterval(pingTimer); ws = null; if (screen !== 'menu') { endGame(); showScreen('menu'); $('menuErr').textContent = 'Conexão perdida com o servidor.'; } };
}
function joinMsg(extra) { return { t: 'join', name: prof.name || 'Gominho', color: prof.color, color2: prof.color2, hat: prof.hat, eyes: prof.eyes, ...extra }; }
const playClick = () => { initAudio(); $('menuErr').textContent = ''; connect(joinMsg({})); };
$('btnPlay').onclick = playClick;
$('btnCreate').onclick = () => { initAudio(); $('menuErr').textContent = ''; connect(joinMsg({ create: true })); };
$('btnJoin').onclick = () => { initAudio(); const c = $('code').value.trim().toUpperCase(); if (c.length !== 4) { $('menuErr').textContent = 'Digite um código de 4 letras.'; return; } connect(joinMsg({ code: c })); };
$('btnStart').onclick = () => { send({ t: 'start' }); sfx.click(); };
$('btnLeave').onclick = () => { send({ t: 'leave' }); showScreen('menu'); clearInvite(); };
const clearInvite = () => { if (!SOLO && /sala=/.test(location.search)) history.replaceState(null, '', location.pathname); };
$('btnInvite').onclick = async () => {
  const url = location.origin + location.pathname + '?sala=' + lobby.code;
  const btn = $('btnInvite'), old = '🔗 Copiar link de convite';
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Tombo Royale', text: 'Bora jogar Tombo Royale! Sala ' + lobby.code, url });
    else { await navigator.clipboard.writeText(url); btn.textContent = '✔ Link copiado!'; setTimeout(() => btn.textContent = old, 2000); }
  } catch { prompt('Copie o link:', url); }
};
const sendCfg = () => send({ t: 'cfg', bots: +$('bots').value, scoring: $('scoring').value, rounds: +$('rounds').value });
$('bots').onchange = sendCfg; $('scoring').onchange = sendCfg; $('rounds').onchange = sendCfg;
$('btnQuit').onclick = () => { send({ t: 'leave' }); endGame(); showScreen('menu'); clearInvite(); };

function showScreen(s) {
  screen = s;
  $('menu').classList.toggle('hidden', s !== 'menu');
  $('lobby').classList.toggle('hidden', s !== 'lobby');
  $('hud').classList.toggle('hidden', s !== 'game');
  $('btnQuit').classList.toggle('hidden', s !== 'game');
  $('touch').classList.toggle('hidden', !(s === 'game' && isTouch));
  if (s !== 'game') { for (const id of ['intro', 'results', 'winner', 'center']) $(id).classList.add('hidden'); }
  if (s !== 'game') stopRoulette();
  previewGroup.visible = s !== 'game';
  if (s !== 'game' && document.pointerLockElement) document.exitPointerLock();
}

function handle(m) {
  switch (m.t) {
    case 'welcome': myId = m.id; break;
    case 'pong': {
      const rtt = Date.now() - m.c;
      if (rtt <= bestRtt * 1.2) { bestRtt = Math.min(bestRtt, rtt); offset = m.s + rtt / 2 - Date.now(); }
      break;
    }
    case 'err': $('menuErr').textContent = m.msg; showScreen('menu'); if (inviteCode) { clearInvite(); $('btnPlay').textContent = 'JOGAR'; $('btnPlay').onclick = playClick; } break;
    case 'lobby': lobby = m; if (m.state === 'waiting') { endGame(); showScreen('lobby'); renderLobby(); } break;
    case 'match': matchPlayers = new Map(m.players.map(p => [p.id, p])); preloadThumbs(Object.values(POOLS).flat()); break;
    case 'round': startRound(m); break;
    case 's': if (G) onSnapshot(m); break;
    case 'q': if (G) onQualify(m); break;
    case 'elim': if (G) onElim(m); break;
    case 'tile': if (G) G.world.tileFall.set(m.id, m.at); break;
    case 'endAt': if (G) { G.m.endAt = m.endAt; feed('Metade chegou: 25 s para terminar!', 'f'); } break;
    case 'paint': if (G) { G.paint.set(m.id, m.team); G.view.setPaint(m.id, TEAM_COLORS[m.team]); } break;
    case 'grab': if (G) onGrab(m); break;
    case 'shove': if (G) onShove(m); break;
    case 'flags': if (G) onFlags(m); break;
    case 'zt': if (G) G.zoneT = new Map(m.z); break;
    case 'emote': if (G) { const a = G.av.get(m.id); if (a) { a.obj.userData.emote = m.e; a.obj.userData.emoteT = 2.5; } } break;
    case 'rend': if (G) onRoundEnd(m); break;
    case 'mend': onMatchEnd(m); break;
  }
}

let lobbyTimerInt = null;
function renderLobby() {
  const m = lobby;
  startMusic('menu', 'menu');
  $('roomCode').textContent = m.code;
  $('roomKind').textContent = m.isPublic ? '(pública)' : '(privada)';
  $('lobbyCount').textContent = `${m.players.length} / ${m.max} jogadores`;
  $('lobbyList').innerHTML = m.players.map(p => `<li><i style="background:${p.color}"></i>${esc(p.name)}${p.id === m.host ? ' 👑' : ''}${p.id === myId ? ' (você)' : ''}</li>`).join('');
  const host = m.host === myId;
  $('btnStart').classList.toggle('hidden', !host);
  const alone = m.players.length < 2 && m.bots === 0;
  $('btnStart').disabled = alone;
  $('bots').value = String(m.bots); $('bots').disabled = !host;
  $('btnInvite').classList.toggle('hidden', SOLO);
  if (!SOLO) history.replaceState(null, '', '?sala=' + m.code);
  $('scoring').value = m.scoring; $('scoring').disabled = !host;
  $('rounds').value = String(m.rounds); $('rounds').disabled = !host;
  $('roundsWrap').classList.toggle('hidden', m.scoring !== 'points');
  const end = m.countdown != null ? Date.now() + m.countdown : null;
  clearInterval(lobbyTimerInt);
  const upd = () => { $('lobbyTimer').textContent = end ? `Partida começa em ${Math.max(0, Math.ceil((end - Date.now()) / 1000))}s` : (alone ? 'Sem bots: espere mais alguém entrar pelo link' : host ? 'Clique em "Começar agora" quando todos entrarem' : 'Aguardando o anfitrião começar…'); };
  upd(); lobbyTimerInt = setInterval(upd, 250);
}
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nameOf = (id) => (matchPlayers.get(id) || {}).name || '???';

// ---------------------------------------------------------------- Roleta de mapas
const MODE_ICON = { race: '🏁', survival: '💥', hunt: '🚩', zone: '🎯', team: '🎨', final: '👑' };
const mapMeta = new Map(); // id -> { name, mode } (construído uma vez, sob demanda)
function metaOf(id) {
  if (!mapMeta.has(id)) { const mp = buildMap(id, 1); mapMeta.set(id, { name: mp.name, mode: mp.mode }); }
  return mapMeta.get(id);
}
let roulette = null;
function stopRoulette() {
  if (roulette) { cancelAnimationFrame(roulette.raf); clearTimeout(roulette.done); roulette = null; }
  $('roulette').classList.add('hidden');
}
// Prévias geradas por tools/thumbs.cjs (public/img/maps/<id>.jpg); sem imagem, fica o gradiente do modo.
function spinCard(id, meta) {
  const d = document.createElement('div'); d.className = 'rcard';
  d.style.backgroundColor = MODE_COLOR[meta.mode];
  d.style.backgroundImage = `url(img/maps/${id}.jpg), linear-gradient(160deg, ${MODE_COLOR[meta.mode]}, #3a1f6b)`;
  d.innerHTML = `<div class="rmode" style="background:${MODE_COLOR[meta.mode]}">${MODE_ICON[meta.mode]} ${MODE_LABEL[meta.mode]}</div><div class="rname">${esc(meta.name)}</div>`;
  return d;
}
const thumbsLoaded = new Set();
function preloadThumbs(ids) { for (const id of ids) if (!thumbsLoaded.has(id)) { thumbsLoaded.add(id); new Image().src = `img/maps/${id}.jpg`; } }
// Faixa de cartas que gira e desacelera até parar no mapa sorteado (ms = tempo até a apresentação).
function spinRoulette(map, ms, onDone) {
  stopRoulette();
  const final = map.mode === 'final';
  const ids = final ? POOLS.final : Object.entries(POOLS).filter(([k]) => k !== 'final').flatMap(([, v]) => v);
  const others = ids.filter(id => metaOf(id).name !== map.name);
  const N = 30, target = N - 4, strip = $('rouletteStrip');
  strip.innerHTML = ''; strip.style.transform = '';
  const cards = [];
  let prev = null;
  for (let i = 0; i < N; i++) {
    let c;
    if (i === target) c = spinCard(map.id, { name: map.name, mode: map.mode });
    else { let id; do { id = others[Math.floor(Math.random() * others.length)]; } while (others.length > 1 && id === prev); prev = id; c = spinCard(id, metaOf(id)); }
    strip.appendChild(c); cards.push(c);
  }
  $('roulette').classList.remove('hidden');
  const t0 = performance.now(), spin = Math.max(400, ms - 1100), hold = ms - spin;
  const step = cards[1].offsetLeft - cards[0].offsetLeft, w = cards[0].offsetWidth;
  const endX = window.innerWidth / 2 - (cards[target].offsetLeft + w / 2);
  const startX = endX + target * step; // começa com a 1ª carta no centro
  let lastIdx = -1;
  const st = roulette = { raf: 0, done: 0 };
  const frame = (tn) => {
    if (roulette !== st) return;
    const k = Math.min(1, (tn - t0) / spin), e = 1 - Math.pow(1 - k, 3);
    const x = startX + (endX - startX) * e;
    strip.style.transform = `translateX(${x}px)`;
    const idx = Math.floor((window.innerWidth / 2 - x) / step);
    if (idx !== lastIdx) { if (lastIdx >= 0) sfx.click(); lastIdx = idx; }
    if (k < 1) st.raf = requestAnimationFrame(frame);
    else { cards[target].classList.add('win'); sfx.flag(); }
  };
  st.raf = requestAnimationFrame(frame);
  st.done = setTimeout(() => { if (roulette === st) { stopRoulette(); onDone(); } }, spin + hold);
}

// ---------------------------------------------------------------- Rodada
function endGame() {
  if (!G) return;
  G.view.dispose();
  for (const a of G.av.values()) scene.remove(a.obj);
  G = null;
}
function startRound(m) {
  endGame();
  clearInterval(lobbyTimerInt);
  showScreen('game');
  if (m.players) matchPlayers = new Map(m.players.map(p => [p.id, p]));
  const map = buildMap(m.mapId, m.seed);
  const world = new World(map);
  for (const [id, at] of m.tiles || []) world.tileFall.set(id, at);
  const view = new MapView(scene, map);
  const av = new Map();
  for (const id of m.ids) {
    if ((m.qualified || []).includes(id) || (m.eliminated || []).includes(id)) continue;
    const info = matchPlayers.get(id) || { name: '?', color: '#ccc', color2: '#fff' };
    const obj = makeCharacter({ ...info, name: id === myId ? '' : info.name });
    const sp = map.spawns[m.spawns[id]];
    obj.position.set(sp[0], sp[1] - 0.5, sp[2]);
    scene.add(obj);
    av.set(id, { obj, snaps: [], speed: 0, a: 0, flag: false, alive: true });
  }
  const inRound = m.ids.includes(myId) && !(m.qualified || []).includes(myId) && !(m.eliminated || []).includes(myId);
  const sp = inRound ? map.spawns[m.spawns[myId]] : map.spawns[0];
  const race = map.mode === 'race' || map.finalType === 'race';
  G = {
    m, map, world, view, av, mode: map.mode, race,
    pl: newPlayer(sp, race ? 0 : Math.atan2(-sp[0], -sp[2])), alive: inRound, sentFin: false, sentFell: false,
    flags: new Set(m.flags || []), qualified: new Set(m.qualified || []), eliminated: new Set(m.eliminated || []),
    acc: 0, lastSend: 0, lastCount: null, goShown: false, specIdx: 0, specId: null, lastT: -99,
    camYaw: race ? Math.PI : Math.atan2(sp[0], sp[2]), camPitch: 0.42, camDist: 9, camTarget: new THREE.Vector3(sp[0], sp[1] + 1, sp[2]),
    grabReq: null, points: m.scoring === 'points', totals: new Map(m.totals || []), downUntil: 0, myAlive: 0,
    teams: m.teams || null, paint: new Map(m.paint || []), zoneT: new Map(),
  };
  for (const [tid, tm] of G.paint) view.setPaint(tid, TEAM_COLORS[tm]);
  if (G.teams) for (const [id, a] of av) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.09, 8, 24), new THREE.MeshBasicMaterial({ color: TEAM_COLORS[G.teams[id]] }));
    ring.rotation.x = Math.PI / 2; ring.position.y = 0.08; a.obj.add(ring);
  }
  const roundTag = G.points ? (map.mode === 'final' ? ' · ÚLTIMA · PONTOS x2' : ` · RODADA ${m.idx + 1}/${m.rounds}`) : (map.mode === 'final' ? '' : ` · RODADA ${m.idx + 1}`);
  $('modeBadge').textContent = MODE_LABEL[map.mode] + roundTag;
  $('modeBadge').style.background = MODE_COLOR[map.mode];
  $('mapName').textContent = map.name;
  // Introdução
  $('introMode').textContent = MODE_LABEL[map.mode] + roundTag;
  $('introMode').style.background = MODE_COLOR[map.mode];
  $('introName').textContent = map.name;
  $('introDesc').textContent = map.desc;
  $('introGoal').textContent = goalText(G);
  const spinLeft = m.spinEnd ? m.spinEnd - serverNow() : 0;
  $('intro').classList.add('hidden');
  if (spinLeft > 600) spinRoulette(map, spinLeft, () => { if (G && G.m === m && serverNow() < m.startAt - 3200) $('intro').classList.remove('hidden'); });
  else { stopRoulette(); $('intro').classList.toggle('hidden', serverNow() > m.startAt - 3200); }
  $('results').classList.add('hidden'); $('winner').classList.add('hidden');
  $('feed').innerHTML = '';
  if (!inRound) setSpectate(true);
  else $('spectate').classList.add('hidden');
  startMusic(map.id, map.mode);
}
function goalText(g) {
  const q = g.m.quota, n = g.m.ids.length;
  if (g.points) {
    const x2 = g.m.mult > 1 ? ' Pontos em dobro!' : '';
    if (g.mode === 'race' || g.map.finalType === 'race') return 'Quanto antes chegar, mais pontos (até 20).' + x2;
    if (g.mode === 'survival' || g.map.finalType === 'survival') return 'Pontos pelo tempo em pé (até 20). Caiu? Volta em 2 s.' + x2;
    if (g.mode === 'hunt') return 'Pontos pelo tempo com a bandeira, +5 se estiver com ela no fim.' + x2;
    if (g.mode === 'zone') return 'Quem ficar mais tempo na zona ganha mais pontos (até 18).' + x2;
    if (crownHunt(g)) return 'Pontos pelo tempo com a coroa, +10 se estiver com ela no fim.' + x2;
    if (g.mode === 'team') return (g.teams && g.teams[myId] != null ? `Time ${TEAM_NAMES[g.teams[myId]]}! ` : '') + '1º time 15 pts, 2º 8, 3º 3.' + x2;
  }
  if (g.mode === 'race') return `Os primeiros ${q} de ${n} se classificam!`;
  if (g.mode === 'survival') return `Sobreviva! Ficam ${q} de ${n}.`;
  if (g.mode === 'hunt') return `${q} bandeiras para ${n} jogadores. Esteja com uma no fim!`;
  if (g.mode === 'zone') return `Os ${q} que ficarem mais tempo na zona se classificam!`;
  if (crownHunt(g)) return 'Quem estiver com a coroa no fim vence!';
  if (g.mode === 'team') return g.teams && g.teams[myId] != null ? `Você está no time ${TEAM_NAMES[g.teams[myId]]}!` : 'Pinte mais que os outros times!';
  return g.map.finalType === 'race' ? 'O primeiro a pegar a coroa vence!' : 'O último de pé vence!';
}

// Atraso de interpolação adaptativo: mede com que atraso (e variação) os snapshots chegam
// e mostra os outros jogadores só o suficiente no passado para ter sempre dados entre dois pontos.
const net = { lag: 60, jit: 10, delay: 90 };
function onSnapshot(m) {
  const lag = serverNow() - m.st;
  const dev = Math.abs(lag - net.lag);
  net.lag += (lag - net.lag) * (lag > net.lag ? 0.1 : 0.02); // sobe mais rápido do que desce
  net.jit += (dev - net.jit) * 0.1;
  net.delay = Math.max(30, Math.min(300, net.lag + net.jit * 0.5)); // a previsão cobre o resto
  for (const [id, x, y, z, yaw, a, f] of m.pl) {
    const av = G.av.get(id);
    if (!av) continue;
    if (id === myId) { av.flag = !!(f & 2); continue; }
    av.snaps.push({ t: m.st, p: [x, y, z], yaw, a });
    if (av.snaps.length > 30) av.snaps.shift();
    av.flag = !!(f & 2);
  }
}
function feed(text, cls) {
  const d = document.createElement('div'); d.className = cls; d.textContent = text;
  $('feed').prepend(d); setTimeout(() => d.remove(), 4000);
  while ($('feed').children.length > 6) $('feed').lastChild.remove();
}
let centerTimer = null;
function center(text, cls = '', ms = 1200) {
  const c = $('center'); c.className = cls; c.textContent = text;
  c.style.animation = 'none'; c.offsetHeight; c.style.animation = '';
  clearTimeout(centerTimer); if (ms) centerTimer = setTimeout(() => c.classList.add('hidden'), ms);
}
function hideAvatar(id) { const a = G.av.get(id); if (a) { a.alive = false; a.obj.visible = false; } }
function onQualify(m) {
  G.qualified.add(m.id); hideAvatar(m.id);
  if (m.id === myId) evlog.push('q:' + G.map.id);
  if (m.id === myId) {
    G.alive = false;
    if (G.points) { center(`CHEGOU! ${m.place}º`, 'green small', 2500); sfx.qualify(); }
    else if (G.mode === 'final') { center('COROA!', 'green', 2500); }
    else { center('CLASSIFICADO!', 'green small', 2500); sfx.qualify(); }
    setSpectate(true);
  } else { feed(`${nameOf(m.id)} se classificou (${m.place}º)`, 'q'); sfx.other(); }
}
function onElim(m) {
  G.eliminated.add(m.id); hideAvatar(m.id);
  if (m.id === myId) evlog.push('e:' + G.map.id + ':' + G.pl.p.map(v => v.toFixed(1)).join(','));
  if (m.id === myId) { G.alive = false; center('ELIMINADO', 'red small', 2500); sfx.elim(); setSpectate(true); }
  else feed(`${nameOf(m.id)} ${m.quit ? 'saiu' : 'foi eliminado'}`, 'e');
}
function onShove(m) {
  G.shoves = (G.shoves || 0) + 1;
  if (m.b === myId && G.alive) { applyShove(G.pl, m.d[0], m.d[1]); sfx.hit(); center('EMPURRADO!', 'small red', 700); }
  const a = G.av.get(m.a); if (a) a.shoveT = 0.3;
  if (m.a === myId) sfx.dive();
}
function onGrab(m) {
  if (m.b === myId) { G.pl.grabbed = m.on; G.grabbedBy = m.on ? m.a : null; if (m.on) { sfx.grab(); center('TE AGARRARAM!', 'small red', 800); } }
  if (m.a === myId) { G.grabConfirmed = m.on ? m.b : null; }
  const a = G.av.get(m.a); if (a) a.grabbing = m.on;
}
function onFlags(m) {
  G.flags = new Set(m.ids);
  if (m.to === myId) { center(crownHunt(G) ? 'PEGOU A COROA!' : 'PEGOU A BANDEIRA!', 'green small', 1500); sfx.flag(); }
  else if (m.from === myId) { center('ROUBARAM SUA BANDEIRA!', 'red small', 1500); sfx.hit(); }
  else feed(`${nameOf(m.to)} roubou a ${crownHunt(G) ? 'coroa' : 'bandeira'} de ${nameOf(m.from)}`, 'f');
}
function rankingHtml(totals, pts) {
  const pm = new Map(pts || []);
  return totals.map(([id, v], i) => `<div class="${id === myId ? 'me' : ''}"><span>${i + 1}º</span><span>${esc(nameOf(id))}</span><i>${pm.has(id) ? '+' + pm.get(id) : ''}</i><b>${v}</b></div>`).join('');
}
function onRoundEnd(m) {
  G.ended = true;
  if (m.scoring === 'points') {
    if (m.score) feed('Placar dos times: ' + m.score.map((v, i) => `${TEAM_NAMES[i]} ${v}`).join(' · '), 'f');
    G.totals = new Map(m.totals);
    const mine = new Map(m.points).get(myId);
    $('resTitle').textContent = m.final ? 'Resultado final' : `Placar · rodada ${m.idx + 1} de ${m.rounds}`;
    $('resList').innerHTML = mine != null ? `<span class="q">Você fez +${mine}</span>` : '';
    $('ranking').innerHTML = rankingHtml(m.totals, m.points);
    $('results').classList.remove('hidden');
    center('FIM!', 'small', 1200);
    return;
  }
  $('ranking').innerHTML = '';
  if (m.final) return;
  const me = m.qualified.includes(myId);
  if (m.score) feed('Placar: ' + m.score.map((v, i) => `${TEAM_NAMES[i]} ${v}`).join(' · ') + ` — ${TEAM_NAMES[m.lose]} eliminado`, 'f');
  $('resTitle').textContent = m.qualified.includes(myId) ? 'Você passou!' : m.eliminated.includes(myId) ? 'Fim da linha!' : 'Fim da rodada!';
  $('resList').innerHTML = m.qualified.map(id => `<span class="q ${id === myId ? 'me' : ''}">✔ ${esc(nameOf(id))}</span>`).join('') + m.eliminated.map(id => `<span class="e ${id === myId ? 'me' : ''}">✖ ${esc(nameOf(id))}</span>`).join('');
  $('results').classList.remove('hidden');
  center('FIM!', 'small', 1200);
  if (me && !G.sentQualSound) sfx.qualify();
}
function onMatchEnd(m) {
  $('results').classList.add('hidden');
  $('winName').textContent = m.name ? `${m.name} venceu!` : 'Ninguém venceu!';
  $('winSub').textContent = m.winner === myId ? 'Você é o grande campeão do Tombo Royale! 🎉' : 'Volte ao lobby para a próxima partida.';
  $('podium').innerHTML = m.ranking ? '<div id="ranking">' + rankingHtml(m.ranking.slice(0, 10)) + '</div>' + (m.ranking.findIndex(r => r[0] === myId) >= 10 ? `<p>Você ficou em ${m.ranking.findIndex(r => r[0] === myId) + 1}º</p>` : '') : '';
  $('winner').classList.remove('hidden');
  if (m.winner === myId) sfx.win(); else sfx.other();
  if (G) {
    const a = G.av.get(m.winner);
    if (a) { a.obj.visible = true; a.alive = true; a.obj.userData.crown.visible = true; a.obj.userData.emote = 1; a.obj.userData.emoteT = 99; G.specId = m.winner; G.winnerShow = true; }
  }
}

// ---------------------------------------------------------------- Entrada
const keys = new Set();
let shoveQ = false, shoveCd = 0;
let jumpQ = 0, diveQ = false, grabHeld = false, autopilot = /[?&]auto/.test(location.search);
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code);
  if (e.code === 'Space') { jumpQ = 0.15; if (G && !G.alive) nextSpectate(1); e.preventDefault(); }
  if (e.code === 'KeyE' || e.code === 'KeyC') diveQ = true;
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyQ') grabHeld = true;
  if (e.code === 'KeyF') shoveQ = true;
  if (/^Digit[1-4]$/.test(e.code) && G && G.alive) { send({ t: 'emote', e: +e.code[5] - 1 }); }
  if (e.code === 'KeyM') toggleMusic();
  if (G && !G.alive && (e.code === 'ArrowRight' || e.code === 'ArrowLeft')) nextSpectate(e.code === 'ArrowRight' ? 1 : -1);
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight' || e.code === 'KeyQ') grabHeld = false;
});
addEventListener('blur', () => { keys.clear(); grabHeld = false; });
const canvas = $('game');
let dragging = false;
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  if (screen !== 'game') return;
  if (e.button === 2) { diveQ = true; return; }
  if (G && !G.alive && !G.winnerShow) nextSpectate(1);
  if (!isTouch && !document.pointerLockElement) try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch {}
  dragging = true;
});
addEventListener('mouseup', () => { dragging = false; });
addEventListener('mousemove', (e) => {
  if (!G || screen !== 'game') return;
  if (document.pointerLockElement === canvas || dragging) {
    G.camYaw -= e.movementX * 0.0035;
    G.camPitch = Math.max(-0.1, Math.min(1.2, G.camPitch + e.movementY * 0.003));
  }
});
canvas.addEventListener('wheel', (e) => { if (G) G.camDist = Math.max(4, Math.min(18, G.camDist + Math.sign(e.deltaY))); }, { passive: true });
// Toque
const touch = { x: 0, y: 0, id: null, camId: null, lx: 0, ly: 0 };
const stick = $('stick');
stick.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; touch.id = t.identifier; touchMove(t); e.preventDefault(); });
stick.addEventListener('touchmove', (e) => { for (const t of e.changedTouches) if (t.identifier === touch.id) touchMove(t); e.preventDefault(); });
stick.addEventListener('touchend', () => { touch.id = null; touch.x = touch.y = 0; $('knob').style.transform = ''; });
function touchMove(t) {
  const r = stick.getBoundingClientRect();
  let x = (t.clientX - r.left - r.width / 2) / (r.width / 2), y = (t.clientY - r.top - r.height / 2) / (r.height / 2);
  const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
  touch.x = x; touch.y = y; $('knob').style.transform = `translate(${x * 45}px, ${y * 45}px)`;
}
canvas.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; touch.camId = t.identifier; touch.lx = t.clientX; touch.ly = t.clientY; if (G && !G.alive) nextSpectate(1); }, { passive: true });
canvas.addEventListener('touchmove', (e) => { for (const t of e.changedTouches) if (t.identifier === touch.camId && G) { G.camYaw -= (t.clientX - touch.lx) * 0.006; G.camPitch = Math.max(-0.1, Math.min(1.2, G.camPitch + (t.clientY - touch.ly) * 0.004)); touch.lx = t.clientX; touch.ly = t.clientY; } }, { passive: true });
const tb = (id, down, up) => { const b = $(id); b.addEventListener('touchstart', (e) => { down(); e.preventDefault(); }); if (up) b.addEventListener('touchend', (e) => { up(); e.preventDefault(); }); };
tb('tJump', () => { jumpQ = 0.15; }); tb('tDive', () => { diveQ = true; }); tb('tGrab', () => { grabHeld = true; }, () => { grabHeld = false; }); tb('tShove', () => { shoveQ = true; });

function readInput(dt) {
  let fx = 0, fz = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) fz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) fz -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) fx += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) fx -= 1;
  if (touch.id !== null) { fx += touch.x; fz -= touch.y; }
  const cy = G.camYaw;
  const fwd = [-Math.sin(cy), -Math.cos(cy)], right = [-fwd[1], fwd[0]];
  const inp = { mx: fwd[0] * fz + right[0] * fx, mz: fwd[1] * fz + right[1] * fx, jump: jumpQ > 0, dive: diveQ };
  return inp;
}

// ------------------------------------------------------------- Simulação
function setSpectate(on) {
  if (!G) return;
  $('spectate').classList.toggle('hidden', !on);
  if (on) nextSpectate(0);
}
function nextSpectate(d) {
  if (!G) return;
  const alive = [...G.av.entries()].filter(([id, a]) => a.alive && id !== myId).map(([id]) => id);
  if (!alive.length) { G.specId = null; $('spectate').textContent = 'Assistindo…'; return; }
  G.specIdx = mod(G.specIdx + d, alive.length);
  G.specId = alive[G.specIdx];
  $('spectate').innerHTML = `Assistindo <b>${esc(nameOf(G.specId))}</b> · clique / Espaço para trocar`;
}

function simStep(t, dt) {
  const g = G, pl = g.pl;
  g.world.update(t, dt);
  if (g.view.fakeDoors) { const pts = [g.pl.p]; for (const a of g.av.values()) if (a.obj.visible) pts.push([a.obj.position.x, a.obj.position.y + 0.5, a.obj.position.z]); if (g.view.touchDoors(pts)) sfx.hit(); }
  if (!g.alive || t < 0 || g.ended) return;
  if (g.downUntil) {
    if (performance.now() < g.downUntil) return;
    g.downUntil = 0;
    let sp = g.map.spawns[Math.floor(Math.random() * g.map.spawns.length)];
    if (g.map.arena && g.map.arena.tiles) {
      const fresh = g.world.crumbles.filter(o => o.on && !g.world.tileFall.has(o.id));
      if (fresh.length) { const o = fresh[Math.floor(Math.random() * fresh.length)]; sp = [o.wp[0], o.wp[1] + 1.2, o.wp[2]]; }
    }
    g.pl = newPlayer(sp, g.pl.yaw); if (g.brain) g.brain.reset();
  }
  if (g.points) g.myAlive += dt;
  let inp = readInput(dt);
  if (autopilot) {
    if (!g.brain) { g.brain = new BotBrain(myId * 7 + 1); g.brain.skill = 1; g.brain.speedMul = 1; }
    const others = [...g.av].filter(([id, a]) => a.alive && id !== myId).map(([id, a]) => ({ id, p: [a.obj.position.x, a.obj.position.y + 0.5, a.obj.position.z] }));
    const b = g.brain.think(pl, g.world, t, dt, { flags: g.flags, id: myId, others });
    inp = { mx: b.mx, mz: b.mz, jump: b.jump, dive: b.dive }; g.lastBot = b;
    grabHeld = b.grab != null;
  }
  if (jumpQ > 0 && pl.grounded && pl.state === 'normal') jumpQ = 0;
  if (inp.dive) diveQ = false;
  pl.grabbing = grabHeld && pl.state === 'normal';
  shoveCd -= dt;
  if (autopilot && g.brain && g.lastBot && g.lastBot.shove != null) shoveQ = true;
  if (shoveQ) {
    shoveQ = false;
    if (shoveCd <= 0 && pl.state === 'normal') {
      shoveCd = 1.2; pl.shoveT = 0.3;
      let best = null, bd = 2.8;
      const fx = Math.sin(pl.yaw), fz = Math.cos(pl.yaw);
      for (const [id, a] of g.av) {
        if (id === myId || !a.alive || !a.obj.visible) continue;
        const dx = a.obj.position.x - pl.p[0], dz = a.obj.position.z - pl.p[2], d = Math.hypot(dx, dz);
        if (d < bd && Math.abs(a.obj.position.y + 0.5 - pl.p[1]) < 1.6 && (d < 1.3 || (dx * fx + dz * fz) / (d || 1) > -0.1)) { bd = d; best = id; }
      }
      if (best != null) send({ t: 'shove', id: best });
    }
  }
  if (pl.grabbed && g.grabbedBy != null) { const a = g.av.get(g.grabbedBy); if (a) applyDrag(pl, [a.obj.position.x, 0, a.obj.position.z], dt); }
  const others = [];
  for (const [id, a] of g.av) if (id !== myId && a.alive) others.push([a.obj.position.x, a.obj.position.y + 0.5, a.obj.position.z]);
  const wasGrounded = pl.grounded;
  stepPlayer(pl, inp, g.world, dt, others, {
    onJump: () => sfx.jump(), onDive: () => sfx.dive(), onHit: () => sfx.hit(), onBounce: () => sfx.bounce(),
    onZone: (z) => {
      if (z.zone === 'cp' && z.cp > pl.cp) { pl.cp = z.cp; center('CHECKPOINT!', 'small green', 900); sfx.other(); }
      if (((z.zone === 'finish' && g.mode === 'race') || (z.zone === 'crown' && g.map.finalType === 'race')) && !g.sentFin) { g.sentFin = true; send({ t: 'fin' }); }
    },
    onPaint: (o) => { const tm = g.teams && g.teams[myId]; if (tm != null && g.paint.get(o.id) !== tm) { g.paint.set(o.id, tm); g.view.setPaint(o.id, TEAM_COLORS[tm]); send({ t: 'paint', id: o.id }); } },
    onTile: (o) => { if (!g.world.tileFall.has(o.id)) { g.world.tileFall.set(o.id, t + TILE_DELAY); send({ t: 'tile', id: o.id }); sfx.tile(); } },
    onFall: () => respawnOrDie(),
  });
  if (!wasGrounded && pl.grounded) sfx.land();
  // Agarrar
  if (pl.grabbing && g.grabReq == null) {
    let best = null, bd = 1.9;
    const fx = Math.sin(pl.yaw), fz = Math.cos(pl.yaw);
    for (const [id, a] of g.av) {
      if (id === myId || !a.alive) continue;
      const dx = a.obj.position.x - pl.p[0], dz = a.obj.position.z - pl.p[2], dy = a.obj.position.y + 0.5 - pl.p[1];
      const d = Math.hypot(dx, dz);
      if (d < bd && Math.abs(dy) < 1.2 && (dx * fx + dz * fz) / (d || 1) > 0.2) { bd = d; best = id; }
    }
    if (best != null) { g.grabReq = best; send({ t: 'grab', id: best }); }
  }
  if (!grabHeld && g.grabReq != null) { send({ t: 'ungrab' }); g.grabReq = null; }
}
function respawnOrDie() {
  const g = G, map = g.map;
  if (g.brain) g.brain.reset();
  if (g.race) {
    const sp = raceRespawn(map, g.pl.cp, g.world.t, map.spawns[g.m.spawns[myId]]);
    const cp = g.pl.cp; g.pl = newPlayer(sp, 0); g.pl.cp = cp; g.camYaw = Math.PI;
    center('Ops!', 'small', 700); sfx.elim();
  } else if (g.mode === 'hunt' || g.mode === 'team' || g.mode === 'zone' || crownHunt(g)) {
    g.pl = newPlayer(map.spawns[Math.floor(Math.random() * map.spawns.length)], 0);
    center('Ops!', 'small', 700);
  } else if (g.points) {
    send({ t: 'fell' });
    g.downUntil = performance.now() + 2000;
    center('Ops! Volta em 2 s', 'small red', 1500); sfx.elim();
  } else if (!g.sentFell) {
    g.sentFell = true; send({ t: 'fell' });
    g.alive = false; center('ELIMINADO', 'red small', 2500); sfx.elim(); setSpectate(true);
  }
}

const tmpV = new THREE.Vector3();
function updateGame(dt) {
  const g = G, sn = serverNow(), t = (sn - g.m.startAt) / 1000;
  // Contagem
  if (t < 0) {
    if (-t < 3.2) $('intro').classList.add('hidden');
    const n = Math.ceil(-t);
    if (n <= 3 && n !== g.lastCount) { g.lastCount = n; center(String(n), '', 900); sfx.count(); }
  } else if (!g.goShown) { g.goShown = true; center('VAI!', 'green', 900); sfx.go(); }
  // Física local em passo fixo
  const h = 1 / 60;
  g.acc = Math.min(g.acc + dt, 0.25);
  let simT = g.lastT < -50 ? t - g.acc : g.lastT;
  while (g.acc >= h) { g.acc -= h; simT += h; simStep(simT, h); }
  g.lastT = simT;
  if (Math.abs(simT - t) > 0.3) g.lastT = t;
  jumpQ = Math.max(0, jumpQ - dt);
  // Enviar estado: 30 Hz, e na hora quando a ação muda (pulo, mergulho, empurrão...)
  const ac = animCode(g.pl);
  if (g.alive && (sn - g.lastSend > 33 || (ac !== g.lastA && sn - g.lastSend > 12))) {
    g.lastSend = sn; g.lastA = ac;
    const p = g.pl.p;
    send({ t: 'st', p: [+p[0].toFixed(2), +p[1].toFixed(2), +p[2].toFixed(2)], y: +g.pl.yaw.toFixed(2), a: ac });
  }
  // Avatares
  const rt = sn - net.delay;
  for (const [id, a] of g.av) {
    const o = a.obj;
    if (id === myId) {
      if (!g.alive) { if (!g.winnerShow || g.specId !== myId) o.visible = false; continue; }
      o.visible = !g.downUntil;
      o.position.set(g.pl.p[0], g.pl.p[1] - 0.5, g.pl.p[2]);
      o.rotation.y = g.pl.yaw;
      animate(o, animCode(g.pl), Math.hypot(g.pl.v[0] - g.pl.gv[0], g.pl.v[2] - g.pl.gv[2]), dt, g.pl.v[1]);
      o.userData.flag.visible = g.flags.has(myId) && !crownHunt(g); if (crownHunt(g)) o.userData.crown.visible = g.flags.has(myId);
      continue;
    }
    if (!a.alive) { if (!(g.winnerShow && g.specId === id)) continue; }
    const s = a.snaps;
    if (!s.length) { animate(o, 0, 0, dt); continue; }
    o.visible = sn - s[s.length - 1].t < 500 || (g.winnerShow && g.specId === id);
    let i = s.length - 1;
    while (i > 0 && s[i - 1].t > rt) i--;
    const s1 = s[i], s0 = s[i - 1] || s1;
    let k = s1.t === s0.t ? 1 : (rt - s0.t) / (s1.t - s0.t);
    // Sem dados novos ainda: continua o movimento (até 150 ms) em vez de congelar
    if (k > 1 && s1.t > s0.t) k = Math.min(k, 1 + 150 / (s1.t - s0.t));
    k = Math.max(0, k);
    let px = s0.p[0] + (s1.p[0] - s0.p[0]) * k, py = s0.p[1] + (s1.p[1] - s0.p[1]) * k, pz = s0.p[2] + (s1.p[2] - s0.p[2]) * k;
    if (k > 1) py = Math.max(py, Math.min(s0.p[1], s1.p[1]) - 1); // não "afunda" o boneco ao prever queda
    const prev = tmpV.copy(o.position);
    // Correção suave quando a previsão errou um pouco; teleporte se o erro for grande (respawn)
    const ex = px - prev.x, ey = py - 0.5 - prev.y, ez = pz - prev.z;
    if (a.init && ex * ex + ey * ey + ez * ez < 9) { const f = Math.min(1, dt * 30); o.position.set(prev.x + ex * f, prev.y + ey * f, prev.z + ez * f); }
    else { o.position.set(px, py - 0.5, pz); a.init = true; }
    const sp = Math.hypot(o.position.x - prev.x, o.position.z - prev.z) / Math.max(dt, 1e-3);
    a.speed += (Math.min(sp, 12) - a.speed) * Math.min(1, dt * 8);
    let dy = mod(s1.yaw - o.rotation.y + Math.PI, Math.PI * 2) - Math.PI;
    o.rotation.y += dy * Math.min(1, dt * 12);
    const vy = (o.position.y - prev.y) / Math.max(dt, 1e-3);
    if (a.shoveT > 0) a.shoveT -= dt;
    animate(o, a.shoveT > 0 ? 5 : a.grabbing && s1.a === 0 ? 4 : s1.a, a.speed, dt, vy);
    const hasF = a.flag || g.flags.has(id); o.userData.flag.visible = hasF && !crownHunt(g); if (crownHunt(g) && !g.winnerShow) o.userData.crown.visible = hasF;
  }
  g.view.update(t, dt, g.world.tileFall);
  // Câmera
  let target;
  if (g.alive) target = tmpV.set(g.pl.p[0], g.pl.p[1] + 0.9, g.pl.p[2]);
  else {
    const a = g.specId != null ? g.av.get(g.specId) : null;
    if ((!a || (!a.alive && !g.winnerShow)) && !g.winnerShow) nextSpectate(0);
    const b = g.specId != null ? g.av.get(g.specId) : null;
    target = b ? tmpV.set(b.obj.position.x, b.obj.position.y + 1.4, b.obj.position.z) : tmpV.copy(g.camTarget);
  }
  target.y = Math.max(target.y, killYAt(g.map, g.world.t) + 6);
  g.camTarget.lerp(target, Math.min(1, dt * 10));
  const cp = Math.cos(g.camPitch);
  camera.position.set(g.camTarget.x + Math.sin(g.camYaw) * cp * g.camDist, g.camTarget.y + Math.sin(g.camPitch) * g.camDist + 1.2, g.camTarget.z + Math.cos(g.camYaw) * cp * g.camDist);
  camera.lookAt(g.camTarget.x, g.camTarget.y + 0.6, g.camTarget.z);
  sun.position.set(g.camTarget.x + 25, g.camTarget.y + 45, g.camTarget.z + 15);
  sun.target.position.copy(g.camTarget);
  updateHud(g, sn, t);
}

function updateHud(g, sn, t) {
  const alive = [...g.av.values()].filter(a => a.alive).length;
  let txt = '';
  if (g.points) {
    const tot = [...g.totals].sort((a, b) => b[1] - a[1]), pos = tot.findIndex(r => r[0] === myId);
    const mine = pos >= 0 ? `${tot[pos][1]} pts · ${pos + 1}º` : '';
    let line;
    if (g.mode === 'race' || g.map.finalType === 'race') line = `${g.qualified.size}/${g.m.ids.length} chegaram`;
    else if (g.mode === 'survival' || g.map.finalType === 'survival') line = `${Math.floor(g.myAlive)} s em pé`;
    else if (g.mode === 'hunt') line = `${g.flags.size} 🚩 bandeiras`;
    else if (g.mode === 'zone') { const z = zoneRank(g); line = `${Math.floor(z.me)} s na zona · ${z.pos}º`; }
    else if (crownHunt(g)) line = g.flags.has(myId) ? '👑 com você!' : `👑 com ${nameOf([...g.flags][0])}`;
    else { const sc = Array(g.m.nTeams || 2).fill(0); for (const tm of g.paint.values()) sc[tm]++; line = sc.map((v, i) => `<span style="color:${TEAM_COLORS[i]}">${v}</span>`).join(' · '); }
    txt = `${line}<small>${mine}</small>`;
  } else if (g.mode === 'race') txt = `${g.qualified.size} / ${g.m.quota}<small>classificados</small>`;
  else if (g.mode === 'survival') txt = `${alive}<small>restantes · ficam ${g.m.quota}</small>`;
  else if (g.mode === 'hunt') txt = `${g.flags.size} 🚩<small>bandeiras</small>`;
  else if (g.mode === 'zone') { const z = zoneRank(g); txt = `${Math.floor(z.me)} s<small>na zona · ${z.pos}º (ficam ${g.m.quota})</small>`; }
  else if (crownHunt(g)) txt = `👑<small>${g.flags.has(myId) ? 'está com você!' : 'com ' + esc(nameOf([...g.flags][0]))}</small>`;
  else if (g.mode === 'team') {
    const sc = Array(g.m.nTeams || 2).fill(0); for (const tm of g.paint.values()) sc[tm]++;
    txt = sc.map((v, i) => `<span style="color:${TEAM_COLORS[i]}">${v}</span>`).join(' · ') + `<small>${g.teams && g.teams[myId] != null ? 'seu time: ' + TEAM_NAMES[g.teams[myId]] : 'azulejos pintados'}</small>`;
  }
  else txt = g.map.finalType === 'race' ? '👑<small>pegue a coroa!</small>' : `${alive}<small>restantes</small>`;
  if ($('counter').innerHTML !== txt) $('counter').innerHTML = txt;
  const remain = Math.max(0, (g.m.endAt - sn) / 1000);
  const show = g.mode === 'final' && g.map.finalType === 'survival' ? Math.max(0, t) : (t < 0 ? g.map.duration : remain);
  const clk = `${Math.floor(show / 60)}:${String(Math.floor(show % 60)).padStart(2, '0')}`;
  if ($('clock').textContent !== clk) $('clock').textContent = clk;
  $('flagInfo').classList.toggle('hidden', !((g.mode === 'hunt' || crownHunt(g)) && g.alive && g.flags.has(myId)));
  $('flagInfo').textContent = crownHunt(g) ? 'VOCÊ ESTÁ COM A COROA! FUJA!' : 'VOCÊ ESTÁ COM A BANDEIRA! FUJA!';
}

// --------------------------------------------------------------- Loop
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (G && screen === 'game') updateGame(dt);
  else updatePreview(dt, now / 1000);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
// Convite por link: ?sala=ABCD já preenche o código e troca o botão principal.
const inviteCode = !SOLO && (new URLSearchParams(location.search).get('sala') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
if (inviteCode && inviteCode.length === 4) {
  $('code').value = inviteCode;
  $('btnPlay').textContent = 'ENTRAR NA SALA ' + inviteCode;
  $('btnPlay').onclick = () => { initAudio(); $('menuErr').textContent = ''; connect(joinMsg({ code: inviteCode })); };
}
if (SOLO) {
  document.querySelector('.row2').classList.add('hidden');
  $('btnPlay').textContent = 'JOGAR SOLO';
  $('menuErr').style.color = '#fff';
  $('menuErr').textContent = 'Você contra 19 bots. Multiplayer: rode o servidor (veja o README).';
}
showScreen('menu');
requestAnimationFrame(frame);

// Exposto para testes automatizados
window.__tombo = { get G() { return G; }, get net() { return typeof net !== "undefined" ? net : null; }, get screen() { return screen; }, get myId() { return myId; }, keys, send, evlog, set autopilot(v) { autopilot = v; } };

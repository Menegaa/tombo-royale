// Efeitos e música original gerados por síntese (WebAudio), sem arquivos externos.
let ctx = null, master = null, musicGain = null, musicOn = true, musicTimer = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.18; musicGain.connect(master);
}

function tone(freq, dur, type = 'sine', vol = 0.3, slide = 0, delay = 0, dest = master) {
  if (!ctx) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05);
}
function noise(dur, vol = 0.3, freq = 800) {
  if (!ctx) return;
  const b = ctx.createBuffer(1, ctx.sampleRate * dur, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const s = ctx.createBufferSource(); s.buffer = b;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(master); s.start();
}

export const sfx = {
  jump: () => tone(330, 0.15, 'square', 0.08, 1.8),
  dive: () => { tone(520, 0.2, 'triangle', 0.12, 0.5); noise(0.15, 0.1, 1500); },
  hit: () => { noise(0.25, 0.35, 600); tone(140, 0.25, 'sine', 0.3, 0.5); },
  bounce: () => tone(200, 0.35, 'sine', 0.3, 3),
  land: () => noise(0.06, 0.08, 400),
  tile: () => tone(880, 0.06, 'square', 0.03),
  grab: () => tone(260, 0.12, 'sawtooth', 0.08, 0.8),
  flag: () => [660, 880, 1100].forEach((f, i) => tone(f, 0.12, 'triangle', 0.15, 1, i * 0.06)),
  count: () => tone(660, 0.18, 'square', 0.12),
  go: () => tone(1320, 0.4, 'square', 0.14),
  qualify: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, 'triangle', 0.18, 1, i * 0.09)),
  elim: () => [440, 370, 311, 247].forEach((f, i) => tone(f, 0.3, 'sawtooth', 0.08, 1, i * 0.13)),
  win: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.3, 'triangle', 0.2, 1, i * 0.12)),
  click: () => tone(700, 0.05, 'square', 0.06),
  other: () => tone(990, 0.08, 'triangle', 0.05),
};

// Música original gerada por código: cada mapa tem a sua (tom, escala, andamento, timbres,
// progressão e melodia derivados do nome do mapa). O menu tem uma trilha própria.
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const SCALES = { maior: [0, 2, 4, 5, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10], menor: [0, 2, 3, 5, 7, 8, 10], dorico: [0, 2, 3, 5, 7, 9, 10], penta: [0, 2, 4, 7, 9, 12, 14] };
const PROGS = [[0, 4, 5, 3], [0, 5, 3, 4], [0, 3, 4, 4], [5, 3, 0, 4], [0, 2, 3, 4], [0, 6, 5, 4], [0, 3, 0, 4], [3, 4, 0, 0]];
function hash(str) { let h = 2166136261; for (const c of str) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
function prng(seed) { let a = seed; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
// Clima por tipo de prova: corrida animada, sobrevivência tensa, final épica, caça/time marotas.
const MOOD = {
  menu: { bpm: [112, 120], scales: ['maior', 'mixo'], lead: ['triangle'], drums: 0.5 },
  race: { bpm: [128, 142], scales: ['maior', 'mixo', 'penta'], lead: ['square', 'triangle'], drums: 1 },
  survival: { bpm: [138, 152], scales: ['menor', 'dorico'], lead: ['sawtooth', 'square'], drums: 1 },
  hunt: { bpm: [120, 132], scales: ['dorico', 'mixo'], lead: ['square', 'triangle'], drums: 0.8 },
  zone: { bpm: [126, 136], scales: ['mixo', 'dorico'], lead: ['square', 'sawtooth'], drums: 1 },
  team: { bpm: [124, 134], scales: ['maior', 'penta'], lead: ['triangle', 'square'], drums: 0.9 },
  final: { bpm: [146, 160], scales: ['menor', 'maior'], lead: ['sawtooth'], drums: 1 },
};
function makeSong(id, mood) {
  const r = prng(hash(id)), M = MOOD[mood] || MOOD.race, pick = (a) => a[Math.floor(r() * a.length)];
  const scale = SCALES[pick(M.scales)], root = 50 + Math.floor(r() * 8);
  const prog = pick(PROGS), bpm = M.bpm[0] + Math.floor(r() * (M.bpm[1] - M.bpm[0]));
  const deg = (d, oct = 0) => root + scale[((d % 7) + 7) % 7] + 12 * (oct + Math.floor(d / 7));
  // Motivo de 8 passos (graus da escala, -1 = pausa) e uma variação para a 2ª metade.
  const motif = Array.from({ length: 8 }, (_, i) => (i % 2 && r() < 0.3) ? -1 : Math.floor(r() * 6));
  const motif2 = motif.map(d => d < 0 ? d : r() < 0.4 ? d + pick([-1, 1, 2]) : d);
  const bassPat = pick([[0, -1, 0, -1, 4, -1, 0, -1], [0, 0, -1, 0, 4, -1, 2, -1], [0, -1, -1, 0, -1, -1, 4, -1], [0, -1, 4, -1, 0, -1, 4, 2]]);
  return { bpm, prog, deg, motif, motif2, bassPat, lead: pick(M.lead), arp: r() < 0.5, drums: M.drums, swing: r() < 0.3 ? 0.08 : 0 };
}
function drum(kind, d, vol) {
  if (!ctx) return;
  const t = ctx.currentTime + d;
  if (kind === 'kick') {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + 0.2); return;
  }
  const len = kind === 'hat' ? 0.04 : 0.12, b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * len), ctx.sampleRate), dd = b.getChannelData(0);
  for (let i = 0; i < dd.length; i++) dd[i] = (Math.random() * 2 - 1) * (1 - i / dd.length);
  const src = ctx.createBufferSource(); src.buffer = b;
  const f = ctx.createBiquadFilter(); f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
  const g = ctx.createGain(); g.gain.value = vol;
  src.connect(f); f.connect(g); g.connect(musicGain); src.start(t);
}
let song = null, songId = null, step = 0, nextT = 0;
export function startMusic(id = 'menu', mood = 'menu') {
  if (!ctx) return;
  if (songId !== id) { song = makeSong(id, mood); songId = id; step = 0; nextT = ctx.currentTime + 0.1; }
  if (musicTimer) return;
  nextT = Math.max(nextT, ctx.currentTime + 0.05);
  musicTimer = setInterval(() => {
    if (!musicOn || !song) return;
    const spb = 60 / song.bpm / 2;
    while (nextT < ctx.currentTime + 0.3) {
      const S = song, s = step % 8, bar = Math.floor(step / 8), chordDeg = S.prog[bar % S.prog.length];
      const d = nextT - ctx.currentTime + (s % 2 ? S.swing * spb : 0);
      const b = S.bassPat[s];
      if (b >= 0) tone(mtof(S.deg(chordDeg + b, -1)), spb * 1.5, 'triangle', 0.5, 1, d, musicGain);
      if (S.arp) tone(mtof(S.deg(chordDeg + [0, 2, 4, 2][s % 4], 1)), spb * 0.7, 'square', 0.05, 1, d, musicGain);
      else if (s % 4 === 2) for (const k of [0, 2, 4]) tone(mtof(S.deg(chordDeg + k)), spb * 1.2, 'triangle', 0.06, 1, d, musicGain);
      const mel = (bar % 4 < 2 ? S.motif : S.motif2)[s];
      if (mel >= 0 && bar % 8 < 6) tone(mtof(S.deg(chordDeg + mel, 1)), spb * 0.95, S.lead, S.lead === 'sawtooth' ? 0.07 : 0.1, 1, d, musicGain);
      if (S.drums) {
        if (s === 0 || s === 4 || (S.drums >= 1 && s === 6 && bar % 2)) drum('kick', d, 0.55 * S.drums);
        if (s === 2 || s === 6) drum('snare', d, 0.22 * S.drums);
        if (S.drums >= 0.8) drum('hat', d, 0.08);
      }
      step++; nextT += spb;
    }
  }, 60);
}
export function stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }
export function toggleMusic() { musicOn = !musicOn; return musicOn; }

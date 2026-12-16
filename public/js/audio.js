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

// Música: progressão alegre em Fá maior, 128 BPM, com baixo saltitante e arpejo.
const PROG = [[53, 57, 60], [50, 53, 57], [46, 50, 53], [48, 52, 55]];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
let step = 0;
export function startMusic(intense = false) {
  if (!ctx || musicTimer) return;
  const spb = 60 / (intense ? 150 : 128) / 2;
  let next = ctx.currentTime + 0.1;
  musicTimer = setInterval(() => {
    if (!musicOn) return;
    while (next < ctx.currentTime + 0.3) {
      const bar = Math.floor(step / 8) % PROG.length, chord = PROG[bar], s = step % 8;
      const d = next - ctx.currentTime;
      if (s % 2 === 0) tone(mtof(chord[0] - 12 + (s === 4 ? 7 : 0)), spb * 1.6, 'triangle', 0.5, 1, d, musicGain);
      const arp = [0, 1, 2, 1, 2, 0, 1, 2][s];
      tone(mtof(chord[arp] + 12 + (step % 32 >= 24 && s > 5 ? 2 : 0)), spb * 0.9, 'square', 0.12, 1, d, musicGain);
      if (s === 0 || s === 4) { const b = ctx.createBufferSource(); }
      step++; next += spb;
    }
  }, 60);
}
export function stopMusic() { if (musicTimer) { clearInterval(musicTimer); musicTimer = null; } }
export function toggleMusic() { musicOn = !musicOn; return musicOn; }

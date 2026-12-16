// Mapas originais do Tombo Royale. Cada mapa é gerado a partir de uma seed,
// então obstáculos, fases, velocidades, faixas e cores variam a cada partida.
import { mod, GRAV } from './physics.js';

export function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const rr = (r, a, b) => a + r() * (b - a);
const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

const THEMES = [
  { name: 'Algodão-doce', sky: ['#8fd3ff', '#fbe3ff'], goo: '#ff7ad9', a: '#ffd166', b: '#7cd3ff', c: '#b28dff', d: '#8ef0b5', e: '#ff9f6b' },
  { name: 'Pôr do sol', sky: ['#ff9f7a', '#ffe6a8'], goo: '#7a5cff', a: '#ffe08a', b: '#ff8fb1', c: '#6fd6ff', d: '#a3f07c', e: '#ffb35c' },
  { name: 'Menta', sky: ['#7fe8d6', '#e7fff6'], goo: '#ff5fa2', a: '#fff07a', b: '#66c7ff', c: '#ff9de2', d: '#9dffb8', e: '#ffa86b' },
  { name: 'Noite neon', sky: ['#2b1d6b', '#c86bff'], goo: '#2ef2c9', a: '#ffd23f', b: '#5ec8ff', c: '#ff6bd6', d: '#7dff8a', e: '#ff8c42' },
];

class Builder {
  constructor(r) { this.objects = []; this.n = 0; this.r = r; this.theme = pick(r, THEMES); }
  add(o) { o.id = this.n++; o.p = o.p || [0, 0, 0]; o.r = o.r || [0, 0, 0]; this.objects.push(o); return o; }
  box(p, size, color, opt = {}) { return this.add({ shape: 'box', p, size, color, ...opt }); }
  cyl(p, rad, h, color, opt = {}) { return this.add({ shape: 'cyl', p, size: [rad * 2, h, rad * 2], color, ...opt }); }
  ball(p, rad, color, opt = {}) { return this.add({ shape: 'sphere', p, size: [rad * 2, rad * 2, rad * 2], color, ...opt }); }
  plat(x, top, z, w, d, color, opt = {}) { return this.box([x, top - 0.5, z], [w, 1, d], color, opt); }
  zone(p, size, zone, opt = {}) { return this.add({ shape: 'box', p, size, zone, ...opt }); }
  finish(x, top, z, w) {
    this.zone([x, top + 2, z], [w, 4, 3], 'finish');
    this.add({ shape: 'box', deco: 'arch', p: [x, top, z], size: [w, 5, 1], color: '#ffffff' });
  }
  checkpoint(idx, x, top, z, w, d) { this.zone([x, top + 1.5, z], [w, 5, d], 'cp', { cp: idx }); }
  // Barra giratória (varredor). Devolve o objeto.
  sweeper(cx, y, cz, len, speed, phase, color, opt = {}) {
    const th = opt.th || 0.8;
    const o = this.box([cx, y, cz], [len, th, th], color, { knock: opt.knock ?? 10, striped: true, ...opt });
    const ang = opt.accel ? (t) => speed * t + opt.accel * Math.max(0, t) * Math.max(0, t) : (t) => speed * t;
    o.pose = (t) => ({ p: [cx, y, cz], r: [0, ang(t) + phase, 0] });
    return o;
  }
  pendulum(px, py, pz, len, amp, period, phase, color, knock = 12) {
    const w = 2 * Math.PI / period;
    const ang = (t) => amp * Math.sin(w * t + phase);
    this.add({
      shape: 'box', deco: 'rod', size: [0.3, len, 0.3], color: '#555a70',
      pose: (t) => { const a = ang(t); return { p: [px + Math.sin(a) * len / 2, py - Math.cos(a) * len / 2, pz], r: [0, 0, a] }; },
    });
    this.cyl([px, py, pz], 0.4, 1.2, '#555a70', { deco: 'pivot', r: [Math.PI / 2, 0, 0] });
    return this.box([px, py - len, pz], [2.6, 2, 2.6], color, {
      knock, striped: true,
      pose: (t) => { const a = ang(t); return { p: [px + Math.sin(a) * len, py - Math.cos(a) * len, pz], r: [0, 0, a] }; },
    });
  }
}

function spawnGrid(cx, top, cz, cols, spacing = 1.6, n = 24) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const c = i % cols, row = Math.floor(i / cols);
    out.push([cx + (c - (cols - 1) / 2) * spacing, top + 0.6, cz - row * spacing]);
  }
  return out;
}
function spawnRing(cx, top, cz, rad, n = 24) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = i / n * Math.PI * 2, k = i % 2 ? rad : rad * 0.6;
    out.push([cx + Math.cos(a) * k, top + 0.6, cz + Math.sin(a) * k]);
  }
  return out;
}
function finishMap(b, m) {
  return { ...m, objects: b.objects, theme: b.theme };
}

// ---------------------------------------------------------------- CORRIDAS
function ladeira(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, -0.25, 20, 11.5, T.b);
  const a = Math.atan2(12, 60), L = Math.hypot(60, 12);
  const n = [0, Math.cos(a), -Math.sin(a)];
  b.box([0, 6 - 0.5 * n[1], 39 - 0.5 * n[2]], [20, 1, L], T.a, { r: [-a, 0, 0] });
  for (const sx of [-1, 1]) b.box([sx * 10.2, 6 + 0.3, 39], [0.4, 0.6, L], T.e, { r: [-a, 0, 0] });
  // Bolas rolando ladeira abaixo
  const nb = 7 + Math.floor(r() * 4), lanes = [-7, -3.5, 0, 3.5, 7];
  for (let i = 0; i < nb; i++) {
    const rad = rr(r, 1.1, 1.45), lane = pick(r, lanes) + rr(r, -1, 1), P = rr(r, 6.5, 10), ph = rr(r, 0, P), spd = rr(r, 8, 11);
    b.ball([0, -50, 0], rad, pick(r, [T.c, T.e, T.b]), {
      knock: 13, ballSpin: true,
      pose: (t) => {
        const s = mod(t + ph, P), d = s * spd;
        if (d < L) {
          const z = 69 - d * Math.cos(a), y = 12 - d * Math.sin(a);
          return { p: [lane, y + n[1] * rad, z + n[2] * rad], r: [-d / rad, 0, 0] };
        }
        const tau = (d - L) / spd;
        const y = rad - spd * Math.sin(a) * tau - 0.5 * GRAV * tau * tau;
        if (y < -25) return null;
        return { p: [lane, y, Math.max(7.25, 9 - spd * Math.cos(a) * tau)], r: [-d / rad, 0, 0] };
      },
    });
  }
  b.checkpoint(0, 0, (39 - 9) * 0.2, 39, 20, 6);
  b.plat(0, 12, 77, 20, 16, T.b);
  b.checkpoint(1, 0, 12, 72, 20, 4);
  const ws = rr(r, 1.1, 1.6) * (r() < 0.5 ? 1 : -1), ph = r() * 3;
  b.cyl([0, 13, 79], 0.8, 2, '#555a70');
  b.sweeper(0, 12.55, 79, 18, ws, ph, T.e);
  b.sweeper(0, 12.55, 79, 18, ws, ph + Math.PI / 2, T.e);
  b.box([0, 11.75, 88], [20, 0.5, 6], '#ff4fa3', { bounce: 19, pad: true });
  b.plat(0, 17, 100, 20, 14, T.d);
  b.finish(0, 17, 104, 20);
  return finishMap(b, {
    id: 'ladeira', name: 'Ladeira dos Rolos', mode: 'race', duration: 150, killY: -12,
    desc: 'Suba a rampa desviando das bolas gigantes e use as camas elásticas para chegar à chegada!',
    spawns: spawnGrid(0, 0, 3, 6, 1.7), cps: [[0, 7.2, 38, 12, 3], [0, 12.6, 72, 14, 2]],
    path: [{ p: [0, 0, 4], w: 6 }, { p: [0, 1, 12], w: 7 }, { p: [0, 6, 38], w: 7 }, { p: [0, 12, 68], w: 6 }, { p: [0, 12, 76], w: 7 }, { p: [0, 12, 86], w: 6 }, { p: [0, 17, 105], w: 5 }],
  });
}

function penhasco(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 18, 12, T.b);
  b.plat(0, 0, 26, 9, 40, T.a);
  const np = 4;
  for (let i = 0; i < np; i++) {
    const z = 12 + i * 8.5;
    b.pendulum(0, 9, z, 8, rr(r, 0.95, 1.15), rr(r, 2.4, 3.4), r() * 6.28, T.e, 8);
    b.box([0, 9, z], [12, 0.4, 0.4], '#555a70', { deco: 'beam' });
  }
  b.plat(0, 0, 51, 14, 10, T.b);
  b.checkpoint(0, 0, 0, 49, 14, 4);
  for (let i = 0; i < 4; i++) {
    const z = 59 + i * 6, A = rr(r, 2.2, 3.4), w = 2 * Math.PI / rr(r, 4.5, 6.5), ph = r() * 6.28;
    b.box([0, -0.5, z], [6, 1, 5], T.c, { pose: (t) => ({ p: [A * Math.sin(w * t + ph), -0.5, z], r: [0, 0, 0] }) });
  }
  b.plat(0, 0, 86, 16, 12, T.b);
  b.checkpoint(1, 0, 0, 84, 16, 4);
  for (let i = 0; i < 3; i++) {
    const z = 97 + i * 9, w = rr(r, 0.6, 1.1) * (i % 2 ? -1 : 1), ph = r() * 6;
    b.cyl([0, -0.5, z], 4.2, 1, T.d, { pose: (t) => ({ p: [0, -0.5, z], r: [0, w * t + ph, 0] }), disc: true });
    b.box([0, 0.6, z], [8, 1.2, 0.6], T.e, { striped: true, pose: (t) => ({ p: [0, 0.45, z], r: [0, w * t + ph, 0] }) });
  }
  b.plat(0, 0, 126, 16, 12, T.d);
  b.finish(0, 0, 129, 16);
  return finishMap(b, {
    id: 'penhasco', name: 'Pêndulos do Penhasco', mode: 'race', duration: 160, killY: -12,
    desc: 'Atravesse a ponte dos pêndulos, salte entre plataformas móveis e gire nos discos!',
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 0.6, 50, 10, 2], [0, 0.6, 85, 12, 2]],
    path: [{ p: [0, 0, 5], w: 2.5 }, { p: [0, 0, 44], w: 2.5 }, { p: [0, 0, 53], w: 2 }, { p: [0, 0, 59], w: 0, wait: true }, { p: [0, 0, 65], w: 0, wait: true }, { p: [0, 0, 71], w: 0, wait: true }, { p: [0, 0, 77], w: 0, wait: true }, { p: [0, 0, 85], w: 4 }, { p: [0, 0, 97], w: 1.5 }, { p: [0, 0, 106], w: 1.5 }, { p: [0, 0, 115], w: 1.5 }, { p: [0, 0, 131], w: 5 }],
  });
}

function esteira(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 16, 12, T.b);
  const cs = rr(r, 2.8, 4);
  b.plat(0, 0, 21, 14, 30, '#4a4f6a', { conveyor: [0, 0, -cs], belt: true });
  for (let k = 0; k < 4; k++) {
    const z = 10 + k * 7, side = (k + (r() < 0.5 ? 0 : 1)) % 2 ? 1 : -1, P = rr(r, 2, 3.2), ph = r() * P;
    b.box([side * 10, 0.8, z], [5, 1.6, 2.2], T.e, {
      knock: 7, striped: true,
      pose: (t) => { const s = mod(t + ph, P) / P; const e = s < 0.15 ? s / 0.15 : s < 0.45 ? 1 : s < 0.7 ? 1 - (s - 0.45) / 0.25 : 0; return { p: [side * (9.5 - 7.5 * e), 0.8, z], r: [0, 0, 0] }; },
    });
    b.box([side * 12.5, 0.8, z], [1, 3, 3], '#555a70');
  }
  b.plat(0, 0, 41, 16, 10, T.b);
  b.checkpoint(0, 0, 0, 39, 16, 4);
  b.plat(0, 0, 65, 22, 38, T.a);
  for (let i = 0; i < 3; i++) {
    const z = 52 + i * 9, sp = rr(r, 1, 1.7) * (i % 2 ? -1 : 1), ph = r() * 6;
    b.cyl([0, 0.8, z], 0.7, 1.6, '#555a70');
    b.sweeper(0, 0.45, z, 20, sp, ph, T.e, { knock: 9 });
  }
  b.checkpoint(1, 0, 0, 76, 22, 3);
  const rise = 1.35;
  for (let i = 0; i < 3; i++) {
    const z = 88 + i * 6, top = rise * (i + 1), A = r() < 0.5 ? rr(r, 1.5, 3.5) : 0, w = rr(r, 0.8, 1.4), ph = r() * 6;
    b.box([0, top - 0.5, z], [10, 1, 4], T.c, { pose: A ? (t) => ({ p: [A * Math.sin(w * t + ph), top - 0.5, z], r: [0, 0, 0] }) : null });
  }
  b.plat(0, rise * 4, 110, 16, 12, T.d);
  b.finish(0, rise * 4, 113, 16);
  // remove pose nula
  for (const o of b.objects) if (o.pose === null) delete o.pose;
  return finishMap(b, {
    id: 'esteira', name: 'Esteira Maluca', mode: 'race', duration: 150, killY: -12,
    desc: 'Corra contra a esteira, fuja dos pistões e dos varredores e suba a escadaria!',
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 0.6, 40, 12, 2], [0, 0.6, 77, 16, 1]],
    path: [{ p: [0, 0, 5], w: 5 }, { p: [0, 0, 35], w: 4 }, { p: [0, 0, 46], w: 6 }, { p: [0, 0, 78], w: 6 }, { p: [0, 0, 84], w: 2 }, { p: [0, 1.35, 88], w: 0, wait: true }, { p: [0, 2.7, 94], w: 0, wait: true }, { p: [0, 4, 100], w: 0, wait: true }, { p: [0, 5.4, 114], w: 5 }],
  });
}

function catracas(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 22, 12, T.b);
  b.plat(0, 0, 30, 24, 48, T.a);
  for (let row = 0; row < 4; row++) {
    const z = 14 + row * 10, cnt = 2 + (r() < 0.5 ? 1 : 0);
    for (let k = 0; k < cnt; k++) {
      const x = (k - (cnt - 1) / 2) * (cnt === 3 ? 7.5 : 9) + rr(r, -1, 1), w = rr(r, 0.9, 1.6) * (r() < 0.5 ? 1 : -1), ph = r() * 6;
      b.cyl([x, 0.8, z], 0.5, 1.6, '#555a70');
      for (const off of [0, Math.PI / 2]) b.box([x, 0.6, z], [6.4, 1.2, 0.5], T.c, { pose: (t) => ({ p: [x, 0.6, z], r: [0, w * t + ph + off, 0] }) });
    }
    if (row < 3) for (let k = 0; k < 2; k++) b.cyl([rr(r, -9, 9), 0.8, z + 5], 0.9, 1.6, T.e, { knock: 8, bumper: true });
  }
  b.checkpoint(0, 0, 0, 51, 24, 4);
  for (let i = 0; i < 4; i++) {
    const z = 58 + i * 8, amp = rr(r, 0.2, 0.33), w = rr(r, 0.9, 1.5), ph = r() * 6, ax = r() < 0.5;
    b.box([0, -0.5, z], [10, 1, 7], i % 2 ? T.c : T.d, { pose: (t) => ({ p: [0, -0.5, z], r: ax ? [amp * 0.5 * Math.sin(w * t + ph), 0, 0] : [0, 0, amp * Math.sin(w * t + ph)] }) });
  }
  b.plat(0, 0, 92, 18, 12, T.d);
  b.finish(0, 0, 95, 18);
  return finishMap(b, {
    id: 'catracas', name: 'Selva de Catracas', mode: 'race', duration: 150, killY: -12,
    desc: 'Passe pelo campo de catracas e para-choques e equilibre-se nas plataformas basculantes!',
    spawns: spawnGrid(0, 0, 4, 7, 1.6), cps: [[0, 0.6, 51, 14, 2]],
    path: [{ p: [0, 0, 5], w: 8 }, { p: [0, 0, 19], w: 8 }, { p: [0, 0, 29], w: 8 }, { p: [0, 0, 39], w: 8 }, { p: [0, 0, 52], w: 4 }, { p: [0, 0, 58], w: 2 }, { p: [0, 0, 66], w: 2 }, { p: [0, 0, 74], w: 2 }, { p: [0, 0, 82], w: 2 }, { p: [0, 0, 96], w: 5 }],
  });
}

// ------------------------------------------------------------ SOBREVIVÊNCIA
function varredor(seed, opts = {}) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.cyl([0, -0.5, 0], 13, 1, T.a, { arena: true });
  b.cyl([0, 1.5, 0], 1.4, 3, '#555a70');
  const sp = rr(r, 0.6, 0.8) * (r() < 0.5 ? 1 : -1), acc = opts.final ? 0.006 : 0.005;
  const ph = r() * 6;
  const angLow = (t) => sp * t + Math.sign(sp) * acc * Math.max(0, t) ** 2 + ph;
  const low = b.box([0, 0.45, 0], [12, 0.8, 0.9], T.e, { knock: 7, striped: true });
  low.pose = (t) => { const a = angLow(t); return { p: [Math.cos(a) * 7.2, 0.45, -Math.sin(a) * 7.2], r: [0, a, 0] }; };
  const high = b.box([0, 2, 0], [12, 0.8, 0.9], T.c, { knock: 7, striped: true });
  high.pose = (t) => { const a = angLow(t) * 0.8 + Math.PI; return { p: [Math.cos(a) * 7.2, 2, -Math.sin(a) * 7.2], r: [0, a, 0] }; };
  return finishMap(b, {
    id: opts.final ? 'varredor-final' : 'varredor', name: opts.final ? 'Varredor Final' : 'Varredor Duplo', mode: opts.final ? 'final' : 'survival', finalType: 'survival',
    duration: opts.final ? 300 : 80, killY: -6,
    desc: 'Pule a barra baixa, não pule quando a alta passar. Quem cair na gosma está fora!' + (opts.final ? ' A velocidade só aumenta. O último de pé leva a coroa!' : ''),
    spawns: spawnRing(0, 0, 0, 10.5), arena: { type: 'circle', r: 11.5, y: 0 },
  });
}

function azulejos(seed, opts = {}) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const layers = opts.final ? 3 : 2, N = opts.final ? 12 : 13, S = 3.3;
  const cols = [T.a, T.c, T.d];
  for (let L = 0; L < layers; L++) {
    const y = -L * 7;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (L > 0 && r() < 0.04) continue;
      const x = (i - (N - 1) / 2) * S, z = (j - (N - 1) / 2) * S;
      b.box([x, y - 0.3, z], [3.1, 0.6, 3.1], cols[L % 3], { crumble: true, layer: L });
    }
  }
  const half = (N - 1) / 2 * S;
  return finishMap(b, {
    id: opts.final ? 'azulejos-final' : 'azulejos', name: opts.final ? 'Azulejo Final' : 'Chão Traiçoeiro', mode: opts.final ? 'final' : 'survival', finalType: 'survival',
    duration: opts.final ? 300 : 90, killY: -(layers - 1) * 7 - 8,
    desc: 'Cada azulejo que você pisa desaba! Continue se mexendo e não caia na gosma.' + (opts.final ? ' O último de pé vence!' : ''),
    spawns: spawnRing(0, 0, 0, half * 0.8), arena: { type: 'rect', w: half * 2, d: half * 2, tiles: true },
  });
}

function chuva(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 26, 26, T.a, { arena: true });
  for (const [x, z, ry] of [[-15, 0, Math.PI / 2], [15, 0, -Math.PI / 2], [0, -15, 0], [0, 15, Math.PI]]) {
    b.box([x, 1, z], [20, 2, 1.5], '#555a70', { deco: 'cannonwall', r: [0, ry, 0] });
  }
  const slots = 30;
  for (let i = 0; i < slots; i++) {
    const dir = Math.floor(r() * 4), lane = rr(r, -11, 11), rad = i > 20 ? rr(r, 1.4, 2) : rr(r, 0.8, 1.1);
    const spd = rr(r, 9, 15), P = rr(r, 4, 7), ph = rr(r, 0, P), start = i * 2.2;
    const travel = 32 / spd;
    b.ball([0, -50, 0], rad, pick(r, [T.e, T.c, T.b]), {
      knock: 9, ballSpin: true,
      pose: (t) => {
        if (t < start) return null;
        const s = mod(t + ph, P);
        if (s > travel) return null;
        const d = -16 + s * spd;
        const y = rad;
        const p = dir === 0 ? [d, y, lane] : dir === 1 ? [-d, y, lane] : dir === 2 ? [lane, y, d] : [lane, y, -d];
        const rot = d / rad;
        return { p, r: dir < 2 ? [0, 0, dir === 0 ? -rot : rot] : [dir === 2 ? rot : -rot, 0, 0] };
      },
    });
  }
  return finishMap(b, {
    id: 'chuva', name: 'Chuva de Bolas', mode: 'survival', duration: 75, killY: -6,
    desc: 'Canhões disparam bolas de todos os lados, cada vez mais. Fique na plataforma!',
    spawns: spawnRing(0, 0, 0, 8), arena: { type: 'rect', w: 22, d: 22 },
  });
}

// ------------------------------------------------------------------- CAÇA
function bandeira(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 34, 34, T.a, { arena: true });
  for (const [x, z, w, d] of [[0, 17.5, 35, 1], [0, -17.5, 35, 1], [17.5, 0, 1, 34], [-17.5, 0, 1, 34]]) b.box([x, 0.6, z], [w, 1.2, d], T.e);
  b.plat(0, 2.5, 0, 8, 8, T.c);
  const ra = Math.atan2(2.5, 6);
  b.box([0, 0.8, 7], [4, 1, 6.5], T.c, { r: [ra, 0, 0] });
  b.box([0, 0.8, -7], [4, 1, 6.5], T.c, { r: [-ra, 0, 0] });
  b.box([7, 0.8, 0], [6.5, 1, 4], T.c, { r: [0, 0, -ra] });
  b.box([-7, 0.8, 0], [6.5, 1, 4], T.c, { r: [0, 0, ra] });
  for (let i = 0; i < 8; i++) {
    const x = rr(r, -14, 14), z = rr(r, -14, 14);
    if (Math.abs(x) < 9 && Math.abs(z) < 9) continue;
    b.box([x, 0.75, z], [1.6, 1.5, 1.6], T.b);
  }
  for (const [x, z] of [[-14, -14], [14, -14], [-14, 14], [14, 14]]) b.box([x, 0.25, z], [3, 0.5, 3], '#ff4fa3', { bounce: 15, pad: true });
  const sp = rr(r, 0.5, 0.8);
  b.sweeper(0, 0.45, 0, 30, sp, r() * 6, T.e, { knock: 7, th: 0.6 });
  return finishMap(b, {
    id: 'bandeira', name: 'Pega-Bandeira', mode: 'hunt', duration: 60, killY: -6,
    desc: 'Quem estiver com a bandeira quando o tempo acabar se classifica. Agarre quem tem uma para roubá-la!',
    spawns: spawnRing(0, 0, 0, 13), arena: { type: 'rect', w: 30, d: 30 },
  });
}

// ------------------------------------------------------------------- TIME
function pintura(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const N = 14, S = 2.4, half = (N - 1) / 2 * S;
  b.plat(0, -0.2, 0, N * S + 1, N * S + 1, '#d8d4e8');
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    b.box([(i - (N - 1) / 2) * S, -0.1, (j - (N - 1) / 2) * S], [2.3, 0.2, 2.3], '#f4f1ff', { paint: true });
  }
  for (const [x, z, w, d] of [[0, half + 1.4, N * S + 2, 0.8], [0, -half - 1.4, N * S + 2, 0.8], [half + 1.4, 0, 0.8, N * S + 2], [-half - 1.4, 0, 0.8, N * S + 2]]) b.box([x, 0.5, z], [w, 1.2, d], T.e);
  const sp = rr(r, 0.5, 0.8);
  b.cyl([0, 0.8, 0], 0.7, 1.6, '#555a70');
  b.sweeper(0, 0.45, 0, 26, sp, r() * 6, T.c, { knock: 6, th: 0.6 });
  for (let k = 0; k < 6; k++) b.cyl([rr(r, -half + 2, half - 2), 0.8, rr(r, -half + 2, half - 2)], 0.7, 1.6, T.b, { knock: 7, bumper: true });
  return finishMap(b, {
    id: 'pintura', name: 'Pinta-Chão', mode: 'team', duration: 60, killY: -6,
    desc: 'Pise nos azulejos para pintá-los com a cor do seu time. Quando o tempo acabar, o time com MENOS área pintada é eliminado!',
    spawns: spawnRing(0, 0, 0, half * 0.75), arena: { type: 'rect', w: half * 2, d: half * 2 },
  });
}

// ------------------------------------------------------------------ FINAL
function torre(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 22, 12, T.b);
  const a = Math.atan2(5, 20), L = Math.hypot(20, 5), n = [0, Math.cos(a), -Math.sin(a)];
  b.box([0, 2.5 - 0.5 * n[1], 16 - 0.5 * n[2]], [14, 1, L], T.a, { r: [-a, 0, 0] });
  b.pendulum(0, 12, 13, 9, 1, rr(r, 2.4, 3), r() * 6, T.e);
  b.pendulum(0, 13.5, 21, 9, 1, rr(r, 2.4, 3), r() * 6, T.e);
  b.plat(0, 5, 32, 16, 12, T.b);
  b.checkpoint(0, 0, 5, 29, 16, 4);
  b.cyl([0, 6, 33], 0.7, 2, '#555a70');
  b.sweeper(0, 5.45, 33, 15, rr(r, 1, 1.5), r() * 6, T.e, { knock: 9 });
  for (let i = 0; i < 3; i++) {
    const z = 42 + i * 6, P = rr(r, 3.5, 5), ph = r() * 6, x = rr(r, -3, 3);
    b.box([x, 6, z], [5, 1, 5], T.c, { pose: (t) => ({ p: [x * 0.4, 6.5 + 3 * Math.sin(2 * Math.PI * t / P + ph), z], r: [0, 0, 0] }) });
  }
  b.plat(0, 10, 64, 16, 12, T.b);
  b.checkpoint(1, 0, 10, 61, 16, 4);
  b.plat(0, 10, 78, 5, 16, T.a);
  for (let i = 0; i < 3; i++) b.pendulum(0, 19, 72 + i * 5, 8, 1.05, rr(r, 2, 3), r() * 6, T.e);
  b.plat(0, 10, 90, 12, 8, T.b);
  b.checkpoint(2, 0, 10, 88, 12, 3);
  b.box([0, 9.75, 96], [12, 0.5, 4], '#ff4fa3', { bounce: 17, pad: true });
  b.plat(0, 15.5, 104, 10, 8, T.d);
  b.zone([0, 17, 105], [2.6, 2.6, 2.6], 'crown');
  b.add({ shape: 'box', deco: 'crown', p: [0, 17.2, 105], size: [1.5, 1, 1.5], color: '#ffd23f' });
  return finishMap(b, {
    id: 'torre', name: 'Torre da Coroa', mode: 'final', finalType: 'race', duration: 240, killY: -12,
    desc: 'Escale a torre: pêndulos, elevadores e varredores. O primeiro a pegar a coroa vence!',
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 5.6, 29, 10, 2], [0, 10.6, 61, 10, 2], [0, 10.6, 88, 6, 1]],
    path: [{ p: [0, 0, 5], w: 6 }, { p: [0, 2, 16], w: 4 }, { p: [0, 5, 28], w: 5 }, { p: [0, 5, 37], w: 5 }, { p: [0, 6, 42], w: 0, wait: true }, { p: [0, 7, 48], w: 0, wait: true }, { p: [0, 8, 54], w: 0, wait: true }, { p: [0, 10, 62], w: 4 }, { p: [0, 10, 70], w: 1 }, { p: [0, 10, 86], w: 1 }, { p: [0, 10, 95], w: 2 }, { p: [0, 15.5, 105], w: 0 }],
  });
}

export const MAPS = {
  ladeira, penhasco, esteira, catracas,
  varredor: (s) => varredor(s), azulejos: (s) => azulejos(s), chuva,
  bandeira, pintura,
  torre, 'varredor-final': (s) => varredor(s, { final: true }), 'azulejos-final': (s) => azulejos(s, { final: true }),
};
export const POOLS = {
  race: ['ladeira', 'penhasco', 'esteira', 'catracas'],
  survival: ['varredor', 'azulejos', 'chuva'],
  hunt: ['bandeira'],
  team: ['pintura'],
  final: ['torre', 'varredor-final', 'azulejos-final'],
};
export function buildMap(id, seed) { return MAPS[id](seed); }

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


// ------------------------------------------------------------ MAPAS NOVOS
// Bolas rolando por uma rampa reta (de zTop/yTop até zBot/yBot), reaproveitado pelo morro.
function rampBalls(b, r, x0, x1, zTop, yTop, zBot, yBot, n, colors) {
  const a = Math.atan2(yTop - yBot, zTop - zBot), L = Math.hypot(zTop - zBot, yTop - yBot);
  for (let i = 0; i < n; i++) {
    const rad = rr(r, 0.9, 1.25), x = rr(r, x0, x1), P = rr(r, 5, 8), ph = rr(r, 0, P), spd = rr(r, 6, 9);
    b.ball([0, -50, 0], rad, pick(r, colors), {
      knock: 11, ballSpin: true,
      pose: (t) => {
        const d = mod(t + ph, P) * spd;
        if (d > L + 2) return null;
        const k = Math.min(d, L);
        return { p: [x, yTop - k * Math.sin(a) + rad * Math.cos(a), zTop - k * Math.cos(a) - rad * Math.sin(a) * 0.2], r: [-d / rad, 0, 0] };
      },
    });
  }
}

// Corrida: subir o morro enquanto a gosma sobe.
function morro(seed, opts = {}) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 20, 12, T.b);
  const ramp = (z0, y0, z1, y1, w, col) => {
    const a = Math.atan2(y1 - y0, z1 - z0), L = Math.hypot(z1 - z0, y1 - y0);
    b.box([0, (y0 + y1) / 2 - 0.5 * Math.cos(a), (z0 + z1) / 2 + 0.5 * Math.sin(a)], [w, 1, L + 0.6], col, { r: [-a, 0, 0] });
    for (const sx of [-1, 1]) b.box([sx * (w / 2 + 0.2), (y0 + y1) / 2 + 0.2, (z0 + z1) / 2], [0.4, 0.8, L], T.e, { r: [-a, 0, 0] });
  };
  ramp(6, 0, 34, 8, 14, T.a);
  rampBalls(b, r, -5.5, 5.5, 34, 8, 6, 0, 6, [T.c, T.e]);
  b.plat(0, 8, 39, 16, 10, T.b);
  b.checkpoint(0, 0, 8, 37, 16, 4);
  for (let k = 0; k < 2; k++) b.cyl([rr(r, -5, 5), 8.8, 39 + (k ? 2 : -2)], 0.8, 1.6, T.e, { knock: 8, bumper: true });
  // Degraus flutuantes subindo em zigue-zague
  const steps = 6, stepX = [];
  for (let i = 0; i < steps; i++) {
    const x = (i % 2 ? 1 : -1) * rr(r, 1.5, 3.5); stepX.push(x); const top = 8 + (i + 1) * 1.15, z = 47 + i * 4.2;
    b.plat(x, top, z, 5.5, 4.4, i % 2 ? T.c : T.d);
  }
  const topB = 8 + steps * 1.15 + 1;
  b.plat(0, topB, 76, 16, 9, T.b);
  b.checkpoint(1, 0, topB, 74, 16, 4);
  // Rampa final com empurradores laterais
  ramp(80.5, topB, 104, topB + 7, 12, T.a);
  for (let k = 0; k < 4; k++) {
    const z = 85 + k * 5, yy = topB + (z - 80.5) / 23.5 * 7 + 0.9, side = k % 2 ? 1 : -1, P = rr(r, 2.2, 3.2), ph = r() * P;
    b.box([0, yy, z], [4, 1.6, 1.6], T.e, {
      knock: 8, striped: true,
      pose: (t) => { const u = mod(t + ph, P) / P, e = u < 0.2 ? u / 0.2 : u < 0.5 ? 1 : u < 0.75 ? 1 - (u - 0.5) / 0.25 : 0; return { p: [side * (7 - 7 * e), yy, z], r: [-Math.atan2(7, 23.5), 0, 0] }; },
    });
  }
  const topC = topB + 7;
  b.plat(0, topC, 111, 16, 12, T.d);
  const id = opts.final ? 'morro-final' : 'morro';
  if (opts.final) {
    b.zone([0, topC + 1.6, 113], [2.6, 2.6, 2.6], 'crown');
    b.add({ shape: 'box', deco: 'crown', p: [0, topC + 1.8, 113], size: [1.5, 1, 1.5], color: '#ffd23f' });
  } else b.finish(0, topC, 113, 16);
  return finishMap(b, {
    id, name: opts.final ? 'Cume da Coroa' : 'Morro do Melado', mode: opts.final ? 'final' : 'race', finalType: opts.final ? 'race' : undefined,
    duration: opts.final ? 200 : 150, killY: -12, killRise: { from: 18, rate: opts.final ? 0.17 : 0.14, max: 14.5 },
    crownY: topC + 1.8,
    desc: 'Suba o morro antes que o melado te alcance! Ele sobe sem parar — não fique para trás.' + (opts.final ? ' Quem pegar a coroa no topo vence!' : ''),
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 8.6, 37, 12, 2], [0, topB + 0.6, 74, 12, 2]],
    path: [{ p: [0, 0, 5], w: 5 }, { p: [0, 4, 20], w: 5 }, { p: [0, 8, 36], w: 5 }, { p: [0, 8, 42], w: 4 },
      ...Array.from({ length: steps }, (_, i) => ({ p: [stepX[i], 0, 47 + i * 4.2], w: 0.8, wait: true })),
      { p: [0, topB, 74], w: 4 }, { p: [0, topB, 80], w: 3 }, { p: [0, topC, 104], w: 3 }, { p: [0, topC, opts.final ? 113 : 115], w: opts.final ? 0 : 5 }],
  });
}

// Corrida: fileiras de portas — umas abrem ao passar, outras são parede.
function portas(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 22, 12, T.b);
  b.plat(0, 0, 37, 22, 62, T.a);
  const rows = 5, cols = 6, W = 3.4, path = [{ p: [0, 0, 6], w: 6 }];
  for (let k = 0; k < rows; k++) {
    const z = 12 + k * 10, nFake = k < 2 ? 3 : k < 4 ? 2 : 1;
    const order = [...Array(cols).keys()].sort(() => r() - 0.5).slice(0, nFake);
    const col = pick(r, [T.c, T.d, T.e]);
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * W, fake = order.includes(i);
      b.box([x, 1.9, z], [W - 0.15, 3.8, 0.7], col, fake ? { deco: 'door' } : { door: true });
    }
    for (const sx of [-1, 1]) b.box([sx * (cols * W / 2 + 0.2), 2, z], [0.6, 4.4, 1.1], '#555a70');
    const fx = (order[Math.floor(r() * order.length)] - (cols - 1) / 2) * W;
    path.push({ p: [fx, 0, z - 2.5], w: 0.5 }, { p: [fx, 0, z + 1], w: 0.6 });
    if (k === 2) b.checkpoint(0, 0, 0, z + 4, 22, 3);
  }
  b.checkpoint(1, 0, 0, 64, 22, 3);
  for (let i = 0; i < 2; i++) b.cyl([rr(r, -6, 6), 0.8, 60 + i * 4], 0.8, 1.6, T.e, { knock: 8, bumper: true });
  b.plat(0, 0, 76, 16, 8, T.d);
  b.finish(0, 0, 77, 16);
  path.push({ p: [0, 0, 64], w: 5 }, { p: [0, 0, 78], w: 5 });
  return finishMap(b, {
    id: 'portas', name: 'Portas da Sorte', mode: 'race', duration: 120, killY: -10,
    desc: 'Cada fileira tem portas que se abrem e portas que são parede. Arrisque — ou siga quem já descobriu!',
    spawns: spawnGrid(0, 0, 3, 7, 1.6), cps: [[0, 0.6, 37, 16, 2], [0, 0.6, 64, 16, 2]], path,
  });
}

// Corrida: gangorras que balançam e rolos que giram sob seus pés.
function gangorra(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 18, 12, T.b);
  for (let i = 0; i < 4; i++) {
    const z = 13 + i * 11, amp = rr(r, 0.34, 0.44), w = rr(r, 0.8, 1.2), ph = r() * 6, x = (i % 2 ? 1 : -1) * rr(r, 0, 1.5);
    b.cyl([x, -2, z], 0.4, 3, '#555a70', { deco: 'post' });
    b.box([x, -0.5, z], [5, 1, 10], i % 2 ? T.c : T.d, { pose: (t) => ({ p: [x, -0.5, z], r: [0, 0, amp * Math.sin(w * t + ph)] }) });
    if (i > 0) { b.pendulum(x, 8.5, z, 7, rr(r, 0.9, 1.1), rr(r, 2.4, 3.2), r() * 6, T.e, 9); b.box([x, 8.5, z], [9, 0.4, 0.4], '#555a70', { deco: 'beam' }); }
  }
  b.plat(0, 0, 55, 16, 8, T.b);
  b.checkpoint(0, 0, 0, 54, 16, 4);
  for (let i = 0; i < 3; i++) {
    const z = 63.5 + i * 8.5, wz = rr(r, 0.9, 1.25) * (i % 2 ? -1 : 1), ph = r() * 6;
    b.cyl([0, -2.6, z], 2.6, 8, i % 2 ? T.e : T.c, { striped: true, pose: (t) => ({ p: [0, -2.6, z], r: [Math.PI / 2, wz * t + ph, 0] }) });
  }
  b.plat(0, 0, 89, 16, 8, T.b);
  b.checkpoint(1, 0, 0, 88, 16, 4);
  b.box([0, -0.25, 95], [16, 0.5, 4], '#ff4fa3', { bounce: 16, pad: true });
  b.plat(0, 3.5, 104, 16, 10, T.d);
  b.finish(0, 3.5, 106, 16);
  return finishMap(b, {
    id: 'gangorra', name: 'Gangorras e Rolos', mode: 'race', duration: 150, killY: -12,
    desc: 'Atravesse as gangorras sem escorregar, equilibre-se nos rolos giratórios e salte para a chegada!',
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 0.6, 54, 12, 2], [0, 0.6, 88, 12, 2]],
    path: [{ p: [0, 0, 5], w: 4 }, { p: [0, 0, 13], w: 1 }, { p: [0, 0, 24], w: 1 }, { p: [0, 0, 35], w: 1 }, { p: [0, 0, 46], w: 1 }, { p: [0, 0, 55], w: 3 },
      { p: [0, 0, 62], w: 0.5 }, { p: [0, 0, 70], w: 0.5 }, { p: [0, 0, 79], w: 0.5 }, { p: [0, 0, 88], w: 3 }, { p: [0, 0, 95], w: 3 }, { p: [0, 3.5, 107], w: 5 }],
  });
}

// Sobrevivência: paredões com buracos atravessam a arena. Fique no buraco!
function paredao(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const H = 11, waves = [];
  b.plat(0, 0, 0, H * 2, H * 2, T.a, { arena: true });
  let t0 = 4;
  for (let k = 0; k < 14; k++) {
    const axis = k % 2 ? 'x' : 'z', dir = (Math.floor(k / 2) % 2) ? -1 : 1, speed = 3.2 + k * 0.25;
    const gw = k < 3 ? 3.4 : k < 8 ? 2.9 : 2.5, ng = k < 5 ? 2 : 1;
    const gaps = []; while (gaps.length < ng) { const c = rr(r, -H + 2.5, H - 2.5); if (gaps.every(g => Math.abs(g - c) > gw + 1.5)) gaps.push(c); }
    gaps.sort((a, c) => a - c);
    const wave = { t0, axis, dir, speed, gaps, gw };
    waves.push(wave);
    const segs = []; let from = -H - 1;
    for (const g of gaps) { segs.push([from, g - gw / 2]); from = g + gw / 2; }
    segs.push([from, H + 1]);
    const col = pick(r, [T.c, T.e, T.b]), start = t0, life = (2 * H + 6) / speed;
    for (const [a0, a1] of segs) {
      if (a1 - a0 < 0.3) continue;
      const c = (a0 + a1) / 2, len = a1 - a0;
      b.box([0, -50, 0], axis === 'z' ? [len, 3.4, 1] : [1, 3.4, len], col, {
        striped: true, wall: true,
        pose: (t) => { if (t < start || t > start + life) return null; const pos = dir * (-(H + 3) + speed * (t - start)); return { p: axis === 'z' ? [c, 1.7, pos] : [pos, 1.7, c], r: [0, 0, 0] }; },
      });
    }
    t0 += Math.max(3.2, 6.5 - k * 0.25);
  }
  return finishMap(b, {
    id: 'paredao', name: 'Paredão', mode: 'survival', duration: 75, killY: -6,
    desc: 'Paredões com buracos varrem a arena de todos os lados. Encaixe-se no buraco ou seja empurrado para a gosma!',
    spawns: spawnRing(0, 0, 0, 8), arena: { type: 'rect', w: H * 2 - 2, d: H * 2 - 2 }, waves, waveH: H,
  });
}

// Sobrevivência: o placar mostra uma cor; quem não estiver nela cai.
function corcerta(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const N = 7, S = 3.4, half = (N - 1) / 2 * S;
  const PAL = ['#ff5d8f', '#4dd4ff', '#ffd23f', '#7ee081', '#b28dff'];
  const SHOW = 5, DROP = 2.5;
  const cycle = (k) => Math.max(3.6, 7 - k * 0.5);
  const startOf = []; let acc = 4; for (let k = 0; k < 40; k++) { startOf.push(acc); acc += cycle(k) + DROP; }
  const roundAt = (t) => { let k = 0; while (k < startOf.length - 1 && t >= startOf[k + 1]) k++; return k; };
  const nCol = (k) => Math.min(PAL.length, 3 + Math.floor(k / 2));
  const tiles = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) tiles.push([(i - (N - 1) / 2) * S, (j - (N - 1) / 2) * S]);
  const cache = new Map();
  const roundCols = (k) => { if (!cache.has(k)) { const q = rng((seed ^ (k * 7919 + 13)) >>> 0); cache.set(k, [...Array(tiles.length + 1)].map(() => Math.floor(q() * nCol(k)))); } return cache.get(k); };
  const colOf = (k, idx) => roundCols(k)[idx];
  const target = (k) => roundCols(k)[tiles.length];
  const phase = (t) => { const k = roundAt(t), u = t - startOf[k], c = cycle(k); return { k, u, show: c, dropping: u >= c && u < c + DROP, warn: u >= c - 1.5 && u < c }; };
  tiles.forEach(([x, z], idx) => {
    b.box([x, -0.3, z], [S - 0.15, 0.6, S - 0.15], PAL[0], {
      colorAt: (t) => { const ph = phase(t); return PAL[colOf(ph.k, idx)]; },
      pose: (t) => { if (t < 4) return { p: [x, -0.3, z], r: [0, 0, 0] }; const ph = phase(t); if (ph.dropping && colOf(ph.k, idx) !== target(ph.k)) return null; return { p: [x, -0.3, z], r: [0, 0, 0] }; },
    });
  });
  b.box([0, 6, -half - 5], [8, 4, 0.6], '#ffffff', { deco: 'sign', colorAt: (t) => t < 4 ? '#ffffff' : PAL[target(phase(t).k)] });
  return finishMap(b, {
    id: 'corcerta', name: 'Cor Certa', mode: 'survival', duration: 80, killY: -6,
    desc: 'O telão mostra uma cor. Corra para um bloco dessa cor antes que os outros sumam!',
    spawns: spawnRing(0, 0, 0, half * 0.7), arena: { type: 'rect', w: half * 2, d: half * 2 },
    colorGame: { tiles, target, colOf, phase, PAL },
  });
}

// Caça: ilhas flutuantes ligadas por pontes.
function ilhas(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.cyl([0, 1, 0], 6.5, 2, T.c, { arena: true });
  const D = 14;
  for (const [x, z] of [[D, 0], [-D, 0], [0, D], [0, -D]]) {
    b.cyl([x, -0.5, z], 5.5, 1, T.a);
    const a = Math.atan2(2, 4), horiz = x !== 0;
    const mx = x / 2.0, mz = z / 2.0;
    b.box([mx * 1.0, 0.5, mz * 1.0], horiz ? [5, 0.8, 3] : [3, 0.8, 5], T.b, { r: horiz ? [0, 0, -Math.sign(x) * a * 0.9] : [Math.sign(z) * a * 0.9, 0, 0] });
  }
  b.cyl([0, 2.8, 0], 0.6, 1.6, '#555a70');
  b.sweeper(0, 2.45, 0, 10, rr(r, 0.5, 0.7), r() * 6, T.e, { knock: 4.5, th: 0.6 });
  return finishMap(b, {
    id: 'ilhas', name: 'Ilhas da Bandeira', mode: 'hunt', duration: 60, killY: -8,
    desc: 'Bandeiras espalhadas pelas ilhas! Agarre quem tem uma para roubá-la. Cuidado com as bordas!',
    spawns: [[D, 0], [-D, 0], [0, D], [0, -D]].flatMap(([x, z]) => [0, 1, 2, 3, 4, 5].map(i => [x + Math.cos(i * 1.05) * 3, 0.6, z + Math.sin(i * 1.05) * 3])), arena: { type: 'circle', r: 17 },
  });
}


// ------------------------------------------------------- MAPAS NOVOS (2ª leva)
function rampBox(b, z0, y0, z1, y1, w, col, opt = {}) {
  const a = Math.atan2(y1 - y0, z1 - z0), L = Math.hypot(z1 - z0, y1 - y0);
  return b.box([0, (y0 + y1) / 2 - 0.5 * Math.cos(a), (z0 + z1) / 2 + 0.5 * Math.sin(a)], [w, 1, L + 0.6], col, { r: [-a, 0, 0], ...opt });
}
function walls(b, half, col, h = 2.2) {
  for (const [x, z, w, d] of [[0, half + 0.5, half * 2 + 1, 1], [0, -half - 0.5, half * 2 + 1, 1], [half + 0.5, 0, 1, half * 2], [-half - 0.5, 0, 1, half * 2]]) b.box([x, h / 2, z], [w, h, d], col);
}

// Corrida: grades de blocos em que só um caminho é de verdade.
function trilha(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 18, 10, T.b);
  const path = [{ p: [0, 0, 4], w: 4 }], S = 3.1;
  const grid = (z0, rows, cols) => {
    let c = Math.floor(r() * cols);
    for (let row = 0; row < rows; row++) {
      if (row > 0) c = pick(r, [c - 1, c, c + 1].filter(q => q >= 0 && q < cols));
      const z = z0 + row * S;
      for (let i = 0; i < cols; i++) b.box([(i - (cols - 1) / 2) * S, -0.3, z], [2.9, 0.6, 2.9], row % 2 ? T.c : T.d, i === c ? {} : { deco: 'fake' });
      path.push({ p: [(c - (cols - 1) / 2) * S, 0, z], w: 0, guess: S, lim: (cols - 1) / 2 * S });
    }
    return z0 + (rows - 1) * S;
  };
  grid(6.8, 8, 5);
  b.plat(0, 0, 34, 16, 8, T.b);
  b.checkpoint(0, 0, 0, 33, 16, 4);
  path.push({ p: [0, 0, 34], w: 4 });
  grid(39.6, 8, 6);
  b.plat(0, 0, 67, 16, 10, T.b);
  b.finish(0, 0, 68, 16);
  path.push({ p: [0, 0, 69], w: 5 });
  return finishMap(b, {
    id: 'trilha', name: 'Trilha Escondida', mode: 'race', duration: 140, killY: -10,
    desc: 'Só alguns blocos aguentam seu peso — os outros se desfazem! Descubra o caminho (ou deixe os outros descobrirem).',
    spawns: spawnGrid(0, 0, 3, 7, 1.6), cps: [[0, 0.6, 33, 12, 2]], path,
  });
}

// Corrida: portões que sobem e descem cada um no seu ritmo.
function portoes(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 22, 10, T.b);
  b.plat(0, 0, 33.5, 22, 57, T.a);
  const cols = 5, W = 4.2, path = [{ p: [0, 0, 5], w: 6 }];
  for (let k = 0; k < 5; k++) {
    const z = 16 + k * 9, col = pick(r, [T.c, T.e, T.d]);
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * W, P = rr(r, 2.4, 3.6) - k * 0.15, ph = r() * P, open = rr(r, 0.38, 0.52);
      b.box([x, 1.8, z], [W - 0.2, 3.6, 0.8], col, {
        knock: 6, striped: true,
        pose: (t) => { const u = mod(t + ph, P) / P; const e = u < 0.12 ? u / 0.12 : u < 0.12 + open ? 1 : u < 0.24 + open ? 1 - (u - 0.12 - open) / 0.12 : 0; return { p: [x, 1.8 + e * 3.7, z], r: [0, 0, 0] }; },
      });
    }
    for (const sx of [-1, 1]) b.box([sx * (cols * W / 2 + 0.3), 3, z], [0.6, 6, 1], '#555a70');
    if (k < 4) b.cyl([rr(r, -7, 7), 0.8, z + 4.5], 0.8, 1.6, T.e, { knock: 7, bumper: true });
    path.push({ p: [0, 0, z - 1.5], w: 8 }, { p: [0, 0, z + 1.5], w: 8 });
  }
  b.checkpoint(0, 0, 0, 29.5, 22, 3);
  b.checkpoint(1, 0, 0, 56.5, 22, 3);
  b.plat(0, 0, 67, 16, 10, T.d);
  b.finish(0, 0, 69, 16);
  path.push({ p: [0, 0, 70], w: 5 });
  return finishMap(b, {
    id: 'portoes', name: 'Portões do Ritmo', mode: 'race', duration: 130, killY: -10,
    desc: 'Cada portão sobe e desce no seu próprio ritmo. Espere a hora certa — ou leve uma portada!',
    spawns: spawnGrid(0, 0, 3, 7, 1.6), cps: [[0, 0.6, 29.5, 16, 1.5], [0, 0.6, 56.5, 16, 1.5]], path,
  });
}

// Corrida: ventiladores laterais, cata-ventos e vento contra na subida.
function ventania(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 18, 10, T.b);
  b.plat(0, 0, 27, 7.5, 44, T.a);
  for (let k = 0; k < 4; k++) {
    const z = 11 + k * 10, side = k % 2 ? 1 : -1, P = rr(r, 4, 5.5), ph = r() * P;
    const on = (t) => mod(t + ph, P) / P < 0.55;
    b.zone([0, 1.5, z], [16, 4, 7], 'wind', { wind: [-side * 5, 0], windOn: on });
    b.box([side * 7, -3, z], [0.6, 8, 0.6], '#555a70', { deco: 'post' });
    b.cyl([side * 7, 1.8, z], 2.4, 0.8, '#cccccc', { deco: 'fan', r: [0, 0, Math.PI / 2], colorAt: (t) => on(t) ? '#7ee0ff' : '#c9c9d6' });
    for (const a0 of [0, Math.PI / 2]) b.box([side * 6.4, 1.8, z], [0.3, 4.2, 0.6], '#ffffff', { deco: 'blade', pose: (t) => ({ p: [side * 6.4, 1.8, z], r: [t * 9 + a0, 0, 0] }) });
  }
  b.plat(0, 0, 63.5, 18, 29, T.b);
  b.checkpoint(0, 0, 0, 56, 18, 3);
  for (const z of [62, 72]) {
    const sp = rr(r, 1.1, 1.5) * (r() < 0.5 ? 1 : -1), ph = r() * 6;
    b.cyl([0, 1.2, z], 0.8, 2.4, '#555a70');
    for (let j = 0; j < 3; j++) b.sweeper(0, 0.5, z, 16, sp, ph + j * Math.PI * 2 / 3, T.e, { knock: 10, th: 0.7 });
  }
  b.checkpoint(1, 0, 0, 76.5, 18, 2);
  rampBox(b, 78, 0, 100, 5, 12, T.a);
  b.zone([0, 4, 89], [12, 6, 22], 'wind', { wind: [0, -3.5], windOn: (t) => mod(t, 6) < 3.5 });
  b.plat(0, 5, 106, 16, 12, T.d);
  b.finish(0, 5, 108, 16);
  return finishMap(b, {
    id: 'ventania', name: 'Ventania', mode: 'race', duration: 150, killY: -12,
    desc: 'Ventiladores sopram você para fora da ponte, cata-ventos giram no caminho e o vento empurra na subida!',
    spawns: spawnGrid(0, 0, 3, 6, 1.6), cps: [[0, 0.6, 56, 12, 1.5], [0, 0.6, 76.5, 12, 1]],
    path: [{ p: [0, 0, 4], w: 2 }, { p: [0, 0, 20], w: 0.8 }, { p: [0, 0, 40], w: 0.8 }, { p: [0, 0, 56], w: 4 }, { p: [0, 0, 66], w: 6 }, { p: [0, 0, 77], w: 4 }, { p: [0, 3, 92], w: 3 }, { p: [0, 5, 109], w: 5 }],
  });
}

// Corrida: tudo é gelo — escorrega, desce rápido e as pontes não têm grade.
function gelo(seed) {
  const r = rng(seed), b = new Builder(r);
  b.theme = { ...b.theme, name: 'Gelo', sky: ['#9fd8ff', '#f2fbff'], goo: '#5a7dff', a: '#dff6ff', b: '#bfe9ff', c: '#9fdcff', d: '#e9fbff', e: '#ff6fa8' };
  const T = b.theme, I = { ice: true };
  b.plat(0, 0, 0, 16, 10, '#ffd6e8');
  rampBox(b, 5, 0, 35, -6, 12, T.a, I);
  for (let k = 0; k < 3; k++) b.cyl([rr(r, -4, 4), -5.2, 12 + k * 8], 0.8, 1.6, T.e, { knock: 7, bumper: true, r: [-Math.atan2(6, 30), 0, 0] });
  b.plat(0, -6, 40, 16, 10, T.b, I);
  const ws = rr(r, 1, 1.4) * (r() < 0.5 ? 1 : -1);
  b.cyl([0, -5.2, 40], 0.7, 1.6, '#555a70'); b.sweeper(0, -5.55, 40, 15, ws, r() * 6, T.e, { knock: 8 });
  b.checkpoint(0, 0, -6, 44, 16, 2);
  const pts = [[0, 45], [5, 55], [-5, 67], [0, 77]];
  for (let k = 0; k < 3; k++) {
    const [x0, z0] = pts[k], [x1, z1] = pts[k + 1], L = Math.hypot(x1 - x0, z1 - z0) + 1.5;
    b.box([(x0 + x1) / 2, -6.5, (z0 + z1) / 2], [4.2, 1, L], k % 2 ? T.c : T.d, { ice: true, r: [0, Math.atan2(x1 - x0, z1 - z0), 0] });
  }
  b.plat(0, -6, 81, 14, 8, T.b, I);
  b.checkpoint(1, 0, -6, 80, 14, 3);
  b.plat(0, -6, 94, 18, 18, T.a, I);
  for (let k = 0; k < 3; k++) {
    const z = 89 + k * 5, A = rr(r, 4, 6), w = rr(r, 0.9, 1.4), ph = r() * 6;
    b.box([0, -5.2, z], [3, 1.6, 1.6], T.e, { knock: 7, striped: true, pose: (t) => ({ p: [A * Math.sin(w * t + ph), -5.2, z], r: [0, 0, 0] }) });
  }
  b.plat(0, -6, 107, 16, 8, '#ffd6e8');
  b.finish(0, -6, 108, 16);
  return finishMap(b, {
    id: 'gelo', name: 'Pista Escorregadia', mode: 'race', duration: 150, killY: -18,
    desc: 'Tudo aqui é gelo: desça a rampa sem perder o controle e atravesse as pontes estreitas sem escorregar!',
    spawns: spawnGrid(0, 0, 3, 6, 1.6), cps: [[0, -5.4, 44, 12, 1.5], [0, -5.4, 80, 10, 2]],
    path: [{ p: [0, 0, 4], w: 4 }, { p: [0, -3, 20], w: 3 }, { p: [0, -6, 38], w: 4 }, { p: [0, -6, 46], w: 0.5 }, { p: [5, -6, 55], w: 0.4 }, { p: [-5, -6, 67], w: 0.4 }, { p: [0, -6, 77], w: 0.5 }, { p: [0, -6, 84], w: 3 }, { p: [0, -6, 102], w: 4 }, { p: [0, -6, 109], w: 5 }],
  });
}

// Sobrevivência: plataforma redonda que inclina cada vez mais, com bolas caindo do céu.
function inclina(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const p1 = r() * 6, p2 = r() * 6;
  b.cyl([0, -0.5, 0], 11, 1, T.a, {
    arena: true, ice: 'semi', striped: true,
    pose: (t) => { const A = Math.min(0.3, 0.08 + Math.max(0, t) * 0.0036); return { p: [0, -0.5, 0], r: [A * Math.sin(t * 0.53 + p1), 0, A * Math.sin(t * 0.41 + p2)] }; },
  });
  b.cyl([0, -4, 0], 1.2, 6, '#555a70', { deco: 'post' });
  for (let i = 0; i < 26; i++) {
    const s0 = 6 + i * 2.5, ang = r() * 6.283, d = Math.sqrt(r()) * 9, x = Math.cos(ang) * d, z = Math.sin(ang) * d, rad = rr(r, 0.8, 1.3);
    b.ball([0, -50, 0], rad, pick(r, [T.e, T.c, T.b]), { knock: 9, pose: (t) => { const u = t - s0; if (u < 0) return null; const y = 24 - 12.5 * u * u; return y < rad - 0.2 ? null : { p: [x, y, z], r: [u * 3, 0, 0] }; } });
  }
  return finishMap(b, {
    id: 'inclina', name: 'Prato Torto', mode: 'survival', duration: 75, killY: -7, tilt: true,
    desc: 'A plataforma inclina para todos os lados e escorrega! Suba para o lado mais alto e desvie das bolas que caem.',
    spawns: spawnRing(0, 0, 0, 7), arena: { type: 'circle', r: 8.5 },
  });
}

// Sobrevivência: um rolão gigante gira sob seus pés e tem buracos.
function rolao(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const R = 8, N = 30, cy = -(R + 0.25), seg = [[-9, T.c], [-3, T.d], [3, T.b], [9, T.e]];
  const ang = (t) => { const u = Math.max(0, t); return 0.18 * u + 0.0015 * u * u; };
  for (const [xc, col] of seg) {
    for (let i = 0; i < N; i++) {
      const base = i / N * Math.PI * 2;
      const rel = mod(base - Math.PI / 2 + Math.PI, Math.PI * 2) - Math.PI, nearTop = rel > -2.4 && rel < 0.9; // sem buracos nos primeiros ~12 s
      if (!nearTop && r() < 0.16) continue;
      b.box([0, -50, 0], [6, 0.5, R * Math.PI * 2 / N + 0.05], i % 2 ? col : shadeHex(col), {
        pose: (t) => { const th = base + ang(t); const sn = Math.sin(th); if (sn < 0.15) return null; return { p: [xc, cy + R * sn, R * Math.cos(th)], r: [Math.PI / 2 - th, 0, 0] }; },
      });
    }
  }
  return finishMap(b, {
    id: 'rolao', name: 'Rolão Furado', mode: 'survival', duration: 75, killY: -9, drum: { R, cy, ang },
    desc: 'O rolão gira sem parar e cada vez mais rápido. Corra contra o giro e pule os buracos!',
    spawns: spawnGrid(0, 0, 1.5, 8, 2.6, 24).map(p => [p[0], 0.6, p[2] * 0.35]), arena: { type: 'rect', w: 22, d: 5 },
  });
}
function shadeHex(c) { const n = parseInt(c.slice(1), 16); const f = (v) => Math.max(0, Math.round(v * 0.85)); return '#' + [n >> 16, (n >> 8) & 255, n & 255].map(v => f(v).toString(16).padStart(2, '0')).join(''); }

// Zona: fique mais tempo dentro da zona brilhante.
function zoneLight(b, at, r, h) {
  b.add({ shape: 'cyl', deco: 'zonelight', size: [r * 2, h, r * 2], color: '#ffe066', pose: (t) => { const z = at(t); return { p: [z[0], z[1] + h / 2, z[2]], r: [0, 0, 0] }; } });
}
function colina(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 30, 30, T.a, { arena: true });
  walls(b, 15, T.e);
  b.cyl([0, 0.5, 0], 9, 1, T.b); b.cyl([0, 1.5, 0], 6, 1, T.c); b.cyl([0, 2.5, 0], 3.6, 1, T.d);
  b.sweeper(0, 1.45, 0, 18, rr(r, 0.5, 0.7), r() * 6, T.e, { knock: 6, th: 0.6 });
  b.sweeper(0, 2.45, 0, 11, -rr(r, 0.6, 0.8), r() * 6, T.e, { knock: 5, th: 0.5 });
  for (const [x, z] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) b.box([x, 0.25, z], [3, 0.5, 3], '#ff4fa3', { bounce: 14, pad: true });
  const at = () => [0, 3, 0, 3.3, 2.5];
  zoneLight(b, at, 3.3, 6);
  return finishMap(b, {
    id: 'colina', name: 'Rei do Morro', mode: 'zone', duration: 60, killY: -6, zoneAt: at,
    desc: 'Fique no topo do morro, dentro da zona brilhante! Quem somar mais tempo lá se classifica. Empurre os outros!',
    spawns: spawnRing(0, 0, 0, 12.5), arena: { type: 'rect', w: 28, d: 28 },
  });
}
function holofote(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 28, 28, T.a, { arena: true });
  walls(b, 14, T.e);
  for (let k = 0; k < 7; k++) b.cyl([rr(r, -10, 10), 0.8, rr(r, -10, 10)], 0.8, 1.6, T.c, { knock: 7, bumper: true });
  for (let k = 0; k < 5; k++) b.box([rr(r, -10, 10), 0.6, rr(r, -10, 10)], [2, 1.2, 2], T.b);
  const p1 = r() * 6, p2 = r() * 6;
  const at = (t) => [9 * Math.sin(0.21 * t + p1), 0, 9 * Math.sin(0.29 * t + p2), 3.2, 3];
  zoneLight(b, at, 3.2, 10);
  return finishMap(b, {
    id: 'holofote', name: 'Holofote', mode: 'zone', duration: 60, killY: -6, zoneAt: at,
    desc: 'Um holofote passeia pela arena. Fique dentro da luz o máximo que puder!',
    spawns: spawnRing(0, 0, 0, 10), arena: { type: 'rect', w: 26, d: 26 },
  });
}

// Final: só existe uma coroa. Quem estiver com ela no fim vence.
function coroa(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 30, 30, T.a, { arena: true });
  walls(b, 15, T.e);
  b.plat(0, 2.5, 0, 8, 8, T.c);
  const ra = Math.atan2(2.5, 6);
  b.box([0, 0.8, 7], [4, 1, 6.5], T.c, { r: [ra, 0, 0] }); b.box([0, 0.8, -7], [4, 1, 6.5], T.c, { r: [-ra, 0, 0] });
  b.box([7, 0.8, 0], [6.5, 1, 4], T.c, { r: [0, 0, -ra] }); b.box([-7, 0.8, 0], [6.5, 1, 4], T.c, { r: [0, 0, ra] });
  for (const [x, z] of [[-11, -11], [11, -11], [-11, 11], [11, 11]]) b.box([x, 0.25, z], [3, 0.5, 3], '#ff4fa3', { bounce: 15, pad: true });
  for (let k = 0; k < 6; k++) { const x = rr(r, -12, 12), z = rr(r, -12, 12); if (Math.abs(x) < 9 && Math.abs(z) < 9) continue; b.box([x, 0.75, z], [1.6, 1.5, 1.6], T.b); }
  b.sweeper(0, 0.45, 0, 28, rr(r, 0.45, 0.65), r() * 6, T.e, { knock: 6, th: 0.6 });
  return finishMap(b, {
    id: 'coroa', name: 'Coroa Fujona', mode: 'final', finalType: 'hunt', duration: 90, killY: -6,
    desc: 'Só existe uma coroa! Agarre quem está com ela para roubá-la. Quem estiver com a coroa quando o tempo acabar vence!',
    spawns: spawnRing(0, 0, 0, 12), arena: { type: 'rect', w: 28, d: 28 },
  });
}

export const MAPS = {
  ladeira, penhasco, esteira, catracas,
  varredor: (s) => varredor(s), azulejos: (s) => azulejos(s), chuva,
  bandeira, pintura,
  torre, 'varredor-final': (s) => varredor(s, { final: true }), 'azulejos-final': (s) => azulejos(s, { final: true }),
  morro: (s) => morro(s), 'morro-final': (s) => morro(s, { final: true }), portas, gangorra, paredao, corcerta, ilhas,
  trilha, portoes, ventania, gelo, inclina, rolao, colina, holofote, coroa,
};
export const POOLS = {
  race: ['ladeira', 'penhasco', 'esteira', 'catracas', 'morro', 'portas', 'gangorra', 'trilha', 'portoes', 'ventania', 'gelo'],
  survival: ['varredor', 'azulejos', 'chuva', 'paredao', 'corcerta', 'inclina', 'rolao'],
  hunt: ['bandeira', 'ilhas'],
  zone: ['colina', 'holofote'],
  team: ['pintura'],
  final: ['torre', 'varredor-final', 'azulejos-final', 'morro-final', 'coroa'],
};
export function buildMap(id, seed) { return MAPS[id](seed); }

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

// Rampa reta centrada em x=0, de (z0,y0) a (z1,y1), com grades laterais opcionais.
function rampR(b, T, z0, y0, z1, y1, w, col, opt = {}) {
  const { rails = true, ...o } = opt;
  const a = Math.atan2(y1 - y0, z1 - z0), L = Math.hypot(z1 - z0, y1 - y0);
  b.box([0, (y0 + y1) / 2 - 0.5 * Math.cos(a), (z0 + z1) / 2 + 0.5 * Math.sin(a)], [w, 1, L + 0.6], col, { r: [-a, 0, 0], ...o });
  if (rails) for (const sx of [-1, 1]) b.box([sx * (w / 2 + 0.2), (y0 + y1) / 2 + 0.2, (z0 + z1) / 2], [0.4, 0.8, L], T.e, { r: [-a, 0, 0] });
}
// Empurradores que entram pelas laterais de uma rampa e vão até o meio.
function rampPushers(b, r, T, z0, y0, z1, y1, w, zs, P0 = 2.2, P1 = 3.2) {
  const a = Math.atan2(y1 - y0, z1 - z0), A = w / 2;
  zs.forEach((z, k) => {
    const yy = y0 + (z - z0) / (z1 - z0) * (y1 - y0) + 0.9, side = k % 2 ? 1 : -1, P = rr(r, P0, P1), ph = r() * P;
    b.box([0, yy, z], [4, 1.6, 1.6], T.e, {
      knock: 8, striped: true,
      pose: (t) => { const u = mod(t + ph, P) / P, e = u < 0.2 ? u / 0.2 : u < 0.5 ? 1 : u < 0.75 ? 1 - (u - 0.5) / 0.25 : 0; return { p: [side * A * (1 - e), yy, z], r: [-a, 0, 0] }; },
    });
  });
}
// Fileira de plataformas que vão e voltam no eixo x (o bot espera a hora de pular).
function movers(b, r, T, zs, top, w, d, A0, A1, P0, P1, path) {
  zs.forEach((z, i) => {
    const A = rr(r, A0, A1), wv = 2 * Math.PI / rr(r, P0, P1), ph = r() * 6.28;
    b.box([0, top - 0.5, z], [w, 1, d], i % 2 ? T.c : T.d, { pose: (t) => ({ p: [A * Math.sin(wv * t + ph), top - 0.5, z], r: [0, 0, 0] }) });
    path.push({ p: [0, top, z], w: 0, wait: true });
  });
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
  const nb = 8 + Math.floor(r() * 3), lanes = [-7, -3.5, 0, 3.5, 7];
  for (let i = 0; i < nb; i++) {
    const rad = rr(r, 1.1, 1.5), lane = pick(r, lanes) + rr(r, -1, 1), P = rr(r, 6.5, 9.5), ph = rr(r, 0, P), spd = rr(r, 8.5, 11);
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
  const ws = rr(r, 1.3, 1.8) * (r() < 0.5 ? 1 : -1), ph = r() * 3;
  b.cyl([0, 13, 79], 0.8, 2, '#555a70');
  b.sweeper(0, 12.55, 79, 18, ws, ph, T.e);
  b.sweeper(0, 12.55, 79, 18, ws, ph + Math.PI / 2, T.e);
  b.box([0, 11.75, 88], [20, 0.5, 6], '#ff4fa3', { bounce: 19, pad: true });
  b.plat(0, 17, 100, 20, 14, T.b);
  b.checkpoint(2, 0, 17, 97, 20, 4);
  // 2º ato: segunda ladeira, mais estreita, com bolas e empurradores
  rampR(b, T, 107, 17, 157, 27, 16, T.a);
  rampBalls(b, r, -6.5, 6.5, 157, 27, 107, 17, 7, [T.c, T.e, T.b], 8, 10.5, { lanes: [-5.5, -1.8, 1.8, 5.5], P0: 6.5, P1: 9.5 });
  rampPushers(b, r, T, 107, 17, 157, 27, 16, [122, 137], 2.4, 3.4);
  b.plat(0, 27, 164, 20, 14, T.b);
  b.checkpoint(3, 0, 27, 160, 20, 3);
  const ws2 = rr(r, 1.4, 1.9) * (r() < 0.5 ? 1 : -1), ph2 = r() * 3;
  b.cyl([0, 28, 165], 0.8, 2, '#555a70');
  for (let j = 0; j < 2; j++) b.sweeper(0, 27.55, 165, 18, ws2, ph2 + j * Math.PI / 2, T.e);
  const path = [{ p: [0, 0, 4], w: 6 }, { p: [0, 1, 12], w: 7 }, { p: [0, 6, 38], w: 7 }, { p: [0, 12, 68], w: 6 }, { p: [0, 12, 76], w: 7 }, { p: [0, 12, 86], w: 6 }, { p: [0, 17, 99], w: 6 },
    { p: [0, 17, 108], w: 5 }, { p: [0, 22, 132], w: 5 }, { p: [0, 27, 158], w: 5 }, { p: [0, 27, 170], w: 3 }];
  movers(b, r, T, [176, 182, 188, 194, 200], 27, 6, 5.2, 1.5, 2.6, 4.5, 6, path);
  b.plat(0, 27, 210, 18, 12, T.d);
  b.finish(0, 27, 212, 18);
  path.push({ p: [0, 27, 213], w: 5 });
  return finishMap(b, {
    id: 'ladeira', name: 'Ladeira dos Rolos', mode: 'race', duration: 280, killY: -12,
    desc: 'Duas ladeiras de bolas gigantes, varredores, camas elásticas e plataformas que fogem de você. Chegue lá em cima!',
    spawns: spawnGrid(0, 0, 3, 6, 1.7), cps: [[0, 7.2, 38, 12, 3], [0, 12.6, 72, 14, 2], [0, 17.6, 97, 14, 2], [0, 27.6, 160, 14, 1.5]], path,
  });
}

function penhasco(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 18, 12, T.b);
  b.plat(0, 0, 26, 9, 40, T.a);
  for (let i = 0; i < 4; i++) {
    const z = 12 + i * 8.5;
    b.pendulum(0, 9, z, 8, rr(r, 0.95, 1.15), rr(r, 2.4, 3.4), r() * 6.28, T.e, 8);
    b.box([0, 9, z], [12, 0.4, 0.4], '#555a70', { deco: 'beam' });
  }
  b.plat(0, 0, 51, 14, 10, T.b);
  b.checkpoint(0, 0, 0, 49, 14, 4);
  const path = [{ p: [0, 0, 5], w: 2 }, { p: [0, 0, 44], w: 2 }, { p: [0, 0, 53], w: 2 }];
  movers(b, r, T, [59, 65, 71, 77, 83], 0, 6, 5, 2.6, 3.8, 3.8, 5.5, path);
  b.plat(0, 0, 92, 16, 12, T.b);
  b.checkpoint(1, 0, 0, 90, 16, 4);
  path.push({ p: [0, 0, 90], w: 4 });
  const disc = (z, w, ph, arms) => {
    b.cyl([0, -0.5, z], 4.2, 1, T.d, { pose: (t) => ({ p: [0, -0.5, z], r: [0, w * t + ph, 0] }), disc: true });
    for (let k = 0; k < arms; k++) b.box([0, 0.6, z], [8, 1.2, 0.6], T.e, { striped: true, pose: (t) => ({ p: [0, 0.45, z], r: [0, w * t + ph + k * Math.PI / arms, 0] }) });
    path.push({ p: [0, 0, z], w: 1.5 });
  };
  for (let i = 0; i < 4; i++) disc(103 + i * 9, rr(r, 0.8, 1.25) * (i % 2 ? -1 : 1), r() * 6, 1);
  b.plat(0, 0, 141, 16, 12, T.b);
  b.checkpoint(2, 0, 0, 139, 16, 4);
  path.push({ p: [0, 0, 139], w: 4 });
  // 2º ato: ponte fininha com pêndulos rápidos, elevadores e discos em cruz
  b.plat(0, 0, 170, 6, 46, T.a);
  for (let i = 0; i < 4; i++) {
    const z = 155 + i * 9.5;
    b.pendulum(0, 9, z, 8, rr(r, 1, 1.15), rr(r, 2.3, 3), r() * 6.28, T.e, 9);
    b.box([0, 9, z], [12, 0.4, 0.4], '#555a70', { deco: 'beam' });
  }
  path.push({ p: [0, 0, 148], w: 0.8 }, { p: [0, 0, 192], w: 0.8 });
  b.plat(0, 0, 198, 14, 10, T.b);
  b.checkpoint(3, 0, 0, 197, 14, 4);
  path.push({ p: [0, 0, 198], w: 3 });
  for (let i = 0; i < 4; i++) {
    const z = 207 + i * 6, A = rr(r, 1.2, 2.2), P = rr(r, 3.6, 5), ph = r() * 6.28, B = rr(r, 0.6, 1.1);
    b.box([0, -0.5, z], [5, 1, 5], i % 2 ? T.c : T.d, { pose: (t) => { const s = 2 * Math.PI * t / P + ph; return { p: [A * Math.sin(s), -0.5 + B * Math.sin(s * 1.7), z], r: [0, 0, 0] }; } });
    path.push({ p: [0, 0, z], w: 0, wait: true });
  }
  b.plat(0, 0, 234, 16, 8, T.b);
  for (let i = 0; i < 2; i++) disc(242.5 + i * 9, rr(r, 1, 1.4) * (i % 2 ? -1 : 1), r() * 6, 2);
  b.plat(0, 0, 263, 16, 12, T.d);
  b.finish(0, 0, 266, 16);
  path.push({ p: [0, 0, 267], w: 5 });
  return finishMap(b, {
    id: 'penhasco', name: 'Pêndulos do Penhasco', mode: 'race', duration: 300, killY: -12,
    desc: 'Pontes cada vez mais finas sob pêndulos, plataformas que fogem, elevadores tortos e discos com varredores em cruz!',
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 0.6, 50, 10, 2], [0, 0.6, 90, 12, 2], [0, 0.6, 139, 12, 2], [0, 0.6, 197, 10, 2]], path,
  });
}

function esteira(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 16, 12, T.b);
  const cs = rr(r, 3.4, 4.6);
  b.plat(0, 0, 21, 14, 30, '#4a4f6a', { conveyor: [0, 0, -cs], belt: true });
  const piston = (z, side, top, reach, P0, P1) => {
    const P = rr(r, P0, P1), ph = r() * P;
    b.box([side * reach, top + 0.8, z], [5, 1.6, 2.2], T.e, {
      knock: 7, striped: true,
      pose: (t) => { const s = mod(t + ph, P) / P; const e = s < 0.15 ? s / 0.15 : s < 0.45 ? 1 : s < 0.7 ? 1 - (s - 0.45) / 0.25 : 0; return { p: [side * (reach - (reach - 2) * e), top + 0.8, z], r: [0, 0, 0] }; },
    });
    b.box([side * (reach + 3), top + 0.8, z], [1, 3, 3], '#555a70');
  };
  for (let k = 0; k < 5; k++) piston(9 + k * 6, (k + (r() < 0.5 ? 0 : 1)) % 2 ? 1 : -1, 0, 9.5, 1.6, 2.6);
  b.plat(0, 0, 41, 16, 10, T.b);
  b.checkpoint(0, 0, 0, 39, 16, 4);
  b.plat(0, 0, 65, 22, 38, T.a);
  for (let i = 0; i < 3; i++) {
    const z = 52 + i * 9, sp = rr(r, 1.5, 2.1) * (i % 2 ? -1 : 1), ph = r() * 6;
    b.cyl([0, 0.8, z], 0.7, 1.6, '#555a70');
    b.sweeper(0, 0.45, z, 20, sp, ph, T.e, { knock: 9 });
  }
  b.checkpoint(1, 0, 0, 76, 22, 3);
  const rise = 1.35;
  for (let i = 0; i < 3; i++) {
    const z = 88 + i * 6, top = rise * (i + 1), A = rr(r, 2, 3.5), w = rr(r, 0.9, 1.5), ph = r() * 6;
    b.box([0, top - 0.5, z], [9, 1, 4], T.c, { pose: (t) => ({ p: [A * Math.sin(w * t + ph), top - 0.5, z], r: [0, 0, 0] }) });
  }
  const top = rise * 4;
  b.plat(0, top, 110, 16, 12, T.d);
  b.checkpoint(2, 0, top, 108, 16, 4);
  // 2º ato: esteiras que jogam para os lados (e pistões empurrando junto), depois esteira contra com varredores
  const side1 = r() < 0.5 ? 1 : -1;
  for (const [z, sd] of [[124, side1], [139, -side1]]) {
    // caixa girada: o "z" local vira o x do mundo, então a faixa anda de lado
    b.box([0, top - 0.5, z], [15, 1, 9], '#4a4f6a', { r: [0, sd > 0 ? -Math.PI / 2 : Math.PI / 2, 0], conveyor: [sd > 0 ? -1.6 : 1.6, 0, -2.6], belt: true });
    for (const dz of [-3.5, 3.5]) piston(z + dz, -sd, top, 7.5, 2.2, 3.2);
  }
  b.plat(0, top, 151.5, 16, 10, T.b);
  b.checkpoint(3, 0, top, 150, 16, 4);
  b.plat(0, top, 172, 16, 30, '#4a4f6a', { conveyor: [0, 0, -cs * 1.1], belt: true });
  for (const z of [164, 180]) {
    b.cyl([0, top + 0.8, z], 0.7, 1.6, '#555a70');
    b.sweeper(0, top + 0.45, z, 15, rr(r, 1.4, 1.9) * (r() < 0.5 ? 1 : -1), r() * 6, T.e, { knock: 9 });
  }
  b.plat(0, top, 194, 16, 12, T.d);
  b.finish(0, top, 197, 16);
  return finishMap(b, {
    id: 'esteira', name: 'Esteira Maluca', mode: 'race', duration: 260, killY: -12,
    desc: 'Corra contra a esteira, fuja dos pistões e dos varredores, suba a escadaria e aguente as esteiras que jogam você para fora!',
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 0.6, 40, 12, 2], [0, 0.6, 77, 16, 1], [0, top + 0.6, 108, 12, 2], [0, top + 0.6, 150, 12, 2]],
    path: [{ p: [0, 0, 5], w: 4 }, { p: [0, 0, 35], w: 3 }, { p: [0, 0, 46], w: 6 }, { p: [0, 0, 78], w: 6 }, { p: [0, 0, 84], w: 2 }, { p: [0, 1.35, 88], w: 0, wait: true }, { p: [0, 2.7, 94], w: 0, wait: true }, { p: [0, 4, 100], w: 0, wait: true }, { p: [0, top, 110], w: 5 },
      { p: [0, top, 118], w: 1.5 }, { p: [0, top, 131], w: 1 }, { p: [0, top, 145], w: 1 }, { p: [0, top, 150], w: 4 }, { p: [0, top, 158], w: 4 }, { p: [0, top, 186], w: 4 }, { p: [0, top, 198], w: 5 }],
  });
}

function catracas(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 22, 12, T.b);
  b.plat(0, 0, 35, 24, 58, T.a);
  const turn = (x, z, len, arms, w) => {
    const ph = r() * 6;
    b.cyl([x, 0.8, z], 0.5, 1.6, '#555a70');
    for (let k = 0; k < arms; k++) { const off = k * Math.PI / arms; b.box([x, 0.6, z], [len, 1.2, 0.5], T.c, { pose: (t) => ({ p: [x, 0.6, z], r: [0, w * t + ph + off, 0] }) }); }
  };
  for (let row = 0; row < 5; row++) {
    const z = 14 + row * 10;
    for (let k = 0; k < 3; k++) turn((k - 1) * 7.5 + rr(r, -1, 1), z, 7, 2, rr(r, 1.6, 2.5) * (r() < 0.5 ? 1 : -1));
    if (row < 4) for (let k = 0; k < 4; k++) b.cyl([rr(r, -10, 10), 0.8, z + 5], 0.9, 1.6, T.e, { knock: 11, bumper: true });
  }
  b.checkpoint(0, 0, 0, 61, 24, 4);
  const tilts = (zs, w, d, a0, a1, path) => zs.forEach((z, i) => {
    const amp = rr(r, a0, a1), wv = rr(r, 1.1, 1.7), ph = r() * 6, both = r() < 0.5;
    b.box([0, -0.5, z], [w, 1, d], i % 2 ? T.c : T.d, { pose: (t) => ({ p: [0, -0.5, z], r: both ? [amp * 0.5 * Math.sin(wv * t * 1.3 + ph), 0, amp * Math.sin(wv * t + ph)] : [0, 0, amp * Math.sin(wv * t + ph)] }) });
    path.push({ p: [0, 0, z], w: 1.5 });
  });
  const path = [{ p: [0, 0, 5], w: 8 }, { p: [0, 0, 19], w: 8 }, { p: [0, 0, 29], w: 8 }, { p: [0, 0, 39], w: 8 }, { p: [0, 0, 49], w: 8 }, { p: [0, 0, 59], w: 7 }, { p: [0, 0, 63], w: 3 }];
  tilts([70, 78, 86, 94, 102], 7, 6, 0.32, 0.45, path);
  b.plat(0, 0, 112, 18, 10, T.b);
  b.checkpoint(1, 0, 0, 110, 18, 4);
  path.push({ p: [0, 0, 110], w: 4 });
  // 2º ato: catracas gigantes de seis pás numa ponte mais estreita, e basculantes que balançam nos dois eixos
  b.plat(0, 0, 140, 16, 46, T.a);
  for (let row = 0; row < 4; row++) {
    const z = 124 + row * 11;
    for (const x of [-4, 4]) turn(x, z, 7.6, 3, rr(r, 1.8, 2.6) * (r() < 0.5 ? 1 : -1));
    if (row < 3) for (let k = 0; k < 3; k++) b.cyl([rr(r, -6.5, 6.5), 0.8, z + 5.5], 0.8, 1.6, T.e, { knock: 11, bumper: true });
    path.push({ p: [0, 0, z - 4], w: 5 });
  }
  b.plat(0, 0, 168, 18, 10, T.b);
  b.checkpoint(2, 0, 0, 167, 18, 4);
  path.push({ p: [0, 0, 167], w: 4 });
  tilts([178, 185.5, 193, 200.5, 208], 5, 5.5, 0.36, 0.5, path);
  b.plat(0, 0, 216, 18, 12, T.d);
  b.finish(0, 0, 219, 18);
  path.push({ p: [0, 0, 220], w: 5 });
  return finishMap(b, {
    id: 'catracas', name: 'Selva de Catracas', mode: 'race', duration: 240, killY: -12,
    desc: 'Passe pelo campo de catracas e para-choques, encare as catracas gigantes e equilibre-se nas basculantes cada vez menores!',
    spawns: spawnGrid(0, 0, 4, 7, 1.6), cps: [[0, 0.6, 61, 14, 2], [0, 0.6, 110, 14, 2], [0, 0.6, 167, 14, 2]], path,
  });
}

// ------------------------------------------------------------ SOBREVIVÊNCIA
function varredor(seed, opts = {}) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.cyl([0, -0.5, 0], 13, 1, T.a, { arena: true });
  b.cyl([0, 1.5, 0], 1.4, 3, '#555a70');
  const sp = rr(r, 0.75, 0.95) * (r() < 0.5 ? 1 : -1), acc = opts.final ? 0.0075 : 0.0068;
  const ph = r() * 6;
  const angLow = (t) => sp * t + Math.sign(sp) * acc * Math.max(0, t) ** 2 + ph;
  const low = b.box([0, 0.45, 0], [12, 0.8, 0.9], T.e, { knock: 7, striped: true });
  low.pose = (t) => { const a = angLow(t); return { p: [Math.cos(a) * 7.2, 0.45, -Math.sin(a) * 7.2], r: [0, a, 0] }; };
  const high = b.box([0, 2, 0], [12, 0.8, 0.9], T.c, { knock: 7, striped: true });
  high.pose = (t) => { const a = angLow(t) * 0.8 + Math.PI; return { p: [Math.cos(a) * 7.2, 2, -Math.sin(a) * 7.2], r: [0, a, 0] }; };
  // Depois de um tempo entra uma terceira barra, baixa e no sentido contrário, perto do centro.
  const t3 = opts.final ? 35 : 25, inner = b.box([0, -50, 0], [5.5, 0.7, 0.8], T.b, { knock: 7, striped: true });
  inner.pose = (t) => { if (t < t3) return null; const a = -angLow(t) * 1.15 + ph; return { p: [Math.cos(a) * 4.4, 0.4, -Math.sin(a) * 4.4], r: [0, a, 0] }; };
  return finishMap(b, {
    id: opts.final ? 'varredor-final' : 'varredor', name: opts.final ? 'Varredor Final' : 'Varredor Duplo', mode: opts.final ? 'final' : 'survival', finalType: 'survival',
    duration: opts.final ? 300 : 110, killY: -6,
    desc: 'Pule a barra baixa, não pule quando a alta passar — e cuidado com a terceira barra que aparece no meio. Quem cair na gosma está fora!' + (opts.final ? ' A velocidade só aumenta. O último de pé leva a coroa!' : ''),
    spawns: spawnRing(0, 0, 0, 10.5), arena: { type: 'circle', r: 11.5, y: 0 },
  });
}

function azulejos(seed, opts = {}) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const layers = opts.final ? 4 : 3, N = opts.final ? 11 : 12, S = 3.3;
  const cols = [T.a, T.c, T.d];
  for (let L = 0; L < layers; L++) {
    const y = -L * 7;
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      if (L > 0 && r() < 0.08) continue;
      const x = (i - (N - 1) / 2) * S, z = (j - (N - 1) / 2) * S;
      b.box([x, y - 0.3, z], [3.1, 0.6, 3.1], cols[L % 3], { crumble: true, layer: L });
    }
  }
  const half = (N - 1) / 2 * S;
  return finishMap(b, {
    id: opts.final ? 'azulejos-final' : 'azulejos', name: opts.final ? 'Azulejo Final' : 'Chão Traiçoeiro', mode: opts.final ? 'final' : 'survival', finalType: 'survival',
    duration: opts.final ? 300 : 120, killY: -(layers - 1) * 7 - 8,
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
  const slots = 46;
  for (let i = 0; i < slots; i++) {
    const dir = Math.floor(r() * 4), lane = rr(r, -11, 11), rad = i > 22 ? rr(r, 1.4, 2.1) : rr(r, 0.8, 1.15);
    const spd = rr(r, 10, 16), P = rr(r, 3.6, 6.5), ph = rr(r, 0, P), start = i * 1.8;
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
    id: 'chuva', name: 'Chuva de Bolas', mode: 'survival', duration: 100, killY: -6,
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
  b.sweeper(0, 5.45, 33, 15, rr(r, 1.2, 1.7), r() * 6, T.e, { knock: 9 });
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
  b.plat(0, 15.5, 104, 10, 8, T.b);
  b.checkpoint(3, 0, 15.5, 103, 10, 3);
  // Topo da torre: elevadores em escada, um varredor rápido e uma viga fina sob pêndulos
  const lifts = [];
  for (let i = 0; i < 4; i++) {
    const z = 113 + i * 6, base = 16.4 + i * 1.6, P = rr(r, 3.2, 4.4), ph = r() * 6;
    b.box([0, base, z], [5, 1, 5], i % 2 ? T.c : T.d, { pose: (t) => ({ p: [0, base - 0.5 + 2 * Math.sin(2 * Math.PI * t / P + ph), z], r: [0, 0, 0] }) });
    lifts.push({ p: [0, base, z], w: 0, wait: true });
  }
  b.plat(0, 23, 142, 14, 10, T.b);
  b.checkpoint(4, 0, 23, 139, 14, 3);
  b.cyl([0, 24, 143], 0.7, 2, '#555a70');
  b.sweeper(0, 23.45, 143, 13, rr(r, 1.5, 2) * (r() < 0.5 ? 1 : -1), r() * 6, T.e, { knock: 9 });
  b.plat(0, 23, 158, 4.5, 22, T.a);
  for (let i = 0; i < 3; i++) b.pendulum(0, 32, 151 + i * 7, 8, 1.05, rr(r, 2.2, 3), r() * 6, T.e);
  b.plat(0, 23, 174, 10, 10, T.d);
  b.zone([0, 24.6, 176], [2.6, 2.6, 2.6], 'crown');
  b.add({ shape: 'box', deco: 'crown', p: [0, 24.8, 176], size: [1.5, 1, 1.5], color: '#ffd23f' });
  return finishMap(b, {
    id: 'torre', name: 'Torre da Coroa', mode: 'final', finalType: 'race', duration: 300, killY: -12,
    desc: 'Escale a torre até o topo: pêndulos, elevadores, varredores e uma viga fininha. O primeiro a pegar a coroa vence!',
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 5.6, 29, 10, 2], [0, 10.6, 61, 10, 2], [0, 10.6, 88, 6, 1], [0, 16.1, 103, 6, 1.5], [0, 23.6, 139, 10, 1.5]],
    path: [{ p: [0, 0, 5], w: 6 }, { p: [0, 2, 16], w: 4 }, { p: [0, 5, 28], w: 5 }, { p: [0, 5, 37], w: 5 }, { p: [0, 6, 42], w: 0, wait: true }, { p: [0, 7, 48], w: 0, wait: true }, { p: [0, 8, 54], w: 0, wait: true }, { p: [0, 10, 62], w: 4 }, { p: [0, 10, 70], w: 1 }, { p: [0, 10, 86], w: 1 }, { p: [0, 10, 95], w: 2 }, { p: [0, 15.5, 103], w: 2 },
      ...lifts, { p: [0, 23, 139], w: 3 }, { p: [0, 23, 148], w: 0.8 }, { p: [0, 23, 168], w: 0.8 }, { p: [0, 23, 176], w: 0 }],
  });
}


// ------------------------------------------------------------ MAPAS NOVOS
// Bolas rolando por uma rampa reta (do alto zTop/yTop até zBot/yBot, em qualquer sentido de z).
function rampBalls(b, r, x0, x1, zTop, yTop, zBot, yBot, n, colors, spd0 = 6, spd1 = 9, opt = {}) {
  const L = Math.hypot(zBot - zTop, yBot - yTop), uz = (zBot - zTop) / L, uy = (yBot - yTop) / L;
  const nzz = -uy * Math.sign(uz), ny = Math.abs(uz); // normal da rampa, apontando para cima
  for (let i = 0; i < n; i++) {
    const lanes = opt.lanes, rad = rr(r, 0.9, 1.25), x = lanes ? pick(r, lanes) + rr(r, -0.6, 0.6) : rr(r, x0, x1), P = rr(r, opt.P0 || 5, opt.P1 || 8), ph = rr(r, 0, P), spd = rr(r, spd0, spd1);
    b.ball([0, -50, 0], rad, pick(r, colors), {
      knock: 11, ballSpin: true,
      pose: (t) => {
        const d = mod(t + ph, P) * spd;
        if (d > L + 2) return null;
        const k = Math.min(d, L);
        return { p: [x, yTop + uy * k + ny * rad, zTop + uz * k + nzz * rad], r: [Math.sign(uz) * d / rad, 0, 0] };
      },
    });
  }
}

// Corrida: subir o morro enquanto a gosma sobe.
function morro(seed, opts = {}) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 20, 12, T.b);
  rampR(b, T, 6, 0, 34, 8, 14, T.a);
  rampBalls(b, r, -5.5, 5.5, 34, 8, 6, 0, 7, [T.c, T.e], 6.5, 9.5);
  b.plat(0, 8, 39, 16, 10, T.b);
  b.checkpoint(0, 0, 8, 37, 16, 4);
  for (let k = 0; k < 3; k++) b.cyl([rr(r, -5, 5), 8.8, 37 + k * 2.5], 0.8, 1.6, T.e, { knock: 9, bumper: true });
  const path = [{ p: [0, 0, 5], w: 5 }, { p: [0, 4, 20], w: 5 }, { p: [0, 8, 36], w: 5 }, { p: [0, 8, 42], w: 4 }];
  // Degraus flutuantes subindo em zigue-zague
  const stairs = (n, y0, z0, dz, w, d, x0, x1) => {
    for (let i = 0; i < n; i++) {
      const x = (i % 2 ? 1 : -1) * rr(r, x0, x1), top = y0 + (i + 1) * 1.15, z = z0 + i * dz;
      b.plat(x, top, z, w, d, i % 2 ? T.c : T.d);
      path.push({ p: [x, 0, z], w: 0.6, wait: true });
    }
    return y0 + n * 1.15 + 1;
  };
  const topB = stairs(6, 8, 47, 4.2, 5, 4.2, 1.5, 3.5);
  b.plat(0, topB, 76, 16, 9, T.b);
  b.checkpoint(1, 0, topB, 74, 16, 4);
  path.push({ p: [0, topB, 74], w: 4 }, { p: [0, topB, 80], w: 3 });
  // Rampa com empurradores laterais
  rampR(b, T, 80.5, topB, 104, topB + 7, 14, T.a);
  rampPushers(b, r, T, 80.5, topB, 104, topB + 7, 14, [85, 90, 95, 100], 2, 2.9);
  const topC = topB + 7;
  b.plat(0, topC, 111, 16, 12, T.b);
  b.checkpoint(2, 0, topC, 109, 16, 4);
  path.push({ p: [0, topC, 104], w: 3 }, { p: [0, topC, 110], w: 4 });
  // 2º ato: degraus menores e mais espaçados, e a última rampa com bolas e empurradores
  const topD = stairs(6, topC, 121, 4.4, 4.4, 3.8, 1.2, 2.6);
  b.plat(0, topD, 151, 16, 10, T.b);
  b.checkpoint(3, 0, topD, 149, 16, 4);
  path.push({ p: [0, topD, 149], w: 4 }, { p: [0, topD, 155], w: 3 });
  rampR(b, T, 156, topD, 184, topD + 8, 13, T.a);
  rampBalls(b, r, -5, 5, 184, topD + 8, 156, topD, 5, [T.c, T.e], 6.5, 9, { lanes: [-4.2, 0, 4.2], P0: 6, P1: 9 });
  rampPushers(b, r, T, 156, topD, 184, topD + 8, 13, [163, 171, 179], 2.2, 3.1);
  const topE = topD + 8;
  b.plat(0, topE, 191, 16, 12, T.d);
  path.push({ p: [0, topE, 184], w: 3 });
  const id = opts.final ? 'morro-final' : 'morro';
  if (opts.final) {
    b.zone([0, topE + 1.6, 193], [2.6, 2.6, 2.6], 'crown');
    b.add({ shape: 'box', deco: 'crown', p: [0, topE + 1.8, 193], size: [1.5, 1, 1.5], color: '#ffd23f' });
    path.push({ p: [0, topE, 193], w: 0 });
  } else { b.finish(0, topE, 193, 16); path.push({ p: [0, topE, 195], w: 5 }); }
  return finishMap(b, {
    id, name: opts.final ? 'Cume da Coroa' : 'Morro do Melado', mode: opts.final ? 'final' : 'race', finalType: opts.final ? 'race' : undefined,
    duration: opts.final ? 300 : 280, killY: -12, killRise: { from: 15, rate: opts.final ? 0.18 : 0.15, max: 24 },
    crownY: topE + 1.8,
    desc: 'Suba o morro antes que o melado te alcance! Ele sobe sem parar, mais alto do que nunca — não fique para trás.' + (opts.final ? ' Quem pegar a coroa no topo vence!' : ''),
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 8.6, 37, 12, 2], [0, topB + 0.6, 74, 12, 2], [0, topC + 0.6, 109, 12, 2], [0, topD + 0.6, 149, 12, 2]], path,
  });
}

// Corrida: fileiras de portas — umas abrem ao passar, outras são parede.
function portas(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 22, 12, T.b);
  const cols = 6, W = 3.4, path = [{ p: [0, 0, 6], w: 6 }];
  const doorRow = (z, nOpen) => {
    const order = [...Array(cols).keys()].sort(() => r() - 0.5).slice(0, nOpen);
    const col = pick(r, [T.c, T.d, T.e]);
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * W, fake = order.includes(i);
      b.box([x, 1.9, z], [W - 0.15, 3.8, 0.7], col, fake ? { deco: 'door' } : { door: true });
    }
    for (const sx of [-1, 1]) b.box([sx * (cols * W / 2 + 0.2), 2, z], [0.6, 4.4, 1.1], '#555a70');
    const fx = (order[Math.floor(r() * order.length)] - (cols - 1) / 2) * W;
    path.push({ p: [fx, 0, z - 2.5], w: 0.5 }, { p: [fx, 0, z + 1], w: 0.6 });
  };
  b.plat(0, 0, 46, 22, 80, T.a);
  for (let k = 0; k < 7; k++) {
    const z = 12 + k * 10;
    doorRow(z, k < 1 ? 3 : k < 4 ? 2 : 1);
    if (k > 0 && k < 6) for (let i = 0; i < 2; i++) b.cyl([rr(r, -8, 8), 0.8, z + 5], 0.8, 1.6, T.e, { knock: 9, bumper: true });
    if (k === 3) b.checkpoint(0, 0, 0, z + 4, 22, 3);
  }
  b.checkpoint(1, 0, 0, 81, 22, 3);
  path.push({ p: [0, 0, 81], w: 5 });
  // 2º ato: varredores e mais fileiras de uma porta só, numa ponte com bordas abertas
  b.plat(0, 0, 121, 22, 70, T.a);
  for (const z of [93, 106]) {
    b.cyl([0, 0.8, z], 0.7, 1.6, '#555a70');
    b.sweeper(0, 0.45, z, 20, rr(r, 1.3, 1.8) * (r() < 0.5 ? 1 : -1), r() * 6, T.e, { knock: 10 });
    path.push({ p: [0, 0, z - 5], w: 5 }, { p: [0, 0, z + 5], w: 5 });
  }
  b.checkpoint(2, 0, 0, 115, 22, 3);
  path.push({ p: [0, 0, 115], w: 5 });
  for (let k = 0; k < 4; k++) {
    const z = 121 + k * 9;
    doorRow(z, 1);
    if (k < 3) b.cyl([rr(r, -8, 8), 0.8, z + 4.5], 0.8, 1.6, T.e, { knock: 9, bumper: true });
  }
  b.plat(0, 0, 163, 16, 14, T.d);
  b.finish(0, 0, 165, 16);
  path.push({ p: [0, 0, 166], w: 5 });
  return finishMap(b, {
    id: 'portas', name: 'Portas da Sorte', mode: 'race', duration: 240, killY: -10,
    desc: 'Onze fileiras de portas: umas se abrem, as outras são parede — e no fim só uma por fileira abre. Arrisque ou siga quem já descobriu!',
    spawns: spawnGrid(0, 0, 3, 7, 1.6), cps: [[0, 0.6, 46, 16, 2], [0, 0.6, 81, 16, 2], [0, 0.6, 115, 16, 2]], path,
  });
}

// Corrida: gangorras que balançam e rolos que giram sob seus pés.
function gangorra(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 18, 12, T.b);
  const path = [{ p: [0, 0, 5], w: 4 }];
  const seesaws = (zs, top, w, d, a0, a1, pends) => zs.forEach((z, i) => {
    const amp = rr(r, a0, a1), wv = rr(r, 0.9, 1.3), ph = r() * 6, x = (i % 2 ? 1 : -1) * rr(r, 0, 1.5), pitch = pends === 'mix' && i % 2;
    b.cyl([x, top - 2, z], 0.4, 3, '#555a70', { deco: 'post' });
    b.box([x, top - 0.5, z], [w, 1, d], i % 2 ? T.c : T.d, { pose: (t) => ({ p: [x, top - 0.5, z], r: pitch ? [amp * 0.45 * Math.sin(wv * t + ph), 0, amp * 0.6 * Math.sin(wv * t * 0.7 + ph)] : [0, 0, amp * Math.sin(wv * t + ph)] }) });
    if (i > 0) { b.pendulum(x, top + 8.5, z, 7, rr(r, 0.9, 1.1), rr(r, 2.4, 3.2), r() * 6, T.e, 9); b.box([x, top + 8.5, z], [9, 0.4, 0.4], '#555a70', { deco: 'beam' }); }
    path.push({ p: [0, top, z], w: 1 });
  });
  const rollers = (zs, top, rad, len, s0, s1) => zs.forEach((z, i) => {
    const wz = rr(r, s0, s1) * (i % 2 ? -1 : 1), ph = r() * 6;
    b.cyl([0, top - rad, z], rad, len, i % 2 ? T.e : T.c, { striped: true, pose: (t) => ({ p: [0, top - rad, z], r: [Math.PI / 2, wz * t + ph, 0] }) });
    path.push({ p: [0, top, z], w: 0.5 });
  });
  seesaws([13, 24, 35, 46, 57], 0, 5, 10, 0.34, 0.44);
  b.plat(0, 0, 67, 16, 8, T.b);
  b.checkpoint(0, 0, 0, 66, 16, 4);
  path.push({ p: [0, 0, 66], w: 3 });
  rollers([76, 84.5, 93, 101.5], 0, 2.6, 8, 1, 1.35);
  b.plat(0, 0, 110, 16, 8, T.b);
  b.checkpoint(1, 0, 0, 109, 16, 4);
  b.box([0, -0.25, 116], [16, 0.5, 4], '#ff4fa3', { bounce: 16, pad: true });
  path.push({ p: [0, 0, 109], w: 3 }, { p: [0, 0, 116], w: 3 });
  b.plat(0, 3.5, 125, 16, 10, T.b);
  b.checkpoint(2, 0, 3.5, 124, 16, 4);
  path.push({ p: [0, 3.5, 124], w: 3 });
  // 2º ato: gangorras estreitas que balançam nos dois eixos e rolos mais finos e rápidos
  seesaws([136, 146, 156, 166], 3.5, 4.2, 8, 0.36, 0.48, 'mix');
  b.plat(0, 3.5, 176, 16, 8, T.b);
  b.checkpoint(3, 0, 3.5, 175, 16, 4);
  path.push({ p: [0, 3.5, 175], w: 3 });
  rollers([184, 191.5, 199], 3.5, 2.1, 7, 1.2, 1.6);
  b.plat(0, 3.5, 207, 16, 6, T.b);
  b.box([0, 3.25, 212], [16, 0.5, 4], '#ff4fa3', { bounce: 16, pad: true });
  path.push({ p: [0, 3.5, 207], w: 3 }, { p: [0, 3.5, 212], w: 3 });
  b.plat(0, 8, 221, 16, 10, T.d);
  b.finish(0, 8, 223, 16);
  path.push({ p: [0, 8, 224], w: 5 });
  return finishMap(b, {
    id: 'gangorra', name: 'Gangorras e Rolos', mode: 'race', duration: 300, killY: -12,
    desc: 'Gangorras sob pêndulos, rolos giratórios e camas elásticas — e no fim tudo fica mais estreito e mais rápido!',
    spawns: spawnGrid(0, 0, 4, 6, 1.6), cps: [[0, 0.6, 66, 12, 2], [0, 0.6, 109, 12, 2], [0, 4.1, 124, 12, 2], [0, 4.1, 175, 12, 2]], path,
  });
}

// Sobrevivência: paredões com buracos atravessam a arena. Fique no buraco!
function paredao(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const H = 11, waves = [];
  b.plat(0, 0, 0, H * 2, H * 2, T.a, { arena: true });
  let t0 = 4;
  for (let k = 0; k < 24; k++) {
    const axis = k % 2 ? 'x' : 'z', dir = (Math.floor(k / 2) % 2) ? -1 : 1, speed = Math.min(8, 3.4 + k * 0.28);
    const gw = k < 3 ? 3.2 : k < 8 ? 2.7 : 2.3, ng = k < 4 ? 2 : 1;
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
    t0 += Math.max(2.6, 6 - k * 0.25);
  }
  return finishMap(b, {
    id: 'paredao', name: 'Paredão', mode: 'survival', duration: 100, killY: -6,
    desc: 'Paredões com buracos varrem a arena de todos os lados. Encaixe-se no buraco ou seja empurrado para a gosma!',
    spawns: spawnRing(0, 0, 0, 8), arena: { type: 'rect', w: H * 2 - 2, d: H * 2 - 2 }, waves, waveH: H,
  });
}

// Sobrevivência: o placar mostra uma cor; quem não estiver nela cai.
function corcerta(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const N = 7, S = 3.4, half = (N - 1) / 2 * S;
  const PAL = ['#ff5d8f', '#4dd4ff', '#ffd23f', '#7ee081', '#b28dff'];
  const SHOW = 5, DROP = 2.2;
  const cycle = (k) => Math.max(2.6, 6.5 - k * 0.5);
  const startOf = []; let acc = 4; for (let k = 0; k < 40; k++) { startOf.push(acc); acc += cycle(k) + DROP; }
  const roundAt = (t) => { let k = 0; while (k < startOf.length - 1 && t >= startOf[k + 1]) k++; return k; };
  const nCol = (k) => Math.min(PAL.length, 3 + Math.floor((k + 1) / 2));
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
    id: 'corcerta', name: 'Cor Certa', mode: 'survival', duration: 100, killY: -6,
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
  grid(6.8, 10, 5);
  b.plat(0, 0, 41, 16, 8, T.b);
  b.checkpoint(0, 0, 0, 40, 16, 4);
  path.push({ p: [0, 0, 41], w: 4 });
  grid(47.6, 10, 6);
  b.plat(0, 0, 82, 16, 8, T.b);
  b.checkpoint(1, 0, 0, 81, 16, 4);
  path.push({ p: [0, 0, 82], w: 4 });
  // 2º ato: grade de 7 colunas, mais longa
  grid(88.6, 11, 7);
  b.plat(0, 0, 127, 16, 10, T.b);
  b.finish(0, 0, 128, 16);
  path.push({ p: [0, 0, 129], w: 5 });
  return finishMap(b, {
    id: 'trilha', name: 'Trilha Escondida', mode: 'race', duration: 240, killY: -10,
    desc: 'Três grades, cada uma mais larga e mais longa: só alguns blocos aguentam seu peso — os outros se desfazem! Descubra o caminho (ou deixe os outros descobrirem).',
    spawns: spawnGrid(0, 0, 3, 7, 1.6), cps: [[0, 0.6, 40, 12, 2], [0, 0.6, 81, 12, 2]], path,
  });
}

// Corrida: portões que sobem e descem cada um no seu ritmo.
function portoes(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 22, 10, T.b);
  const path = [{ p: [0, 0, 5], w: 6 }];
  const gateRow = (z, cols, W, P0, P1, o0, o1, lane) => {
    const col = pick(r, [T.c, T.e, T.d]);
    for (let i = 0; i < cols; i++) {
      const x = (i - (cols - 1) / 2) * W, P = rr(r, P0, P1), ph = r() * P, open = rr(r, o0, o1);
      b.box([x, 1.8, z], [W - 0.2, 3.6, 0.8], col, {
        knock: 7, striped: true,
        pose: (t) => { const u = mod(t + ph, P) / P; const e = u < 0.12 ? u / 0.12 : u < 0.12 + open ? 1 : u < 0.24 + open ? 1 - (u - 0.12 - open) / 0.12 : 0; return { p: [x, 1.8 + e * 3.7, z], r: [0, 0, 0] }; },
      });
    }
    for (const sx of [-1, 1]) b.box([sx * (cols * W / 2 + 0.3), 3, z], [0.6, 6, 1], '#555a70');
    path.push({ p: [0, 0, z - 1.5], w: lane }, { p: [0, 0, z + 1.5], w: lane });
  };
  b.plat(0, 0, 46, 22, 82, T.a);
  for (let k = 0; k < 8; k++) {
    const z = 14 + k * 9;
    gateRow(z, 5, 4.2, 2.2 - k * 0.08, 3.2 - k * 0.1, 0.3, 0.42, 8);
    if (k < 7) b.cyl([rr(r, -7, 7), 0.8, z + 4.5], 0.8, 1.6, T.e, { knock: 8, bumper: true });
  }
  b.checkpoint(0, 0, 0, 36.5, 22, 2);
  b.checkpoint(1, 0, 0, 63.5, 22, 2);
  b.checkpoint(2, 0, 0, 84, 22, 3);
  // 2º ato: ponte estreita com três portões por fileira, mais rápidos e abertos por menos tempo
  b.plat(0, 0, 123, 13, 72, T.a);
  for (const z of [94, 102, 110]) gateRow(z, 3, 4.2, 1.9, 2.7, 0.26, 0.36, 4);
  b.cyl([0, 0.8, 117], 0.7, 1.6, '#555a70');
  b.sweeper(0, 0.45, 117, 12, rr(r, 1.5, 2) * (r() < 0.5 ? 1 : -1), r() * 6, T.e, { knock: 9 });
  path.push({ p: [0, 0, 117], w: 3 });
  b.checkpoint(3, 0, 0, 124, 13, 2);
  for (const z of [131, 139, 147]) gateRow(z, 3, 4.2, 1.7, 2.5, 0.24, 0.34, 4);
  b.plat(0, 0, 166, 16, 10, T.d);
  b.finish(0, 0, 168, 16);
  path.push({ p: [0, 0, 169], w: 5 });
  return finishMap(b, {
    id: 'portoes', name: 'Portões do Ritmo', mode: 'race', duration: 240, killY: -10,
    desc: 'Catorze fileiras de portões, cada um no seu ritmo — e na ponte final eles ficam abertos por bem menos tempo. Espere a hora certa ou leve uma portada!',
    spawns: spawnGrid(0, 0, 3, 7, 1.6), cps: [[0, 0.6, 36.5, 16, 1.5], [0, 0.6, 63.5, 16, 1.5], [0, 0.6, 84, 16, 2], [0, 0.6, 124, 9, 1.2]], path,
  });
}

// Corrida: ventiladores laterais, cata-ventos e vento contra na subida.
function ventania(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  b.plat(0, 0, 0, 18, 10, T.b);
  const fan = (side, z, top, dist, on) => {
    b.box([side * dist, top - 3, z], [0.6, 8, 0.6], '#555a70', { deco: 'post' });
    b.cyl([side * dist, top + 1.8, z], 2.4, 0.8, '#cccccc', { deco: 'fan', r: [0, 0, Math.PI / 2], colorAt: (t) => on(t) ? '#7ee0ff' : '#c9c9d6' });
    for (const a0 of [0, Math.PI / 2]) b.box([side * (dist - 0.6), top + 1.8, z], [0.3, 4.2, 0.6], '#ffffff', { deco: 'blade', pose: (t) => ({ p: [side * (dist - 0.6), top + 1.8, z], r: [t * 9 + a0, 0, 0] }) });
  };
  b.plat(0, 0, 30, 7.5, 50, T.a);
  for (let k = 0; k < 5; k++) {
    const z = 11 + k * 10, side = k % 2 ? 1 : -1, P = rr(r, 3.6, 5), ph = r() * P;
    const on = (t) => mod(t + ph, P) / P < 0.58;
    b.zone([0, 1.5, z], [16, 4, 7], 'wind', { wind: [-side * 5.3, 0], windOn: on });
    fan(side, z, 0, 7, on);
  }
  b.plat(0, 0, 72, 18, 34, T.b);
  b.checkpoint(0, 0, 0, 58, 18, 3);
  for (const z of [65, 76]) {
    const sp = rr(r, 1.1, 1.5) * (r() < 0.5 ? 1 : -1), ph = r() * 6;
    b.cyl([0, 1.2, z], 0.8, 2.4, '#555a70');
    for (let j = 0; j < 3; j++) b.sweeper(0, 0.5, z, 16, sp, ph + j * Math.PI * 2 / 3, T.e, { knock: 10, th: 0.7 });
  }
  b.checkpoint(1, 0, 0, 86.5, 18, 2);
  rampBox(b, 89, 0, 113, 6, 12, T.a);
  b.zone([0, 4, 101], [12, 6, 24], 'wind', { wind: [0, -4], windOn: (t) => mod(t, 6) < 3.8 });
  b.plat(0, 6, 119, 16, 12, T.d);
  b.checkpoint(2, 0, 6, 117, 16, 4);
  // 2º ato: ponte fina com ventiladores dos dois lados que se alternam, cata-vento e subida com vento mais forte
  b.plat(0, 6, 148, 6.5, 46, T.a);
  for (let k = 0; k < 4; k++) {
    const z = 132 + k * 10, P = rr(r, 3.4, 4.6), ph = r() * P;
    const onL = (t) => mod(t + ph, P) / P < 0.45, onR = (t) => { const u = mod(t + ph, P) / P; return u >= 0.5 && u < 0.95; };
    b.zone([0, 7.5, z], [16, 4, 7], 'wind', { wind: [4.6, 0], windOn: onL });
    b.zone([0, 7.5, z], [16, 4, 7], 'wind', { wind: [-4.6, 0], windOn: onR });
    fan(-1, z, 6, 6.5, onL); fan(1, z, 6, 6.5, onR);
  }
  b.plat(0, 6, 184, 18, 26, T.b);
  b.checkpoint(3, 0, 6, 174, 18, 3);
  { const sp = rr(r, 1.5, 1.9) * (r() < 0.5 ? 1 : -1), ph = r() * 6;
    b.cyl([0, 7.2, 186], 0.8, 2.4, '#555a70');
    for (let j = 0; j < 3; j++) b.sweeper(0, 6.5, 186, 16, sp, ph + j * Math.PI * 2 / 3, T.e, { knock: 10, th: 0.7 }); }
  rampBox(b, 197, 6, 219, 12, 11, T.a);
  b.zone([0, 10, 208], [11, 6, 22], 'wind', { wind: [0, -4.8], windOn: (t) => mod(t, 5) < 3.4 });
  b.plat(0, 12, 225, 16, 12, T.d);
  b.finish(0, 12, 227, 16);
  return finishMap(b, {
    id: 'ventania', name: 'Ventania', mode: 'race', duration: 270, killY: -12,
    desc: 'Ventiladores sopram você para fora da ponte — no fim, dos dois lados —, cata-ventos giram no caminho e o vento empurra nas subidas!',
    spawns: spawnGrid(0, 0, 3, 6, 1.6), cps: [[0, 0.6, 58, 12, 1.5], [0, 0.6, 86.5, 12, 1], [0, 6.6, 117, 12, 2], [0, 6.6, 174, 12, 1.5]],
    path: [{ p: [0, 0, 4], w: 2 }, { p: [0, 0, 20], w: 0.8 }, { p: [0, 0, 50], w: 0.8 }, { p: [0, 0, 58], w: 4 }, { p: [0, 0, 70], w: 6 }, { p: [0, 0, 87], w: 4 }, { p: [0, 3, 101], w: 3 }, { p: [0, 6, 117], w: 4 },
      { p: [0, 6, 126], w: 0.8 }, { p: [0, 6, 170], w: 0.8 }, { p: [0, 6, 176], w: 5 }, { p: [0, 6, 195], w: 4 }, { p: [0, 9, 208], w: 3 }, { p: [0, 12, 228], w: 5 }],
  });
}

// Corrida: tudo é gelo — escorrega, desce rápido e as pontes não têm grade.
function gelo(seed) {
  const r = rng(seed), b = new Builder(r);
  b.theme = { ...b.theme, name: 'Gelo', sky: ['#9fd8ff', '#f2fbff'], goo: '#5a7dff', a: '#dff6ff', b: '#bfe9ff', c: '#9fdcff', d: '#e9fbff', e: '#ff6fa8' };
  const T = b.theme, I = { ice: true };
  b.plat(0, 0, 0, 16, 10, '#ffd6e8');
  rampBox(b, 5, 0, 45, -8, 12, T.a, I);
  const sl = Math.atan2(8, 40);
  for (let k = 0; k < 5; k++) { const z = 11 + k * 7; b.cyl([rr(r, -4, 4), -8 * (z - 5) / 40 + 0.8, z], 0.8, 1.6, T.e, { knock: 8, bumper: true, r: [-sl, 0, 0] }); }
  b.plat(0, -8, 50, 16, 10, T.b, I);
  b.cyl([0, -7.2, 50], 0.7, 1.6, '#555a70'); b.sweeper(0, -7.55, 50, 15, rr(r, 1.3, 1.7) * (r() < 0.5 ? 1 : -1), r() * 6, T.e, { knock: 8 });
  b.checkpoint(0, 0, -8, 54, 16, 2);
  const path = [{ p: [0, 0, 4], w: 4 }, { p: [0, -4, 25], w: 3 }, { p: [0, -8, 48], w: 4 }];
  const zig = (pts, y, w) => {
    for (let k = 0; k < pts.length - 1; k++) {
      const [x0, z0] = pts[k], [x1, z1] = pts[k + 1], L = Math.hypot(x1 - x0, z1 - z0) + 1.5;
      b.box([(x0 + x1) / 2, y - 0.5, (z0 + z1) / 2], [w, 1, L], k % 2 ? T.c : T.d, { ice: true, r: [0, Math.atan2(x1 - x0, z1 - z0), 0] });
    }
    for (const [x, z] of pts) path.push({ p: [x, y, z], w: 0.4 });
  };
  zig([[0, 55], [5, 65], [-5, 77], [5, 89], [0, 99]], -8, 4.2);
  b.plat(0, -8, 104, 14, 8, T.b, I);
  b.checkpoint(1, 0, -8, 104, 14, 3);
  b.plat(0, -8, 117, 18, 18, T.a, I);
  for (let k = 0; k < 4; k++) {
    const z = 111 + k * 4.5, A = rr(r, 4, 6.5), w = rr(r, 1, 1.5), ph = r() * 6;
    b.box([0, -7.2, z], [3, 1.6, 1.6], T.e, { knock: 8, striped: true, pose: (t) => ({ p: [A * Math.sin(w * t + ph), -7.2, z], r: [0, 0, 0] }) });
  }
  b.checkpoint(2, 0, -8, 125, 18, 2);
  path.push({ p: [0, -8, 105], w: 3 }, { p: [0, -8, 125], w: 4 });
  // 2º ato: segunda descida com bolas de neve rolando atrás de você, e pontes ainda mais finas sob pêndulos
  rampBox(b, 126, -8, 158, -14, 12, T.a, I);
  rampBalls(b, r, -4.5, 4.5, 126, -8, 158, -14, 5, [T.d, T.c], 9, 12, { lanes: [-3.6, 0, 3.6], P0: 5.5, P1: 8 });
  b.plat(0, -14, 163, 16, 10, T.b, I);
  b.checkpoint(3, 0, -14, 164, 16, 2);
  path.push({ p: [0, -11, 142], w: 3 }, { p: [0, -14, 162], w: 4 });
  zig([[0, 168], [-4.5, 178], [4.5, 188], [-4.5, 198], [0, 208]], -14, 3.8);
  for (const z of [183, 193]) { b.pendulum(0, -6, z, 7, rr(r, 0.8, 0.95), rr(r, 3, 3.6), r() * 6, T.e, 6); b.box([0, -6, z], [12, 0.4, 0.4], '#555a70', { deco: 'beam' }); }
  b.plat(0, -14, 214, 16, 10, '#ffd6e8');
  b.finish(0, -14, 216, 16);
  path.push({ p: [0, -14, 217], w: 5 });
  return finishMap(b, {
    id: 'gelo', name: 'Pista Escorregadia', mode: 'race', duration: 260, killY: -26,
    desc: 'Tudo aqui é gelo: duas descidas sem freio (na segunda, bolas de neve vêm atrás!) e pontes cada vez mais finas para atravessar sem escorregar.',
    spawns: spawnGrid(0, 0, 3, 6, 1.6), cps: [[0, -7.4, 54, 12, 1.5], [0, -7.4, 104, 10, 2], [0, -7.4, 125, 12, 1.5], [0, -13.4, 164, 12, 1.5]], path,
  });
}

// Sobrevivência: plataforma redonda que inclina cada vez mais, com bolas caindo do céu.
function inclina(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const p1 = r() * 6, p2 = r() * 6;
  b.cyl([0, -0.5, 0], 11, 1, T.a, {
    arena: true, ice: 'semi', striped: true,
    pose: (t) => { const A = Math.min(0.36, 0.1 + Math.max(0, t) * 0.0045); return { p: [0, -0.5, 0], r: [A * Math.sin(t * 0.53 + p1), 0, A * Math.sin(t * 0.41 + p2)] }; },
  });
  b.cyl([0, -4, 0], 1.2, 6, '#555a70', { deco: 'post' });
  for (let i = 0; i < 42; i++) {
    const s0 = 5 + i * 2.1, ang = r() * 6.283, d = Math.sqrt(r()) * 9, x = Math.cos(ang) * d, z = Math.sin(ang) * d, rad = rr(r, 0.8, 1.3);
    b.ball([0, -50, 0], rad, pick(r, [T.e, T.c, T.b]), { knock: 9, pose: (t) => { const u = t - s0; if (u < 0) return null; const y = 24 - 12.5 * u * u; return y < rad - 0.2 ? null : { p: [x, y, z], r: [u * 3, 0, 0] }; } });
  }
  return finishMap(b, {
    id: 'inclina', name: 'Prato Torto', mode: 'survival', duration: 95, killY: -7, tilt: true,
    desc: 'A plataforma inclina para todos os lados e escorrega! Suba para o lado mais alto e desvie das bolas que caem.',
    spawns: spawnRing(0, 0, 0, 7), arena: { type: 'circle', r: 8.5 },
  });
}

// Sobrevivência: um rolão gigante gira sob seus pés e tem buracos.
function rolao(seed) {
  const r = rng(seed), b = new Builder(r), T = b.theme;
  const R = 8, N = 30, cy = -(R + 0.25), seg = [[-9, T.c], [-3, T.d], [3, T.b], [9, T.e]];
  const ang = (t) => { const u = Math.max(0, t); return 0.2 * u + 0.0021 * u * u; };
  for (const [xc, col] of seg) {
    for (let i = 0; i < N; i++) {
      const base = i / N * Math.PI * 2;
      const rel = mod(base - Math.PI / 2 + Math.PI, Math.PI * 2) - Math.PI, nearTop = rel > -2.4 && rel < 0.9; // sem buracos nos primeiros ~12 s
      if (!nearTop && r() < 0.21) continue;
      b.box([0, -50, 0], [6, 0.5, R * Math.PI * 2 / N + 0.05], i % 2 ? col : shadeHex(col), {
        pose: (t) => { const th = base + ang(t); const sn = Math.sin(th); if (sn < 0.15) return null; return { p: [xc, cy + R * sn, R * Math.cos(th)], r: [Math.PI / 2 - th, 0, 0] }; },
      });
    }
  }
  return finishMap(b, {
    id: 'rolao', name: 'Rolão Furado', mode: 'survival', duration: 95, killY: -9, drum: { R, cy, ang },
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

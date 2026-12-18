// Física compartilhada (cliente e servidor). Jogador = esfera de raio R.
export const R = 0.5;
export const GRAV = 25;
export const MOVE_SPEED = 7.5;
export const TILE_DELAY = 1.2;
const ACC_GROUND = 55, ACC_AIR = 16, JUMP_V = 9.6, DIVE_H = 10.5, DIVE_V = 4.2;

export function mod(a, b) { return ((a % b) + b) % b; }
export function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

// Matriz de rotação na ordem 'XYZ' (igual à do three.js), em linhas.
export function eulerMat(r, out = new Array(9)) {
  const a = Math.cos(r[0]), b = Math.sin(r[0]);
  const c = Math.cos(r[1]), d = Math.sin(r[1]);
  const e = Math.cos(r[2]), f = Math.sin(r[2]);
  const ae = a * e, af = a * f, be = b * e, bf = b * f;
  out[0] = c * e; out[1] = -c * f; out[2] = d;
  out[3] = af + be * d; out[4] = ae - bf * d; out[5] = -b * c;
  out[6] = bf - ae * d; out[7] = be + af * d; out[8] = a * c;
  return out;
}
function toLocal(m, p, w, out) {
  const x = w[0] - p[0], y = w[1] - p[1], z = w[2] - p[2];
  out[0] = m[0] * x + m[3] * y + m[6] * z;
  out[1] = m[1] * x + m[4] * y + m[7] * z;
  out[2] = m[2] * x + m[5] * y + m[8] * z;
  return out;
}
function toWorld(m, p, l, out) {
  out[0] = m[0] * l[0] + m[1] * l[1] + m[2] * l[2] + p[0];
  out[1] = m[3] * l[0] + m[4] * l[1] + m[5] * l[2] + p[1];
  out[2] = m[6] * l[0] + m[7] * l[1] + m[8] * l[2] + p[2];
  return out;
}

// Ponto mais próximo na superfície da forma (coords locais). Retorna inside.
function closestLocal(o, l, out) {
  const s = o.size;
  if (o.shape === 'sphere') {
    const rr = s[0] / 2, d = Math.hypot(l[0], l[1], l[2]) || 1e-6;
    out[0] = l[0] / d * rr; out[1] = l[1] / d * rr; out[2] = l[2] / d * rr;
    return d < rr;
  }
  if (o.shape === 'cyl') {
    const rr = s[0] / 2, hh = s[1] / 2, d = Math.hypot(l[0], l[2]) || 1e-6;
    const inside = d < rr && Math.abs(l[1]) < hh;
    if (inside) {
      const side = rr - d, top = hh - l[1], bot = l[1] + hh;
      if (side < top && side < bot) { out[0] = l[0] / d * rr; out[1] = l[1]; out[2] = l[2] / d * rr; }
      else if (top < bot) { out[0] = l[0]; out[1] = hh; out[2] = l[2]; }
      else { out[0] = l[0]; out[1] = -hh; out[2] = l[2]; }
      return true;
    }
    if (d > rr) { out[0] = l[0] / d * rr; out[2] = l[2] / d * rr; } else { out[0] = l[0]; out[2] = l[2]; }
    out[1] = clamp(l[1], -hh, hh);
    return false;
  }
  const hx = s[0] / 2, hy = s[1] / 2, hz = s[2] / 2;
  const inside = Math.abs(l[0]) < hx && Math.abs(l[1]) < hy && Math.abs(l[2]) < hz;
  if (inside) {
    out[0] = l[0]; out[1] = l[1]; out[2] = l[2];
    const px = hx - Math.abs(l[0]), py = hy - Math.abs(l[1]), pz = hz - Math.abs(l[2]);
    if (py <= px && py <= pz) out[1] = Math.sign(l[1] || 1) * hy;
    else if (px <= pz) out[0] = Math.sign(l[0] || 1) * hx;
    else out[2] = Math.sign(l[2] || 1) * hz;
    return true;
  }
  out[0] = clamp(l[0], -hx, hx); out[1] = clamp(l[1], -hy, hy); out[2] = clamp(l[2], -hz, hz);
  return false;
}

export function pointInside(o, w) {
  const l = toLocal(o.m, o.wp, w, [0, 0, 0]), s = o.size;
  if (o.shape === 'sphere') return Math.hypot(l[0], l[1], l[2]) < s[0] / 2;
  if (o.shape === 'cyl') return Math.hypot(l[0], l[2]) < s[0] / 2 && Math.abs(l[1]) < s[1] / 2;
  return Math.abs(l[0]) < s[0] / 2 && Math.abs(l[1]) < s[1] / 2 && Math.abs(l[2]) < s[2] / 2;
}

// Altura de morte. Mapas com gosma subindo (killRise) matam quem fica abaixo da superfície da gosma.
export function gooRise(map, t) {
  const k = map.killRise; if (!k) return 0;
  return Math.min(k.max, Math.max(0, t - k.from) * k.rate);
}
export function killYAt(map, t) { return map.killRise ? map.killY + 4 + gooRise(map, t) - 0.6 : map.killY; }
// Ponto de renascimento na corrida: checkpoint atual, ou o primeiro acima da gosma.
export function raceRespawn(map, cp, t, spawn) {
  const kill = killYAt(map, t) + 1.5;
  let c = cp >= 0 ? map.cps[cp] : null;
  if (map.killRise && (c ? c[1] : spawn[1]) < kill) c = map.cps.find(q => q[1] > kill) || map.cps[map.cps.length - 1];
  return c ? [c[0] + (Math.random() - 0.5) * c[3], c[1], c[2] + (Math.random() - 0.5) * c[4]] : spawn;
}
export class World {
  constructor(map) {
    this.map = map;
    this.objs = map.objects;
    this.tileFall = new Map(); // id -> tempo em que o azulejo cai
    this.t = 0;
    for (const o of this.objs) {
      o.p = o.p || [0, 0, 0]; o.r = o.r || [0, 0, 0];
      o.m = eulerMat(o.r); o.wp = o.p.slice(); o.pm = o.m.slice(); o.pp = o.wp.slice();
      o.on = true; o.dt = 1 / 60;
      o.br = Math.hypot(o.size[0], o.size[1], o.size[2]) / 2;
    }
    this.solids = this.objs.filter(o => !o.zone && !o.deco);
    this.zones = this.objs.filter(o => o.zone);
    this.dynamic = this.objs.filter(o => o.pose);
    this.crumbles = this.objs.filter(o => o.crumble);
  }
  update(t, dt = 1 / 60) {
    this.t = t;
    for (const o of this.dynamic) {
      const b = o.pose(t);
      if (!b) { o.on = false; continue; }
      let a = o.pose(t - dt) || b;
      // Obstáculo que reaparece no início do ciclo (bola que volta ao topo) teleporta: não vira velocidade.
      if (Math.abs(a.p[0] - b.p[0]) + Math.abs(a.p[1] - b.p[1]) + Math.abs(a.p[2] - b.p[2]) > 3) a = b;
      o.on = true; o.dt = dt;
      o.wp = b.p; eulerMat(b.r || [0, 0, 0], o.m);
      o.pp = a.p; eulerMat(a.r || [0, 0, 0], o.pm);
    }
    for (const o of this.crumbles) {
      const f = this.tileFall.get(o.id);
      o.on = !(f !== undefined && t > f);
    }
  }
  velAt(o, w) {
    if (!o.pose) return [0, 0, 0];
    const l = toLocal(o.m, o.wp, w, [0, 0, 0]);
    const pw = toWorld(o.pm, o.pp, l, [0, 0, 0]);
    return [(w[0] - pw[0]) / o.dt, (w[1] - pw[1]) / o.dt, (w[2] - pw[2]) / o.dt];
  }
  // Existe chão sólido (não perigoso) logo abaixo de (x,y,z)?
  supportAt(x, y, z, maxDepth = 3.5) {
    const q = [x, 0, z];
    for (const o of this.solids) {
      if (!o.on || o.knock) continue;
      if (Math.abs(o.wp[0] - x) > o.br + 1 || Math.abs(o.wp[2] - z) > o.br + 1) continue;
      for (let d = 0.2; d <= maxDepth; d += 0.6) {
        q[1] = y - 0.5 - d;
        if (pointInside(o, q)) return true;
      }
    }
    return false;
  }
  // Azulejo intacto (não pisado) logo abaixo de (x,y,z)?
  freshTileAt(x, y, z) {
    const q = [x, y - 0.8, z];
    for (const o of this.crumbles) {
      if (!o.on || this.tileFall.has(o.id)) continue;
      if (Math.abs(o.wp[1] - q[1]) > 1.2) continue;
      if (Math.abs(o.wp[0] - x) < o.size[0] / 2 && Math.abs(o.wp[2] - z) < o.size[2] / 2) return true;
    }
    return false;
  }
  // Obstáculo perigoso tocando a esfera em p no tempo t (usa pose futura).
  hazardAt(p, t, rad = R + 0.15) {
    const l = [0, 0, 0], c = [0, 0, 0], m = new Array(9);
    for (const o of this.solids) {
      if (!o.knock) continue;
      let wp = o.wp, mm = o.m;
      if (o.pose) { const b = o.pose(t); if (!b) continue; wp = b.p; mm = eulerMat(b.r || [0, 0, 0], m); }
      else if (!o.on) continue;
      if (Math.abs(wp[0] - p[0]) > o.br + 2 || Math.abs(wp[2] - p[2]) > o.br + 2 || Math.abs(wp[1] - p[1]) > o.br + 2) continue;
      toLocal(mm, wp, p, l);
      const inside = closestLocal(o, l, c);
      if (inside || Math.hypot(l[0] - c[0], l[1] - c[1], l[2] - c[2]) < rad) return true;
    }
    return false;
  }
}

export function newPlayer(p, yaw = 0) {
  return { p: p.slice(), v: [0, 0, 0], gv: [0, 0, 0], yaw, grounded: false, state: 'normal', stT: 0, hitCd: 0, cp: -1, grabbed: false, grabbing: false };
}

function lerpAngle(a, b, k) {
  let d = mod(b - a + Math.PI, Math.PI * 2) - Math.PI;
  return a + d * k;
}

const _l = [0, 0, 0], _c = [0, 0, 0], _w = [0, 0, 0];

// Avança o jogador um passo. inp: {mx,mz,jump,dive}. cb: callbacks de eventos.
export function stepPlayer(pl, inp, world, dt, others, cb = {}) {
  const v = pl.v, p = pl.p;
  pl.hitCd = Math.max(0, pl.hitCd - dt);
  if (pl.shoveT > 0) pl.shoveT -= dt;
  pl.stT += dt;
  let control = 1;
  if (pl.state === 'ragdoll') { control = 0; if ((pl.stT > 1.1 && pl.grounded) || pl.stT > 3) { pl.state = 'normal'; pl.stT = 0; } }
  else if (pl.state === 'dive') { control = 0.08; if (pl.grounded && pl.stT > 0.12) { pl.state = 'slide'; pl.stT = 0; } }
  else if (pl.state === 'slide') { control = 0.1; if (pl.stT > 0.45) { pl.state = 'normal'; pl.stT = 0; } }

  let mx = inp.mx || 0, mz = inp.mz || 0;
  const ml = Math.hypot(mx, mz);
  if (ml > 1) { mx /= ml; mz /= ml; }
  const speed = MOVE_SPEED * (pl.grabbed ? 0.35 : 1) * (pl.grabbing ? 0.55 : 1) * (pl.speedMul || 1);
  const gv = pl.gv;
  if (control > 0) {
    const wd = pl.wind || [0, 0], go = pl.groundObj;
    const tx = mx * speed + gv[0] + wd[0], tz = mz * speed + gv[2] + wd[1];
    const acc = (pl.grounded ? (go && go.ice ? (go.ice === 'semi' ? 14 : 10) : ACC_GROUND) : ACC_AIR) * control;
    let dx = tx - v[0], dz = tz - v[2];
    const dl = Math.hypot(dx, dz), maxd = acc * dt;
    if (dl > maxd) { dx *= maxd / dl; dz *= maxd / dl; }
    v[0] += dx; v[2] += dz;
    if (ml > 0.1 && pl.state === 'normal') pl.yaw = lerpAngle(pl.yaw, Math.atan2(mx, mz), Math.min(1, dt * 14));
  } else if (pl.grounded) {
    const f = Math.max(0, 1 - (pl.state === 'slide' ? 5 : 3.5) * dt);
    v[0] = gv[0] + (v[0] - gv[0]) * f; v[2] = gv[2] + (v[2] - gv[2]) * f;
  }
  // No gelo a gravidade puxa ladeira abaixo.
  if (pl.grounded && pl.groundObj && pl.groundObj.ice && pl.gn) { const n = pl.gn, k = GRAV * n[1] * dt; v[0] += n[0] * k; v[2] += n[2] * k; }
  if (inp.jump && pl.grounded && pl.state === 'normal' && !pl.grabbed) {
    v[1] = Math.max(v[1], gv[1]) + JUMP_V; pl.grounded = false; cb.onJump && cb.onJump();
  }
  if (inp.dive && pl.state === 'normal') {
    const fx = Math.sin(pl.yaw), fz = Math.cos(pl.yaw);
    const hs = Math.max(Math.hypot(v[0] - gv[0], v[2] - gv[2]), DIVE_H);
    v[0] = gv[0] + fx * hs; v[2] = gv[2] + fz * hs;
    v[1] = pl.grounded ? DIVE_V : Math.max(v[1], 2.5);
    pl.state = 'dive'; pl.stT = 0; pl.grounded = false;
    cb.onDive && cb.onDive();
  }
  v[1] -= GRAV * dt;
  if (v[1] < -40) v[1] = -40;

  // Integração com sub-passos
  const sp = Math.hypot(v[0], v[1], v[2]) * dt;
  const steps = Math.min(8, Math.max(1, Math.ceil(sp / 0.2)));
  const h = dt / steps;
  const wasGrounded = pl.grounded;
  pl.grounded = false;
  let groundObj = null, gNy = 0, gN = null;
  for (let s = 0; s < steps; s++) {
    p[0] += v[0] * h; p[1] += v[1] * h; p[2] += v[2] * h;
    for (let it = 0; it < 2; it++) {
      for (const o of world.solids) {
        if (!o.on) continue;
        const wp = o.wp;
        const lim = o.br + R + 0.1;
        if (Math.abs(wp[0] - p[0]) > lim || Math.abs(wp[1] - p[1]) > lim || Math.abs(wp[2] - p[2]) > lim) continue;
        toLocal(o.m, wp, p, _l);
        const inside = closestLocal(o, _l, _c);
        toWorld(o.m, wp, _c, _w);
        let nx = p[0] - _w[0], ny = p[1] - _w[1], nz = p[2] - _w[2];
        let dist = Math.hypot(nx, ny, nz);
        if (!inside && dist >= R) continue;
        let pen;
        if (inside) {
          nx = -nx; ny = -ny; nz = -nz;
          if (dist < 1e-6) { nx = 0; ny = 1; nz = 0; dist = 1; }
          pen = R + dist;
        } else {
          if (dist < 1e-6) { nx = 0; ny = 1; nz = 0; dist = 1; }
          pen = R - dist;
        }
        nx /= dist; ny /= dist; nz /= dist;
        p[0] += nx * pen; p[1] += ny * pen; p[2] += nz * pen;
        const ov = world.velAt(o, _w);
        const rvn = (v[0] - ov[0]) * nx + (v[1] - ov[1]) * ny + (v[2] - ov[2]) * nz;
        if (rvn < 0) { v[0] -= nx * rvn; v[1] -= ny * rvn; v[2] -= nz * rvn; }
        if (o.knock && pl.hitCd <= 0) {
          let hx = nx, hz = nz;
          if (Math.hypot(hx, hz) < 0.4) { // atingido por cima/baixo: empurra para longe do centro
            hx = p[0] - wp[0]; hz = p[2] - wp[2];
            if (Math.hypot(hx, hz) < 0.05) { hx = Math.sin(pl.yaw + 2); hz = Math.cos(pl.yaw + 2); }
          }
          const ovh = Math.hypot(ov[0], ov[2]);
          if (ovh > 1) { hx = hx * 0.4 + ov[0] / ovh * 0.6; hz = hz * 0.4 + ov[2] / ovh * 0.6; }
          const hl = Math.hypot(hx, hz) || 1;
          v[0] = hx / hl * o.knock + ov[0] * 0.3; v[2] = hz / hl * o.knock + ov[2] * 0.3;
          v[1] = Math.max(v[1], o.knock * 0.45 + 2);
          pl.state = 'ragdoll'; pl.stT = 0; pl.hitCd = 0.6;
          pl.gv = [0, 0, 0];
          cb.onHit && cb.onHit(o);
          continue;
        }
        if (ny > 0.55) {
          if (o.bounce) { v[1] = o.bounce; pl.gv = [0, 0, 0]; cb.onBounce && cb.onBounce(o); continue; }
          pl.grounded = true;
          if (ny > gNy) {
            gNy = ny; groundObj = o; gN = [nx, ny, nz];
            const g = ov.slice();
            if (o.conveyor) { const c = o.conveyor; g[0] += o.m[0] * c[0] + o.m[1] * c[1] + o.m[2] * c[2]; g[2] += o.m[6] * c[0] + o.m[7] * c[1] + o.m[8] * c[2]; }
            pl.gv = g;
          }
          if (o.crumble && ny > 0.85) cb.onTile && cb.onTile(o);
          if (o.paint && ny > 0.85) cb.onPaint && cb.onPaint(o);
        }
      }
    }
  }
  if (!pl.grounded && wasGrounded) { /* mantém gv como referência no ar */ }
  if (pl.grounded && !groundObj) pl.gv = [0, 0, 0];
  pl.groundObj = groundObj; pl.gn = gN;

  // Empurrão entre jogadores
  if (others) {
    for (const q of others) {
      const dx = p[0] - q[0], dz = p[2] - q[2], dy = p[1] - q[1];
      const d = Math.hypot(dx, dz);
      if (d < 0.95 && d > 1e-4 && Math.abs(dy) < 1) {
        const k = (0.95 - d) * 0.5;
        p[0] += dx / d * k; p[2] += dz / d * k;
        v[0] += dx / d * k * 6; v[2] += dz / d * k * 6;
      }
    }
  }
  const wind = [0, 0];
  for (const z of world.zones) {
    if (!z.on || !pointInside(z, p)) continue;
    if (z.wind) { if (!z.windOn || z.windOn(world.t)) { wind[0] += z.wind[0]; wind[1] += z.wind[1]; } continue; }
    cb.onZone && cb.onZone(z);
  }
  pl.wind = wind;
  if (p[1] < killYAt(world.map, world.t)) cb.onFall && cb.onFall();
}

// Código de animação: 0 chão, 1 ar, 2 mergulho, 3 tombo, 4 agarrando
// Empurrão recebido: tranco na direção (dx,dz) e tombo curto.
export function applyShove(pl, dx, dz) {
  const l = Math.hypot(dx, dz) || 1;
  pl.v[0] += dx / l * 11; pl.v[2] += dz / l * 11; pl.v[1] = Math.max(pl.v[1], 5);
  pl.state = 'ragdoll'; pl.stT = 0.45; pl.grounded = false; pl.gv = [0, 0, 0];
}
// Quem está agarrado é arrastado na direção de quem agarra.
export function applyDrag(pl, gp, dt) {
  const dx = gp[0] - pl.p[0], dz = gp[2] - pl.p[2], d = Math.hypot(dx, dz);
  if (d > 1.25 && d < 4) { const k = Math.min(1, (d - 1.25) * 6 * dt); pl.p[0] += dx / d * (d - 1.25) * k; pl.p[2] += dz / d * (d - 1.25) * k; }
}
export function animCode(pl) {
  if (pl.state === 'ragdoll') return 3;
  if (pl.shoveT > 0) return 5;
  if (pl.state === 'dive' || pl.state === 'slide') return 2;
  if (pl.grabbing) return 4;
  return pl.grounded ? 0 : 1;
}

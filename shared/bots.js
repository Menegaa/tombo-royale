// IA simples para os bots (roda no servidor).
const BOT_NAMES = ['Bolota', 'Pipoca', 'Gelatina', 'Torresmo', 'Jujuba', 'Paçoca', 'Fofura', 'Biscoito', 'Quindim', 'Tapioca', 'Pudim', 'Cocada', 'Brigadeiro', 'Caju', 'Pitoco', 'Rabanada', 'Moranguinho', 'Coxinha', 'Pastel', 'Mandioca', 'Amendoim', 'Farofa', 'Chiclete', 'Pirulito'];
export function botName(i) { return BOT_NAMES[i % BOT_NAMES.length] + (i >= BOT_NAMES.length ? ' ' + (1 + Math.floor(i / BOT_NAMES.length)) : ''); }

export class BotBrain {
  constructor(seed) {
    this.r = mulberry(seed);
    this.skill = 0.55 + this.r() * 0.45;
    this.speedMul = 0.82 + this.skill * 0.18;
    this.idx = 0; this.off = this.r() * 2 - 1;
    this.target = null; this.retarget = 0;
    this.stuckT = 0; this.last = null; this.jumpCd = 0; this.react = 0;
  }
  reset() { this.learn = (this.learn || 0) + 1; this.paintTarget = null; this.tiles = null; this.idx = 0; this.target = null; this.stuckT = 0; this.last = null; }

  think(pl, world, t, dt, ctx) {
    const map = world.map, p = pl.p, r = this.r;
    if (map.mode === 'team' && !this.tiles) this.tiles = world.objs.filter(o => o.paint);
    const inp = { mx: 0, mz: 0, jump: false, dive: false, grab: null };
    this.jumpCd -= dt;
    if (pl.state === 'ragdoll') return inp;
    let dir = null, wait = false, curWp = null;

    if (map.path && (map.mode === 'race' || map.finalType === 'race')) {
      const path = map.path;
      while (this.idx < path.length - 1 && p[2] > path[this.idx].p[2] - 0.8) { this.idx++; this.off = r() * 2 - 1; }
      if (this.idx > 0 && p[2] < path[this.idx - 1].p[2] - 6) { // voltou (respawn)
        this.idx = 0; while (this.idx < path.length - 1 && p[2] > path[this.idx].p[2] - 0.8) this.idx++;
      }
      const wp = path[this.idx]; curWp = wp;
      // Trilha Escondida: às vezes o bot chuta o bloco errado (a cada queda ele lembra mais do caminho).
      if (this.gIdx !== this.idx) {
        this.gIdx = this.idx; this.gOff = 0;
        if (wp.guess && r() < 0.3 * (1.3 - this.skill) * 0.7 ** (this.learn || 0)) { this.gOff = (r() < 0.5 ? -1 : 1) * wp.guess; if (Math.abs(wp.p[0] + this.gOff) > wp.lim + 0.1) this.gOff = -this.gOff; }
      }
      const tx = wp.p[0] + this.off * wp.w + (this.gOff || 0), tz = wp.p[2];
      dir = norm(tx - p[0], tz - p[2]);
      wait = !!wp.wait;
    } else if (map.mode === 'team' && ctx.paint) {
      const myTeam = ctx.teams[ctx.id];
      const tt = this.paintTarget;
      if (!tt || ctx.paint.get(tt.id) === myTeam || Math.hypot(tt.wp[0] - p[0], tt.wp[2] - p[2]) < 0.6) {
        let best = null, bs = -1e9;
        for (let k = 0; k < 24; k++) {
          const o = this.tiles[Math.floor(r() * this.tiles.length)];
          if (ctx.paint.get(o.id) === myTeam) continue;
          const d = Math.hypot(o.wp[0] - p[0], o.wp[2] - p[2]);
          const sc = -d + (ctx.paint.has(o.id) ? 2 : 0) + r() * 2;
          if (sc > bs) { bs = sc; best = o; }
        }
        this.paintTarget = best;
      }
      dir = this.paintTarget ? norm(this.paintTarget.wp[0] - p[0], this.paintTarget.wp[2] - p[2]) : this.wander(pl, world);
    } else if (map.zoneAt) {
      const z = map.zoneAt(t);
      if (!this.zOff || r() < 0.01) this.zOff = [(r() - 0.5) * z[3], (r() - 0.5) * z[3]];
      const tx = z[0] + this.zOff[0], tz = z[2] + this.zOff[1];
      dir = Math.hypot(tx - p[0], tz - p[2]) < 0.6 ? null : norm(tx - p[0], tz - p[2]);
      if (pl.grounded && this.jumpCd <= 0 && z[1] > p[1] + 0.3 && Math.hypot(z[0] - p[0], z[2] - p[2]) < z[3] + 7 && r() < 0.08) { inp.jump = true; this.jumpCd = 0.6; }
    } else if (map.mode === 'hunt' || map.finalType === 'hunt') {
      const holders = ctx.flags, me = ctx.id;
      let best = null, bd = 1e9;
      const iHave = holders.has(me);
      for (const o of ctx.others) {
        if (o.id === me) continue;
        const hasF = holders.has(o.id);
        if (iHave === hasF) continue;
        const d = Math.hypot(o.p[0] - p[0], o.p[2] - p[2]);
        if (d < bd) { bd = d; best = o; }
      }
      if (best) {
        if (iHave) {
          if (bd < 8) dir = norm(p[0] - best.p[0] - p[0] * 0.08, p[2] - best.p[2] - p[2] * 0.08);
          else dir = this.wander(pl, world);
        } else {
          dir = norm(best.p[0] - p[0], best.p[2] - p[2]);
          if (bd < 1.7) inp.grab = best.id;
          else if (bd < 3.5 && r() < 0.02 * this.skill) inp.dive = true;
        }
      } else dir = this.wander(pl, world);
    } else if (map.tilt) {
      // Prato Torto: anda para o lado mais alto, perto do centro.
      const w = this.wander(pl, world) || [0, 0], n = pl.gn || [0, 1, 0];
      dir = norm(w[0] * 0.3 - n[0] * 1.5 - p[0] * 0.25, w[1] * 0.3 - n[2] * 1.5 - p[2] * 0.25);
    } else if (map.drum) {
      // Rolão: corre contra o giro para ficar no topo.
      const sx = this.wander(pl, world), dg = map.drum, u = Math.max(0, t);
      const surf = (dg.ang(u + 0.05) - dg.ang(u)) / 0.05 * dg.R, mz = surf / 7.5 + (0.2 - p[2]) * 0.3;
      inp.mx = Math.max(-0.6, Math.min(0.6, (this.off * 9.5 - p[0]) * 0.2)); inp.mz = Math.max(-0.3, Math.min(1, mz));
      this.dash = Math.max(0, (this.dash || 0) - dt);
      const holeAhead = !world.supportAt(p[0], p[1], p[2] + 0.9) || !world.supportAt(p[0], p[1], p[2] + 1.5);
      if (holeAhead && p[2] < 1.2 && pl.grounded && r() < 0.5 + this.skill * 0.5) this.dash = 0.35;
      if (this.dash > 0) inp.mz = 1;
      if (pl.grounded && this.jumpCd <= 0 && this.dash > 0 && !world.supportAt(p[0], p[1], p[2] + 0.7)) { inp.jump = true; this.jumpCd = 0.5; }
      return inp;
    } else if (map.waves) {
      dir = this.dodgeWalls(pl, world, t);
    } else if (map.colorGame) {
      dir = this.seekColor(pl, world, t);
    } else {
      dir = this.wander(pl, world);
    }

    if (map.arena && map.arena.tiles) {
      // Azulejos: vai para o centro de um azulejo vizinho intacto.
      const near = (x, z) => Math.hypot(x - p[0], z - p[2]);
      let tt = this.tileTarget && !world.tileFall.has(this.tileTarget.id) && this.tileTarget.on ? this.tileTarget : null;
      if (tt && near(tt.wp[0], tt.wp[2]) < 0.5) tt = null;
      if (!tt && pl.grounded) {
        const cur = dir || [Math.sin(pl.yaw), Math.cos(pl.yaw)];
        let bs = -1e9;
        for (const o of world.crumbles) {
          if (!o.on || world.tileFall.has(o.id) || Math.abs(o.wp[1] - (p[1] - 0.8)) > 1.2) continue;
          const d = near(o.wp[0], o.wp[2]);
          if (d < 1.2 || d > 7) continue;
          const sc = ((o.wp[0] - p[0]) * cur[0] + (o.wp[2] - p[2]) * cur[1]) / d - d * 0.25 - (d > 4.2 ? 3 : 0) + r() * 0.6 - Math.hypot(o.wp[0], o.wp[2]) * 0.03;
          if (sc > bs) { bs = sc; tt = o; }
        }
      }
      this.tileTarget = tt;
      if (tt) {
        const d = norm(tt.wp[0] - p[0], tt.wp[2] - p[2]);
        if (d) {
          const far = near(tt.wp[0], tt.wp[2]) > 4.2;
          const k = far ? 1 : 0.45 + this.skill * 0.2; inp.mx = d[0] * k; inp.mz = d[1] * k;
          if (far && pl.grounded && this.jumpCd <= 0 && !world.freshTileAt(p[0] + d[0] * 1.2, p[1], p[2] + d[1] * 1.2) && Math.hypot(pl.v[0], pl.v[2]) > 5) { inp.jump = true; this.jumpCd = 0.8; }
        }
      }
      return inp;
    }
    if (dir && !(curWp && curWp.guess)) {
      // Proteção de borda: não anda para o vazio.
      if (pl.grounded && !world.supportAt(p[0] + dir[0] * 0.9, p[1], p[2] + dir[1] * 0.9) && !world.supportAt(p[0] + dir[0] * 1.3, p[1], p[2] + dir[1] * 1.3) && !world.supportAt(p[0] + dir[0] * 1.1 + dir[1] * 0.3, p[1], p[2] + dir[1] * 1.1 - dir[0] * 0.3)) {
        let land = false;
        for (const d of [2.4, 3.4, 4.4]) if (world.supportAt(p[0] + dir[0] * d, p[1] + 1.8, p[2] + dir[1] * d, 5)) { land = true; break; }
        if (land && this.jumpCd <= 0 && !world.hazardAt([p[0] + dir[0] * 2, p[1] + 1, p[2] + dir[1] * 2], t + 0.4)) {
          inp.jump = true; this.jumpCd = 0.5;
        } else if (!land || wait) {
          if (!(map.path && map.mode !== 'hunt')) this.target = null;
          dir = null;
        } else dir = null;
      }
    }
    // Desvio de obstáculos perigosos
    this.react -= dt;
    if (this.react <= 0) {
      this.react = 0.06 + (1 - this.skill) * 0.12;
      let danger = false;
      for (const la of [0.15, 0.3, 0.45]) {
        if (world.hazardAt([p[0] + pl.v[0] * la, p[1], p[2] + pl.v[2] * la], t + la, 0.75)) { danger = true; break; }
      }
      if (danger && pl.grounded && this.jumpCd <= 0) {
        if (r() < 0.55 + this.skill * 0.4 && !world.hazardAt([p[0], p[1] + 1.4, p[2]], t + 0.35, 0.7)) { inp.jump = true; this.jumpCd = 0.4; }
      }
    }
    // Preso?
    if (!this.last) this.last = p.slice();
    this.stuckT += dt;
    if (this.stuckT > 1.5) {
      const moved = Math.hypot(p[0] - this.last[0], p[2] - this.last[2]);
      if (moved < 0.6 && dir && !wait) { inp.jump = true; this.off = r() * 2 - 1; this.target = null; }
      this.stuckT = 0; this.last = p.slice();
    }
    if (ctx.others && map.mode !== 'hunt' && map.finalType !== 'hunt' && !map.drum && r() < (map.zoneAt ? 0.04 : 0.012) * this.skill) {
      const fx = Math.sin(pl.yaw), fz = Math.cos(pl.yaw);
      for (const o of ctx.others) {
        if (o.id === ctx.id) continue;
        const dx = o.p[0] - p[0], dz = o.p[2] - p[2], d = Math.hypot(dx, dz);
        if (d < 1.5 && Math.abs(o.p[1] - p[1]) < 1 && (dx * fx + dz * fz) / (d || 1) > 0.5) { inp.shove = o.id; break; }
      }
    }
    if (dir) { const k = map.arena && map.arena.tiles ? 0.55 : 1; inp.mx = dir[0] * this.speedMul * k; inp.mz = dir[1] * this.speedMul * k; }
    return inp;
  }

  // Paredão: alinha com o buraco do próximo paredão.
  dodgeWalls(pl, world, t) {
    const map = world.map, p = pl.p, H = map.waveH;
    let best = null, bt = 1e9;
    for (const w of map.waves) {
      if (t < w.t0 - 1) continue;
      const pos = w.dir * (-(H + 3) + w.speed * (t - w.t0)), c = w.axis === 'z' ? p[2] : p[0];
      const ahead = w.dir * (c - pos); if (ahead < -0.6) continue;
      const tt = ahead / w.speed; if (tt < bt) { bt = tt; best = w; }
    }
    if (!best || bt > 0.6 + this.skill * 2.2) return this.wander(pl, world);
    const lat = best.axis === 'z' ? p[0] : p[2], along = best.axis === 'z' ? p[2] : p[0];
    let g = best.gaps[0]; for (const q of best.gaps) if (Math.abs(q - lat) < Math.abs(g - lat)) g = q;
    g += this.off * (1.3 - this.skill) * 2.2;
    // Às vezes o bot se confunde e vai para o lugar errado.
    this.waveErr ||= new Map();
    if (!this.waveErr.has(best.t0)) this.waveErr.set(best.t0, this.r() < 0.3 * (1.25 - this.skill) ? (this.r() - 0.5) * 16 : null);
    if (this.waveErr.get(best.t0) != null) g = this.waveErr.get(best.t0);
    const dl = g - lat, da = -along * 0.15;
    if (Math.abs(dl) < 0.35) return Math.abs(along) > 6 ? norm(best.axis === 'z' ? 0 : da, best.axis === 'z' ? da : 0) : null;
    return best.axis === 'z' ? norm(dl, da) : norm(da, dl);
  }
  // Cor Certa: corre para o bloco mais perto com a cor do telão.
  seekColor(pl, world, t) {
    const cg = world.map.colorGame, p = pl.p, ph = cg.phase(t);
    if (t < 4 || ph.u < (1 - this.skill) * 2.5) return this.wander(pl, world);
    this.colErr ||= new Map();
    if (!this.colErr.has(ph.k)) this.colErr.set(ph.k, this.r() < 0.22 * (1.25 - this.skill) ? Math.floor(this.r() * cg.PAL.length) : null);
    const want = this.colErr.get(ph.k) ?? cg.target(ph.k);
    let best = null, bd = 1e9;
    cg.tiles.forEach(([x, z], i) => { if (cg.colOf(ph.k, i) !== want) return; const d = Math.hypot(x - p[0], z - p[2]); if (d < bd) { bd = d; best = [x, z]; } });
    if (!best || bd < 0.5) return null;
    return norm(best[0] - p[0], best[1] - p[2]);
  }
  wander(pl, world) {
    const map = world.map, p = pl.p, r = this.r, a = map.arena;
    this.retarget -= 1 / 20;
    const reached = this.target && Math.hypot(this.target[0] - p[0], this.target[1] - p[2]) < 1.2;
    if (!this.target || reached || this.retarget <= 0) {
      this.target = null;
      for (let k = 0; k < 14; k++) {
        let x, z;
        if (a.type === 'circle') { const ang = r() * 6.283, d = Math.sqrt(r()) * a.r; x = Math.cos(ang) * d; z = Math.sin(ang) * d; }
        else { x = (r() - 0.5) * a.w; z = (r() - 0.5) * a.d; }
        if (a.tiles && Math.hypot(x - p[0], z - p[2]) > 9) continue;
        if (a.tiles ? world.freshTileAt(x, p[1], z) : world.supportAt(x, p[1] + 0.3, z, 1.2)) { this.target = [x, z]; break; }
      }
      this.retarget = 1.5 + r() * 2.5;
      if (!this.target) return null;
    }
    return norm(this.target[0] - p[0], this.target[1] - p[2]);
  }
}

function norm(x, z) { const l = Math.hypot(x, z); return l < 1e-4 ? null : [x / l, z / l]; }
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

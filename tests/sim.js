// Simula 20 bots em cada mapa e reporta resultados (node tests/sim.js [mapa])
import { MAPS, buildMap } from '../shared/maps.js';
import { World, newPlayer, stepPlayer, TILE_DELAY, raceRespawn } from '../shared/physics.js';
import { BotBrain } from '../shared/bots.js';

const only = process.argv[2];
let fail = false;
for (const id of Object.keys(MAPS)) {
  if (only && id !== only) continue;
  const map = buildMap(id, 12345 + id.length);
  const world = new World(map);
  const bots = map.spawns.slice(0, 20).map((s, i) => ({ id: i, pl: newPlayer(s), brain: new BotBrain(i * 77 + 3), done: false, out: false, cp: -1, falls: 0 }));
  const flags = new Set(bots.slice(0, 10).map(b => b.id));
  const teams = {}; bots.forEach(b => { teams[b.id] = b.id % 3; }); const paint = new Map();
  const dt = 1 / 60; let t = 0, finished = 0, firstFin = null, tiles = 0;
  const limit = Math.min(map.duration, 150);
  const t0 = Date.now();
  while (t < limit) {
    world.update(t, dt);
    const others = bots.filter(b => !b.done && !b.out).map(b => ({ id: b.id, p: b.pl.p }));
    for (const b of bots) {
      if (b.done || b.out) continue;
      const inp = b.brain.think(b.pl, world, t, dt, { flags, id: b.id, others, teams, paint });
      stepPlayer(b.pl, inp, world, dt, others.filter(o => o.id !== b.id).map(o => o.p), {
        onZone: (z) => {
          if (z.zone === 'cp' && z.cp > b.cp) b.cp = z.cp;
          if ((z.zone === 'finish' || z.zone === 'crown') && !b.done) { b.done = true; finished++; if (firstFin == null) firstFin = t; }
        },
        onPaint: (o) => paint.set(o.id, teams[b.id]),
        onTile: (o) => { if (!world.tileFall.has(o.id)) { world.tileFall.set(o.id, t + TILE_DELAY); tiles++; } },
        onFall: () => {
          b.falls++; if (process.env.DBG) (globalThis.FZ ||= {})[Math.round(b.pl.p[2] / 4) * 4 + (b.pl.state === "ragdoll" ? "r" : "")] = ((globalThis.FZ||{})[Math.round(b.pl.p[2] / 4) * 4 + (b.pl.state === "ragdoll" ? "r" : "")] || 0) + 1;
          if (map.mode === 'race' || map.finalType === 'race') {
            const s = raceRespawn(map, b.cp, t, map.spawns[b.id]);
            b.pl = newPlayer(s); b.brain.reset();
          } else if (map.mode === 'hunt' || map.mode === 'team' || map.mode === 'zone' || map.finalType === 'hunt') { b.pl = newPlayer(map.spawns[b.id % map.spawns.length]); }
          else { b.out = true; b.outT = t; }
        },
      });
    }
    t += dt;
    if ((map.mode === 'race' || map.finalType === 'race') && finished >= 20) break;
  }
  const alive = bots.filter(b => !b.out && !b.done).length;
  const falls = bots.reduce((a, b) => a + b.falls, 0);
  const maxZ = Math.max(...bots.map(b => b.pl.p[2])).toFixed(1);
  const race = map.mode === 'race' || map.finalType === 'race';
  console.log(`${id.padEnd(16)} ${map.mode.padEnd(8)} t=${t.toFixed(0)}s fin=${finished} first=${firstFin?.toFixed(1)} alive=${alive} falls=${falls} tiles=${tiles} maxZ=${maxZ} objs=${map.objects.length} cpu=${Date.now() - t0}ms`);
  if (map.mode === 'team') { const sc = [0, 0, 0]; for (const v of paint.values()) sc[v]++; console.log('   placar times:', sc.join(' / '), 'de', map.objects.filter(o => o.paint).length); }
  const outs = bots.filter(b => b.out).map(b => b.outT).sort((a, b) => a - b);
  if (outs.length) console.log('   eliminações: 25%=' + outs[4]?.toFixed(0) + 's 50%=' + outs[9]?.toFixed(0) + 's 75%=' + outs[14]?.toFixed(0) + 's');
  if (process.env.DBG) { console.log(globalThis.FZ); globalThis.FZ = {}; }
  if (race && finished < 3) fail = true;
}
if (fail) { console.log('FALHA: corrida com poucos finalistas'); process.exit(1); }

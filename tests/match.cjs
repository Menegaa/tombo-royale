// Partida completa com um cliente em piloto automático (?auto) contra 19 bots.
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:3000';
const OUT = process.argv[3] || '.';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage({ viewport: { width: 800, height: 450 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(URL + '/?auto');
  await page.fill('#name', 'Robô');
  await page.click('#btnPlay');
  let lastIdx = -1; const t0 = Date.now(); let shots = 0;
  while (Date.now() - t0 < 900000) {
    const s = await page.evaluate(() => { const G = window.__tombo.G; return { screen: window.__tombo.screen, win: !document.querySelector('#winner').classList.contains('hidden') && document.querySelector('#winName').textContent, G: G && { idx: G.m.idx, map: G.map.id, mode: G.mode, n: G.m.ids.length, alive: G.alive, q: G.qualified.has(window.__tombo.myId), e: G.eliminated.has(window.__tombo.myId), t: (Date.now() - G.m.startAt) / 1000 } }; });
    if (s.G && s.G.idx !== lastIdx) { lastIdx = s.G.idx; console.log(`rodada ${s.G.idx + 1}: ${s.G.map} (${s.G.mode}) com ${s.G.n}`); }
    if (s.G && s.G.t > 12 && shots <= s.G.idx) { shots++; await page.screenshot({ path: `${OUT}/m${s.G.idx + 1}-${s.G.map}.png` }); }
    if (s.win) { console.log('FIM:', s.win, '| eu:', s.G && (s.G.q ? 'classificado/vencedor' : s.G.e ? 'eliminado' : '?')); await page.screenshot({ path: `${OUT}/m-fim.png` }); break; }
    if (s.G && s.G.e && !s.G.alive) { console.log(`  eliminado na rodada ${s.G.idx + 1}`); }
    if (s.G) { const fps = await page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 1000) requestAnimationFrame(f); else r(n); }; requestAnimationFrame(f); })); if (!this.fpsShown) { this.fpsShown = 1; console.log('  fps no teste:', fps); } }
    await page.waitForTimeout(2000);
  }
  console.log('eventos:', await page.evaluate(() => window.__tombo.evlog));
  console.log('erros:', errors.length ? errors.slice(0, 8) : 'nenhum');
  await browser.close();
})();

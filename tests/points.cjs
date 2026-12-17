// Partida no modo Pontos (3 rodadas) com cliente em piloto automático.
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
  await page.click('#btnCreate');
  await page.waitForSelector('#lobby:not(.hidden)');
  await page.selectOption('#scoring', 'points');
  await page.waitForSelector('#roundsWrap:not(.hidden)');
  await page.selectOption('#rounds', '3');
  await page.waitForTimeout(300);
  await page.screenshot({ path: OUT + '/p-lobby.png' });
  await page.click('#btnStart');
  let shot = -1;
  const t0 = Date.now();
  while (Date.now() - t0 < 600000) {
    const s = await page.evaluate(() => { const G = window.__tombo.G; return { win: !document.querySelector('#winner').classList.contains('hidden'), res: !document.querySelector('#results').classList.contains('hidden') && document.querySelector('#resTitle').textContent, G: G && { sh: G.shoves || 0, idx: G.m.idx, map: G.map.id, mode: G.mode, n: G.m.ids.length, mult: G.m.mult } }; });
    if (s.res && shot !== 100 + s.G.idx) { shot = 100 + s.G.idx; console.log(`  ${s.res}: ` + await page.textContent('#resList')); await page.screenshot({ path: `${OUT}/p-placar${s.G.idx + 1}.png` }); }
    if (s.G && shot < s.G.idx) { shot = s.G.idx; console.log(`rodada ${s.G.idx + 1}: ${s.G.map} (${s.G.mode}) com ${s.G.n}, x${s.G.mult}`, 'empurrões até agora:', s.G.sh); }
    if (s.win) { console.log('FIM:', await page.textContent('#winName')); await page.screenshot({ path: `${OUT}/p-fim.png` }); break; }
    await page.waitForTimeout(1500);
  }
  console.log('erros:', errors.length ? errors.slice(0, 8) : 'nenhum');
  await browser.close();
})();

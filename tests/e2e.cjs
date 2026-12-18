// Teste ponta a ponta: 2 navegadores entram numa sala privada, completam com bots e jogam.
// Uso: node tests/e2e.cjs [url] [pastaDeScreenshots]
const { chromium } = require('playwright');
const URL = process.argv[2] || 'http://localhost:3000';
const OUT = process.argv[3] || '.';
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const errors = [];
  const mk = async (name) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('console', m => { if (m.type() === 'error') errors.push(name + ': ' + m.text()); });
    page.on('pageerror', e => errors.push(name + ': ' + e.message));
    await page.goto(URL);
    await page.fill('#name', name);
    return page;
  };
  const a = await mk('Ana'), b = await mk('Beto');
  await a.screenshot({ path: OUT + '/01-menu.png' });
  await a.click('#btnCreate');
  await a.waitForSelector('#lobby:not(.hidden)');
  const code = await a.textContent('#roomCode');
  await b.fill('#code', code); await b.click('#btnJoin');
  await b.waitForSelector('#lobby:not(.hidden)');
  await a.waitForFunction(() => document.querySelectorAll('#lobbyList li').length === 2);
  await a.screenshot({ path: OUT + '/02-lobby.png' });
  await a.click('#btnStart');
  await a.waitForFunction(() => window.__tombo.G, null, { timeout: 15000 });
  await a.waitForTimeout(1500);
  await a.screenshot({ path: OUT + '/03-intro.png' });
  const info = await a.evaluate(() => ({ map: window.__tombo.G.map.id, n: window.__tombo.G.m.ids.length, quota: window.__tombo.G.m.quota }));
  console.log('rodada 1:', info);
  await a.waitForFunction(() => (Date.now() - window.__tombo.G.m.startAt) > 500, null, { timeout: 15000 });
  // Ana anda para frente e pula; Beto fica parado
  await a.keyboard.down('KeyW');
  for (let i = 0; i < 6; i++) { await a.keyboard.press('Space'); await a.waitForTimeout(500); }
  await a.screenshot({ path: OUT + '/04-jogo.png' });
  await b.screenshot({ path: OUT + '/05-jogo-beto.png' });
  const st = await a.evaluate(() => { const G = window.__tombo.G; return { p: G.pl.p.map(x => +x.toFixed(1)), alive: G.alive, avs: G.av.size, snaps: [...G.av.values()].filter(v => v.snaps.length > 0).length }; });
  console.log('estado Ana:', st);
  await a.keyboard.up('KeyW');
  // Espera até uma rodada terminar
  await a.waitForSelector('#results:not(.hidden), #winner:not(.hidden)', { timeout: 330000 }); // corridas vão até 300 s
  await a.screenshot({ path: OUT + '/06-resultado.png' });
  console.log('resultado:', (await a.textContent('#resTitle')) || (await a.textContent('#winName')));
  await a.waitForFunction(() => window.__tombo.G && window.__tombo.G.m.idx === 1, null, { timeout: 30000 }).catch(() => console.log('sem rodada 2 (ambos eliminados?)'));
  const r2 = await a.evaluate(() => window.__tombo.G && { map: window.__tombo.G.map.id, mode: window.__tombo.G.mode, n: window.__tombo.G.m.ids.length });
  console.log('rodada 2:', r2);
  await a.waitForTimeout(8000);
  await a.screenshot({ path: OUT + '/07-rodada2.png' });
  console.log('erros:', errors.length ? errors.slice(0, 10) : 'nenhum');
  await browser.close();
})();

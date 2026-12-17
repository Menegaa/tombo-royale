// Gera as prévias das cartas da roleta (public/img/maps/<id>.jpg).
// Uso: npm start (em outro terminal) e depois `node tools/thumbs.cjs [url]`.
const { chromium } = require('playwright');
const path = require('path');
const base = process.argv[2] || 'http://localhost:3000';
(async () => {
  const { MAPS } = await import('../shared/maps.js');
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const p = await b.newPage({ viewport: { width: 640, height: 400 }, deviceScaleFactor: 1 });
  p.on('pageerror', e => console.log('ERR', e.message));
  for (const id of Object.keys(MAPS)) {
    await p.goto(`${base}/tools/thumbs.html?id=${id}`);
    await p.waitForFunction(() => document.title === 'ready', null, { timeout: 60000 });
    await p.screenshot({ path: path.join(__dirname, '../public/img/maps', id + '.jpg'), type: 'jpeg', quality: 78 });
    console.log('ok', id);
  }
  await b.close();
})();

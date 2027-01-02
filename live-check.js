// Prueba en vivo (CI): móvil emulado contra la web publicada. Muestra errores, peso y tiempo; guarda capturas.
const { chromium, devices } = require('playwright');
const URL = process.env.SITE || 'https://tiny-barajas.tinybarajas.workers.dev/';
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader'] });
  for (const [name, dev] of [['movil', devices['Pixel 5']], ['escritorio', { viewport: { width: 1280, height: 800 } }]]) {
    const p = await (await b.newContext(dev)).newPage();
    const errs = [], big = []; let bytes = 0;
    p.on('pageerror', (e) => errs.push('JS: ' + e.message.slice(0, 160)));
    p.on('console', (m) => { if (m.type() === 'error') errs.push('consola: ' + m.text().slice(0, 160)); });
    p.on('requestfailed', (r) => errs.push('FALLO ' + r.url().slice(0, 100)));
    p.on('response', async (r) => {
      try { const n = (await r.body()).length; bytes += n; const h = r.headers(); if (n > 150000) big.push(`${n} ${r.status()} enc=${h['content-encoding'] || '-'} ${h['content-type'] || ''} ${r.url().replace(URL, '/').slice(0, 70)}`); } catch {}
    });
    const t = Date.now();
    await p.goto(URL, { waitUntil: 'load', timeout: 60000 }).catch((e) => errs.push('goto ' + e.message));
    const tl = Date.now() - t;
    await p.waitForFunction(() => document.querySelector('canvas'), null, { timeout: 30000 }).catch(() => errs.push('sin canvas'));
    await p.waitForTimeout(12000);
    await p.screenshot({ path: `live-${name}.png` });
    console.log(`\n== ${name}: load ${tl} ms, ${(bytes / 1e6).toFixed(2)} MB descargados`);
    console.log('grandes:\n' + big.slice(0, 12).join('\n')); console.log('errores:\n' + (errs.slice(0, 15).join('\n') || 'ninguno'));
  }
  await b.close();
})();

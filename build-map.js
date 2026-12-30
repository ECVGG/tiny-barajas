// Tiny Barajas - (c) 2026 ECVGG - MIT
// Prepara la maqueta una sola vez (public/scene.json) para que la web cargue sin esperar.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const Scene = require('./public/map.js');

const PORT = 3999;
const LAYERS = ['airport', 'land', 'detail', 'b00', 'b01', 'b02', 'b10', 'b11', 'b12', 'b20', 'b21', 'b22'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function layer(name) {
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/api/map/${name}`);
      if (r.ok) return (await r.json()).data.elements;
    } catch {}
    console.log(`Capa "${name}": intento ${attempt} de 5 fallido`);
    if (attempt < 5) await sleep(attempt * Number(process.env.RETRY_MS || 15000));
  }
  throw new Error(`No se pudo descargar la capa "${name}"`);
}

(async () => {
  const server = spawn(process.execPath, [...process.execArgv, path.join(__dirname, 'server.js')],
    { env: { ...process.env, PORT }, stdio: 'inherit' });
  try {
    await sleep(1000);
    const ids = new Set(), elements = [];
    for (const name of LAYERS)
      for (const e of await layer(name)) if (!ids.has(e.type + e.id)) { ids.add(e.type + e.id); elements.push(e); }
    // Plantas reales del Catastro para los edificios de OSM que no traen altura (opcional).
    try {
      const pts = JSON.parse(fs.readFileSync(path.join(__dirname, 'catastro-heights.json'), 'utf8')), cell = new Map();
      const key = (lo, la) => `${Math.floor(lo / 0.0003)},${Math.floor(la / 0.0003)}`;
      for (const [lo, la, n] of pts) cell.set(key(lo, la), n);
      let used = 0;
      for (const e of elements) {
        const t = e.tags || {};
        if (!t.building || t.height || t['building:levels']) continue;
        const g = e.geometry || (e.bounds && [{ lon: (e.bounds.minlon + e.bounds.maxlon) / 2, lat: (e.bounds.minlat + e.bounds.maxlat) / 2 }]);
        if (!g?.length) continue;
        const lo = g.reduce((a, p) => a + p.lon, 0) / g.length, la = g.reduce((a, p) => a + p.lat, 0) / g.length;
        const n = cell.get(key(lo, la));
        if (n) { t['building:levels'] = String(n); e.tags = t; used++; }
      }
      console.log(`Catastro: ${used} edificios con plantas reales`);
    } catch { console.log('Sin datos del Catastro: alturas estimadas'); }
    // Color real de los tejados desde la ortofoto PNOA (opcional: sin foto, colores por defecto).
    try {
      const { roofColour } = require('./roofs');
      let got = 0, tried = 0;
      for (const e of elements) {
        const t = e.tags || {};
        if (!t.building || t['roof:colour'] || !e.geometry || e.geometry.length < 4) continue;
        tried++;
        const c = await roofColour(e.geometry.map((p) => [p.lon, p.lat]));
        if (c) { t['roof:colour'] = c; e.tags = t; got++; }
      }
      console.log(`Tejados: ${got} de ${tried} con color real de la ortofoto`);
    } catch (err) { console.log('Tejados: sin ortofoto,', err.message); }
    // Diagnóstico visible en el registro de CI: qué hay realmente en los datos y qué sale en la escena.
    const hw = elements.filter((e) => e.tags?.highway), count = (f) => hw.filter(f).length;
    console.log(`Diagnóstico OSM: ${elements.length} elementos · carreteras ${hw.length} · con bridge ${count((e) => e.tags.bridge && e.tags.bridge !== 'no')} · con tunnel ${count((e) => e.tags.tunnel && e.tags.tunnel !== 'no')} · principales con bridge ${count((e) => /^(motorway|trunk|primary)/.test(e.tags.highway) && e.tags.bridge && e.tags.bridge !== 'no')}`);
    const built = Scene.build(elements);
    console.log(`Diagnóstico escena: bloques ${built.blocks.length} · vigas ${built.blocks.filter((b) => b.properties.color === '#7d8089').length} · parapetos ${built.blocks.filter((b) => b.properties.color === '#c7c3b8').length} · roads ${built.roads.length} (con altura ${built.roads.filter((r) => r.h).length}) · torres ${built.towers.length} · ríos ${built.lines.filter((l) => l.properties.kind === 'river').length}`);
    const json = JSON.stringify(built, (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
    fs.writeFileSync(path.join(__dirname, 'public', 'scene.json'), json);
    console.log(`Listo: public/scene.json (${(json.length / 1e6).toFixed(1)} MB)`);
  } catch (e) {
    console.error(e.message + '. Vuelve a ejecutarlo: lo ya descargado se conserva.');
    process.exitCode = 1;
  } finally {
    server.kill();
  }
})();

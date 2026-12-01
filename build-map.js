// Tiny Barajas - (c) 2026 ECVGG - MIT
// Prepara la maqueta una sola vez (public/scene.json) para que la web cargue sin esperar.
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const Scene = require('./public/map.js');

const PORT = 3999;
const LAYERS = ['airport', 'land', 'b00', 'b01', 'b02', 'b10', 'b11', 'b12', 'b20', 'b21', 'b22'];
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
    const json = JSON.stringify(Scene.build(elements), (k, v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
    fs.writeFileSync(path.join(__dirname, 'public', 'scene.json'), json);
    console.log(`Listo: public/scene.json (${(json.length / 1e6).toFixed(1)} MB)`);
  } catch (e) {
    console.error(e.message + '. Vuelve a ejecutarlo: lo ya descargado se conserva.');
    process.exitCode = 1;
  } finally {
    server.kill();
  }
})();

// Tiny Barajas - (c) 2026 ECVGG - MIT
// Trocea public/scene.json en teselas vectoriales estáticas.
const fs = require('fs');
const path = require('path');
const vtModule = require('geojson-vt');
const geojsonvt = vtModule.default || vtModule;
const vtpbf = require('vt-pbf');

const PUB = path.join(__dirname, 'public');
const MINZ = 11, MAXZ = 16;
const scene = JSON.parse(fs.readFileSync(path.join(PUB, 'scene.json'), 'utf8'));
const tiles = new Map();
const [west, south, east, north] = scene.limit;
const tx = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
const ty = (lat, z) => Math.floor((1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z);

for (const name of ['ground', 'lines', 'marks', 'blocks', 'lights']) {
  const index = geojsonvt({ type: 'FeatureCollection', features: scene[name] },
    { maxZoom: MAXZ, indexMaxZoom: 0, tolerance: 1, buffer: 64, extent: 4096 });
  // Zona cubierta por la maqueta, con margen alrededor del aeropuerto.
  for (let z = MINZ; z <= MAXZ; z++)
    for (let x = tx(west - 0.03, z); x <= tx(east + 0.03, z); x++)
      for (let y = ty(north + 0.025, z); y <= ty(south - 0.025, z); y++) {
        const tile = index.getTile(z, x, y);
        if (!tile) continue;
        // Casas, árboles y detalles (small) solo se dibujan desde el zoom 14: las teselas lejanas pesan menos.
        const features = z < 14 ? tile.features.filter((f) => !f.tags?.small) : tile.features;
        if (!features.length) continue;
        const key = `${z}/${x}/${y}`;
        if (!tiles.has(key)) tiles.set(key, {});
        tiles.get(key)[name] = { ...tile, features };
      }
}

const out = path.join(PUB, 'tiles');
fs.rmSync(out, { recursive: true, force: true });
for (const [key, layers] of tiles) {
  const file = path.join(out, key + '.pbf');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, vtpbf.fromGeojsonVt(layers, { version: 2 }));
}
if (!tiles.size) throw new Error('No se ha generado ninguna tesela');
// Coordenadas a 6 decimales (~10 cm): el índice es lo primero que se descarga.
const round = (v) => (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : Array.isArray(v) ? v.map(round) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, round(x)])) : v);
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(round({ minzoom: MINZ, maxzoom: MAXZ, limit: scene.limit, gates: scene.gates, signs: scene.signs, bridges: scene.bridges, roads: scene.roads, towers: scene.towers })));
fs.rmSync(path.join(PUB, 'scene.json')); // ya no se publica
console.log(`${tiles.size} teselas en public/tiles`);

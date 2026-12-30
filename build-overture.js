// Plantas/alturas reales vía Overture Maps (incluye datos del IGN de España), accesible desde GitHub Actions.
// Solo rellena catastro-heights.json si el Catastro no ha aportado datos. Formato: [lon, lat, plantas].
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const OUT = path.join(__dirname, 'catastro-heights.json'), TMP = path.join(require('os').tmpdir(), 'overture.geojson');
try { if (JSON.parse(fs.readFileSync(OUT, 'utf8')).length) { console.log('Ya hay plantas del Catastro; no se usa Overture'); process.exit(0); } } catch {}
execFileSync('overturemaps', ['download', '--bbox=-3.64,40.44,-3.52,40.54', '-f', 'geojson', '--type=building', '-o', TMP], { stdio: 'inherit' });
const out = [];
for (const f of JSON.parse(fs.readFileSync(TMP, 'utf8')).features) {
  const p = f.properties, ds = (p.sources || []).map((s) => s.dataset).join();
  if (!/Instituto Geográfico/.test(ds)) continue; // lo de OSM ya está en la escena
  const n = p.num_floors || (p.height ? Math.round(p.height / 3) : 0);
  if (!(n > 0 && n < 80)) continue;
  const ring = f.geometry.type === 'Polygon' ? f.geometry.coordinates[0] : f.geometry.coordinates[0]?.[0];
  if (!ring?.length) continue;
  out.push([+(ring.reduce((a, c) => a + c[0], 0) / ring.length).toFixed(6), +(ring.reduce((a, c) => a + c[1], 0) / ring.length).toFixed(6), n]);
}
if (out.length) fs.writeFileSync(OUT, JSON.stringify(out));
console.log(`Overture/IGN: ${out.length} edificios con plantas`);

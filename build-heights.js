// Tiny Barajas - (c) 2026 ECVGG - MIT
// Descarga del Catastro (INSPIRE, edificios) el número de plantas por edificio y lo guarda en
// catastro-heights.json: [[lon, lat, plantas], ...]. build-map.js lo usa para los edificios de OSM sin altura.
// Si el servicio falla, no pasa nada: se sigue con las alturas estimadas.
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'catastro-heights.json');
const BOX = [40.40, -3.70, 40.58, -3.45]; // lat/lon sur, oeste, norte, este
const STEP = 0.01;

// Extrae [lon, lat, plantas] del GML de un WFS de edificios (centroide de cada anillo exterior).
function parse(gml) {
  const out = [];
  for (const part of gml.split(/<[\w-]+:(?:Building|BuildingPart)[\s>]/).slice(1)) {
    const floors = /numberOfFloorsAboveGround[^>]*>\s*(\d+)\s*</.exec(part);
    const pos = /<gml:posList[^>]*>([^<]+)</.exec(part);
    if (!floors || !pos) continue;
    const n = pos[1].trim().split(/\s+/).map(Number);
    let la = 0, lo = 0, c = 0;
    for (let i = 0; i + 1 < n.length; i += 2) { la += n[i]; lo += n[i + 1]; c++; } // EPSG:4258: lat lon
    if (c) out.push([+(lo / c).toFixed(6), +(la / c).toFixed(6), +floors[1]]);
  }
  return out;
}

async function main() {
  const all = [];
  // Prueba con una sola tesela: si el servicio no responde como se espera, se enseña la respuesta y se sale rápido.
  const test = `https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=wfs&version=2&request=getfeature&STOREDQUERY_ID=GetBuildingByBBOX&srsName=EPSG::4258&BBOX=40.47,-3.60,40.48,-3.59`;
  try {
    const r = await fetch(test, { signal: AbortSignal.timeout(20000) }), t = await r.text();
    console.log(`Catastro prueba: HTTP ${r.status}, ${t.length} bytes, ${parse(t).length} edificios\n${t.slice(0, 500).replace(/\s+/g, ' ')}`);
    if (!parse(t).length) { fs.writeFileSync(OUT, '[]'); return; }
  } catch (e) { console.log('Catastro no disponible:', e.message); fs.writeFileSync(OUT, '[]'); return; }
  for (let la = BOX[0]; la < BOX[2]; la += STEP)
    for (let lo = BOX[1]; lo < BOX[3]; lo += STEP) {
      const url = `https://ovc.catastro.meh.es/INSPIRE/wfsBU.aspx?service=wfs&version=2&request=getfeature&STOREDQUERY_ID=GetBuildingByBBOX&srsName=EPSG::4258&BBOX=${la},${lo},${la + STEP},${lo + STEP}`;
      try {
        const r = await fetch(url, { signal: AbortSignal.timeout(20000) });
        if (r.ok) all.push(...parse(await r.text()));
      } catch (e) { console.log('Catastro:', e.message); }
      await new Promise((r) => setTimeout(r, 300));
    }
  fs.writeFileSync(OUT, JSON.stringify(all));
  console.log(`Catastro: ${all.length} edificios con plantas`);
}
if (require.main === module) main(); else module.exports = { parse };
module.exports = { parse };

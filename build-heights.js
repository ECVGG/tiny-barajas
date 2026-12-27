// Tiny Barajas - (c) 2026 ECVGG - MIT
// Descarga del Catastro (INSPIRE, edificios) el número de plantas por edificio y lo guarda en
// catastro-heights.json: [[lon, lat, plantas], ...]. build-map.js lo usa para los edificios de OSM sin altura.
// Si el servicio falla, no pasa nada: se sigue con las alturas estimadas.
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, 'catastro-heights.json');

// Proyección UTM huso 30N (ETRS89, EPSG:25830) ida y vuelta (serie de Krüger), suficiente para teselar en metros.
const A = 6378137, F = 1 / 298.257222101, K0 = 0.9996, N = F / (2 - F), E0 = 500000, L0 = -3 * Math.PI / 180;
const AA = A / (1 + N) * (1 + N * N / 4 + N ** 4 / 64);
const ALPHA = [N / 2 - 2 * N * N / 3 + 5 * N ** 3 / 16, 13 * N * N / 48 - 3 * N ** 3 / 5, 61 * N ** 3 / 240];
const BETA = [N / 2 - 2 * N * N / 3 + 37 * N ** 3 / 96, N * N / 48 + N ** 3 / 15, 17 * N ** 3 / 480];
const E = Math.sqrt(F * (2 - F));
function toUTM(lon, lat) {
  const p = lat * Math.PI / 180, l = lon * Math.PI / 180 - L0, t = Math.sinh(Math.atanh(Math.sin(p)) - E * Math.atanh(E * Math.sin(p)));
  const xi = Math.atan2(t, Math.cos(l)), eta = Math.atanh(Math.sin(l) / Math.sqrt(1 + t * t));
  let x = eta, y = xi;
  ALPHA.forEach((a, i) => { x += a * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta); y += a * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta); });
  return [E0 + K0 * AA * x, K0 * AA * y];
}
function fromUTM(x, y) {
  const xi = y / (K0 * AA), eta = (x - E0) / (K0 * AA);
  let xp = xi, ep = eta;
  BETA.forEach((b, i) => { xp -= b * Math.sin(2 * (i + 1) * xi) * Math.cosh(2 * (i + 1) * eta); ep -= b * Math.cos(2 * (i + 1) * xi) * Math.sinh(2 * (i + 1) * eta); });
  const chi = Math.asin(Math.sin(xp) / Math.cosh(ep));
  let p = chi;
  for (let i = 0; i < 6; i++) p = Math.asin(Math.tanh(Math.atanh(Math.sin(chi)) + E * Math.atanh(E * Math.sin(p))));
  return [(L0 + Math.atan2(Math.sinh(ep), Math.cos(xp))) * 180 / Math.PI, p * 180 / Math.PI];
}

// Extrae [lon, lat, plantas] del GML de un WFS de edificios (centroide de cada anillo exterior).
function parse(gml, _atom) {
  const out = [];
  for (const part of gml.split(/<[\w-]+:(?:Building|BuildingPart)[\s>]/).slice(1)) {
    const floors = /numberOfFloorsAboveGround[^>]*>\s*(\d+)\s*</.exec(part);
    const pos = /<gml:posList[^>]*>([^<]+)</.exec(part);
    if (!floors || !pos) continue;
    const n = pos[1].trim().split(/\s+/).map(Number);
    let x = 0, y = 0, c = 0;
    for (let i = 0; i + 1 < n.length; i += 2) { x += n[i]; y += n[i + 1]; c++; }
    if (!c) continue;
    x /= c; y /= c;
    // ETRS89 geográfico (EPSG:4258, la descarga masiva): "lat lon"; proyectado (EPSG:25830, el WFS): "este norte".
    const [lo, la] = Math.abs(x) < 90 && Math.abs(y) < 180 ? [y, x] : fromUTM(x, y);
    out.push([+lo.toFixed(6), +la.toFixed(6), +floors[1]]);
  }
  return out;
}

const BOX = [40.44, -3.64, 40.54, -3.52]; // lat sur, lon oeste, lat norte, lon este (entorno del aeropuerto)
const TILE = 1000; // m: 1 km² por petición (el servicio admite hasta 4 km² y 5.000 elementos)
const HOSTS = ['https://ovc.catastro.meh.es', 'http://ovc.catastro.meh.es']; // el segundo solo si el primero no responde
const url = (h, x, y) => `${h}/INSPIRE/wfsBU.aspx?service=wfs&version=2&request=getfeature&typenames=BU.BuildingPart&srsname=EPSG::25830&bbox=${x},${y},${x + TILE},${y + TILE}`;

// Si el servicio no responde (el Catastro suele bloquear IPs de fuera de España), se conserva el archivo ya guardado.
const keep = () => { if (!fs.existsSync(OUT)) fs.writeFileSync(OUT, '[]'); console.log('Catastro: se conservan los datos ya guardados'); };

async function get(x, y) {
  let last;
  for (const h of HOSTS) {
    try {
      const r = await fetch(url(h, x, y), { signal: AbortSignal.timeout(10000) });
      if (r.ok) return await r.text();
      last = `HTTP ${r.status}`;
    } catch (e) { last = `${e.message} (${e.cause?.code || e.cause?.message || '?'})`; }
  }
  throw new Error(last);
}

// ---- Descarga masiva por municipio (servicio ATOM del Catastro) ----
// Es el método que usan otras herramientas (p. ej. el paquete CatastRo de R): un ZIP de GML por municipio desde
// www.catastro.hacienda.gob.es, en vez de consultar ovc.catastro.meh.es, que da tiempo agotado desde fuera de España.
const { spawn, execFileSync } = require('child_process');
const ATOM = 'https://www.catastro.hacienda.gob.es/INSPIRE/buildings/ES.SDGC.BU.atom.xml';
const MUNICIPIO = process.env.CATASTRO_MUNICIPIO || '28079'; // Madrid: el aeropuerto cae dentro de su término
const LIMIT = [40.44, -3.64, 40.54, -3.52];

async function text(url, ms = 30000) {
  const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error(`HTTP ${r.status} en ${url}`);
  return r.text();
}
const links = (xml) => [...xml.matchAll(/<(?:atom:)?link\b[^>]*?href="([^"]+)"[^>]*>/g)].map((m) => m[1]);

async function findZip() {
  const top = await text(ATOM);
  const prov = links(top).find((u) => /\/28\//.test(u) && /atom\.xml$/i.test(u)) // provincia de Madrid
    || links(top).find((u) => /BU\.28\.atom/i.test(u));
  if (!prov) throw new Error('No hay feed de la provincia 28 en el índice ATOM');
  const feed = await text(prov);
  const zip = links(feed).find((u) => u.includes(MUNICIPIO) && /\.zip$/i.test(u));
  if (!zip) throw new Error(`No hay ZIP del municipio ${MUNICIPIO} en ${prov}`);
  return zip;
}

// Lee el GML de partes de edificio en flujo (puede pesar cientos de MB) y se queda solo con las del entorno del aeropuerto.
async function streamParts(zipPath) {
  const names = execFileSync('unzip', ['-Z1', zipPath], { encoding: 'utf8' }).split('\n');
  const gml = names.find((n) => /buildingpart/i.test(n) && /\.gml$/i.test(n));
  if (!gml) throw new Error(`El ZIP no trae buildingpart.gml (${names.slice(0, 5).join(', ')})`);
  const out = [];
  const child = spawn('unzip', ['-p', zipPath, gml]);
  let buf = '', total = 0;
  const flush = (end) => {
    let i;
    while ((i = buf.search(/<\/[\w-]+:BuildingPart>/)) >= 0) {
      const close = buf.indexOf('>', i) + 1, chunk = buf.slice(0, close);
      buf = buf.slice(close);
      total++;
      for (const [lo, la, n] of parse(chunk.replace(/^[\s\S]*?(?=<[\w-]+:BuildingPart[\s>])/, ''), true)) if (la > LIMIT[0] && la < LIMIT[2] && lo > LIMIT[1] && lo < LIMIT[3]) out.push([lo, la, n]);
    }
    if (!end && buf.length > 4e6) buf = buf.slice(-2e6); // por si algún trozo no trae cierre
  };
  await new Promise((res, rej) => {
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { buf += d; flush(false); });
    child.on('error', rej);
    child.on('close', (c) => (c ? rej(new Error(`unzip salió con ${c}`)) : res()));
  });
  flush(true);
  console.log(`Catastro ATOM: ${total} partes leídas, ${out.length} en el entorno del aeropuerto`);
  return out;
}

async function viaAtom() {
  const zip = await findZip();
  console.log('Catastro ATOM:', zip);
  const r = await fetch(zip, { signal: AbortSignal.timeout(600000) });
  if (!r.ok) throw new Error(`HTTP ${r.status} descargando el ZIP`);
  const tmp = path.join(require('os').tmpdir(), `catastro-${MUNICIPIO}.zip`);
  fs.writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
  console.log(`Catastro ATOM: ZIP de ${(fs.statSync(tmp).size / 1e6).toFixed(1)} MB`);
  return streamParts(tmp);
}

async function main() {
  try {
    const got = await viaAtom();
    if (got.length) { fs.writeFileSync(OUT, JSON.stringify(got)); console.log(`Catastro: ${got.length} partes de edificio con plantas (ATOM)`); return; }
  } catch (e) { console.log('Catastro ATOM falló:', e.message, '-> pruebo el WFS'); }
  const [x0, y0] = toUTM(BOX[1], BOX[0]), [x1, y1] = toUTM(BOX[3], BOX[2]);
  const all = [];
  let first = true;
  for (let y = Math.floor(y0 / TILE) * TILE; y < y1; y += TILE)
    for (let x = Math.floor(x0 / TILE) * TILE; x < x1; x += TILE) {
      try {
        const t = await get(x, y), got = parse(t);
        if (first) { console.log(`Catastro prueba: ${t.length} bytes, ${got.length} partes con plantas\n${t.slice(0, 400).replace(/\s+/g, ' ')}`); first = false; if (!got.length && !/numberOfFloors/.test(t)) { keep(); return; } }
        all.push(...got);
      } catch (e) {
        console.log('Catastro no disponible:', e.message);
        if (first) { keep(); return; }
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  fs.writeFileSync(OUT, JSON.stringify(all));
  console.log(`Catastro: ${all.length} partes de edificio con plantas`);
}
if (require.main === module) main(); else module.exports = { parse, toUTM, fromUTM, streamParts };
module.exports = { parse, toUTM, fromUTM, streamParts };

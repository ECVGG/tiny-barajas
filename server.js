// Tiny Barajas - (c) 2026 ECVGG - MIT
// Servidor sin dependencias: sirve la web y hace de proxy con caché.
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT || 3000;
const DEMO = process.argv.includes('--demo');
const PUB = path.join(__dirname, 'public');
const LAT = 40.4936, LON = -3.5668;
const UA = { 'User-Agent': 'tiny-barajas (github.com/ECVGG)' };
const BBOX = '40.435,-3.630,40.555,-3.510';
const OVERPASS = `[out:json][timeout:90];(way["aeroway"~"^(runway|taxiway|apron|terminal|hangar)$"](${BBOX});way["building"](${BBOX});node["aeroway"~"^(gate|parking_position)$"](${BBOX}););out geom;`;
const MAPFILE = path.join(__dirname, 'map-cache-v2.json');
const cache = new Map();

// Una sola petición por clave y periodo, aunque haya muchas pestañas.
function cached(key, ttl, load) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.p;
  const p = load();
  cache.set(key, { t: Date.now(), p });
  p.catch(() => setTimeout(() => cache.get(key)?.p === p && cache.delete(key), 5000));
  return p;
}
async function get(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { ...UA, ...opts.headers }, signal: AbortSignal.timeout(60000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

const api = {
  aircraft: () => cached('ac', 4000, () => get(`https://opendata.adsb.fi/api/v3/lat/${LAT}/lon/${LON}/dist/25`)),
  metar: () => cached('metar', 300000, () => get('https://aviationweather.gov/api/data/metar?ids=LEMD&format=json')),
  route: (cs) => cached('r' + cs, 3600000, () => get(`https://api.adsbdb.com/v0/callsign/${cs}`)),
  map: () => cached('map', 86400000, async () => {
    if (fs.existsSync(MAPFILE)) return JSON.parse(fs.readFileSync(MAPFILE, 'utf8'));
    const data = await get('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'data=' + encodeURIComponent(OVERPASS),
    });
    if (!data?.elements?.length) throw new Error('mapa vacío');
    fs.writeFileSync(MAPFILE, JSON.stringify(data));
    return data;
  }),
};

// Datos inventados SOLO para probar sin conexión (--demo).
function demo(name) {
  if (name === 'metar') return [{ rawOb: 'DEMO (parte ficticio)' }];
  if (name === 'route') return null;
  if (name === 'map') {
    const way = (tags, pts) => ({ type: 'way', tags, geometry: pts.map(([lat, lon]) => ({ lat, lon })) });
    return { elements: [
      way({ aeroway: 'runway' }, [[40.533, -3.559], [40.495, -3.559]]),
      way({ aeroway: 'runway' }, [[40.500, -3.575], [40.462, -3.545]]),
      way({ aeroway: 'taxiway' }, [[40.530, -3.564], [40.480, -3.567]]),
      way({ aeroway: 'terminal' }, [[40.492, -3.595], [40.492, -3.591], [40.468, -3.591], [40.468, -3.595], [40.492, -3.595]]),
    ] };
  }
  const t = Date.now() / 1000;
  return { ac: ['IBE0001', 'AEA0002', 'RYR0003', 'DLH0004'].map((flight, i) => {
    const k = ((t / 200) + i / 4) % 1;
    return { hex: 'demo0' + i, flight, r: 'DEMO-' + i, t: 'A320', lat: 40.545 - k * 0.1, lon: -3.559 - i * 0.008,
      alt_baro: k > 0.7 ? 'ground' : Math.round(2000 + 5000 * (0.7 - k)), gs: 150, track: 180 };
  }) };
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json') => {
    res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
    res.end(body);
  };
  try {
    const url = new URL(req.url, 'http://x');
    const [, root, name, arg] = url.pathname.split('/');
    if (root === 'api') {
      if (!Object.hasOwn(api, name)) return send(404, '{}');
      if (name === 'route' && !/^[A-Z0-9]{3,8}$/.test(arg || '')) return send(400, '{}');
      const data = DEMO ? demo(name) : await api[name](arg);
      return send(200, JSON.stringify({ demo: DEMO, data }));
    }
    const file = path.join(PUB, path.basename(url.pathname) || 'index.html');
    if (!fs.existsSync(file)) return send(404, 'No encontrado', 'text/plain');
    send(200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    console.error(e.message);
    send(502, '{"error":"fuente no disponible"}');
  }
}).listen(PORT, () => console.log(`Tiny Barajas en http://localhost:${PORT}${DEMO ? ' (DEMO)' : ''}`));

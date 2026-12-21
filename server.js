// Tiny Barajas - (c) 2026 ECVGG - MIT
// Servidor sin dependencias: sirve la web y hace de proxy con caché.
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const PORT = process.env.PORT || 3000;
const DEMO = process.argv.includes('--demo');
const PUB = path.join(__dirname, 'public');
const LAT = 40.4936, LON = -3.5668;
const UA = { 'User-Agent': 'tiny-barajas (github.com/ECVGG)' };
// El mapa se descarga por capas pequeñas: cada una se guarda y se dibuja por separado.
const AREA = '40.420,-3.650,40.575,-3.485';
const q = (bbox, body) => `[out:json][timeout:60][bbox:${bbox}];(${body});out geom qt;`;
const houses = 'way["building"];relation["building"];way["building:part"];relation["building:part"];way["highway"~"^(residential|service|unclassified|living_street)$"];';
// Detalles sueltos que el resto de capas no pedía: ríos, torres y antenas, filas de árboles, setos, fotovoltaica y pasarelas.
const detail = 'way["waterway"~"^(river|stream|canal|drain)$"];way["natural"="tree_row"];way["barrier"="hedge"];node["man_made"~"^(mast|communications_tower|antenna)$"];way["man_made"~"^(mast|communications_tower|storage_tank|silo|chimney)$"];node["tower:type"="communication"];way["power"="plant"]["plant:source"="solar"];way["power"="generator"]["generator:source"="solar"];way["highway"~"^(footway|cycleway|pedestrian|path)$"]["bridge"];way["railway"~"^(light_rail|subway|tram|narrow_gauge)$"];';
const LAYERS = {
  detail: q(AREA, detail),
  airport: q(AREA, 'way["aeroway"];relation["aeroway"];node["aeroway"~"^(gate|parking_position)$"];way["man_made"="tower"];'),
  land: q(AREA, 'way["highway"~"^(motorway|trunk|primary|secondary|tertiary)(_link)?$"];way["railway"="rail"];way["natural"~"^(water|wood)$"];way["landuse"~"^(grass|forest|residential|industrial|commercial)$"];way["leisure"="park"];way["amenity"="parking"];'),
};
// Edificios en una cuadrícula de 3 x 3.
const LATS = [40.420, 40.472, 40.524, 40.575], LONS = [-3.650, -3.595, -3.540, -3.485];
for (let i = 0; i < 3; i++)
  for (let j = 0; j < 3; j++) LAYERS[`b${i}${j}`] = q([LATS[i], LONS[j], LATS[i + 1], LONS[j + 1]].join(), houses);
const MIRRORS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
let queue = Promise.resolve(); // Overpass limita las consultas simultáneas: van de una en una.
let lastAircraft = null;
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
  const r = await fetch(url, { ...opts, headers: { ...UA, ...opts.headers }, signal: opts.signal || AbortSignal.timeout(150000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

// Prueba cada fuente en orden hasta que una responda con datos válidos.
async function firstOk(urls, load, valid) {
  let error;
  for (const url of urls) {
    try {
      const data = await load(url);
      if (valid(data)) return data;
      error = new Error('respuesta no válida de ' + url);
    } catch (e) { error = e; }
  }
  throw error;
}

const api = {
  // airplanes.live y adsb.lol van primero: adsb.fi (uso personal/no comercial) falla o se satura más a menudo.
  aircraft: () => cached('ac', 2500, () => firstOk([
    `https://api.airplanes.live/v2/point/${LAT}/${LON}/25`,
    `https://api.adsb.lol/v2/point/${LAT}/${LON}/25`,
    `https://opendata.adsb.fi/api/v3/lat/${LAT}/lon/${LON}/dist/25`,
  ], (u) => get(u, { signal: AbortSignal.timeout(6000) }), (d) => Array.isArray(d?.ac || d?.aircraft))
    .then((d) => ({ ac: d.ac || d.aircraft }))
    .then((d) => (lastAircraft = { t: Date.now(), d }, d))
    .catch((e) => { // si las tres fallan a la vez, se sigue mostrando el último dato bueno (hasta 90 s)
      if (lastAircraft && Date.now() - lastAircraft.t < 90000) return lastAircraft.d;
      throw e;
    })),
  metar: () => cached('metar', 300000, () => get('https://aviationweather.gov/api/data/metar?ids=LEMD&format=json')),
  route: (cs) => cached('r' + cs, 3600000, () => get(`https://api.adsbdb.com/v0/callsign/${cs}`)),
  map: (layer) => cached('map' + layer, 86400000, () => {
    const file = path.join(__dirname, `map-cache-${layer}.json`);
    if (fs.existsSync(file)) return Promise.resolve(JSON.parse(fs.readFileSync(file, 'utf8')));
    const job = queue.then(async () => {
      console.log(`Descargando capa "${layer}"…`);
      const data = await firstOk(MIRRORS, (url) => get(url, {
        method: 'POST', signal: AbortSignal.timeout(75000),
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: 'data=' + encodeURIComponent(LAYERS[layer]),
      }).catch((e) => { console.warn(`  ${new URL(url).host}: ${e.message.slice(0, 60)}`); throw e; }),
      (d) => Array.isArray(d?.elements) && !d.remark);
      fs.writeFileSync(file, JSON.stringify(data));
      console.log(`  capa "${layer}" lista (${data.elements.length} elementos)`);
      return data;
    });
    queue = job.catch(() => {});
    return job;
  }),
};

// Datos inventados SOLO para probar sin conexión (--demo).
function demo(name, arg) {
  if (name === 'metar') return [{ rawOb: 'DEMO (parte ficticio)' }];
  if (name === 'route') return null;
  if (name === 'map') {
    if (arg !== 'airport') return { elements: [] };
    let id = 0;
    const way = (tags, pts) => ({ type: 'way', id: ++id, tags, geometry: pts.map(([lat, lon]) => ({ lat, lon })) });
    const box = (tags, a, b, c, d) => way(tags, [[a, b], [c, b], [c, d], [a, d], [a, b]]);
    const els = [
      box({ aeroway: 'apron' }, 40.466, -3.592, 40.494, -3.570),
      way({ aeroway: 'runway', ref: '18L/36R' }, [[40.5000, -3.559], [40.4690, -3.559]]),
      way({ aeroway: 'taxiway' }, [[40.5000, -3.564], [40.4650, -3.564]]),
      box({ aeroway: 'terminal' }, 40.470, -3.590, 40.490, -3.587),
      box({ landuse: 'forest' }, 40.474, -3.602, 40.484, -3.595),
      box({ natural: 'water' }, 40.486, -3.602, 40.490, -3.596),
      way({ highway: 'motorway' }, [[40.460, -3.594], [40.500, -3.594]]),
    ];
    for (let i = 0; i < 12; i++) els.push(way({ aeroway: 'jet_bridge' }, [[40.4712 + i * 0.0016, -3.587], [40.4712 + i * 0.0016, -3.5862]]));
    return { elements: els };
  }
  const t = Date.now() / 1000;
  return { ac: ['IBE0001', 'AEA0002', 'RYR0003', 'DLH0004'].map((flight, i) => {
    const k = ((t / 200) + i / 4) % 1;
    return { hex: 'demo0' + i, flight, r: 'DEMO-' + i, t: 'A320', lat: 40.545 - k * 0.1, lon: -3.559 - i * 0.008,
      alt_baro: k > 0.7 ? 'ground' : Math.round(2000 + 5000 * (0.7 - k)), gs: 150, track: 180 };
  }) };
}

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.pbf': 'application/x-protobuf', '.webp': 'image/webp' };
http.createServer(async (req, res) => {
  const send = (code, body, type = 'application/json') => {
    const headers = { 'Content-Type': type.startsWith('image/') ? type : type + '; charset=utf-8', 'X-Content-Type-Options': 'nosniff' };
    if (body.length > 2000 && /gzip/.test(req.headers['accept-encoding'] || '')) {
      headers['Content-Encoding'] = 'gzip';
      body = zlib.gzipSync(body, { level: 4 });
    }
    res.writeHead(code, headers);
    res.end(body);
  };
  try {
    const url = new URL(req.url, 'http://x');
    const [, root, name, arg] = url.pathname.split('/');
    if (root === 'api') {
      if (!Object.hasOwn(api, name)) return send(404, '{}');
      if (name === 'route' && !/^[A-Z0-9]{3,8}$/.test(arg || '')) return send(400, '{}');
      if (name === 'map' && !Object.hasOwn(LAYERS, arg || '')) return send(400, '{}');
      const data = DEMO ? demo(name, arg) : await api[name](arg);
      return send(200, JSON.stringify({ demo: DEMO, data }));
    }
    const file = path.join(PUB, path.normalize(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!file.startsWith(PUB + path.sep) || (DEMO && url.pathname.startsWith('/tiles/'))) return send(404, 'No encontrado', 'text/plain');
    if (DEMO && file.endsWith('scene.json')) return send(404, '{}');
    if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) return send(404, 'No encontrado', 'text/plain');
    send(200, fs.readFileSync(file), TYPES[path.extname(file)] || 'application/octet-stream');
  } catch (e) {
    console.error(e.message);
    send(502, JSON.stringify({ error: String(e.message || e).slice(0, 120) }));
  }
}).listen(PORT, () => console.log(`Tiny Barajas en http://localhost:${PORT}${DEMO ? ' (DEMO)' : ''}`));

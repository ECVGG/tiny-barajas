// Tiny Barajas - (c) 2026 ECVGG - MIT
const $ = (id) => document.getElementById(id);
const LAT = 40.4722, LON = -3.5608, DELAY = 6000; // ARP: 40°28'20"N 3°33'39"W
const M_LAT = 110574, M_LON = 111320 * Math.cos(LAT * Math.PI / 180);
const AIRLINES = {
  IBE: ['Iberia', '#d7192d'], IBS: ['Iberia Express', '#e8502a'], ANE: ['Air Nostrum', '#b3122e'],
  AEA: ['Air Europa', '#1565c0'], RYR: ['Ryanair', '#0b2f7f'], EZY: ['easyJet', '#ff6600'],
  VLG: ['Vueling', '#f2b900'], AFR: ['Air France', '#002157'], DLH: ['Lufthansa', '#05164d'],
  BAW: ['British Airways', '#1d3c78'], KLM: ['KLM', '#00a1de'], TAP: ['TAP', '#2e8b57'],
  UAE: ['Emirates', '#c8102e'], QTR: ['Qatar', '#5c0632'], AAL: ['American', '#8a99a8'],
  UAL: ['United', '#0033a0'], DAL: ['Delta', '#9b1631'], AVA: ['Avianca', '#e3001b'],
  LAN: ['LATAM', '#2a0088'], ITY: ['ITA Airways', '#0a5bc4'],
};
const planes = new Map();
let selected = null, tv = false, tvSince = 0, demo = false, ready = false;
const empty = { type: 'FeatureCollection', features: [] };
const fc = (features) => ({ type: 'FeatureCollection', features });
const feature = (type, coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type, coordinates } });

const map = new maplibregl.Map({
  container: 'map', center: [-3.567, 40.488], zoom: 12.3, pitch: 52, bearing: -8,
  minZoom: 11.3, maxZoom: 19, maxPitch: 65, antialias: true,
  maxBounds: [[-3.78, 40.34], [-3.35, 40.64]],
  style: {
    version: 8,
    sources: { pnoa: { type: 'raster', tileSize: 256, maxzoom: 19,
      tiles: ['https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible&tilematrix={z}&tilerow={y}&tilecol={x}'],
      attribution: 'Ortofoto PNOA CC BY 4.0 <a href="https://www.scne.es">scne.es</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' } },
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#b9a882' } },
             { id: 'pnoa', type: 'raster', source: 'pnoa' }],
  },
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'top-right');

async function load(path) {
  const r = await fetch(path);
  if (!r.ok) throw new Error(r.status);
  const j = await r.json();
  demo = j.demo;
  return j.data;
}

async function loadMap() {
  try {
    const d = await load('/api/map');
    const lines = [], buildings = [], points = [];
    for (const e of d.elements) {
      const t = e.tags || {};
      if (e.type === 'node') { if (t.ref) points.push(feature('Point', [e.lon, e.lat], { ref: t.ref })); continue; }
      if (!e.geometry) continue;
      const c = e.geometry.map((p) => [p.lon, p.lat]);
      const closed = c.length > 3 && String(c[0]) === String(c.at(-1));
      if (closed && (t.building || t.aeroway === 'terminal' || t.aeroway === 'hangar')) {
        const terminal = t.aeroway === 'terminal' || t.building === 'terminal';
        const h = parseFloat(t.height) || (t['building:levels'] * 3.5) || (terminal ? 22 : t.aeroway === 'hangar' ? 18 : 7);
        buildings.push(feature('Polygon', [c], { h, color: terminal ? '#e8b84a' : '#d9d2c5' }));
      } else if (t.aeroway === 'taxiway' || t.aeroway === 'runway') {
        lines.push(feature('LineString', c, { kind: t.aeroway }));
      }
    }
    map.getSource('lines').setData(fc(lines));
    map.getSource('buildings').setData(fc(buildings));
    gates = points;
    $('mapstatus').textContent = '';
  } catch {
    $('mapstatus').textContent = 'Edificios no disponibles, reintentando…';
    setTimeout(loadMap, 20000);
  }
}
let gates = [];
const gateMarkers = [];
// Puertas y puestos de estacionamiento: solo de cerca y solo los visibles.
function drawGates() {
  gateMarkers.splice(0).forEach((m) => m.remove());
  if (map.getZoom() < 16) return;
  const b = map.getBounds();
  for (const f of gates.filter((f) => b.contains(f.geometry.coordinates)).slice(0, 150)) {
    const el = Object.assign(document.createElement('span'), { className: 'gate', textContent: f.properties.ref });
    gateMarkers.push(new maplibregl.Marker({ element: el }).setLngLat(f.geometry.coordinates).addTo(map));
  }
}
map.on('moveend', drawGates);

map.on('load', () => {
  for (const id of ['lines', 'buildings', 'shadows', 'planes']) map.addSource(id, { type: 'geojson', data: empty });
  map.addLayer({ id: 'taxi', type: 'line', source: 'lines', filter: ['==', ['get', 'kind'], 'taxiway'], minzoom: 14,
    paint: { 'line-color': '#ffd21f', 'line-width': 1, 'line-opacity': 0.7 } });
  map.addLayer({ id: 'buildings', type: 'fill-extrusion', source: 'buildings',
    paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 0.92 } });
  map.addLayer({ id: 'shadows', type: 'fill', source: 'shadows', paint: { 'fill-color': '#000', 'fill-opacity': 0.35 } });
  map.addLayer({ id: 'planes', type: 'fill-extrusion', source: 'planes',
    paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'] } });
  ready = true;
  loadMap();
  requestAnimationFrame(frame);
});

async function poll() {
  try {
    const d = await load('/api/aircraft');
    const now = Date.now();
    for (const a of d?.ac || []) {
      if (a.lat == null || a.lon == null || /^C/.test(a.category || '')) continue;
      // Altura sobre el campo (elevación 1998 ft) en metros.
      const z = a.alt_baro === 'ground' ? 0 : Math.max(0, ((a.alt_baro ?? 1998) - 1998) * 0.3048);
      const p = planes.get(a.hex) || { hex: a.hex, hist: [], heading: 0 };
      Object.assign(p, { call: (a.flight || '').trim(), reg: a.r, type: a.t, alt: a.alt_baro, gs: a.gs, seen: now });
      p.heading = a.track ?? a.true_heading ?? p.heading;
      p.hist.push({ t: now, lat: a.lat, lon: a.lon, z });
      if (p.hist.length > 40) p.hist.shift();
      planes.set(a.hex, p);
      collect(p);
    }
    for (const [k, p] of planes) if (now - p.seen > 30000) { p.marker?.remove(); planes.delete(k); }
    $('status').textContent = `${demo ? 'DEMO (datos ficticios) · ' : 'En vivo · '}${planes.size} aviones`;
    if (selected) showCard();
  } catch {
    $('status').textContent = 'Sin datos de aviones, reintentando…';
  }
  setTimeout(poll, 5000);
}

// Se dibuja con unos segundos de retraso para interpolar entre posiciones reales.
function position(p) {
  const t = Date.now() - DELAY, h = p.hist;
  const i = h.findIndex((s) => s.t > t);
  if (i === 0) return h[0];
  if (i < 0) return h.at(-1);
  const a = h[i - 1], b = h[i], k = (t - a.t) / (b.t - a.t);
  const mix = (n) => a[n] + (b[n] - a[n]) * k;
  return { lat: mix('lat'), lon: mix('lon'), z: mix('z') };
}

// Avión por piezas, en metros: [derecha, delante]. Dibujo propio.
const PARTS = {
  body: [[0,19],[1.6,16],[2,11],[2,-12],[.8,-19],[-.8,-19],[-2,-12],[-2,11],[-1.6,16]],
  wingR: [[2,5],[17,-5],[17,-7],[2,-2]], wingL: [[-2,5],[-17,-5],[-17,-7],[-2,-2]],
  tailR: [[1,-13],[7,-18],[7,-19.5],[1,-17]], tailL: [[-1,-13],[-7,-18],[-7,-19.5],[-1,-17]],
  engR: [[5,5],[7,5],[7,0],[5,0]], engL: [[-5,5],[-7,5],[-7,0],[-5,0]],
  fin: [[.35,-11],[.35,-19],[-.35,-19],[-.35,-11]],
};
const BIG = /^(A33|A34|A35|A38|B74|B76|B77|B78)/;

function planeFeatures(p, q, enlarge, solid, shadows) {
  const k = enlarge * (BIG.test(p.type || '') ? 1.6 : 1);
  const r = p.heading * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
  const livery = AIRLINES[p.call.slice(0, 3)]?.[1] || '#8b95a1';
  const base = q.z + 3 * k;
  for (const [name, shape] of Object.entries(PARTS)) {
    const ring = shape.map(([x, y]) => [q.lon + (x * c + y * s) * k / M_LON, q.lat + (y * c - x * s) * k / M_LAT]);
    ring.push(ring[0]);
    const [lo, hi] = name === 'body' ? [0, 4] : name === 'fin' ? [4, 11] : name.startsWith('eng') ? [-1.5, 1] : [1, 2];
    const color = p.hex === selected ? '#ff2d78' : name === 'fin' || name.startsWith('eng') ? livery : '#f7f7f4';
    solid.push(feature('Polygon', [ring], { color, base: base + lo * k, top: base + hi * k }));
    shadows.push(feature('Polygon', [ring]));
  }
}

function label(p, q) {
  if (!p.marker) {
    const el = document.createElement('button');
    el.className = 'tag';
    el.onclick = (e) => { e.stopPropagation(); selected = p.hex; stopTv(); showCard(); };
    p.marker = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -14] }).setLngLat([q.lon, q.lat]).addTo(map);
  }
  // Desplaza la etiqueta hacia arriba según la altura del avión.
  const metresPerPx = 156543 * Math.cos(LAT * Math.PI / 180) / 2 ** map.getZoom() / 2;
  const lift = q.z / metresPerPx * Math.sin(map.getPitch() * Math.PI / 180);
  p.marker.setLngLat([q.lon, q.lat]).setOffset([0, -14 - lift]);
  p.marker.getElement().textContent = p.call || p.reg || p.hex;
}

let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  drawClouds(now);
  if (!ready || now - last < 66) return; // 15 actualizaciones por segundo bastan
  last = now;
  if (tv && planes.size) {
    if (!planes.has(selected) || Date.now() - tvSince > 30000) {
      const all = [...planes.values()];
      const low = all.filter((p) => p.hist.at(-1).z < 600);
      const pool = low.length ? low : all;
      selected = pool[Math.floor(Math.random() * pool.length)].hex;
      tvSince = Date.now(); showCard();
    }
    const q = position(planes.get(selected));
    map.jumpTo({ center: [q.lon, q.lat], zoom: 15.5 });
  }
  const enlarge = Math.max(1, 2 ** (15.5 - map.getZoom()));
  const solid = [], shadows = [];
  for (const p of planes.values()) {
    const q = position(p);
    planeFeatures(p, q, enlarge, solid, shadows);
    label(p, q);
  }
  map.getSource('planes').setData(fc(solid));
  map.getSource('shadows').setData(fc(shadows));
}

// Mar de nubes alrededor del aeropuerto: la maqueta queda como una isla.
const sky = $('clouds'), g = sky.getContext('2d');
const puff = document.createElement('canvas');
puff.width = puff.height = 128;
const pg = puff.getContext('2d'), grad = pg.createRadialGradient(64, 64, 4, 64, 64, 64);
grad.addColorStop(0, 'rgba(238,241,242,.95)'); grad.addColorStop(0.55, 'rgba(228,233,236,.6)'); grad.addColorStop(1, 'rgba(228,233,236,0)');
pg.fillStyle = grad; pg.fillRect(0, 0, 128, 128);
function drawClouds(now) {
  if (sky.width !== innerWidth || sky.height !== innerHeight) { sky.width = innerWidth; sky.height = innerHeight; }
  g.clearRect(0, 0, sky.width, sky.height);
  const z = map.getZoom();
  if (z > 15) return;
  g.globalAlpha = Math.min(1, 15 - z);
  const c = map.project([LON, 40.495]);
  const edge = map.project([LON + 6500 / M_LON, 40.495]);
  const rx = Math.hypot(edge.x - c.x, edge.y - c.y);
  const ry = rx * 1.15 * Math.cos(map.getPitch() * Math.PI / 180);
  // Anillos en coordenadas de pantalla relativas al centro del campo.
  for (let ring = 0; ring < 5; ring++) {
    const n = 40 + ring * 8, f = 1.12 + ring * 0.24;
    for (let i = 0; i < n; i++) {
      const a = (i + ring * 0.5) / n * Math.PI * 2 + Math.sin(now / 30000 + ring) * 0.03;
      const wob = 1 + 0.07 * Math.sin(i * 7.3 + ring);
      const x = c.x + Math.cos(a) * rx * f * wob, y = c.y + Math.sin(a) * ry * f * wob;
      const s = rx * (0.42 + ring * 0.09);
      if (x > -s && y > -s && x < sky.width + s && y < sky.height + s) g.drawImage(puff, x - s / 2, y - s / 2, s, s);
    }
  }
  g.globalAlpha = 1;
}

const routes = new Map();
async function showCard() {
  const p = planes.get(selected), card = $('card');
  card.hidden = !p;
  if (!p) return;
  if (p.call && !routes.has(p.call)) {
    routes.set(p.call, null);
    load('/api/route/' + encodeURIComponent(p.call)).then((d) => {
      const f = d?.response?.flightroute;
      if (f) routes.set(p.call, `${f.origin.iata_code} → ${f.destination.iata_code}`);
      showCard();
    }).catch(() => {});
  }
  const lines = [
    AIRLINES[p.call.slice(0, 3)]?.[0] || 'Aerolínea sin identificar',
    'Ruta habitual: ' + (routes.get(p.call) || '—'),
    'Modelo: ' + (p.type || '—'), 'Matrícula: ' + (p.reg || '—'),
    'Altitud: ' + (p.alt === 'ground' ? 'en tierra' : p.alt != null ? p.alt + ' ft' : '—'),
    'Velocidad: ' + (p.gs != null ? Math.round(p.gs) + ' kt' : '—'),
  ];
  const title = document.createElement('strong');
  title.textContent = p.call || p.hex;
  card.replaceChildren(title, ...lines.map((t) => Object.assign(document.createElement('div'), { textContent: t })));
}

let seen = new Set();
try { seen = new Set(JSON.parse(localStorage.getItem('collection') || '[]')); } catch {}
function renderCollection() {
  $('count').textContent = seen.size;
  $('collection').textContent = [...seen].sort().join(', ') || 'Aún nada. Deja la página abierta.';
}
function collect(p) {
  const name = AIRLINES[p.call.slice(0, 3)]?.[0];
  if (demo || !name || seen.has(name)) return;
  seen.add(name);
  try { localStorage.setItem('collection', JSON.stringify([...seen])); } catch {}
  renderCollection();
}

async function metar() {
  try { const m = (await load('/api/metar'))?.[0];
    $('metar').textContent = m?.rawOb || 'Sin datos';
    if (typeof m?.wdir === 'number') {
      // Norte (preferente) salvo viento en cola superior a unos 10 kt.
      const tail = -(m.wspd || 0) * Math.cos((m.wdir - 360) * Math.PI / 180);
      $('config').textContent = tail > 10 ? 'Estimada sur: llegan 18L/18R, salen 14L/14R' : 'Estimada norte: llegan 32L/32R, salen 36L/36R';
    }
  }
  catch { $('metar').textContent = 'No disponible'; }
  setTimeout(metar, 300000);
}

let stopTv = () => { tv = false; document.body.classList.remove('tv'); };
map.on('dragstart', stopTv);
map.on('click', () => { selected = null; showCard(); });
$('tv').onclick = () => { tv = true; tvSince = 0; document.body.classList.add('tv'); };
$('home').onclick = () => { stopTv(); map.flyTo({ center: [-3.567, 40.488], zoom: 12.3, pitch: 52, bearing: -8 }); };
$('t4').onclick = () => { stopTv(); map.flyTo({ center: [-3.5930, 40.4920], zoom: 16.4, pitch: 60 }); };
$('t123').onclick = () => { stopTv(); map.flyTo({ center: [-3.5700, 40.4680], zoom: 16.2, pitch: 60 }); };
addEventListener('keydown', (e) => e.key === 'Escape' && stopTv());
$('search').onchange = (e) => {
  const q = e.target.value.trim().toUpperCase();
  const p = q && [...planes.values()].find((a) => a.call.includes(q) || a.reg?.toUpperCase().includes(q));
  if (!p) { $('status').textContent = 'No encontrado ahora mismo'; return; }
  const at = position(p);
  selected = p.hex; stopTv(); map.flyTo({ center: [at.lon, at.lat], zoom: 15.5 }); showCard();
};

renderCollection(); poll(); metar();


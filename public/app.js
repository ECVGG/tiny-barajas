// Tiny Barajas - (c) 2026 ECVGG - MIT
const $ = (id) => document.getElementById(id);
const PITCH = 50, BEARING = -28; // cámara fija
const LAT = 40.4722, LON = -3.5608, DELAY = 6000; // ARP: 40°28'20"N 3°33'39"W
const M_LAT = 110574, M_LON = 111320 * Math.cos(LAT * Math.PI / 180);
const AIRLINES = { // nombre, cola, fuselaje, motores (colores aproximados)
  IBE: ['Iberia', '#d7192d', '#f7f7f4', '#e8e8e8'],
  IBS: ['Iberia Express', '#e8502a', '#f7f7f4', '#e8502a'],
  ANE: ['Air Nostrum', '#b3122e', '#f7f7f4', '#b3122e'],
  AEA: ['Air Europa', '#1565c0', '#f7f7f4', '#1565c0'],
  RYR: ['Ryanair', '#0b2f7f', '#f7f7f4', '#0b2f7f'],
  EZY: ['easyJet', '#ff6600', '#f7f7f4', '#ff6600'],
  VLG: ['Vueling', '#f2b900', '#f7f7f4', '#8a8f96'],
  AFR: ['Air France', '#002157', '#f7f7f4', '#f7f7f4'],
  DLH: ['Lufthansa', '#05164d', '#f7f7f4', '#d9dce0'],
  BAW: ['British Airways', '#1d3c78', '#f7f7f4', '#1d3c78'],
  KLM: ['KLM', '#00a1de', '#6fc7ea', '#1d3c78'],
  TAP: ['TAP', '#2e8b57', '#f7f7f4', '#c8102e'],
  UAE: ['Emirates', '#c8102e', '#f7f7f4', '#d9dce0'],
  QTR: ['Qatar', '#5c0632', '#e4e4e6', '#5c0632'],
  AAL: ['American', '#9b1b30', '#c4cbd3', '#8a99a8'],
  UAL: ['United', '#0033a0', '#f7f7f4', '#0033a0'],
  DAL: ['Delta', '#9b1631', '#f7f7f4', '#0b2f5f'],
  AVA: ['Avianca', '#e3001b', '#f7f7f4', '#e3001b'],
  LAN: ['LATAM', '#2a0088', '#f7f7f4', '#2a0088'],
  ITY: ['ITA Airways', '#0a5bc4', '#0a5bc4', '#f7f7f4'],
  WZZ: ['Wizz Air', '#c6007e', '#f7f7f4', '#2a1f7a'],
  AMX: ['Aeroméxico', '#0b2343', '#f7f7f4', '#0b2343'],
};
// Modo ligero en móviles y equipos modestos: menos tráfico, menos píxeles, sin efectos de partículas.
const LITE = matchMedia('(max-width:700px)').matches || (navigator.hardwareConcurrency || 8) <= 4;
Traffic.lite(LITE);
const planes = new Map();
let selected = null, tv = false, tvSince = 0, demo = false, ready = false;
const fc = (features) => ({ type: 'FeatureCollection', features });
const feature = (type, coordinates, properties = {}) => ({ type: 'Feature', properties, geometry: { type, coordinates } });

const map = new maplibregl.Map({
  container: 'map', center: [-3.572, 40.485], zoom: 13.2, pitch: PITCH, bearing: BEARING,
  minZoom: LITE ? 13 : 12.4, maxZoom: 18.5, maxBounds: [[-3.67, 40.41], [-3.47, 40.58]],
  dragRotate: false, pitchWithRotate: false, touchPitch: false,
  antialias: !LITE, pixelRatio: Math.min(devicePixelRatio, LITE ? 1 : 1.5), fadeDuration: 0,
  style: {
    version: 8,
    light: { anchor: 'map', position: [1.4, 210, 35], intensity: 0.35 },
    sources: {},
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#a9b86a' } }],
  },
  attributionControl: { customAttribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
});
map.touchZoomRotate.disableRotation();
map.keyboard.disableRotation();
map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');

// Caché del navegador (Cache API): el mapa preparado se pinta al instante y se refresca en segundo plano.
async function swr(url) {
  try {
    const c = await caches.open('barajas-v1'), hit = await c.match(url);
    const net = fetch(url).then((r) => { if (r.ok) c.put(url, r.clone()); return r; });
    if (hit) { net.catch(() => {}); return hit; }
    return await net;
  } catch { return fetch(url); }
}

async function load(path) {
  const r = await fetch(path);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.status);
  demo = j.demo;
  return j.data;
}

const LAYERS = [['airport', 'pistas y terminales'], ['land', 'carreteras y terreno'],
  ...['00', '01', '02', '10', '11', '12', '20', '21', '22'].map((c, i) => ['b' + c, `edificios ${i + 1}/9`])];
const scene = { ground: [], lines: [], marks: [], blocks: [], lights: [] };
const done = new Set(), ids = new Set();
async function loadMap() {
  if (tiled) { Bridges.add(map, tiled.bridges); gates = tiled.gates; signs = tiled.signs || []; roads = tiled.roads || []; towers = tiled.towers || []; drawGates(); Traffic.set(roads); Buildings3D.set(towers); $('mapstatus').textContent = ''; return; }
  // Si la maqueta ya está preparada (npm run build-map), se carga de una vez.
  if (!done.size) try {
    const r = await swr('/scene.json');
    if (r.ok) {
      const s = await r.json();
      for (const key in scene) map.getSource(key).setData(fc(s[key]));
      setLimit(s.limit);
      gates = s.gates; signs = s.signs; roads = s.roads || []; towers = s.towers || []; drawGates(); Traffic.set(roads); Buildings3D.set(towers); Bridges.add(map, s.bridges);
      $('mapstatus').textContent = '';
      return;
    }
  } catch (e) { console.error(e); }
  const failed = [];
  for (const [layer, name] of LAYERS) {
    if (done.has(layer)) continue;
    $('mapstatus').textContent = `Cargando ${name}…`;
    try {
      const d = await load('/api/map/' + layer);
      // Un mismo elemento puede venir en dos capas: se dibuja una sola vez.
      const fresh = d.elements.filter((e) => !ids.has(e.type + e.id) && ids.add(e.type + e.id));
      const s = Scene.build(fresh);
      for (const key in scene) {
        for (const item of s[key]) scene[key].push(item);
        if (key === 'ground') scene.ground.sort((a, b) => a.properties.order - b.properties.order);
        if (s[key].length) map.getSource(key).setData(fc(scene[key]));
      }
      if (layer === 'airport') setLimit(s.limit);
      gates.push(...s.gates); signs.push(...s.signs); if (s.roads?.length) { roads.push(...s.roads); Traffic.set(roads); }
      if (s.towers?.length) { towers.push(...s.towers); Buildings3D.set(towers); }
      if (layer === 'airport') Bridges.add(map, s.bridges);
      done.add(layer);
    } catch (e) {
      console.error(layer, e);
      failed.push(name);
    }
  }
  $('mapstatus').textContent = failed.length ? `Falta: ${failed.join(', ')}. Reintentando en 30 s (mira la terminal).` : '';
  if (failed.length) setTimeout(loadMap, 30000);
}
let gates = [], signs = [], roads = [], towers = [];
const gateMarkers = [];
// Puertas y puestos de estacionamiento: solo de cerca y solo los visibles.
function drawGates() {
  gateMarkers.splice(0).forEach((m) => m.remove());
  if (map.getZoom() < 16) return;
  const b = map.getBounds();
  const shown = (list, cls) => list.filter((f) => b.contains(f.geometry.coordinates)).slice(0, 90).map((f) => [f, cls]);
  for (const [f, className] of [...shown(gates, 'gate'), ...shown(signs.filter((s) => s.properties.kind !== 'road'), 'sign'), ...shown(signs.filter((s) => s.properties.kind === 'road'), 'road-sign')]) {
    const el = Object.assign(document.createElement('span'), { className, textContent: f.properties.ref });
    gateMarkers.push(new maplibregl.Marker({ element: el }).setLngLat(f.geometry.coordinates).addTo(map));
  }
}
map.on('moveend', drawGates);

// Teselas ya generadas (web publicada); si no existen, se usa el modo local.
let limit = [-3.615, 40.445, -3.525, 40.545];
function setLimit(l) {
  if (!l) return;
  limit = l;
  map.setMaxBounds([[l[0] - 0.045, l[1] - 0.03], [l[2] + 0.045, l[3] + 0.03]]);
  Clouds.add(map, l);
}
const tileIndex = swr('/tiles/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null);
let tiled = null;
map.on('load', async () => {
  Weather.init($('map'));
  const orthoIndex = fetch('/ortho/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null); // en paralelo
  tiled = await tileIndex;
  Scene.addLayers(map, tiled);
  const ortho = await orthoIndex;
  if (ortho) Scene.usePhoto(map, ortho);
  Clouds.add(map, limit);
  map.addLayer(Planes3D.layer);
  map.addLayer(Buildings3D.layer);
  Traffic.add(map);
  GroundVehicles.add(map);
  setLimit(tiled?.limit);
  Night.add(map, Scene.source(tiled));
  Bridges.add(map, []);
  Eggs.add(map);
  map.moveLayer('planes3d');
  light();
  setInterval(light, 60000);
  ready = true;
  loadMap();
  requestAnimationFrame(frame);
});

async function poll() {
  // Con la pestaña oculta no se piden datos.
  if (document.hidden) return setTimeout(poll, 3000);
  try {
    const d = await load('/api/aircraft');
    const now = Date.now();
    for (const a of d?.ac || []) {
      if (a.lat == null || a.lon == null) continue;
      // La categoría de emisor ADS-B dice si es un avión o un vehículo de tierra que también
      // emite (C1 vehículo de emergencia, C2 vehículo de servicio/"follow me", C3 obstáculo
      // puntual fijo): no se descarta, se dibuja como lo que realmente es.
      const ground = /^C[123]$/.test(a.category || '');
      // Altura sobre el campo (elevación 1998 ft) en metros.
      const z = a.alt_baro === 'ground' ? 0 : Math.max(0, ((a.alt_baro ?? 1998) - 1998) * 0.3048);
      const p = planes.get(a.hex) || { hex: a.hex, hist: [], heading: 0 };
      Object.assign(p, { vr: a.baro_rate ?? a.geom_rate ?? 0, call: (a.flight || '').trim(), reg: a.r, type: a.t, alt: a.alt_baro, gs: a.gs, seen: now, ground, cat: a.category });
      p.heading = a.track ?? a.true_heading ?? p.heading;
      const t = now - (a.seen_pos || 0) * 1000, prev = p.hist.at(-1);
      if (!prev || t > prev.t + 200) p.hist.push({ t, lat: a.lat, lon: a.lon, z, h: p.heading, gs: a.gs || 0 });
      if (p.hist.length > 40) p.hist.shift();
      planes.set(a.hex, p);
      if (!ground) collect(p); // el juego de coleccionar aerolíneas es solo para aviones
    }
    for (const [k, p] of planes) if (now - p.seen > 30000) { p.marker?.remove(); planes.delete(k); }
    const nAircraft = [...planes.values()].filter((p) => !p.ground).length;
    $('status').textContent = `${demo ? 'DEMO (datos ficticios) · ' : 'En vivo · '}${nAircraft} aviones`;
    hud(nAircraft);
    if (selected) showCard();
  } catch (e) {
    console.error('aviones:', e);
    $('status').textContent = `Sin datos de aviones (${e.message || e}), reintentando…`;
  }
  setTimeout(poll, 3000);
}

// Interpola entre posiciones reales; si faltan datos, extrapola 8 s como máximo.
function position(p) {
  const t = Date.now() - DELAY, h = p.hist;
  const i = h.findIndex((s) => s.t > t);
  if (i === 0) return h[0];
  if (i < 0) {
    const s = h.at(-1), d = s.gs * 0.5144 * Math.min(8, (t - s.t) / 1000), r = s.h * Math.PI / 180;
    return { ...s, lat: s.lat + d * Math.cos(r) / M_LAT, lon: s.lon + d * Math.sin(r) / M_LON };
  }
  const a = h[i - 1], b = h[i], k = (t - a.t) / (b.t - a.t);
  const mix = (n) => a[n] + (b[n] - a[n]) * k;
  const turn = ((b.h - a.h + 540) % 360) - 180;
  return { lat: mix('lat'), lon: mix('lon'), z: mix('z'), h: a.h + turn * k };
}

// [envergadura, longitud] en metros, aproximadas, por código OACI.
const SIZES = {
  A319: [36, 34], A320: [36, 38], A20N: [36, 38], A321: [36, 45], A21N: [36, 45], A332: [60, 59], A333: [60, 64], A339: [64, 64],
  A343: [60, 64], A346: [63, 75], A359: [65, 67], A35K: [65, 74], A388: [80, 73], B737: [36, 34], B738: [36, 40], B38M: [36, 40],
  B739: [36, 42], B752: [38, 47], B763: [48, 55], B772: [61, 64], B77W: [65, 74], B788: [60, 57], B789: [60, 63], B78X: [60, 68],
  E190: [29, 36], E195: [29, 39], E295: [35, 42], CRJ9: [25, 36], CRJX: [26, 39], AT76: [27, 27], BCS3: [35, 39],
};

// Escala siempre 1: tamaño real, sin agrandar al alejar ni encoger al acercar.
function model(p, q) {
  const [span, length] = SIZES[p.type] || [36, 38];
  const [, tail, body, engines] = AIRLINES[p.call.slice(0, 3)] || [null, '#8b95a1', '#f7f7f4', '#aab2bc'];
  return { type: p.type || '', span, length, lon: q.lon, lat: q.lat, alt: q.z, heading: q.h, scale: 1, livery: [body, tail, engines], selected: p.hex === selected };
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

let drawn = 0, bridgesAt = 0;
// Actualiza la luz del mapa y de los aviones.
function light() { const n = Night.apply(map); Planes3D.night(n); Buildings3D.night(n); map.triggerRepaint(); }
$('light').onclick = () => { $('light').textContent = Night.cycle(); light(); };

function frame() {
  requestAnimationFrame(frame);
  if (!ready || document.hidden) return;
  if (tv && planes.size) {
    if (!planes.has(selected) || Date.now() - tvSince > 30000) {
      const all = [...planes.values()].filter((p) => !p.ground); // la cámara automática solo sigue aviones
      const low = all.filter((p) => p.hist.at(-1).z < 600);
      const pool = low.length ? low : all;
      selected = pool[Math.floor(Math.random() * pool.length)].hex;
      tvSince = Date.now(); showCard();
    }
    const q = position(planes.get(selected));
    const c = map.getCenter();
    map.jumpTo({ center: [c.lng + (q.lon - c.lng) * 0.08, c.lat + (q.lat - c.lat) * 0.08], zoom: map.getZoom() + (15.5 - map.getZoom()) * 0.05 });
  }
  const list = [], parked = [], ground = [];
  for (const p of planes.values()) {
    const q = position(p);
    if (!Clouds.inside(limit, q.lon, q.lat) && p.hex !== selected) { p.marker?.remove(); p.marker = null; continue; }
    if (p.ground) { // vehículo de tierra (o baliza fija) por ADS-B real, no un avión
      ground.push({ lon: q.lon, lat: q.lat, heading: q.h, cat: p.cat });
      p.marker?.remove(); p.marker = null;
      continue;
    }
    list.push(model(p, q));
    if (q.z < 5 && (p.gs || 0) < 1) parked.push(list.at(-1));
    // En la vista lejana, los aviones en tierra no llevan etiqueta para no amontonarlas.
    if (q.z < 5 && map.getZoom() < 14 && p.hex !== selected) { p.marker?.remove(); p.marker = null; }
    else label(p, q);
  }
  Planes3D.set(list);
  GroundVehicles.set(ground);
  GroundVehicles.parked(parked);
  GroundVehicles.update();
  Traffic.update(performance.now());
  if (performance.now() - bridgesAt > 100) { bridgesAt = performance.now(); Bridges.update(map, parked); }
  if (list.length || drawn) map.triggerRepaint();
  drawn = list.length;
}

const routes = new Map(), names = new Map();
async function showCard() {
  const p = planes.get(selected), card = $('card');
  card.hidden = !p;
  if (!p) return;
  if (p.call && !routes.has(p.call)) {
    routes.set(p.call, null);
    load('/api/route/' + encodeURIComponent(p.call)).then((d) => {
      const f = d?.response?.flightroute;
      if (f) routes.set(p.call, `${f.origin.iata_code} → ${f.destination.iata_code}`), names.set(p.call, `${f.origin.municipality} → ${f.destination.municipality}`);
      showCard();
    }).catch(() => {});
  }
  const lines = [
    AIRLINES[p.call.slice(0, 3)]?.[0] || 'Aerolínea sin identificar',
    'Ruta habitual: ' + (routes.get(p.call) || '—'),
    names.get(p.call) || '',
    'Modelo: ' + (p.type || '—'), 'Matrícula: ' + (p.reg || '—'),
    'Altitud: ' + (p.alt === 'ground' ? 'en tierra' : p.alt != null ? p.alt + ' ft' : '—'),
    'Velocidad: ' + (p.gs != null ? Math.round(p.gs) + ' kt' : '—'),
    'Rumbo: ' + Math.round(p.heading) + '° · ' + (p.vr > 300 ? 'subiendo' : p.vr < -300 ? 'descendiendo' : p.alt === 'ground' ? 'en tierra' : 'en crucero') + (p.vr ? ` (${Math.round(p.vr)} ft/min)` : ''),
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

// Panel de métricas en vivo: hora local, tiempo, aviones y salidas/llegadas.
let wxText = '—', wxRunway = '';
function hud(n) {
  const air = [...planes.values()].filter((p) => !p.ground);
  const up = air.filter((p) => p.alt !== 'ground' && p.vr > 300).length, down = air.filter((p) => p.alt !== 'ground' && p.vr < -300).length;
  $('h-air').textContent = `${n ?? air.length} aviones`;
  $('h-flow').textContent = `↑${up} salen · ↓${down} llegan`;
  $('h-wx').textContent = wxText + (wxRunway ? ' · pistas ' + wxRunway : '');
}
setInterval(() => { $('h-time').textContent = new Date().toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' }) + ' CET'; }, 1000);

// Asfalto mojado: más oscuro y con brillo, y las luces de pista resaltan más.
function wet(on) {
  if (!map.getLayer('runway')) return setTimeout(() => wet(on), 2000);
  wet.base ||= {};
  for (const [id, dark] of [['runway', '#2e3238'], ['taxi', '#3d4047'], ['road', '#383b41']]) {
    if (!map.getLayer(id)) continue;
    wet.base[id] ||= map.getPaintProperty(id, 'line-color');
    map.setPaintProperty(id, 'line-color', on ? dark : wet.base[id]);
  }
  if (map.getLayer('glow')) map.setPaintProperty('glow', 'circle-radius', ['interpolate', ['exponential', 1.6], ['zoom'], 12.4, on ? 2.6 : 1.7, 18, on ? 18 : 10]);
}

async function metar() {
  try { const m = (await load('/api/metar'))?.[0];
    $('metar').textContent = m?.rawOb || 'Sin datos';
    if (m) { const w = Weather.parse(m); wxText = `${w.label}${w.temp != null ? ' · ' + Math.round(w.temp) + '°C' : ''}${w.vis != null && w.vis < 9000 ? ' · vis ' + Math.round(w.vis) + ' m' : ''}`; hud(); wet(w.wet); }
    if (typeof m?.wdir === 'number') {
      Eggs.wind(map, m.wdir, m.wspd || 0);
      // Norte (preferente) salvo viento en cola superior a unos 10 kt.
      const tail = -(m.wspd || 0) * Math.cos((m.wdir - 360) * Math.PI / 180);
      wxRunway = tail > 10 ? '18L/18R · 14L/14R' : '32L/32R · 36L/36R'; hud();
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
const POIS = [[-3.572, 40.485, 13.2, -28, 50], [-3.5930, 40.4920, 16.6, 30, 62], [-3.5700, 40.4680, 16.4, -120, 60],
  [-3.5605, 40.4722, 16.8, 200, 66], [-3.5400, 40.5100, 15.2, 90, 55]];
let touring = false;
$('tour').onclick = async () => {
  touring = !touring; $('tour').textContent = touring ? 'Parar recorrido' : 'Recorrido';
  for (let i = 0; touring; i = (i + 1) % POIS.length) {
    const [lon, lat, zoom] = POIS[i];
    stopTv(); map.flyTo({ center: [lon, lat], zoom, bearing: BEARING, pitch: PITCH, duration: 7000, essential: true });
    await new Promise((r) => map.once('moveend', r));
    await new Promise((r) => setTimeout(r, 2500));
  }
};
map.on('dragstart', () => { touring = false; $('tour').textContent = 'Recorrido'; });
$('home').onclick = () => { stopTv(); map.flyTo({ center: [-3.572, 40.485], zoom: 13.2 }); };
$('t4').onclick = () => { stopTv(); map.flyTo({ center: [-3.5930, 40.4920], zoom: 16.4 }); };
$('t123').onclick = () => { stopTv(); map.flyTo({ center: [-3.5700, 40.4680], zoom: 16.2 }); };
addEventListener('keydown', (e) => e.key === 'Escape' && stopTv());
$('search').onchange = (e) => {
  const q = e.target.value.trim().toUpperCase();
  const p = q && [...planes.values()].find((a) => a.call.includes(q) || a.reg?.toUpperCase().includes(q));
  if (!p) { $('status').textContent = 'No encontrado ahora mismo'; return; }
  const at = position(p);
  selected = p.hex; stopTv(); map.flyTo({ center: [at.lon, at.lat], zoom: 15.5 }); showCard();
};

renderCollection(); poll(); metar();


// Modo foto: oculta la interfaz y descarga la vista (mapa + efectos del tiempo) como PNG.
$('photo').onclick = () => {
  document.body.classList.add('tv');
  setTimeout(() => {
    map.once('render', () => {
      const c = map.getCanvas(), out = document.createElement('canvas');
      out.width = c.width; out.height = c.height;
      const g = out.getContext('2d'); g.drawImage(c, 0, 0);
      const w = document.getElementById('weather'); if (w) g.drawImage(w, 0, 0, out.width, out.height);
      out.toBlob((b) => { const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(b), download: 'tiny-barajas.png' }); a.click(); if (!tv) document.body.classList.remove('tv'); });
    });
    map.triggerRepaint();
  }, 150);
};

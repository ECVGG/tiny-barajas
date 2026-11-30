// Tiny Barajas - (c) 2026 ECVGG - MIT
const $ = (id) => document.getElementById(id);
const canvas = $('c'), g = canvas.getContext('2d');
const LAT = 40.4936, LON = -3.5668, DELAY = 6000;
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
const view = { x: 0, y: 0, zoom: 0.12, angle: 0 };
let ways = [], selected = null, tv = false, tvSince = 0, demo = false, mapMsg = 'Cargando mapa…';

// Metros respecto al centro del aeropuerto (x este, y sur).
const toXY = (lat, lon) => [(lon - LON) * 111320 * Math.cos(LAT * Math.PI / 180), (LAT - lat) * 110574];
// Proyección inclinada: girar, aplastar el eje vertical y restar la altura.
function project(x, y, z = 0) {
  const c = Math.cos(view.angle), s = Math.sin(view.angle);
  const dx = x - view.x, dy = y - view.y;
  return [innerWidth / 2 + (dx * c - dy * s) * view.zoom,
          innerHeight / 2 + ((dx * s + dy * c) * 0.6 - z) * view.zoom];
}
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
    ways = d.elements.filter((e) => e.geometry).map((e) => ({
      tags: e.tags || {}, pts: e.geometry.map((p) => toXY(p.lat, p.lon)),
    }));
    mapMsg = '';
  } catch {
    mapMsg = 'Mapa no disponible, reintentando…';
    setTimeout(loadMap, 15000);
  }
}

async function poll() {
  try {
    const d = await load('/api/aircraft');
    const now = Date.now();
    for (const a of d?.ac || []) {
      if (a.lat == null || a.lon == null || /^C/.test(a.category || '')) continue;
      const ground = a.alt_baro === 'ground';
      // Altitud sobre el campo (unos 2000 ft), en metros y exagerada para que se vea.
      const z = ground ? 0 : Math.max(0, ((a.alt_baro || 2000) - 2000) * 0.3048) * 1.5;
      const [x, y] = toXY(a.lat, a.lon);
      const p = planes.get(a.hex) || { hex: a.hex, hist: [], heading: 0 };
      Object.assign(p, { call: (a.flight || '').trim(), reg: a.r, type: a.t, alt: a.alt_baro, gs: a.gs, seen: now });
      p.heading = a.track ?? a.true_heading ?? p.heading;
      p.hist.push({ t: now, x, y, z });
      if (p.hist.length > 40) p.hist.shift();
      planes.set(a.hex, p);
      collect(p);
    }
    for (const [k, p] of planes) if (now - p.seen > 30000) planes.delete(k);
    $('status').textContent = mapMsg || `${demo ? 'DEMO (datos ficticios) · ' : 'En vivo · '}${planes.size} aviones`;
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
  if (i < 0) return h[h.length - 1];
  const a = h[i - 1], b = h[i], k = (t - a.t) / (b.t - a.t);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k };
}

function path(pts, z = 0) {
  g.beginPath();
  pts.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](...project(x, y, z)));
}

function drawMap() {
  for (const kind of ['apron', 'taxiway', 'runway']) for (const w of ways) {
    if (w.tags.aeroway !== kind) continue;
    path(w.pts);
    if (kind === 'apron') { g.fillStyle = '#c9bfae'; g.fill(); continue; }
    g.strokeStyle = kind === 'runway' ? '#4a4742' : '#9d9485';
    g.lineWidth = Math.max(1, (kind === 'runway' ? 60 : 23) * view.zoom);
    g.stroke();
    if (kind === 'runway') {
      g.setLineDash([30 * view.zoom, 30 * view.zoom]);
      g.strokeStyle = '#fff'; g.lineWidth = Math.max(0.5, 2 * view.zoom); g.stroke(); g.setLineDash([]);
    }
  }
  const depth = (w) => project(...w.pts[0])[1];
  const buildings = ways.filter((w) => w.tags.building || ['terminal', 'hangar'].includes(w.tags.aeroway));
  for (const w of buildings.sort((a, b) => depth(a) - depth(b))) {
    const term = w.tags.aeroway === 'terminal';
    const h = term ? 35 : 12;
    g.fillStyle = '#a89880';
    for (let i = 1; i < w.pts.length; i++) {
      const a = w.pts[i - 1], b = w.pts[i];
      g.beginPath();
      g.moveTo(...project(...a)); g.lineTo(...project(...b));
      g.lineTo(...project(...b, h)); g.lineTo(...project(...a, h)); g.fill();
    }
    path(w.pts, h);
    // Guiño a las cubiertas amarillas de Barajas.
    g.fillStyle = term ? '#e9b949' : '#e7dccb'; g.fill();
  }
}

function drawPlane(p) {
  const { x, y, z } = position(p);
  const rad = p.heading * Math.PI / 180;
  const size = Math.max(40, 9 / view.zoom);
  // Silueta propia, definida mirando al norte.
  const shape = [[0,-1],[.12,-.7],[.12,-.2],[1,.25],[1,.4],[.12,.18],[.1,.65],[.4,.9],[.4,1],[0,.88],
                 [-.4,1],[-.4,.9],[-.1,.65],[-.12,.18],[-1,.4],[-1,.25],[-.12,-.2],[-.12,-.7]];
  const pts = shape.map(([u, v]) => [x + (u * Math.cos(rad) - v * Math.sin(rad)) * size,
                                     y + (u * Math.sin(rad) + v * Math.cos(rad)) * size]);
  path(pts); g.fillStyle = '#0003'; g.fill();
  path(pts, z + 5); g.closePath();
  g.fillStyle = AIRLINES[p.call.slice(0, 3)]?.[1] || '#fff'; g.fill();
  g.strokeStyle = p.hex === selected ? '#ff2d55' : '#222'; g.lineWidth = p.hex === selected ? 3 : 1; g.stroke();
  p.screen = project(x, y, z);
  if (view.zoom > 0.09 || p.hex === selected) {
    g.fillStyle = '#1b140d'; g.font = '12px system-ui';
    g.fillText(p.call || p.reg || p.hex, p.screen[0] + 12, p.screen[1] - 8);
  }
}

// Huevo de pascua: un oso y su madroño al suroeste del campo.
function drawBear() {
  if (view.zoom < 0.25) return;
  const [x, y] = project(-3200, 2600);
  g.font = `${Math.min(48, 90 * view.zoom)}px serif`;
  g.fillText('🐻🌳', x, y);
}

function frame() {
  const dpr = devicePixelRatio || 1;
  if (canvas.width !== Math.round(innerWidth * dpr) || canvas.height !== Math.round(innerHeight * dpr)) {
    canvas.width = Math.round(innerWidth * dpr); canvas.height = Math.round(innerHeight * dpr);
    canvas.style.width = innerWidth + 'px'; canvas.style.height = innerHeight + 'px';
  }
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  const hour = +new Intl.DateTimeFormat('es-ES', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/Madrid' }).format(new Date());
  g.fillStyle = hour >= 19 || hour < 8 ? '#7d7a8c' : '#e4cf9f';
  g.fillRect(0, 0, innerWidth, innerHeight);

  if (tv && planes.size) {
    if (!planes.has(selected) || Date.now() - tvSince > 30000) {
      const all = [...planes.values()];
      const low = all.filter((p) => p.hist.at(-1).z < 1500);
      const pool = low.length ? low : all;
      selected = pool[Math.floor(Math.random() * pool.length)].hex;
      tvSince = Date.now(); view.zoom = 0.35; showCard();
    }
    const q = position(planes.get(selected));
    view.x = q.x; view.y = q.y; 
  }
  drawMap();
  drawBear();
  [...planes.values()].sort((a, b) => position(a).y - position(b).y).forEach(drawPlane);
  requestAnimationFrame(frame);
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
  try { $('metar').textContent = (await load('/api/metar'))?.[0]?.rawOb || 'Sin datos'; }
  catch { $('metar').textContent = 'No disponible'; }
  setTimeout(metar, 300000);
}

const pointers = new Map();
let moved = 0;
const zoomBy = (k) => { view.zoom = Math.min(2, Math.max(0.03, view.zoom * k)); };
const stopTv = () => { tv = false; document.body.classList.remove('tv'); };
canvas.onpointerdown = (e) => { canvas.setPointerCapture(e.pointerId); if (!pointers.size) moved = 0; pointers.set(e.pointerId, [e.clientX, e.clientY]); };
canvas.onpointermove = (e) => {
  const prev = pointers.get(e.pointerId);
  if (!prev) return;
  const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1];
  pointers.set(e.pointerId, [e.clientX, e.clientY]);
  const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
  moved += Math.abs(dx) + Math.abs(dy);
  if (other) {
    const before = Math.hypot(prev[0] - other[0], prev[1] - other[1]);
    if (before) zoomBy(Math.hypot(e.clientX - other[0], e.clientY - other[1]) / before);
    return;
  }
  if (moved < 6) return;
  stopTv();
  const c = Math.cos(view.angle), s = Math.sin(view.angle);
  view.x -= (dx * c + (dy / 0.6) * s) / view.zoom;
  view.y -= (-dx * s + (dy / 0.6) * c) / view.zoom;
};
canvas.onpointercancel = (e) => pointers.delete(e.pointerId);
canvas.onpointerup = (e) => {
  pointers.delete(e.pointerId);
  if (moved > 6 || pointers.size) return;
  stopTv();
  const hit = [...planes.values()].find((p) => p.screen && Math.hypot(p.screen[0] - e.clientX, p.screen[1] - e.clientY) < 22);
  selected = hit?.hex || null; showCard();
};
canvas.addEventListener('wheel', (e) => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
$('rl').onclick = () => { view.angle -= Math.PI / 8; };
$('rr').onclick = () => { view.angle += Math.PI / 8; };
$('tv').onclick = () => { tv = true; tvSince = 0; document.body.classList.add('tv'); };
addEventListener('keydown', (e) => e.key === 'Escape' && stopTv());
$('search').onchange = (e) => {
  const q = e.target.value.trim().toUpperCase();
  const p = q && [...planes.values()].find((a) => a.call.includes(q) || a.reg?.toUpperCase().includes(q));
  if (!p) { $('status').textContent = 'No encontrado ahora mismo'; return; }
  const at = position(p);
  selected = p.hex; view.x = at.x; view.y = at.y; view.zoom = 0.3; showCard();
};

renderCollection(); loadMap(); poll(); metar(); frame();

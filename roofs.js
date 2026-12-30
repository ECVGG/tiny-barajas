// Tiny Barajas - (c) 2026 ECVGG - MIT
// Color real de cada tejado: mediana de los píxeles de la ortofoto PNOA (CC BY 4.0, scne.es)
// dentro de la huella del edificio. Usa la misma caché de teselas que build-imagery.js.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const Z = 17, CACHE = path.join(__dirname, 'ortho-cache');
const URL_ = 'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible';
const fx = (lon) => (lon + 180) / 360 * 2 ** Z;
const fy = (lat) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** Z;
const tiles = new Map();

async function tile(x, y) {
  const k = `${x}-${y}`;
  if (tiles.has(k)) return tiles.get(k);
  const file = path.join(CACHE, `${Z}-${x}-${y}.jpg`);
  let jpg = fs.existsSync(file) ? fs.readFileSync(file) : null;
  for (let a = 1; !jpg && a <= 3; a++) {
    try {
      const r = await fetch(`${URL_}&tilematrix=${Z}&tilerow=${y}&tilecol=${x}`, { headers: { 'User-Agent': 'tiny-barajas (github.com/ECVGG)' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok || !/image/.test(r.headers.get('content-type'))) throw new Error(String(r.status));
      jpg = Buffer.from(await r.arrayBuffer());
      fs.mkdirSync(CACHE, { recursive: true });
      fs.writeFileSync(file, jpg);
    } catch { await new Promise((ok) => setTimeout(ok, a * 1000)); }
  }
  let out = null;
  if (jpg) { const { data, info } = await sharp(jpg).removeAlpha().raw().toBuffer({ resolveWithObject: true }); out = { data, w: info.width, h: info.height }; }
  tiles.set(k, out);
  return out;
}
const inside = (px, py, ring) => {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    if ((ring[i][1] > py) !== (ring[j][1] > py) && px < (ring[j][0] - ring[i][0]) * (py - ring[i][1]) / (ring[j][1] - ring[i][1]) + ring[i][0]) c = !c;
  return c;
};
const hex = (r, g, b) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');

// ring: [[lon, lat], ...]. Devuelve '#rrggbb' o null si no hay foto, hay poca superficie o parece vegetación/sombra.
async function roofColour(ring) {
  const xs = ring.map((p) => fx(p[0])), ys = ring.map((p) => fy(p[1]));
  const x0 = Math.floor(Math.min(...xs)), y0 = Math.floor(Math.min(...ys));
  if (Math.floor(Math.max(...xs)) !== x0 || Math.floor(Math.max(...ys)) !== y0) return null; // cruza teselas: se omite
  const t = await tile(x0, y0);
  if (!t) return null;
  const pts = ring.map((_, i) => [(xs[i] - x0) * t.w, (ys[i] - y0) * t.h]);
  const px0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[0])))), px1 = Math.min(t.w - 1, Math.ceil(Math.max(...pts.map((p) => p[0]))));
  const py0 = Math.max(0, Math.floor(Math.min(...pts.map((p) => p[1])))), py1 = Math.min(t.h - 1, Math.ceil(Math.max(...pts.map((p) => p[1]))));
  const R = [], G = [], B = [];
  for (let y = py0; y <= py1; y++) for (let x = px0; x <= px1; x++) {
    if (!inside(x + 0.5, y + 0.5, pts)) continue;
    const i = (y * t.w + x) * 3; R.push(t.data[i]); G.push(t.data[i + 1]); B.push(t.data[i + 2]);
  }
  if (R.length < 6) return null;
  const med = (a) => a.sort((p, q) => p - q)[a.length >> 1];
  const r = med(R), g = med(G), b = med(B), lum = 0.299 * r + 0.587 * g + 0.114 * b;
  if (g > r + 8 && g > b + 8) return null; // vegetación
  if (lum < 55) return null;               // sombra o balasto oscuro
  const k = lum < 150 ? 1.25 : 1.05;       // la foto sale más apagada que la maqueta
  return hex(r * k, g * k, b * k);
}
module.exports = { roofColour, fx, fy };

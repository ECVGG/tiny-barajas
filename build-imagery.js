// Tiny Barajas - (c) 2026 ECVGG - MIT
// Descarga la ortofoto PNOA (CC BY 4.0, scne.es), la convierte en ilustración (colores planos,
// contorno a tinta, árboles redondos y pavimento trazado desde el plano del aeropuerto) y la
// guarda como teselas propias. Los tejados de los edificios los colorea map.js, no esta foto.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { illustrate } = require('./paint');

const PUB = path.join(__dirname, 'public');
const OUT = path.join(PUB, 'ortho');
const CACHE = path.join(__dirname, 'ortho-cache');
const URL_ = 'https://www.ign.es/wmts/pnoa-ma?service=WMTS&request=GetTile&version=1.0.0&layer=OI.OrthoimageCoverage&style=default&format=image/jpeg&tilematrixset=GoogleMapsCompatible';
const MINZ = 13, MAXZ = 17;
const sceneFile = path.join(PUB, 'scene.json');
const scene = JSON.parse(fs.readFileSync(sceneFile, 'utf8'));
const [west, south, east, north] = scene.limit;

const fx = (lon, z) => (lon + 180) / 360 * 2 ** z;
const fy = (lat, z) => (1 - Math.asinh(Math.tan(lat * Math.PI / 180)) / Math.PI) / 2 * 2 ** z;
// Inversas de fx/fy: límites en grados de una tesela (z, x, y).
const tileLon = (x, z) => x / 2 ** z * 360 - 180;
const tileLat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
const tileBounds = (z, x, y) => [tileLon(x, z), tileLat(y + 1, z), tileLon(x + 1, z), tileLat(y, z)];

// Zona visible: el aeródromo más el margen que dejan despejado las nubes.
const cx = (west + east) / 2, cy = (south + north) / 2;
const hx = (east - west) / 2 * 1.2 * 1.18, hy = (north - south) / 2 * 1.17 * 1.18;
const area = [cx - hx, cy - hy, cx + hx, cy + hy];

let failed = 0, asked = 0;
async function download(z, x, y) {
  const file = path.join(CACHE, `${z}-${x}-${y}.jpg`);
  if (fs.existsSync(file)) return fs.readFileSync(file);
  asked++;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const r = await fetch(`${URL_}&tilematrix=${z}&tilerow=${y}&tilecol=${x}`,
        { headers: { 'User-Agent': 'tiny-barajas (github.com/ECVGG)' }, signal: AbortSignal.timeout(30000) });
      if (!r.ok || !/image/.test(r.headers.get('content-type'))) throw new Error(String(r.status));
      const data = Buffer.from(await r.arrayBuffer());
      fs.writeFileSync(file, data);
      return data;
    } catch (e) {
      if (attempt === 4) { failed++; return null; }
      await new Promise((ok) => setTimeout(ok, attempt * 1500));
    }
  }
}
async function pool(items, size, work) {
  let next = 0;
  await Promise.all(Array.from({ length: size }, async () => { while (next < items.length) await work(items[next++]); }));
}
// Convierte la imagen de una tesela en su versión ilustrada, lista para guardar como webp.
async function paint(image, z, x, y) {
  // Desenfoque previo: quita el grano y los bloques de compresión de la foto real antes de
  // clasificar, así las manchas de color salen limpias en vez de "pixeladas".
  const img = sharp(image).removeAlpha().median(3).blur(1.3);
  const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
  const out = illustrate(data, info.width, info.height, tileBounds(z, x, y), scene);
  return sharp(out, { raw: { width: info.width, height: info.height, channels: 3 } }).webp({ quality: 82 });
}
const outFile = (z, x, y) => path.join(OUT, `${z}/${x}/${y}.webp`);
async function save(z, x, y, image) {
  fs.mkdirSync(path.dirname(outFile(z, x, y)), { recursive: true });
  await image.toFile(outFile(z, x, y));
}
// Une cuatro imágenes de 256 px (o menos si falta alguna).
async function mosaic(parts) {
  const layers = [];
  for (let i = 0; i < 4; i++) if (parts[i]) layers.push({ input: await sharp(parts[i]).resize(256, 256).png().toBuffer(), left: (i % 2) * 256, top: Math.floor(i / 2) * 256 });
  if (!layers.length) return null;
  return sharp({ create: { width: 512, height: 512, channels: 3, background: '#a9b86a' } }).composite(layers).png().toBuffer();
}
const children = (x, y) => [[0, 0], [1, 0], [0, 1], [1, 1]].map(([i, j]) => [x * 2 + i, y * 2 + j]);
const range = (z) => {
  const list = [];
  for (let x = Math.floor(fx(area[0], z)); x <= Math.floor(fx(area[2], z)); x++)
    for (let y = Math.floor(fy(area[3], z)); y <= Math.floor(fy(area[1], z)); y++) list.push([x, y]);
  return list;
};

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  fs.rmSync(OUT, { recursive: true, force: true });
  const detail = (x, y) => x + 1 > fx(west, MAXZ) && x < fx(east, MAXZ) && y + 1 > fy(north, MAXZ) && y < fy(south, MAXZ);
  const top = range(MAXZ);
  console.log(`Ortofoto: ${top.length} teselas de máximo detalle`);
  await pool(top, 6, async ([x, y]) => {
    // Dentro del aeródromo se usa el doble de resolución.
    let image = null;
    if (detail(x, y)) {
      const parts = [];
      for (const [a, b] of children(x, y)) parts.push(await download(MAXZ + 1, a, b));
      if (parts.every(Boolean)) image = await mosaic(parts);
    }
    image ||= await download(MAXZ, x, y);
    if (image) await save(MAXZ, x, y, await paint(image, MAXZ, x, y));
  });
  if (failed > Math.max(20, asked * 0.02)) throw new Error(`Han fallado ${failed} de ${asked} descargas de la ortofoto`);
  // Zooms lejanos a partir de los cercanos, sin volver a descargar ni a clasificar de nuevo:
  // se reduce la imagen ya ilustrada, con un filtro que no difumina los colores planos.
  for (let z = MAXZ - 1; z >= MINZ; z--)
    await pool(range(z), 6, async ([x, y]) => {
      const parts = children(x, y).map(([a, b]) => (fs.existsSync(outFile(z + 1, a, b)) ? outFile(z + 1, a, b) : null));
      const image = await mosaic(parts);
      if (image) await save(z, x, y, sharp(image).resize(256, 256, { kernel: 'nearest' }).webp({ quality: 76 }));
    });
  fs.writeFileSync(path.join(OUT, 'index.json'), JSON.stringify({ minzoom: MINZ, maxzoom: MAXZ, bounds: area }));
  const count = fs.readdirSync(OUT, { recursive: true }).filter((f) => f.endsWith('.webp')).length;
  console.log(`Ortofoto lista: ${count} teselas, ${failed} descargas fallidas`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });

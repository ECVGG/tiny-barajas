// Tiny Barajas - (c) 2026 ECVGG - MIT
// Repinta la ortofoto como una ilustración: colores planos, contornos a tinta y árboles redondos.
const sharp = require('sharp');

const SIZE = 512;
// Clases: 0 hierba, 1 árbol, 2 tierra, 3 asfalto, 4 hormigón, 5 blanco, 6 teja, 7 agua
// y las que salen del plano: 8 plataforma, 9 rodadura, 10 pista, 11 borde pavimentado.
const PALETTE = [[132, 158, 80], [72, 112, 62], [201, 178, 132], [100, 103, 112], [164, 163, 163], [234, 230, 219], [190, 108, 78], [66, 119, 130],
  [214, 190, 153], [108, 109, 117], [78, 80, 89], [224, 205, 168]];

function classify(r, g, b) {
  const lum = 0.3 * r + 0.59 * g + 0.11 * b, max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sat = max ? (max - min) / max : 0;
  if (g > r * 1.02 && g > b * 1.04 && sat > 0.12) return lum < 88 ? 1 : 0;
  if (b > r * 1.12 && b >= g * 0.96 && lum < 125 && sat > 0.18) return 7;
  if (r > g * 1.24 && r > b * 1.35 && lum < 190) return 6;
  if (sat > 0.16 && r >= g && g > b) return lum < 70 ? 1 : 2;
  return lum < 100 ? 3 : lum < 178 ? 4 : 5;
}

// El valor más repetido en un vecindario de 5x5: elimina el grano y deja manchas limpias.
function smooth(source) {
  const out = new Uint8Array(source), count = new Uint8Array(8);
  for (let y = 2; y < SIZE - 2; y++)
    for (let x = 2; x < SIZE - 2; x++) {
      const i = y * SIZE + x;
      count.fill(0);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) count[source[i + dy * SIZE + dx]]++;
      let best = source[i];
      for (let c = 0; c < 8; c++) if (count[c] > count[best]) best = c;
      out[i] = best;
    }
  return out;
}

const hash = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
// Copas redondas en una rejilla fija del mundo: 1 luz, -1 sombra.
function crown(wx, wy) {
  const cell = 11, cx = Math.floor(wx / cell), cy = Math.floor(wy / cell);
  const dx = wx - (cx + 0.3 + hash(cx, cy) * 0.4) * cell, dy = wy - (cy + 0.3 + hash(cy, cx) * 0.4) * cell;
  const d = Math.hypot(dx, dy);
  return d > 6 ? -1 : dx + dy < -2 && d < 5 ? 1 : 0;
}

// photo: imagen de la ortofoto; mask: SVG del plano del aeropuerto (o null); ox, oy: píxel del mundo.
async function paint(photo, mask, ox, oy) {
  const rgb = await sharp(photo).resize(SIZE, SIZE).removeAlpha().median(5).raw().toBuffer();
  let cls = new Uint8Array(SIZE * SIZE);
  for (let i = 0; i < cls.length; i++) cls[i] = classify(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
  cls = smooth(cls);
  if (mask) { // el canal rojo del plano lleva la clase
    const plan = await sharp(Buffer.from(mask)).ensureAlpha().raw().toBuffer();
    for (let i = 0; i < cls.length; i++) if (plan[i * 4 + 3] > 127) {
      const c = Math.round(plan[i * 4] / 20);
      if (c >= 8 && c <= 11) cls[i] = c;
    }
  }
  const out = Buffer.alloc(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++)
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x, c = cls[i], wx = ox + x, wy = oy + y;
      const lum = 0.3 * rgb[i * 3] + 0.59 * rgb[i * 3 + 1] + 0.11 * rgb[i * 3 + 2];
      let shade = 1;
      if (c < 8) shade = lum < 75 ? 0.86 : lum > 185 ? 1.06 : 1; // pocas sombras, escalonadas
      if (c === 1) shade = 1 + crown(wx, wy) * 0.2;
      if (c === 0 || c === 2) shade *= hash(wx >> 2, wy >> 2) > 0.93 ? 0.9 : 1;
      if (c === 8 && (wx % 44 === 0 || wy % 44 === 0)) shade = 0.92; // juntas del hormigón
      // Tinta donde cambia la superficie.
      const edge = (x < SIZE - 1 && cls[i + 1] !== c) || (y < SIZE - 1 && cls[i + SIZE] !== c);
      if (edge) shade *= c === 8 || c >= 9 ? 0.72 : 0.58;
      else if (c >= 3 && c <= 6 && x < SIZE - 2) { // detalles de cubiertas y vehículos
        const next = 0.3 * rgb[i * 3 + 6] + 0.59 * rgb[i * 3 + 7] + 0.11 * rgb[i * 3 + 8];
        if (Math.abs(lum - next) > 34) shade *= 0.68;
      }
      for (let k = 0; k < 3; k++) out[i * 3 + k] = Math.min(255, PALETTE[c][k] * shade);
    }
  return sharp(out, { raw: { width: SIZE, height: SIZE, channels: 3 } });
}

// SVG de una tesela con pistas, rodaduras y plataformas del plano.
function maskBuilder(scene, fx, fy) {
  const code = (c) => `rgb(${c * 20},0,0)`;
  const items = [];
  const add = (ring, draw) => {
    const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
    items.push({ box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], draw });
  };
  const path = (ring, px) => ring.map((p, i) => `${i ? 'L' : 'M'}${px(p).join(' ')}`).join('');
  for (const f of scene.ground.filter((g) => g.properties.kind === 'apron'))
    add(f.geometry.coordinates[0], (px) => `<path d="${f.geometry.coordinates.map((r) => path(r, px) + 'Z').join('')}" fill="${code(8)}" fill-rule="evenodd"/>`);
  const stroke = (kind, colour, extra) => {
    for (const f of scene.lines.filter((l) => l.properties.kind === kind)) {
      const line = f.geometry.coordinates;
      add(line, (px, metre) => `<path d="${path(line, px)}" fill="none" stroke="${code(colour)}" stroke-width="${(f.properties.w + extra) * metre}" stroke-linejoin="round" stroke-linecap="round"/>`);
    }
  };
  stroke('taxiway', 11, 12); stroke('runway', 11, 26); stroke('taxiway', 9, 0); stroke('runway', 10, 0);
  return (z, x, y) => {
    const lon = (v) => v / 2 ** z * 360 - 180;
    const lat = (v) => Math.atan(Math.sinh(Math.PI * (1 - 2 * v / 2 ** z))) * 180 / Math.PI;
    const m = 0.0008, box = [lon(x) - m, lat(y + 1) - m, lon(x + 1) + m, lat(y) + m];
    const near = items.filter((i) => i.box[0] <= box[2] && i.box[2] >= box[0] && i.box[1] <= box[3] && i.box[3] >= box[1]);
    if (!near.length) return null;
    const px = (p) => [((fx(p[0], z) - x) * SIZE).toFixed(1), ((fy(p[1], z) - y) * SIZE).toFixed(1)];
    const metre = SIZE / (40075016 * Math.cos(40.47 * Math.PI / 180) / 2 ** z);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${SIZE}" height="${SIZE}" shape-rendering="crispEdges">${near.map((i) => i.draw(px, metre)).join('')}</svg>`;
  };
}

module.exports = { paint, maskBuilder, classify };

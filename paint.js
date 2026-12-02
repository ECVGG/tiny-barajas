// Tiny Barajas - (c) 2026 ECVGG - MIT
// Repinta una tesela de la ortofoto como una ilustración: colores planos, contorno a tinta
// y árboles redondos a partir de la foto. Pistas, rodaduras y plataformas se trazan desde
// el plano del aeropuerto (scene.json), no desde la foto, para que salgan limpias y sin los
// aviones, coches o sombras que haya ese día en la ortofoto.
'use strict';

// Clases de terreno que se clasifican por color: 0 hierba, 1 árbol, 2 tierra, 3 asfalto,
// 4 hormigón, 5 blanco, 6 teja, 7 agua.
const PALETTE = [
  [132, 158, 80],
  [72, 112, 62],
  [201, 178, 132],
  [100, 103, 112],
  [164, 163, 163],
  [234, 230, 219],
  [190, 108, 78],
  [66, 119, 130],
];
const TREE_LIGHT = [96, 138, 72];
const INK = [42, 40, 36];
// Pavimento trazado desde el plano, no clasificado de la foto.
const APRON = [214, 190, 153], PARKING = [100, 103, 112], TAXIWAY = [108, 109, 117], RUNWAY = [78, 80, 89], EDGE = [224, 205, 168];

function classify(r, g, b) {
  const lum = 0.3 * r + 0.59 * g + 0.11 * b, max = Math.max(r, g, b), min = Math.min(r, g, b);
  const sat = max ? (max - min) / max : 0;
  if (g > r * 1.02 && g > b * 1.04 && sat > 0.12) return lum < 88 ? 1 : 0;
  if (b > r * 1.12 && b >= g * 0.96 && lum < 125 && sat > 0.18) return 7;
  if (r > g * 1.24 && r > b * 1.35 && lum < 190) return 6;
  if (sat > 0.16 && r >= g && g > b) return lum < 70 ? 1 : 2;
  // Tierra o vegetación seca y clara (muy habitual en Madrid): tono cálido pero poco
  // saturado. Si no se separa de aquí, sale clasificada como "blanco" (cubierta/hormigón)
  // y el terreno natural queda lleno de manchas blancas que no son reales.
  if (sat > 0.05 && r > b * 1.04 && lum >= 120 && lum < 225) return 2;
  return lum < 100 ? 3 : lum < 178 ? 4 : 5;
}

// El valor más repetido en un vecindario (radio r): elimina el grano y deja manchas limpias.
function smooth(source, w, h, r = 2) {
  const out = new Uint8Array(source.length), count = new Uint16Array(8);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      count.fill(0);
      for (let dy = -r; dy <= r; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy));
        for (let dx = -r; dx <= r; dx++) count[source[yy * w + Math.min(w - 1, Math.max(0, x + dx))]]++;
      }
      let best = source[y * w + x];
      for (let c = 0; c < 8; c++) if (count[c] > count[best]) best = c;
      out[y * w + x] = best;
    }
  return out;
}

// Pseudoaleatorio estable por posición entera: las copas no cambian de una tesela a otra.
function hash(a, b) {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

// Rellena un polígono (coordenadas de píxel de la tesela, ya en el orden del anillo) con un color plano.
function fillPolygon(out, w, h, points, color) {
  const ys = points.map((p) => p[1]);
  const y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(h - 1, Math.ceil(Math.max(...ys)));
  for (let py = y0; py <= y1; py++) {
    const xs = [];
    for (let i = 0; i < points.length; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      if ((a[1] > py) !== (b[1] > py)) xs.push(a[0] + (py - a[1]) / (b[1] - a[1]) * (b[0] - a[0]));
    }
    xs.sort((m, n) => m - n);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const x0 = Math.max(0, Math.round(xs[i])), x1 = Math.min(w - 1, Math.round(xs[i + 1]));
      for (let px = x0; px <= x1; px++) { const o = (py * w + px) * 3; out[o] = color[0]; out[o + 1] = color[1]; out[o + 2] = color[2]; }
    }
  }
}

// Dibuja una línea ancha como una cinta rectangular por cada tramo.
function strokeLine(out, w, h, points, width, color) {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy);
    if (!len) continue;
    const nx = -dy / len * width / 2, ny = dx / len * width / 2;
    fillPolygon(out, w, h, [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]], color);
  }
}

// ¿Puede este punto (lon/lat) afectar a la tesela, con un margen de seguridad en grados?
const touches = (lon, lat, bounds, margin) => lon > bounds[0] - margin && lon < bounds[2] + margin && lat > bounds[1] - margin && lat < bounds[3] + margin;

/**
 * Repinta una tesela.
 * raw: Buffer RGB sin comprimir (w*h*3 bytes).
 * bounds: [west, south, east, north] de la tesela, en grados.
 * scene: el scene.json completo (o null si no está disponible: se repinta solo con la foto).
 * Devuelve un Buffer RGB del mismo tamaño.
 */
function illustrate(raw, w, h, bounds, scene) {
  const n = w * h;
  let classes = new Uint8Array(n);
  for (let i = 0; i < n; i++) classes[i] = classify(raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]);
  classes = smooth(classes, w, h, 3);
  classes = smooth(classes, w, h, 2); // segunda pasada, radio menor: funde lo que deja la primera

  const toPixel = (lon, lat) => [(lon - bounds[0]) / (bounds[2] - bounds[0]) * w, (bounds[3] - lat) / (bounds[3] - bounds[1]) * h];
  const out = Buffer.alloc(n * 3);
  const cell = Math.max(3, Math.round(w / 72)); // tamaño aproximado de una copa, en píxeles: arbolitos, no manchas enormes
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      let color = PALETTE[classes[i]];
      if (classes[i] === 1) {
        const cx = Math.floor(x / cell) * cell + cell / 2, cy = Math.floor(y / cell) * cell + cell / 2;
        const t = hash(Math.floor(x / cell), Math.floor(y / cell));
        const r = (cell / 2 - 0.4) * (0.45 + t * 0.3); // con hueco entre copas, no pegadas
        color = Math.hypot(x - cx, y - cy) < r ? (t > 0.5 ? TREE_LIGHT : PALETTE[1]) : PALETTE[0];
      }
      const o = i * 3;
      out[o] = color[0]; out[o + 1] = color[1]; out[o + 2] = color[2];
    }

  // Contorno a tinta: un píxel allá donde cambia la clase de terreno (las copas ya tienen su propio trazo).
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, c = classes[i];
      if (c === 1 || (c === classes[i - 1] && c === classes[i + 1] && c === classes[i - w] && c === classes[i + w])) continue;
      const o = i * 3; out[o] = INK[0]; out[o + 1] = INK[1]; out[o + 2] = INK[2];
    }

  // Pavimento desde el plano: sustituye lo clasificado por la geometría exacta del aeropuerto,
  // así no quedan aviones, coches ni sombras de la foto sobre pistas, rodaduras o plataformas.
  if (scene) {
    const latMid = (bounds[1] + bounds[3]) / 2;
    const metresPerDegLon = 111320 * Math.cos(latMid * Math.PI / 180);
    const pxPerDegLon = w / (bounds[2] - bounds[0]);
    for (const g of scene.ground || []) {
      if (g.properties.kind !== 'apron' && g.properties.kind !== 'parking') continue;
      const ring = g.geometry.coordinates[0];
      if (!ring.some(([lon, lat]) => touches(lon, lat, bounds, 0.01))) continue;
      fillPolygon(out, w, h, ring.map(([lon, lat]) => toPixel(lon, lat)), g.properties.kind === 'apron' ? APRON : PARKING);
    }
    // Las carreteras también se trazan desde el plano (ancho real de la vía, no lo que
    // clasifique la foto): si no, la foto arrastra ruido, charcas y sombras cercanas y la
    // carretera sale con parches, como si tuviera varias capas mal encajadas.
    const ROAD = { runway: RUNWAY, taxiway: TAXIWAY, road: PALETTE[3] };
    for (const l of scene.lines || []) {
      const fill = ROAD[l.properties.kind];
      if (!fill) continue;
      const line = l.geometry.coordinates;
      if (!line.some(([lon, lat]) => touches(lon, lat, bounds, 0.01))) continue;
      const widthPx = (l.properties.w / metresPerDegLon) * pxPerDegLon;
      const pts = line.map(([lon, lat]) => toPixel(lon, lat));
      strokeLine(out, w, h, pts, widthPx * 1.6, EDGE);
      strokeLine(out, w, h, pts, widthPx, fill);
      if (l.properties.kind === 'road') strokeLine(out, w, h, pts, Math.max(1, widthPx * 0.04), EDGE); // eje central
    }
  }

  return out;
}

module.exports = { illustrate };

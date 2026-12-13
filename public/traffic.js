// Tiny Barajas - (c) 2026 ECVGG - MIT
// Tráfico en miniatura: un carril por sentido, repartidos según el ancho real de la vía,
// con coches, furgonetas y camiones distintos (vistos desde arriba).
const Traffic = (() => {
  const LAT = 40.4722, MX = 111320 * Math.cos(LAT * Math.PI / 180), MY = 110574;
  // length, width (m), [probabilidad, color, color de carga/cristal]
  const KINDS = [
    [4.4, 1.8, 0.62, ['#c43b2e', '#2f6fb0', '#e8e8e8', '#45494f', '#d0ab2e', '#5a7a4a']],
    [5.3, 1.9, 0.23, ['#dcdcd6', '#9aa0a8', '#2f6fb0']],
    [9.2, 2.3, 0.15, ['#e3ddc8', '#c94b3c', '#9aa0a8']],
  ];
  let lite = false, cars = [], ready = false, map_;

  // Icono visto desde arriba a su tamaño real (metros): carrocería + parabrisas/caja.
  function icon(len, width, colour, truck) {
    const PX = 14; // píxeles por metro, nativos (se reparte luego por pixelRatio)
    const w = Math.round(width * PX), h = Math.round(len * PX);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'), r = Math.min(w, h) * 0.22;
    ctx.fillStyle = colour; ctx.beginPath(); ctx.roundRect(0.5, 0.5, w - 1, h - 1, r); ctx.fill();
    if (truck) { // caja de carga separada de la cabina
      ctx.fillStyle = 'rgba(20,24,30,.3)'; ctx.fillRect(1, 1, w - 2, h * 0.22);
      ctx.fillStyle = 'rgba(0,0,0,.12)'; for (let y = h * 0.3; y < h - 4; y += 5) ctx.fillRect(1, y, w - 2, 1);
    } else {
      ctx.fillStyle = 'rgba(20,24,30,.75)'; ctx.beginPath(); ctx.roundRect(w * 0.14, h * 0.12, w * 0.72, h * 0.26, r * 0.6); ctx.fill();
      ctx.fillStyle = 'rgba(20,24,30,.55)'; ctx.beginPath(); ctx.roundRect(w * 0.14, h * 0.6, w * 0.72, h * 0.2, r * 0.5); ctx.fill();
    }
    return { data: ctx.getImageData(0, 0, w, h), w, h };
  }

  // Línea [[lon,lat],...] -> distancia acumulada en metros y longitud total.
  function measure(line) {
    const acc = [0];
    for (let i = 1; i < line.length; i++) {
      const dx = (line[i][0] - line[i - 1][0]) * MX, dy = (line[i][1] - line[i - 1][1]) * MY;
      acc.push(acc[i - 1] + Math.hypot(dx, dy));
    }
    return acc;
  }
  function along(line, acc, d) {
    d = ((d % acc.at(-1)) + acc.at(-1)) % acc.at(-1);
    let i = 1; while (i < acc.length - 1 && acc[i] < d) i++;
    const k = (d - acc[i - 1]) / Math.max(1, acc[i] - acc[i - 1]);
    const a = line[i - 1], b = line[i];
    const heading = Math.atan2((b[0] - a[0]) * MX, (b[1] - a[1]) * MY) * 180 / Math.PI;
    return { lon: a[0] + (b[0] - a[0]) * k, lat: a[1] + (b[1] - a[1]) * k, heading };
  }
  // Desplaza una línea `d` metros a su derecha (normal local en cada vértice): un carril.
  function offset(line, d) {
    if (!d) return line;
    return line.map((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
      const dx = (b[0] - a[0]) * MX, dy = (b[1] - a[1]) * MY, len = Math.hypot(dx, dy) || 1;
      return [p[0] + (-dy / len) * d / MX, p[1] + (dx / len) * d / MY];
    });
  }
  function pick() { const r = Math.random(); let a = 0; for (const k of KINDS) { a += k[2]; if (r < a) return k; } return KINDS[0]; }

  // roads: [{line:[[lon,lat],...], w: ancho total en metros}] de autovías/carreteras principales.
  function set(roads) {
    cars = [];
    const LANE = 3.3, MARGIN = 1.2;
    for (const { line, w } of roads || []) {
      if (line.length < 2) continue;
      const lanesPerSide = Math.max(1, Math.min(4, Math.round(w / (LANE * 2))));
      for (const side of [-1, 1]) // dos calzadas, sentidos opuestos
        for (let i = 0; i < lanesPerSide; i++) {
          const d = side * (MARGIN + LANE * (i + 0.5));
          const laneLine = offset(line, d), acc = measure(laneLine), len = acc.at(-1);
          if (len < 60) continue;
          const n = Math.max(1, Math.min(12, Math.round(len / (lite ? 400 : 170))));
          for (let j = 0; j < n; j++) {
            const [len0, width0, , colours] = pick(), truck = len0 > 7;
            const colour = colours[Math.floor(Math.random() * colours.length)];
            cars.push({
              line: laneLine, acc, len, pos: Math.random() * len,
              speed: -side * (truck ? 7 : 9 + Math.random() * 7), reverse: side > 0,
              icon: icon(len0, width0, colour, truck), colour,
            });
          }
        }
    }
  }

  function add(map) {
    map_ = map;
    map.addSource('cars', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'cars', type: 'symbol', source: 'cars', minzoom: 15.3,
      layout: { 'icon-image': ['get', 'img'], 'icon-size': ['get', 'px'],
        'icon-rotate': ['case', ['get', 'rev'], ['+', ['get', 'heading'], 180], ['get', 'heading']],
        'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true },
    });
    ready = true;
  }

  const pxPerMetre = (z) => 2 ** z / (156543.03392 * Math.cos(LAT * Math.PI / 180));
  let last = 0;
  function update(now) {
    if (!ready || !cars.length) return;
    const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
    last = now;
    const z = map_.getZoom(), ppm = pxPerMetre(z), features = [];
    for (const c of cars) {
      c.pos += c.speed * dt;
      const p = along(c.line, c.acc, c.pos);
      const name = 'veh-' + c.icon.w + '-' + c.icon.h + '-' + c.colour;
      if (!map_.hasImage(name)) map_.addImage(name, c.icon.data); // a pixelRatio 1: el icono ya está a 14 px/m
      // Tamaño en metros reales: el icono se generó a 14 px/m, así que basta con escalar
      // esos 14 px/m a los píxeles por metro que tocan en este zoom.
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { heading: p.heading, rev: c.reverse, img: name, px: ppm / 14 } });
    }
    const src = map_.getSource('cars');
    if (src) src.setData({ type: 'FeatureCollection', features });
  }
  return { add, set, update, lite: (v) => { lite = v; } };
})();
if (typeof module !== 'undefined') module.exports = Traffic;

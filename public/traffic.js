// Tiny Barajas - (c) 2026 ECVGG - MIT
// Cochecitos de tráfico sobre las carreteras del entorno: vistos desde arriba, en miniatura.
const Traffic = (() => {
  const LAT = 40.4722, MX = 111320 * Math.cos(LAT * Math.PI / 180), MY = 110574;
  const COLOURS = ['#c43b2e', '#2f6fb0', '#e8e8e8', '#45494f', '#d0ab2e', '#5a7a4a'];
  const CAR_LEN = 4.4; // metros; el icono mide 26 px de alto (13 px a pixelRatio 2) para ese largo
  // Tamaño en escala real de verdad: los píxeles por metro se doblan en cada nivel de zoom
  // (como el ancho de las carreteras en metres(), en map.js), así el coche no cambia de tamaño
  // relativo al mapa, ni al acercar ni al alejar.
  const pxPerMetre = (z) => 2 ** z / (156543.03392 * Math.cos(LAT * Math.PI / 180));
  const ICON_SIZE = ['interpolate', ['exponential', 2], ['zoom'],
    10, CAR_LEN * pxPerMetre(10) / 13, 20, CAR_LEN * pxPerMetre(20) / 13];
  let cars = [], ready = false;

  // Icono minúsculo visto desde arriba: carrocería + parabrisas, generado una vez por color.
  function icon(colour) {
    const c = document.createElement('canvas'); c.width = 14; c.height = 26;
    const ctx = c.getContext('2d');
    ctx.fillStyle = colour; ctx.beginPath(); ctx.roundRect(1, 1, 12, 24, 5); ctx.fill();
    ctx.fillStyle = 'rgba(20,24,30,.75)'; ctx.beginPath(); ctx.roundRect(2.5, 4, 9, 7, 2.5); ctx.fill();
    ctx.fillStyle = 'rgba(20,24,30,.55)'; ctx.beginPath(); ctx.roundRect(2.5, 15, 9, 5, 2); ctx.fill();
    return ctx.getImageData(0, 0, 14, 26);
  }

  // Una línea [[lon,lat],...] -> distancia acumulada en metros y longitud total.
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

  // roads: carreteras principales (motorway/trunk/primary), como arrays de [lon,lat].
  function set(roads) {
    cars = [];
    for (const line of roads || []) {
      if (line.length < 2) continue;
      const acc = measure(line);
      const len = acc.at(-1);
      if (len < 60) continue;
      const n = Math.max(1, Math.min(10, Math.round(len / 220)));
      for (let i = 0; i < n; i++) {
        const dir = Math.random() < 0.5 ? 1 : -1; // sentidos opuestos en cada calzada
        cars.push({ line, acc, len, pos: Math.random() * len, speed: dir * (9 + Math.random() * 7), colour: COLOURS[Math.floor(Math.random() * COLOURS.length)] });
      }
    }
  }

  function add(map) {
    for (const c of COLOURS) if (!map.hasImage('car-' + c)) map.addImage('car-' + c, icon(c), { pixelRatio: 2 });
    map.addSource('cars', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'cars', type: 'symbol', source: 'cars', minzoom: 15.5, // a escala real son muy pequeños para verse de más lejos
      layout: { 'icon-image': ['concat', 'car-', ['get', 'colour']], 'icon-size': ICON_SIZE,
        'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true },
    });
    ready = true;
  }

  let last = 0;
  function update(now) {
    if (!ready || !cars.length) return;
    const dt = last ? Math.min(0.25, (now - last) / 1000) : 0;
    last = now;
    const features = [];
    for (const c of cars) {
      c.pos += c.speed * dt;
      const p = along(c.line, c.acc, c.pos);
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { heading: p.heading, colour: c.colour } });
    }
    const src = map_.getSource('cars');
    if (src) src.setData({ type: 'FeatureCollection', features });
  }
  let map_;
  return { add: (map) => { map_ = map; add(map); }, set, update };
})();
if (typeof module !== 'undefined') module.exports = Traffic;

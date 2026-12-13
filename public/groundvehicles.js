// Tiny Barajas - (c) 2026 ECVGG - MIT
// Vehículos de servicio en tierra que emiten ADS-B de verdad (el mismo feed de aviones trae
// también estos, con categoría de emisor C1/C2/C3): se dibujan con su propio icono top-down
// en vez de como un avión, en su posición real reportada, no simulada como el tráfico de
// traffic.js. Categorías ADS-B: C1 vehículo de emergencia, C2 vehículo de servicio (el típico
// "follow me"/tractor de remolque), C3 obstáculo puntual fijo (no es un vehículo).
const GroundVehicles = (() => {
  let list = [], ready = false, map_;

  // Icono visto desde arriba, a escala real (14 px/m, igual que los coches de traffic.js).
  function icon(cat, flash) {
    const PX = 14;
    if (cat === 'C3') { // obstáculo puntual: baliza/cono de aviso, no un vehículo
      const w = Math.round(1.4 * PX), h = Math.round(1.4 * PX);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const ctx = c.getContext('2d');
      ctx.fillStyle = '#ff8a00';
      ctx.beginPath(); ctx.moveTo(w / 2, 1); ctx.lineTo(w - 1, h - 1); ctx.lineTo(1, h - 1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.fillRect(1, h * 0.55, w - 2, h * 0.14);
      return { data: ctx.getImageData(0, 0, w, h), w, h };
    }
    const w = Math.round(2.2 * PX), h = Math.round(5 * PX);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d'), r = w * 0.28;
    const emergency = cat === 'C1';
    ctx.fillStyle = emergency ? '#c23b2e' : '#e8c21a';
    ctx.beginPath(); ctx.roundRect(1, 1, w - 2, h - 2, r); ctx.fill();
    if (!emergency) { // librea a cuadros, como los "follow me"/tractores reales
      ctx.fillStyle = '#17191c';
      for (let y = h * 0.3; y < h - 3; y += 6) ctx.fillRect(1, y, w - 2, 3);
    }
    ctx.fillStyle = 'rgba(20,24,30,.72)';
    ctx.beginPath(); ctx.roundRect(w * 0.14, h * 0.1, w * 0.72, h * 0.22, r * 0.5); ctx.fill();
    // Baliza giratoria en el techo (parpadea de verdad, no solo gira).
    ctx.globalAlpha = flash ? 1 : 0.35;
    ctx.fillStyle = emergency ? '#ff2d20' : '#ffb400';
    ctx.beginPath(); ctx.arc(w / 2, h * 0.24, w * 0.24, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
    return { data: ctx.getImageData(0, 0, w, h), w, h };
  }

  // Servicio de escala SIMULADO alrededor de los aviones aparcados (no es ADS-B): cisterna junto al ala y
  // tractor de equipaje que va y viene entre la bodega y el punto de carga.
  function svcIcon(kind) {
    const PX = 14, [L, W, body, cab] = kind === 'fuel' ? [8, 2.5, '#e9eaec', '#c23b2e'] : [4.5, 1.8, '#e8c21a', '#2b2f36'];
    const w = Math.round(W * PX), h = Math.round(L * PX);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = body; ctx.beginPath(); ctx.roundRect(1, 1, w - 2, h - 2, w * 0.2); ctx.fill();
    ctx.fillStyle = cab; ctx.beginPath(); ctx.roundRect(w * 0.1, h * 0.04, w * 0.8, h * 0.22, w * 0.15); ctx.fill();
    if (kind === 'fuel') { ctx.fillStyle = '#c23b2e'; ctx.fillRect(1, h * 0.55, w - 2, h * 0.06); }
    else { ctx.fillStyle = '#7d848c'; ctx.fillRect(w * 0.15, h * 0.4, w * 0.7, h * 0.5); }
    return { data: ctx.getImageData(0, 0, w, h), w, h };
  }
  const MX = 111320 * Math.cos(40.4722 * Math.PI / 180), MY = 110574;
  const rel = (p, right, fwd) => { // metros relativos al avión (derecha, adelante) -> lon/lat
    const r = p.heading * Math.PI / 180, s = Math.sin(r), c = Math.cos(r);
    return [p.lon + (right * c + fwd * s) / MX, p.lat + (fwd * c - right * s) / MY];
  };
  let parked = [];
  function service(now) {
    const out = [], t = now / 1000;
    for (const [i, p] of parked.slice(0, 24).entries()) {
      const fuel = rel(p, p.span * 0.32, p.length * 0.1);
      out.push({ lon: fuel[0], lat: fuel[1], heading: p.heading + 90, kind: 'fuel' });
      const k = (Math.sin(t / 9 + i * 1.7) + 1) / 2, bag = rel(p, -(p.span * 0.2 + k * 14), -p.length * 0.15 - k * 8);
      out.push({ lon: bag[0], lat: bag[1], heading: p.heading + (Math.cos(t / 9 + i * 1.7) > 0 ? 225 : 45), kind: 'bag' });
    }
    return out;
  }

  function add(map) {
    map_ = map;
    map.addSource('groundveh', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'groundveh', type: 'symbol', source: 'groundveh', minzoom: 14.5,
      layout: { 'icon-image': ['get', 'img'], 'icon-size': ['get', 'px'],
        'icon-rotate': ['get', 'heading'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map', 'icon-allow-overlap': true },
    });
    ready = true;
  }

  const LAT = 40.4722;
  const pxPerMetre = (z) => 2 ** z / (156543.03392 * Math.cos(LAT * Math.PI / 180));
  function update() {
    if (!ready) return;
    const z = map_.getZoom(), ppm = pxPerMetre(z), flash = Math.floor(performance.now() / 500) % 2 === 0, features = [];
    for (const v of map_.getZoom() >= 16 ? service(performance.now()) : []) {
      const name = 'svc-' + v.kind;
      if (!map_.hasImage(name)) map_.addImage(name, svcIcon(v.kind).data);
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [v.lon, v.lat] }, properties: { heading: v.heading, img: name, px: ppm / 14 } });
    }
    for (const p of list) {
      const cat = /^C[123]$/.test(p.cat) ? p.cat : 'C2';
      const name = 'gv-' + cat + (cat === 'C3' ? '' : flash ? '-f1' : '-f0');
      if (!map_.hasImage(name)) map_.addImage(name, icon(cat, flash).data); // a 14 px/m, igual que traffic.js
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { heading: p.heading || 0, img: name, px: ppm / 14 } });
    }
    map_.getSource('groundveh')?.setData({ type: 'FeatureCollection', features });
  }
  return { add, set: (next) => { list = next; }, parked: (next) => { parked = next; }, update };
})();

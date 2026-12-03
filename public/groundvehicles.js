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
    for (const p of list) {
      const cat = /^C[123]$/.test(p.cat) ? p.cat : 'C2';
      const name = 'gv-' + cat + (cat === 'C3' ? '' : flash ? '-f1' : '-f0');
      if (!map_.hasImage(name)) map_.addImage(name, icon(cat, flash).data); // a 14 px/m, igual que traffic.js
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { heading: p.heading || 0, img: name, px: ppm / 14 } });
    }
    map_.getSource('groundveh')?.setData({ type: 'FeatureCollection', features });
  }
  return { add, set: (next) => { list = next; }, update };
})();

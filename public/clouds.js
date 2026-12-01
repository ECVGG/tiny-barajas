// Tiny Barajas - (c) 2026 ECVGG - MIT
// Nubes como capas del propio mapa: tapan lo que queda fuera del aeropuerto y marcan el límite.
const Clouds = (() => {
  const shape = (l) => ({ cx: (l[0] + l[2]) / 2, cy: (l[1] + l[3]) / 2, rx: (l[2] - l[0]) / 2 * 1.2, ry: (l[3] - l[1]) / 2 * 1.17 });
  const curve = (v) => Math.sign(v) * Math.abs(v) ** 0.55;
  const noise = (n) => { const x = Math.sin(n * 91.7) * 43758.5453; return x - Math.floor(x); };

  // ¿Está el punto dentro de la zona despejada?
  function inside(limit, lon, lat) {
    const { cx, cy, rx, ry } = shape(limit);
    return Math.abs((lon - cx) / rx) ** (2 / 0.55) + Math.abs((lat - cy) / ry) ** (2 / 0.55) <= 1;
  }

  function data(limit) {
    const { cx, cy, rx, ry } = shape(limit);
    const at = (t, k) => [cx + curve(Math.cos(t)) * rx * k, cy + curve(Math.sin(t)) * ry * k];
    const hole = Array.from({ length: 181 }, (_, i) => at((i % 180) / 180 * 2 * Math.PI, 1.03));
    const outer = [[cx - 1, cy - 0.7], [cx + 1, cy - 0.7], [cx + 1, cy + 0.7], [cx - 1, cy + 0.7], [cx - 1, cy - 0.7]];
    const features = [{ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [outer, hole.reverse()] } }];
    for (const [ring, k] of [1.0, 1.06, 1.14, 1.24].entries())
      for (let i = 0; i < 170; i++) {
        const n = ring * 1000 + i;
        features.push({ type: 'Feature', properties: { r: 230 + noise(n) * 330, tone: noise(n + 7) },
          geometry: { type: 'Point', coordinates: at((i + noise(n + 3)) / 170 * 2 * Math.PI, k + (noise(n + 5) - 0.5) * 0.04) } });
      }
    return { type: 'FeatureCollection', features };
  }

  // Radio en metros reales para cualquier zoom.
  const px = (z) => ['*', ['get', 'r'], 2 ** z / 59543];

  function add(map, limit) {
    if (map.getSource('clouds')) return map.getSource('clouds').setData(data(limit));
    map.addSource('clouds', { type: 'geojson', data: data(limit) });
    map.addLayer({ id: 'cloud-mask', type: 'fill', source: 'clouds', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': '#e4e9ec' } });
    map.addLayer({ id: 'cloud-puffs', type: 'circle', source: 'clouds', filter: ['==', ['geometry-type'], 'Point'],
      paint: {
        'circle-color': ['interpolate', ['linear'], ['get', 'tone'], 0, '#d9e0e5', 1, '#f6f8f9'],
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 11, px(11), 19, px(19)],
        'circle-blur': 0.75, 'circle-opacity': 0.92, 'circle-pitch-alignment': 'map', 'circle-pitch-scale': 'map',
      } });
  }
  return { add, inside };
})();

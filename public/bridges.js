// Tiny Barajas - (c) 2026 ECVGG - MIT
// Pasarelas (fingers): el último tramo se acerca a la puerta del avión estacionado.
const Bridges = (() => {
  const MY = 110574, MX = 111320 * Math.cos(40.47 * Math.PI / 180);
  const metres = (a, b) => Math.hypot((b[0] - a[0]) * MX, (b[1] - a[1]) * MY);
  let list = [], key = '';

  // Puerta delantera izquierda del avión.
  function door(p) {
    const r = p.heading * Math.PI / 180, f = p.length * 0.32, side = p.length * 0.052 + 1;
    return [p.lon + (Math.sin(r) * f - Math.cos(r) * side) / MX, p.lat + (Math.cos(r) * f + Math.sin(r) * side) / MY];
  }
  function box(a, b, width, base, top, color) {
    const dx = (b[0] - a[0]) * MX, dy = (b[1] - a[1]) * MY, len = Math.hypot(dx, dy) || 1;
    const ox = -dy / len * width / 2 / MX, oy = dx / len * width / 2 / MY;
    const ring = [[a[0] + ox, a[1] + oy], [b[0] + ox, b[1] + oy], [b[0] - ox, b[1] - oy], [a[0] - ox, a[1] - oy]];
    return { type: 'Feature', properties: { base, top, color }, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } };
  }

  function add(map, bridges) {
    list = (bridges || []).map((line) => ({ line, end: line.at(-1).slice() }));
    key = '';
    if (map.getSource('bridges')) return;
    map.addSource('bridges', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, tolerance: 0, maxzoom: 19 });
    map.addLayer({ id: 'bridges', type: 'fill-extrusion', source: 'bridges', minzoom: 13.5,
      paint: { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'] } }, map.getLayer('dusk') ? 'dusk' : undefined);
  }

  // planes: solo los que están parados en tierra.
  function update(map, planes) {
    const taken = new Set();
    const features = [];
    for (const b of list) {
      const rest = b.line.at(-1), pivot = b.line.at(-2);
      let target = rest, best = 30;
      for (const p of planes) {
        const d = door(p), gap = metres(rest, d);
        if (!taken.has(p) && gap < best && metres(pivot, d) < 60) { best = gap; target = d; b.plane = p; }
      }
      if (target !== rest) taken.add(b.plane);
      // Movimiento suave hacia el destino.
      for (const i of [0, 1]) b.end[i] += (target[i] - b.end[i]) * 0.2;
      const path = [...b.line.slice(0, -1), b.end];
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], d = path[i], len = metres(a, d);
        features.push(box(a, d, 3.6, 3.8, 6.8, '#e8ecef'), box(a, d, 4, 6.8, 7.1, '#aeb7bf'));
        features.push(box(a, [a[0] + 2.5 / MX, a[1]], 4.5, 0, 7.3, '#d5dade'));
        // Fuelle acordeonado: franjas oscuras periódicas, como en una pasarela real.
        const n = Math.max(1, Math.round(len / 1.4));
        for (let k = 0; k < n; k++) {
          const t0 = k / n, p0 = [a[0] + (d[0] - a[0]) * t0, a[1] + (d[1] - a[1]) * t0];
          const t1 = Math.min(1, t0 + 0.35 / n), p1 = [a[0] + (d[0] - a[0]) * t1, a[1] + (d[1] - a[1]) * t1];
          features.push(box(p0, p1, 3.7, 3.8, 6.85, '#8d94a0'));
        }
        // Pata de apoyo con ruedas, hacia el tercio final (como las pasarelas reales,
        // elevadas sobre un carro motorizado que las desplaza).
        if (len > 8) {
          const legT = 0.72, leg = [a[0] + (d[0] - a[0]) * legT, a[1] + (d[1] - a[1]) * legT];
          features.push(box(leg, [leg[0] + 0.05 / MX, leg[1] + 0.05 / MY], 1.4, 0, 3.8, '#6b7079'));
          features.push(box(leg, [leg[0] + 1.6 / MX, leg[1]], 2, 0, 0.9, '#2c2f33')); // ruedas
        }
      }
      const t = 2.5 / (metres(pivot, b.end) || 1);
      const neck = [b.end[0] + (pivot[0] - b.end[0]) * t, b.end[1] + (pivot[1] - b.end[1]) * t];
      // Cabina de embarque (más ancha, acristalada) que se acopla a la puerta del avión.
      features.push(box(neck, b.end, 5, 3.5, 7.4, '#7d8793'));
      features.push(box(neck, b.end, 5.2, 5.6, 7.1, '#3f5a6b')); // banda de cristal de la cabina
      features.push(box(neck, [neck[0] + 1 / MX, neck[1]], 1.2, 0, 3.8, '#4d535b'));
    }
    const next = list.map((b) => b.end.map((n) => n.toFixed(6))).join();
    if (next === key) return; // nada se ha movido
    key = next;
    map.getSource('bridges')?.setData({ type: 'FeatureCollection', features });
  }
  return { add, update };
})();

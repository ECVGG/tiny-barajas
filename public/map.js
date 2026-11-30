// Tiny Barajas - (c) 2026 ECVGG - MIT
// Convierte datos de OpenStreetMap en una maqueta de estilo videojuego.
const Scene = (() => {
  const LAT0 = 40.4722, MY = 110574, MX = 111320 * Math.cos(LAT0 * Math.PI / 180);
  const f = (type, coordinates, p = {}) => ({ type: 'Feature', properties: p, geometry: { type, coordinates } });
  const same = (a, b) => a[0] === b[0] && a[1] === b[1];
  const hash = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
  const move = (o, x, y) => [o[0] + x / MX, o[1] + y / MY];

  // Une los tramos de una relación multipolígono en anillos cerrados.
  function rings(segments) {
    const left = segments.map((s) => s.slice()), out = [];
    while (left.length) {
      const r = left.pop();
      for (let found = true; found && !same(r[0], r.at(-1));) {
        found = false;
        for (let i = 0; i < left.length; i++) {
          const s = left[i];
          if (same(s.at(-1), r.at(-1))) s.reverse();
          if (same(s[0], r.at(-1))) { r.push(...s.slice(1)); left.splice(i, 1); found = true; break; }
        }
      }
      if (r.length > 3 && same(r[0], r.at(-1))) out.push(r);
    }
    return out;
  }
  const inside = (p, ring) => ring.reduce((hit, a, i) => {
    const b = ring.at(i - 1);
    return (a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0] ? !hit : hit;
  }, false);

  // Rectángulo a lo largo de un eje: from/to en metros desde el origen, side lateral.
  function bar(o, ux, uy, from, to, side, width) {
    const pt = (d, s) => move(o, ux * d - uy * s, uy * d + ux * s);
    const a = side - width / 2, b = side + width / 2;
    return f('Polygon', [[pt(from, a), pt(to, a), pt(to, b), pt(from, b), pt(from, a)]]);
  }

  // Cifras y letras de pista dibujadas con segmentos.
  const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', L: 'fed', R: 'abefg' };
  const BOX = { a: [-4, 4, 6, 8], g: [-4, 4, -1, 1], d: [-4, 4, -8, -6], f: [-4, -2, 0, 8], b: [2, 4, 0, 8], e: [-4, -2, -8, 0], c: [2, 4, -8, 0] };
  function glyph(o, ux, uy, ch, along, side, out) {
    for (const s of SEG[ch] || '') {
      const [x0, x1, y0, y1] = BOX[s];
      out.push(bar(o, ux, uy, along + y0, along + y1, side - (x0 + x1) / 2, x1 - x0));
    }
  }

  // Marcas de pista: umbrales, eje, puntos de visada y designadores.
  function runwayMarks(line, ref, out) {
    const a = line[0], b = line.at(-1);
    const dx = (b[0] - a[0]) * MX, dy = (b[1] - a[1]) * MY, len = Math.hypot(dx, dy);
    if (len < 800) return;
    const ux = dx / len, uy = dy / len;
    for (let d = 140; d < len - 160; d += 60) out.push(bar(a, ux, uy, d, d + 30, 0, 1.5));
    for (const side of [-27, 27]) out.push(bar(a, ux, uy, 0, len, side, 1.2));
    const heading = (Math.atan2(ux, uy) * 180 / Math.PI + 360) % 360;
    for (const [o, x, y, h] of [[a, ux, uy, heading], [b, -ux, -uy, (heading + 180) % 360]]) {
      for (let i = 1; i <= 6; i++) for (const s of [-1, 1]) out.push(bar(o, x, y, 8, 38, s * (i * 3.6), 1.8));
      for (const s of [-1, 1]) out.push(bar(o, x, y, 300, 350, s * 11, 8));
      const name = (ref || '').split('/').find((n) => {
        const diff = Math.abs(parseInt(n, 10) * 10 - h);
        return Math.min(diff, 360 - diff) < 25;
      });
      if (!name) continue;
      glyph(o, x, y, name[0], 80, 6, out); glyph(o, x, y, name[1], 80, -6, out);
      if (name[2]) glyph(o, x, y, name[2], 58, 0, out);
    }
  }

  function build(elements) {
    const ground = [], lines = [], marks = [], blocks = [], gates = [], wooded = [];
    let small = false; // casas y árboles: solo se dibujan de cerca
    const block = (poly, base, top, color) => blocks.push(f('Polygon', poly, { base, top, color, small }));

    function area(poly, t, id) {
      small = !t.aeroway && !['terminal', 'hangar'].includes(t.building);
      if (t.building || t.aeroway === 'terminal' || t.aeroway === 'hangar') {
        const terminal = t.aeroway === 'terminal' || t.building === 'terminal';
        const hangar = t.aeroway === 'hangar' || t.building === 'hangar';
        const h = parseFloat(t.height) || t['building:levels'] * 3.5 || (terminal ? 20 : hangar ? 18 : 6 + hash(id) * 5);
        if (terminal) { // zócalo, franja acristalada y cubierta
          block(poly, 0, h * 0.3, '#b9b4ab'); block(poly, h * 0.3, h * 0.75, '#5d9fc4');
          block(poly, h * 0.75, h, '#f4efe4'); block(poly, h, h + 1.5, '#f0c14b');
        } else {
          const roofs = ['#c96f4a', '#d98b5f', '#e6e0d4', '#b9bec4', '#a85c45'];
          block(poly, 0, h, hangar ? '#c5ccd3' : '#e3d9c8');
          block(poly, h, h + 1, hangar ? '#8d99a6' : roofs[Math.floor(hash(id) * roofs.length)]);
        }
        return;
      }
      if (t.man_made === 'tower' || t.aeroway === 'control_tower') { block(poly, 0, 60, '#e9e4da'); block(poly, 60, 70, '#3f7fa8'); return; }
      const kind = t.aeroway === 'apron' ? 'apron' : t.natural === 'water' ? 'water' : t.amenity === 'parking' ? 'parking'
        : t.natural === 'wood' || t.landuse === 'forest' || t.leisure === 'park' ? 'wood'
        : t.landuse === 'grass' || t.aeroway === 'aerodrome' ? (t.aeroway ? 'field' : 'grass')
        : ['residential', 'industrial', 'commercial'].includes(t.landuse) ? 'urban' : null;
      if (!kind) return;
      ground.push(f('Polygon', poly, { kind, order: ['field', 'urban', 'grass', 'wood', 'parking', 'apron', 'water'].indexOf(kind) }));
      if (kind === 'wood') wooded.push(poly);
    }

    for (const e of elements) {
      const t = e.tags || {};
      if (e.type === 'node') {
        const at = [e.lon, e.lat];
        if (['gate', 'parking_position'].includes(t.aeroway) && t.ref) gates.push(f('Point', at, { ref: t.ref }));
        continue;
      }
      if (e.type === 'relation') {
        const part = (role) => rings((e.members || []).filter((m) => m.role === role && m.geometry).map((m) => m.geometry.map((p) => [p.lon, p.lat])));
        const holes = part('inner');
        for (const outer of part('outer')) area([outer, ...holes.filter((h) => inside(h[0], outer))], t, e.id);
        continue;
      }
      if (!e.geometry) continue;
      const c = e.geometry.map((p) => [p.lon, p.lat]);
      const closed = c.length > 3 && same(c[0], c.at(-1));
      if (t.aeroway === 'runway') {
        lines.push(f('LineString', c, { kind: 'runway', w: parseFloat(t.width) || 60 }));
        runwayMarks(c, t.ref, marks);
      } else if (['taxiway', 'taxilane'].includes(t.aeroway)) {
        lines.push(f('LineString', c, { kind: 'taxiway', w: parseFloat(t.width) || (t.aeroway === 'taxilane' ? 18 : 28) }));
      } else if (t.aeroway === 'jet_bridge') {
        small = false;
        for (let i = 1; i < c.length; i++) {
          const dx = (c[i][0] - c[i - 1][0]) * MX, dy = (c[i][1] - c[i - 1][1]) * MY, len = Math.hypot(dx, dy);
          if (len) block(bar(c[i - 1], dx / len, dy / len, 0, len, 0, 3.5).geometry.coordinates, 4, 7, '#dfe5ea');
        }
      } else if (t.highway) {
        const w = { motorway: 22, trunk: 18, primary: 14, secondary: 11, tertiary: 9 }[t.highway.replace('_link', '')] || 6;
        lines.push(f('LineString', c, { kind: 'road', w }));
      } else if (t.railway) {
        lines.push(f('LineString', c, { kind: 'rail', w: 4 }));
      } else if (closed) area([c], t, e.id);
    }

    // Árboles sembrados dentro de bosques y parques.
    small = true;
    let trees = 0, tries = 0;
    for (const poly of wooded) {
      tries = 0;
      const xs = poly[0].map((p) => p[0]), ys = poly[0].map((p) => p[1]);
      for (let x = Math.min(...xs); x < Math.max(...xs) && trees < 2500 && tries < 60000; x += 22 / MX)
        for (let y = Math.min(...ys); y < Math.max(...ys) && trees < 2500 && tries++ < 60000; y += 22 / MY) {
          const p = move([x, y], hash(x * 9000 + y) * 12, hash(y * 9000 + x) * 12);
          if (!inside(p, poly[0]) || poly.slice(1).some((h) => inside(p, h))) continue;
          const r = 3 + hash(trees) * 3;
          const crown = Array.from({ length: 7 }, (_, i) => move(p, Math.cos(i * Math.PI / 3) * r, Math.sin(i * Math.PI / 3) * r));
          crown[6] = crown[0];
          block([crown], 0, r * 2, hash(trees++) > 0.5 ? '#4f8f46' : '#639f4d');
        }
    }
    ground.sort((a, b) => a.properties.order - b.properties.order);
    return { ground, lines, marks, blocks, gates };
  }

  // Ancho en metros reales para cualquier zoom.
  const metres = (extra = 0) => ['interpolate', ['exponential', 2], ['zoom'],
    10, ['*', ['+', ['get', 'w'], extra], 1024 / (78271.5 * Math.cos(LAT0 * Math.PI / 180))],
    20, ['*', ['+', ['get', 'w'], extra], 1048576 / (78271.5 * Math.cos(LAT0 * Math.PI / 180))]];

  function addLayers(map, tiled) {
    const empty = { type: 'FeatureCollection', features: [] };
    if (tiled) map.addSource('tiles', { type: 'vector', tiles: [location.origin + '/tiles/{z}/{x}/{y}.pbf'], minzoom: tiled.minzoom, maxzoom: tiled.maxzoom, bounds: [-3.66, 40.41, -3.48, 40.58] });
    else for (const id of ['ground', 'lines', 'marks', 'blocks']) map.addSource(id, { type: 'geojson', data: empty, maxzoom: 19, tolerance: 0.1 });
    const add = (id, type, source, paint, extra = {}) => map.addLayer({ id, type, paint, ...extra, ...(tiled ? { source: 'tiles', 'source-layer': source } : { source }) });
    const only = (kind) => ({ filter: ['==', ['get', 'kind'], kind], layout: { 'line-join': 'round', 'line-cap': 'round' } });
    add('ground', 'fill', 'ground', { 'fill-color': ['match', ['get', 'kind'], 'field', '#8fae58', 'urban', '#d9cbb0', 'grass', '#86b455', 'wood', '#6c9c4b', 'parking', '#8e9096', 'apron', '#d6c3a4', 'water', '#3f7d87', '#8fae58'] });
    add('road-edge', 'line', 'lines', { 'line-color': '#eee7d6', 'line-width': metres(3) }, only('road'));
    add('road', 'line', 'lines', { 'line-color': '#5d6068', 'line-width': metres() }, only('road'));
    add('rail', 'line', 'lines', { 'line-color': '#6b5a4c', 'line-width': metres(), 'line-dasharray': [2, 1] }, { filter: ['==', ['get', 'kind'], 'rail'] });
    add('taxi-edge', 'line', 'lines', { 'line-color': '#e8d7b4', 'line-width': metres(10) }, only('taxiway'));
    add('taxi', 'line', 'lines', { 'line-color': '#6f7076', 'line-width': metres() }, only('taxiway'));
    add('taxi-axis', 'line', 'lines', { 'line-color': '#f2c230', 'line-width': 1.2 }, { ...only('taxiway'), minzoom: 13.5 });
    add('runway-edge', 'line', 'lines', { 'line-color': '#cbbd9c', 'line-width': metres(24) }, { filter: ['==', ['get', 'kind'], 'runway'] });
    add('runway', 'line', 'lines', { 'line-color': '#4b4d53', 'line-width': metres() }, { filter: ['==', ['get', 'kind'], 'runway'] });
    add('marks', 'fill', 'marks', { 'fill-color': '#f5f3ea' });
    add('houses', 'fill-extrusion', 'blocks', { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'] }, { filter: ['==', ['get', 'small'], true], minzoom: 13.8 });
    add('blocks', 'fill-extrusion', 'blocks', { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-vertical-gradient': true }, { filter: ['==', ['get', 'small'], false] });
  }
  return { build, addLayers };
})();
if (typeof module !== 'undefined') module.exports = Scene;

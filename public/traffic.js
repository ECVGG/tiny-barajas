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
  // Altura del firme a lo largo del trazado: rampa del 5% anclada al suelo en ambos extremos y tramo plano a la altura h
  // (positiva en viaducto, negativa en la trinchera del túnel), igual que roadStrip en map.js.
  function level(h0, d, len) { // misma fórmula que profile() de map.js
    const a = Math.abs(h0), ramp = Math.max(8, Math.min(140, a / 0.05, len * 0.3)), H = Math.sign(h0) * Math.min(a, Math.max(2.4, ramp * 0.1)), e = Math.min(d, len - d);
    return e >= ramp ? H : Math.max(0.3 / Math.abs(H), e / ramp) * H;
  }
  const elev = [];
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
    for (const { line, w, h = 0 } of roads || []) {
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
              icon: h ? null : icon(len0, width0, colour, truck), colour, h, dim: [width0, len0, truck ? 3.2 : 1.5],
            });
          }
        }
    }
  }

  function add(map) {
    map_ = map;
    map.addLayer(layer);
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
    elev.length = 0;
    const view = map_.getBounds();
    for (const c of cars) {
      c.pos += c.speed * dt;
      const p = along(c.line, c.acc, c.pos);
      if (c.h) { // sobre puente o dentro de trinchera: se dibuja en 3D, a su altura
        if (z >= 15.3 && view.contains([p.lon, p.lat])) elev.push({ lon: p.lon, lat: p.lat, heading: p.heading + (c.reverse ? 180 : 0), z: level(c.h, ((c.pos % c.len) + c.len) % c.len, c.len) + 0.1, dim: c.dim, colour: c.colour });
        continue;
      }
      const name = 'veh-' + c.icon.w + '-' + c.icon.h + '-' + c.colour;
      if (!map_.hasImage(name)) map_.addImage(name, c.icon.data); // a pixelRatio 1: el icono ya está a 14 px/m
      // Tamaño en metros reales: el icono se generó a 14 px/m, así que basta con escalar
      // esos 14 px/m a los píxeles por metro que tocan en este zoom.
      features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
        properties: { heading: p.heading, rev: c.reverse, img: name, px: ppm / 14 } });
    }
    map_.triggerRepaint();
    const src = map_.getSource('cars');
    if (src) src.setData({ type: 'FeatureCollection', features });
  }
  // Coches de los viaductos/túneles: cajas 3D a su altura real (un símbolo plano no puede elevarse).
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  let prog, buf, loc;
  const layer = {
    id: 'elevcars', type: 'custom', renderingMode: '3d',
    onAdd(map, gl) {
      const sh = (t, src) => { const x = gl.createShader(t); gl.shaderSource(x, src); gl.compileShader(x); return x; };
      prog = gl.createProgram();
      gl.attachShader(prog, sh(gl.VERTEX_SHADER, 'attribute vec3 p; uniform mat4 m; varying float l; void main(){ l = 0.65 + 0.35 * p.z; gl_Position = m * vec4(p, 1.0); }'));
      gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, 'precision mediump float; uniform vec3 c; varying float l; void main(){ gl_FragColor = vec4(c * l, 1.0); }'));
      gl.linkProgram(prog);
      loc = { p: gl.getAttribLocation(prog, 'p'), m: gl.getUniformLocation(prog, 'm'), c: gl.getUniformLocation(prog, 'c') };
      // Caja unidad (x ancho, y largo, z alto) con la cabina más baja.
      const v = [], q = (a, b, c, d) => v.push(...a, ...b, ...c, ...a, ...c, ...d);
      const B = (x0, x1, y0, y1, z0, z1) => {
        q([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]); q([x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]);
        q([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]); q([x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]);
        q([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]); q([x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]);
      };
      B(-0.5, 0.5, -0.5, 0.5, 0.1, 0.62); B(-0.42, 0.42, -0.2, 0.28, 0.62, 1);
      buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
      layer.n = v.length / 3;
    },
    render(gl, matrix) {
      if (!elev.length) return;
      gl.useProgram(prog); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.enableVertexAttribArray(loc.p); gl.vertexAttribPointer(loc.p, 3, gl.FLOAT, false, 12, 0);
      for (const e of elev) {
        const at = maplibregl.MercatorCoordinate.fromLngLat([e.lon, e.lat], e.z), k = at.meterInMercatorCoordinateUnits();
        const r = e.heading * Math.PI / 180, c = Math.cos(r), s = Math.sin(r), [w, l, h] = e.dim;
        // Mismas columnas que planes3d: ancho -> (c, s), largo -> (s, -c); el alto va en z.
        const M = [w * k * c, w * k * s, 0, 0, l * k * s, -l * k * c, 0, 0, 0, 0, h * k, 0, at.x, at.y, at.z, 1];
        const out = new Float64Array(16);
        for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) for (let d = 0; d < 4; d++) out[a * 4 + b] += matrix[d * 4 + b] * M[a * 4 + d];
        gl.uniformMatrix4fv(loc.m, false, new Float32Array(out)); gl.uniform3fv(loc.c, rgb(e.colour));
        gl.drawArrays(gl.TRIANGLES, 0, layer.n);
      }
    },
  };
  return { add, set, update, layer, lite: (v) => { lite = v; } };
})();
if (typeof module !== 'undefined') module.exports = Traffic;

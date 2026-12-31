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

  const FALLBACK_LIMIT = [-3.615, 40.445, -3.525, 40.545];

  // Rejilla orientada según el lado más largo del polígono; solo celdas que caben dentro.
  function grid(poly, du, dv, visit) {
    const ring = poly[0], o = ring[0];
    const xy = ring.map((p) => [(p[0] - o[0]) * MX, (p[1] - o[1]) * MY]);
    let best = [1, 0], len = 0;
    for (let i = 1; i < xy.length; i++) {
      const dx = xy[i][0] - xy[i - 1][0], dy = xy[i][1] - xy[i - 1][1], l = Math.hypot(dx, dy);
      if (l > len) { len = l; best = [dx / l, dy / l]; }
    }
    const [ux, uy] = best;
    const us = xy.map(([x, y]) => x * ux + y * uy), vs = xy.map(([x, y]) => y * ux - x * uy);
    const at = (u, v) => move(o, u * ux - v * uy, u * uy + v * ux);
    const free = (p) => inside(p, ring) && !poly.slice(1).some((h) => inside(p, h));
    let i = 0, tries = 0;
    for (let u = Math.min(...us); u < Math.max(...us); u += du, i++) {
      let j = 0;
      for (let v = Math.min(...vs); v < Math.max(...vs) && tries < 40000; v += dv, j++, tries++) {
        const rect = (a, b, c, d) => [at(u + a, v + b), at(u + c, v + b), at(u + c, v + d), at(u + a, v + d), at(u + a, v + b)];
        if (rect(0, 0, du, dv).every(free)) visit(rect, i, j, u);
      }
    }
  }
  // Rectángulo orientado (mínimo) de un anillo: centro, largo (w, a lo largo del lado más
  // largo), ancho (d, perpendicular) y rumbo en grados. Igual técnica de ejes que grid().
  function obb(ring) {
    const o = ring[0];
    const xy = ring.map((p) => [(p[0] - o[0]) * MX, (p[1] - o[1]) * MY]);
    let best = [1, 0], len = 0;
    for (let i = 1; i < xy.length; i++) {
      const dx = xy[i][0] - xy[i - 1][0], dy = xy[i][1] - xy[i - 1][1], l = Math.hypot(dx, dy);
      if (l > len) { len = l; best = [dx / l, dy / l]; }
    }
    const [ux, uy] = best;
    const us = xy.map(([x, y]) => x * ux + y * uy), vs = xy.map(([x, y]) => y * ux - x * uy);
    const u0 = Math.min(...us), u1 = Math.max(...us), v0 = Math.min(...vs), v1 = Math.max(...vs);
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
    return { center: move(o, cu * ux - cv * uy, cu * uy + cv * ux), w: u1 - u0, d: v1 - v0, heading: Math.atan2(ux, uy) * 180 / Math.PI };
  }
  const circle = (c, r, n = 12) => {
    const ring = Array.from({ length: n }, (_, i) => move(c, Math.cos(i / n * 2 * Math.PI) * r, Math.sin(i / n * 2 * Math.PI) * r));
    return [...ring, ring[0]];
  };

  // Solo colores en formato #rrggbb o nombres comunes; el resto se ignora.
  const NAMES = { white: '#f2f0ea', grey: '#a9abae', gray: '#a9abae', red: '#b5533f', brown: '#8f6a52', yellow: '#e5c76b', beige: '#e0d3b8', black: '#4a4a4d', blue: '#5d87ad', green: '#6f9466', orange: '#d98b4f' };
  const colour = (v) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : NAMES[v] || null);

  // Puntos repartidos cada "step" metros a lo largo de una línea, con su dirección.
  function walk(line, step, visit) {
    let carry = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], dx = (line[i][0] - a[0]) * MX, dy = (line[i][1] - a[1]) * MY, len = Math.hypot(dx, dy);
      if (!len) continue;
      for (; carry < len; carry += step) visit(move(a, dx / len * carry, dy / len * carry), dx / len, dy / len);
      carry -= len;
    }
  }

  // Igual que walk(), pero además da la distancia acumulada "s" desde el principio de la
  // línea: hace falta para calcular la altura real de una rampa de acceso a un puente.
  function walkS(line, step, visit) {
    let carry = 0, s = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], dx = (line[i][0] - a[0]) * MX, dy = (line[i][1] - a[1]) * MY, len = Math.hypot(dx, dy);
      if (!len) continue;
      for (; carry < len; carry += step) visit(move(a, dx / len * carry, dy / len * carry), dx / len, dy / len, s + carry);
      carry -= len; s += len;
    }
  }
  // Línea paralela a otra, desplazada "d" metros a su derecha (normal local en cada vértice).
  function offsetLine(line, d) {
    if (!d) return line;
    return line.map((p, i) => {
      const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
      const dx = (b[0] - a[0]) * MX, dy = (b[1] - a[1]) * MY, len = Math.hypot(dx, dy) || 1;
      return move(p, -dy / len * d, dx / len * d);
    });
  }
  // Rectángulo (una raya de pintura) centrado en p, orientado según la dirección de avance (ux,uy).
  function dashRect(p, ux, uy, len, wid) {
    const hl = len / 2, hw = wid / 2;
    const at = (lx, ly) => move(p, ux * lx - uy * ly, uy * lx + ux * ly);
    return [at(hl, hw), at(hl, -hw), at(-hl, -hw), at(-hl, hw), at(hl, hw)];
  }
  // Franja continua (arcén, borde de carril) a un desplazamiento lateral fijo de la vía.
  function solidStripe(blocks, line, offset, width, base, top, color) {
    const off = offsetLine(line, offset);
    for (let i = 1; i < off.length; i++) {
      const a = off[i - 1], b = off[i];
      const dx = (b[0] - a[0]) * MX, dy = (b[1] - a[1]) * MY, len = Math.hypot(dx, dy);
      if (!len) continue;
      const ux = dx / len, uy = dy / len, nx = -uy * width / 2, ny = ux * width / 2;
      const ring = [move(a, nx, ny), move(b, nx, ny), move(b, -nx, -ny), move(a, -nx, -ny)];
      blocks.push(f('Polygon', [[...ring, ring[0]]], { base, top, color, small: true }));
    }
  }
  // Reparte una línea en puntos a paso ~step (conservando los vértices reales de la curva),
  // con la distancia acumulada de cada uno: hace falta para la altura real de una rampa.
  function resample(line, step) {
    const pts = [line[0]], s = [0]; let acc = 0;
    for (let i = 1; i < line.length; i++) {
      const a = line[i - 1], b = line[i];
      const dx = (b[0] - a[0]) * MX, dy = (b[1] - a[1]) * MY, len = Math.hypot(dx, dy);
      if (!len) continue;
      const n = Math.max(1, Math.round(len / step));
      for (let k = 1; k <= n; k++) { const t = k / n; pts.push(move(a, dx * t, dy * t)); acc += len / n; s.push(acc); }
    }
    return { pts, s, total: acc };
  }
  // Franja continua de ancho w siguiendo una polilínea, como volumen 3D. A diferencia de unir
  // rectángulos sueltos por tramo (cada uno con su propia perpendicular, que en cualquier curva
  // deja huecos y dientes de sierra entre un tramo y el siguiente: así salía antes el efecto de
  // carretera "rota"), los puntos de borde izq./dcho. se calculan UNA sola vez por vértice (con
  // la misma bisectriz de offsetLine) y los tramos vecinos comparten esos mismos vértices, con
  // lo que la franja queda soldada en toda curva, por cerrada que sea.
  // Perfil real de un viaducto/trinchera según su longitud: las rampas ocupan como mucho el 30 % de cada lado
  // y la altura se limita a una pendiente máxima del 10 %. Antes la rampa fija (hasta 140 m) se comía los puentes
  // de menos de 260 m y no quedaba tablero plano: sin vigas, sin pilares, sin pretiles (solo un montículo).
  function profile(h, total) {
    const a = Math.abs(h), ramp = Math.max(8, Math.min(140, a / 0.05, total * 0.3));
    return { ramp, H: Math.sign(h) * Math.min(a, Math.max(2.4, ramp * 0.1)) };
  }
  function roadStrip(blocks, line, w, deckH0, color, earthColor) {
    const { pts, s, total } = resample(line, 6);
    const prof = deckH0 ? profile(deckH0, total) : null, deckH = prof ? prof.H : 0;
    const leftW = offsetLine(pts, w / 2), rightW = offsetLine(pts, -w / 2);
    const quad = (L, R, i, base, top, c, small) => blocks.push(f('Polygon', [[L[i - 1], L[i], R[i], R[i - 1], L[i - 1]]], { base, top, color: c, small: !!small }));
    if (!deckH) {
      for (let i = 1; i < pts.length; i++) quad(leftW, rightW, i, 0, 0.12, color, true);
      return { centerLine: pts, flatTotal: total, H: 0 };
    }
    if (deckH < 0) {
      // Túnel en trinchera real: la calzada baja de verdad por debajo del terreno (no solo
      // cambia de color sobre el mismo plano), con muros de contención visibles a los lados,
      // como una autovía real en desmonte — nunca atraviesa el aeródromo por la superficie.
      const depth = -deckH, rampLen = prof.ramp;
      const leftM = offsetLine(pts, w / 2 + 0.2), rightM = offsetLine(pts, -(w / 2 + 0.2));
      const center = [];
      for (let i = 1; i < pts.length; i++) {
        const mid = (s[i - 1] + s[i]) / 2, d = Math.min(mid, total - mid);
        const h = d >= rampLen ? depth : Math.max(0.3, d / rampLen * depth);
        quad(leftW, rightW, i, -h, -h + 0.12, color, true);
        quad(leftW, leftM, i, -h, 0, '#9a9480', false);
        quad(rightM, rightW, i, -h, 0, '#9a9480', false);
        if (d >= rampLen) center.push(pts[i - 1], pts[i]);
      }
      return { centerLine: center.length > 1 ? center : null, flatTotal: total - 2 * rampLen, H: deckH };
    }
    // Pendiente real de acceso (~5%, típica de autovía): nunca un salto en el aire, el terraplén
    // es sólido y anclado al suelo en todo su recorrido hasta enlazar con el tablero elevado.
    const rampLen = prof.ramp;
    const leftE = offsetLine(pts, w / 2 + 2), rightE = offsetLine(pts, -(w / 2 + 2));
    const leftP = offsetLine(pts, w / 2 - 0.15), rightP = offsetLine(pts, -(w / 2 - 0.15));
    const center = [];
    for (let i = 1; i < pts.length; i++) {
      const mid = (s[i - 1] + s[i]) / 2, d = Math.min(mid, total - mid);
      if (d >= rampLen) {
        // Viga/losa estructural visible bajo el firme (no solo una lámina fina flotando sobre
        // los pilares, que era lo que antes parecía un "puente pintado" sin masa de verdad).
        quad(leftW, rightW, i, deckH - 0.8, deckH - 0.05, '#7d8089', false);
        quad(leftW, rightW, i, deckH, deckH + 0.12, color, true);
        // Pretil de hormigón en ambos bordes del tablero: sin él, un viaducto real no se lee
        // como tal a simple vista (parece solo una carretera ancha más alta).
        quad(leftP, leftW, i, deckH + 0.1, deckH + 1.15, '#c7c3b8', false);
        quad(rightW, rightP, i, deckH + 0.1, deckH + 1.15, '#c7c3b8', false);
        center.push(pts[i - 1], pts[i]);
      } else {
        const h = Math.max(0.3, d / rampLen * deckH);
        quad(leftE, rightE, i, 0, h, earthColor, false);
        quad(leftW, rightW, i, 0, h + 0.12, color, true);
      }
    }
    return { centerLine: center.length > 1 ? center : null, flatTotal: total - 2 * rampLen, H: deckH };
  }
  // Carretera real en 3D: firme de asfalto, arcenes y carriles pintados según el ancho/número
  // de carriles reales de OpenStreetMap, a la altura que de verdad le toca. Si es un viaducto
  // (deckH > 0), el tablero plano sobre pilares solo va en el tramo central; en los extremos
  // sube como un terraplén real de acceso (sólido, anclado al suelo en todo momento), con una
  // pendiente del 5% típica de autovía — así nunca hay un salto en el aire ni un hueco entre
  // la carretera a nivel de tierra y el tablero elevado, que era justo el fallo de antes (el
  // puente quedaba "pintado" encima de la carretera en vez de empalmar con ella de verdad).
  // `lanes` es un contador compartido {n} para no disparar la geometría (ni el tiempo de
  // carga) en toda la red de autovías del área.
  function roadDeck(blocks, lanes, line, w, deckH, tunnel, lights) { // deckH se sustituye por la altura efectiva
    const asphalt = tunnel ? '#26282c' : '#3a3d42';
    const { centerLine, flatTotal, H } = roadStrip(blocks, line, w, deckH, asphalt, '#9a9480');
    deckH = H;
    if (deckH > 0 && centerLine) {
      const pierR = Math.max(0.9, Math.min(1.8, w * 0.08));
      walkS(centerLine, 28, (p) => blocks.push(f('Polygon', [circle(p, pierR, 8)], { base: 0, top: deckH - 0.8, color: '#8a8f96', small: false })));
    }
    if (tunnel || lanes.n > 15000 || !centerLine || (deckH && flatTotal < 10)) return;
    const base = deckH || 0;
    solidStripe(blocks, centerLine, -w / 2 + 0.35, 0.3, base + 0.1, base + 0.13, '#e8e4d8');
    solidStripe(blocks, centerLine, w / 2 - 0.35, 0.3, base + 0.1, base + 0.13, '#e8e4d8');
    const nLanes = Math.max(2, Math.round(w / 3.8));
    for (let k = 1; k < nLanes && lanes.n < 15000; k++) {
      const laneLine = offsetLine(centerLine, -w / 2 + k * (w / nLanes));
      walk(laneLine, 9, (p, ux, uy) => { lanes.n++; blocks.push(f('Polygon', [dashRect(p, ux, uy, 3, 0.22)], { base: base + 0.1, top: base + 0.13, color: '#f2efe4', small: true })); });
    }
    // Farolas del propio tablero: en un viaducto de verdad lighting() no sirve (coloca las luces
    // a ras de suelo, planas, y en un puente flotarían bajo o sobre el tablero), así que aquí se
    // modelan como volúmenes a la altura real del tablero, igual que las barandillas/carriles. Se
    // añade también el punto de luz correspondiente para que se encienda de verdad por la noche,
    // como el resto del alumbrado (antes era un volumen siempre iluminado, día y noche).
    if (deckH > 0) {
      const edge = offsetLine(centerLine, w / 2 + 0.6);
      walk(edge, 40, (p) => {
        blocks.push(f('Polygon', [circle(p, 0.18, 6)], { base, top: base + 4.2, color: '#6b7079', small: true }));
        blocks.push(f('Polygon', [circle(p, 0.4, 6)], { base: base + 4.2, top: base + 4.5, color: '#fff0c8', small: true }));
        lights?.push(f('Point', p, { c: '#ffe3a1', k: 'lamp', small: true }));
      });
    }
  }

  // Balizamiento y marcas de espera, deducidos de la geometría de pistas y rodaduras.
  function lighting(runways, taxiways, roads, aprons, lights, marks, within) {
    const lamp = (p, c, k = 'lamp', small = false) => { if (within(p)) lights.push(f('Point', p, { c, k, small })); };
    for (const r of runways) {
      const a = r.line[0], b = r.line.at(-1), dx = (b[0] - a[0]) * MX, dy = (b[1] - a[1]) * MY, len = Math.hypot(dx, dy);
      if (len < 800) continue;
      const ux = dx / len, uy = dy / len, at = (d, s) => move(a, ux * d - uy * s, uy * d + ux * s), half = r.w / 2;
      for (let d = 0; d <= len; d += 100) for (const s of [-half, half]) lamp(at(d, s), d > len - 600 ? '#ffc04d' : '#fff6dc');
      for (let d = 60; d < len; d += 60) lamp(at(d, 0), '#f4f8ff', 'lamp', true);
      for (let s = -half; s <= half; s += 5) { lamp(at(0, s), '#35ff7a'); lamp(at(len, s), '#ff3b30'); }
      for (let d = 45; d <= 600; d += 45) { // aproximación
        lamp(at(-d, 0), '#ffffff');
        if (d % 150 === 0) for (const s of [-12, -6, 6, 12]) lamp(at(-d, s), '#ffffff', 'lamp', true);
      }
      [0, 1, 2, 3].forEach((i) => lamp(at(320, half + 12 + i * 9), i < 2 ? '#ffffff' : '#ff3b30')); // PAPI
    }
    const toRunway = (p) => Math.min(Infinity, ...runways.map((r) => {
      const a = r.line[0], b = r.line.at(-1), ax = (b[0] - a[0]) * MX, ay = (b[1] - a[1]) * MY;
      const px = (p[0] - a[0]) * MX, py = (p[1] - a[1]) * MY, l2 = ax * ax + ay * ay;
      const t = (px * ax + py * ay) / l2;
      return t < 0 || t > 1 ? Infinity : Math.abs(px * ay - py * ax) / Math.sqrt(l2);
    }));
    for (const t of taxiways) {
      const half = t.w / 2;
      walk(t.line, 55, (p) => lamp(p, '#3dff8b', 'lamp', true));
      walk(t.line, 75, (p, ux, uy) => { for (const s of [-half, half]) lamp(move(p, -uy * s, ux * s), '#3f7bff', 'lamp', true); });
      // Punto de espera: donde la rodadura cruza los 90 m del eje de una pista.
      let before = null;
      walk(t.line, 4, (p, ux, uy) => {
        const d = toRunway(p);
        if (before !== null && (before - 90) * (d - 90) < 0) {
          for (const [offset, dashed] of [[0, false], [1.2, false], [2.6, true], [3.8, true]])
            for (let s = -half; s < half; s += dashed ? 2.4 : t.w)
              marks.push(Object.assign(bar(move(p, ux * offset, uy * offset), ux, uy, 0, 0.5, s + (dashed ? 0.7 : half), dashed ? 1.4 : t.w), { properties: { color: '#f2c230' } }));
          for (let s = -half; s <= half; s += 4) lamp(move(p, -uy * s, ux * s), '#ffb02e', 'lamp', true);
        }
        before = d;
      });
    }
    for (const r of roads) if (!r.h) walk(r.line, 90, (p) => lamp(p, '#ffb65c', 'lamp', true));
    for (const ring of aprons) walk(ring, 160, (p) => { lamp(p, '#fff0c8'); lamp(p, '#ffd9a0', 'flood'); });
  }

  function build(elements) {
    // Límite del aeropuerto: el contorno del aeródromo en OSM.
    let limit = FALLBACK_LIMIT;
    const aerodromes = elements.filter((e) => e.tags?.aeroway === 'aerodrome');
    const lemd = aerodromes.filter((e) => e.tags.icao === 'LEMD');
    const field = (lemd.length ? lemd : aerodromes)
      .flatMap((e) => e.geometry || (e.members || []).flatMap((x) => x.geometry || []));
    if (field.length > 20) {
      const xs = field.map((p) => p.lon), ys = field.map((p) => p.lat);
      limit = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    }
    const cx = (limit[0] + limit[2]) / 2, cy = (limit[1] + limit[3]) / 2;
    const rx = (limit[2] - limit[0]) / 2 * 1.2 * 1.04, ry = (limit[3] - limit[1]) / 2 * 1.17 * 1.04;
    const within = (p) => Math.abs((p[0] - cx) / rx) ** (2 / 0.55) + Math.abs((p[1] - cy) / ry) ** (2 / 0.55) <= 1;
    // Contornos que ya vienen detallados por partes: no se dibujan encima.
    const parts = elements.filter((e) => e.tags?.['building:part'] && e.geometry).map((e) => e.geometry);
    const surface = (r) => Math.abs(r.reduce((s, p, i) => { const q = r.at(i - 1); return s + q[0] * p[1] - p[0] * q[1]; }, 0)) / 2;
    // Superficie real en m² de un anillo en lon/lat (surface() a secas da grados², que no
    // sirve para comparar con un umbral en metros).
    const areaM2 = (ring) => { const o = ring[0]; return surface(ring.map((p) => [(p[0] - o[0]) * MX, (p[1] - o[1]) * MY])); };
    const detailed = (ring) => {
      let covered = 0;
      const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
      const w = Math.min(...xs), e = Math.max(...xs), s = Math.min(...ys), n = Math.max(...ys);
      for (const g of parts) {
        const m = [g.reduce((a, p) => a + p.lon, 0) / g.length, g.reduce((a, p) => a + p.lat, 0) / g.length];
        if (m[0] >= w && m[0] <= e && m[1] >= s && m[1] <= n && inside(m, ring)) covered += surface(g.map((p) => [p.lon, p.lat]));
      }
      return covered > surface(ring) * 0.5;
    };
    let cars = 0;
    const bridges = [], terminals = [], runways = [], taxiways = [], roads = [], aprons = [], lights = [], signs = [], elevated = [];
    const ground = [], lines = [], marks = [], blocks = [], gates = [], wooded = [], grassy = [], towers = [];
    const laneMarks = { n: 0 }; // contador compartido para roadDeck: evita disparar la geometría
    let small = false; // casas y árboles: solo se dibujan de cerca
    const block = (poly, base, top, color) => blocks.push(f('Polygon', poly, { base, top, color, small }));

    function area(poly, t, id) {
      small = false; // los edificios se ven también en la vista general
      if (t.aeroway === 'control_tower' || (t.man_made === 'tower' && /control|aircraft/i.test(`${t['tower:type']} ${t.service} ${t.name}`))) {
        const ring = poly[0].slice(1);
        const c = [0, 1].map((k) => ring.reduce((a, p) => a + p[k], 0) / ring.length);
        // Geometría real (fuste cónico, núcleo, cabina acristalada, mástil y baliza a 71 m)
        // modelada primero en Blender y migrada a WebGL: ver buildings3d.js. Aquí solo se
        // guarda su posición real (centroide del polígono de OSM).
        towers.push({ kind: 'tower', lon: c[0], lat: c[1] });
        return;
      }
      // Instalaciones industriales: depósitos de combustible, silos y chimeneas (hay un parque de combustible junto a la zona de carga).
      if (/^(storage_tank|silo|chimney)$/.test(t.man_made || '')) {
        const c = [0, 1].map((k) => poly[0].reduce((a, p) => a + p[k], 0) / poly[0].length), box = obb(poly[0]);
        const r = Math.max(1, Math.min(box.w, box.d) / 2), tall = t.man_made === 'chimney';
        const ht = parseFloat(t.height) || (tall ? 40 : t.man_made === 'silo' ? 18 : 10);
        if (tall) { // chimenea con franjas rojas y blancas
          for (let z = 0, k = 0; z < ht; z += ht / 6, k++) blocks.push(f('Polygon', [circle(c, Math.max(1.1, r * (1 - z / ht * 0.35)), 10)], { base: z, top: Math.min(ht, z + ht / 6), color: k % 2 ? '#f2f0ea' : '#c8352e', small: false }));
        } else {
          blocks.push(f('Polygon', [circle(c, r, 18)], { base: 0, top: ht, color: t.man_made === 'silo' ? '#d4d6d8' : '#e9e7e1', small: false }));
          blocks.push(f('Polygon', [circle(c, r * 1.02, 18)], { base: ht - 0.5, top: ht, color: '#9aa0a6', small: false })); // anillo del borde
          blocks.push(f('Polygon', [circle(c, r * 0.7, 14)], { base: ht, top: ht + (t.man_made === 'silo' ? 1.2 : 0.5), color: '#b8bcc0', small: false, roof: true })); // tapa
        }
        return;
      }
      const part = t['building:part'] && t['building:part'] !== 'no';
      if (part || t.building || t.aeroway === 'terminal' || t.aeroway === 'hangar') {
        if (part) {
          const top = parseFloat(t.height) || t['building:levels'] * 3.5 || 8;
          const base = parseFloat(t.min_height) || t['building:min_level'] * 3.5 || 0;
          small = false;
          if (top > base) {
            block(poly, base, top, colour(t['building:colour']) || '#e3d9c8');
            block(poly, top, top + 0.6, colour(t['roof:colour']) || '#d6d2c8');
            blocks.at(-1).properties.roof = true;
          }
          return;
        }
        if (parts.length && detailed(poly[0])) return;
        const terminal = t.aeroway === 'terminal' || t.building === 'terminal';
        const hangar = t.aeroway === 'hangar' || t.building === 'hangar';
        const garage = t.building === 'parking' || t.parking === 'multi-storey' || t.parking === 'garage';
        const h = parseFloat(t.height) || t['building:levels'] * 3.5 || (terminal ? 20 : hangar ? 18 : garage ? 13.5 : 6 + hash(id) * 5);
        const wall = colour(t['building:colour']) || '#e3d9c8';
        if (terminal) { // zócalo, franja acristalada, cubierta y detalles
          const t4 = /T4/.test(t.name || '') || (poly[0][0][0] < -3.585 && poly[0][0][1] > 40.485);
          // Fachada: zócalo y muro cortina con carpintería de aluminio horizontal (aletas), como la T4 real
          // (cables y aletas de aluminio cada 9 m con vidrio de altas prestaciones), en vez de un solo bloque azul.
          block(poly, 0, 4, '#aaa59b');
          for (let z = 4; z < h - 4; z += 1.9) { block(poly, z, Math.min(h - 4, z + 1.7), '#4f93bd'); if (z + 1.7 < h - 4) block(poly, z + 1.7, Math.min(h - 4, z + 1.9), '#c5ced6'); }
          block(poly, h - 4, h - 3, '#f4efe4'); block(poly, h - 3, h, t4 ? '#d9a441' : '#ece6da');
          lines.push(f('LineString', poly[0], { kind: 'foot', w: 3 }));
          terminals.push(poly[0]);
          if (t4) // pilares-árbol de colores, graduados de sur a norte como en la T4, en la retícula real de 9 m
            walk(poly[0], 9, (p) => {
              const hue = ['#c8352e', '#e0662b', '#eea32b', '#e8cf3a', '#8fbf4d', '#3f9f8f', '#3a78b8'];
              const k = Math.min(6, Math.max(0, Math.floor((p[1] - 40.482) / 0.0034)));
              blocks.push(f('Polygon', [circle(p, 0.9, 6)], { base: 0, top: h + 1, color: hue[k], small: true }));
            });
          else // parasol de aletas verticales de hormigón, como en la fachada real de la
            // terminal histórica T1 (Luis Gutiérrez Soto, 1954): celosía repetida cada poco
            // más de 2 m en toda la franja acristalada.
            walk(poly[0], 2.3, (p) => blocks.push(f('Polygon', [circle(p, 0.35, 4)], { base: 2.5, top: h - 2.5, color: '#cdc6b8', small: true })));
          // Cubierta con voladizo: la losa de cubierta sobresale de la fachada (6 m en T4, 3 m en el resto) para dar sombra, como en la real.
          const grow = t4 ? 6 : 3, ringA = offsetLine(poly[0], grow), ringB = offsetLine(poly[0], -grow);
          const outer = areaM2(ringA) > areaM2(ringB) ? ringA : ringB;
          if (outer.length > 3 && areaM2(outer) < areaM2(poly[0]) * 1.6) blocks.push(f('Polygon', [[...outer, outer[0]]], { base: h, top: h + 0.9, color: t4 ? '#e7e2d8' : '#d6d1c7', small: false, roof: true }));
          // Onda de la cubierta de acero de la T4: el perfil ondulado (S doble, periodo 36 m) va ACROSS el ancho de 72 m
          // y se repite igual cada 9 m a lo largo (los módulos reales son de 72 m de luz cada 9 m, con juntas cada 72 m).
          // Franjas de 4,5 m de ancho que suben y bajan; una cadena de lucernarios de cristal en cada cresta.
          if (t4) grid(poly, 9, 4.5, (rect, i, j) => {
            const ph = (j * 4.5) / 36 * 2 * Math.PI, wave = 0.5 - 0.5 * Math.cos(ph), rise = 1.1 + 2.4 * wave;
            blocks.push(f('Polygon', [rect(0, 0, 9, 4.5)], { base: h + 0.9, top: h + 0.9 + rise, color: wave > 0.66 ? '#efebe2' : wave < 0.33 ? '#c9c4b8' : '#ddd8cd', small: true, roof: true }));
            if (j % 8 === 4 && i % 2 === 0) blocks.push(f('Polygon', [rect(1, 0.6, 8, 3.9)], { base: h + 0.9 + rise, top: h + 1.5 + rise, color: '#8fbfd4', small: true, roof: true }));
          });
          else grid(poly, 18, 18, (rect) => blocks.push(f('Polygon', [rect(0, 0, 18, 18)], { base: h + 0.9, top: h + 1.5, color: '#cfcbc2', small: true, roof: true })));
          small = false;
        } else if (garage) {
          // Aparcamiento en altura real (P1, P2, Low Cost...): estructura de varias plantas
          // de losa vista, no una superficie plana como un parking al aire libre.
          const levels = Math.max(2, Math.round(parseFloat(t['building:levels']) || h / 3));
          const lvlH = h / levels;
          for (let lv = 0; lv < levels; lv++) {
            block(poly, lv * lvlH, lv * lvlH + lvlH - 0.4, '#babfc4');
            block(poly, lv * lvlH + lvlH - 0.4, lv * lvlH + lvlH, '#8f9398');
          }
          blocks.at(-1).properties.roof = true;
        } else if ((t.building === 'warehouse' || t.building === 'industrial') && areaM2(poly[0]) > 300) {
          // Nave industrial real: cubierta en diente de sierra (luz norte), tiras paralelas
          // alternando dos alturas a lo largo del eje más largo del polígono real de OSM, en
          // vez de una cubierta plana uniforme.
          block(poly, 0, h, wall);
          block(poly, h, h + 0.3, '#9aa0a6'); blocks.at(-1).properties.roof = true; // base, por si el diente no encaja en una nave no rectangular
          const box2 = obb(poly[0]), span = Math.max(4, box2.w - 2);
          grid(poly, span, 4.2, (rect, i, j) => {
            const up = j % 2 === 0;
            blocks.push(f('Polygon', [rect(0, 0, span, 4.2)], { base: h, top: h + (up ? 2.4 : 0.5), color: up ? '#cfd3d6' : '#9aa0a6', small: true, roof: true }));
          });
        } else if (hangar) {
          // Nave real (cubierta en arco a dos aguas sobre el ancho, puerta grande en la
          // cabecera): se modeló primero en Blender a partir del mismo rectángulo orientado
          // mínimo del polígono real de OSM, y se migró a WebGL (buildings3d.js), igual que
          // la torre de control. Alero y cumbrera proporcionales a la altura real/estimada.
          const box = obb(poly[0]);
          towers.push({ kind: 'hangar', lon: box.center[0], lat: box.center[1], w: box.w, d: box.d, heading: box.heading, eave: h * 0.62, ridge: h * 1.12 });
        } else {
          const roofs = ['#c96f4a', '#d98b5f', '#e6e0d4', '#b9bec4', '#a85c45'];
          if (h > 8) // franjas de ventanas por planta
            for (let z = 0; z < h; z += 3.5) { block(poly, z, Math.min(h, z + 1.8), z === 0 && (t.shop || t.amenity || t.building === 'retail' || t.building === 'commercial') ? '#566a79' : wall); if (z + 1.8 < h) block(poly, z + 1.8, Math.min(h, z + 3.5), '#6f8798'); }
          else block(poly, 0, h, wall);
          block(poly, h, h + 1, colour(t['roof:colour']) || roofs[Math.floor(hash(id) * roofs.length)]);
          blocks.at(-1).properties.roof = true;
          // Tejado a dos aguas aproximado en casas y bajos pequeños: la cubierta sube por escalones hacia la cumbrera.
          const area = areaM2(poly[0]);
          if (h <= 9 && area > 40 && area < 450 && !/flat/.test(t['roof:shape'] || '')) {
            const box = obb(poly[0]);
            if (area / (box.w * box.d) > 0.85) { // solo en planta casi rectangular; las demás se quedan con cubierta plana
              const r = box.heading * Math.PI / 180, ux = Math.sin(r), uy = Math.cos(r), vx = -uy, vy = ux;
              const tile = colour(t['roof:colour']) || roofs[Math.floor(hash(id) * 3)];
              // Cumbrera a lo largo del lado largo: cada escalón es más estrecho que el anterior.
              // roof:shape real de OSM: a cuatro aguas (hipped/pyramidal) se estrecha por los cuatro lados;
              // mansarda (gambrel) tiene un escalón más y más alto; el resto, a dos aguas.
              const shape = t['roof:shape'] || '', hip = /^(hipped|pyramidal|half-hipped)$/.test(shape), gam = shape === 'gambrel';
              const steps = gam ? [[0.8, h + 1, h + 2.2], [1.8, h + 2.2, h + 3.2], [2.8, h + 3.2, h + 3.7]] : [[1.0, h + 1, h + 1.8], [2.2, h + 1.8, h + 2.5]];
              steps.forEach(([k, z0, z1], n) => {
                const hw = hip ? box.w / 2 - k : box.w / 2 - 0.3, hd = box.d / 2 - k;
                if (hd < 0.8 || hw < 0.8) return;
                const ring = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([a, b]) => move(box.center, a * ux + b * vx, a * uy + b * vy));
                blocks.push(f('Polygon', [[...ring, ring[0]]], { base: z0, top: z1, color: n ? '#a85c45' : tile, small: true, roof: true }));
              });
            }
          }
          // Pretil de cubierta en edificios medianos y grandes (anillo hueco de 0,5 m de ancho y 0,7 m de alto).
          if (h > 8 && area > 150) {
            const inner = offsetLine(poly[0], 0.5), outerA = areaM2(poly[0]);
            const hole = areaM2(inner) < outerA ? inner : offsetLine(poly[0], -0.5);
            if (hole.length > 3 && areaM2(hole) < outerA && areaM2(hole) > outerA * 0.5)
              blocks.push(f('Polygon', [poly[0], [...hole, hole[0]]], { base: h + 0.6, top: h + 1.3, color: '#cfc8ba', small: true, roof: true }));
          }
          // Chimeneas de ladrillo en las casas bajas (una de cada tres, junto a la cumbrera).
          if (h <= 9 && area > 40 && area < 450 && hash(id * 3 + 1) < 0.33) {
            const bx = obb(poly[0]), cr = bx.heading * Math.PI / 180, cx = move(bx.center, Math.sin(cr) * bx.w * 0.25, Math.cos(cr) * bx.w * 0.25);
            blocks.push(f('Polygon', [circle(cx, 0.45, 4)], { base: h + 1, top: h + 3.4, color: '#8a4b3a', small: true }));
          }
          // Balcones en bloques de pisos: losas finas que sobresalen en cada planta (desde la 2.ª).
          if (/^(apartments|residential)$/.test(t.building) && h >= 9 && area > 120 && area < 3000) {
            const lip = offsetLine(poly[0], 0.9), lip2 = offsetLine(poly[0], -0.9);
            const ring = areaM2(lip) > areaM2(lip2) ? lip : lip2;
            if (ring.length > 3 && areaM2(ring) < area * 1.5)
              for (let z = 3.5; z < h - 2; z += 3.5) blocks.push(f('Polygon', [[...ring, ring[0]]], { base: z, top: z + 0.2, color: '#bdb6a8', small: true }));
          }
          // Casetones de instalaciones (climatizadores, lucernarios) en cubiertas de naves
          // de carga/oficinas reales y grandes: no en las casas pequeñas del extrarradio,
          // para no llenar media ciudad de aparatos de aire acondicionado de mentira.
          if (h > 8 && areaM2(poly[0]) > 500)
            grid(poly, 7, 7, (rect, i, j) => {
              if (hash(i * 31 + j * 53 + id) > 0.22) return;
              const s = 1.6 + hash(i + j * 7 + id) * 1.4;
              blocks.push(f('Polygon', [rect(2.5, 2.5, 2.5 + s, 2.5 + s)], { base: h + 1, top: h + 1 + s * 0.6, color: '#9aa1a8', small: true }));
            });
        }
        return;
      }
      
      const solar = (t.power === 'generator' && (t.generator_source === 'solar' || t['generator:source'] === 'solar' || t['generator:method'] === 'photovoltaic'))
        || (t.landuse === 'industrial' && (t['plant:source'] === 'solar' || t.plant_source === 'solar')) || t.power === 'plant' && (t['plant:source'] === 'solar');
      const kind = t.aeroway === 'apron' ? 'apron'
        : t.natural === 'water' || t.landuse === 'reservoir' || t.leisure === 'swimming_pool' || ['pond', 'lake', 'basin'].includes(t.water) ? 'water'
        : t.amenity === 'parking' ? 'parking'
        : solar ? 'solar'
        : t.natural === 'wood' || t.landuse === 'forest' || t.leisure === 'park' ? 'wood'
        : t.landuse === 'grass' || t.landuse === 'meadow' || t.leisure === 'golf_course' || t.aeroway === 'aerodrome' ? (t.aeroway ? 'field' : 'grass')
        : ['residential', 'industrial', 'commercial'].includes(t.landuse) ? 'urban' : null;
      if (!kind) return;
      ground.push(f('Polygon', poly, { kind, order: ['field', 'urban', 'grass', 'wood', 'parking', 'solar', 'apron', 'water'].indexOf(kind) }));
      if (kind === 'wood') wooded.push(poly);
      if (kind === 'grass') grassy.push(poly); // césped suelto: unos pocos árboles dispersos, no un bosque
      if (kind === 'apron') aprons.push(poly[0]);
      // Valla perimetral real del recinto: el límite del propio polígono del aeródromo.
      if (t.aeroway === 'aerodrome') {
        // Doble valla real de seguridad aeroportuaria: perimetral exterior + franja de
        // servicio y segunda línea interior, no una sola alambrada suelta.
        lines.push(f('LineString', poly[0], { kind: 'fence', w: 0.3 }));
        lines.push(f('LineString', offsetLine(poly[0], -4), { kind: 'fence', w: 0.2 }));
      }
      if (kind === 'apron') grid(poly, 25, 25, (rect) => {
        const r = rect(0, 0, 25, 25);
        lines.push(f('LineString', [r[3], r[0], r[1]], { kind: 'joint', w: 0.4 }));
      });
      // Las bandas de fila/pasillo alineadas a una sola dirección global quedaban torcidas
      // en una plaza curva (el remolino que se veía): mejor un reparto disperso y con menos
      // densidad, que no crea ningún patrón repetido vistoso a distancia.
      if (kind === 'parking') {
        grid(poly, 5, 9, (rect, i, j) => {
          if (cars >= 5000 || hash(i * 13 + j * 71 + id) < 0.3 || !within(rect(0, 0, 0, 0)[0])) return;
          cars++;
          small = true;
          const color = ['#e8e8e8', '#b8bec6', '#3a3f47', '#b03a2e', '#2e5d9f'][Math.floor(hash(cars) * 5)];
          block([rect(1.6, 1.5, 3.4, 6)], 0.3, 1.2, color); block([rect(1.7, 2.7, 3.3, 4.8)], 1.2, 1.9, '#56626e');
          for (const b of blocks.slice(-2)) b.properties.car = true;
        });
        // Farolas de aparcamiento: un poste alto con cabeza de foco cada ~25 m por el
        // perímetro, como en cualquier parking real de aeropuerto.
        walk(poly[0], 25, (p) => {
          blocks.push(f('Polygon', [circle(p, 0.22, 6)], { base: 0, top: 9, color: '#5d6068', small: true }));
          blocks.push(f('Polygon', [circle(p, 0.9, 4)], { base: 9, top: 9.3, color: '#2e2f33', small: true }));
          lights.push(f('Point', p, { c: '#eaf0ff', k: 'lamp', small: true }));
        });
      }
      // Huerta solar: filas de paneles reales, inclinados hacia el sur (como se instalan de
      // verdad), sobre una explanada de grava en vez de césped.
      if (kind === 'solar') grid(poly, 3, 6, (rect, i, j) => {
        const r = rect(0.3, 0.6, 2.4, 4.8);
        blocks.push(f('Polygon', [r], { base: 0.6, top: 0.65, color: '#18233a', small: true }));
        blocks.push(f('Polygon', [[r[0], r[1], r[2], r[0]]], { base: 0.65, top: 2.1, color: '#1d3a63', small: true }));
      });
    }

    for (const e of elements) {
      const t = e.tags || {};
      if (e.type === 'node') {
        const at = [e.lon, e.lat];
        if (['gate', 'parking_position'].includes(t.aeroway) && t.ref) gates.push(f('Point', at, { ref: t.ref }));
        // Antenas/mástiles de telecomunicaciones reales (radar, VOR, torres de telefonía...),
        // tanto dentro como fuera del recinto: mismo sistema en 3D real que la torre y los
        // hangares, con su baliza roja de obstáculo en la punta.
        else if (t.man_made === 'mast' || t.man_made === 'communications_tower' || t.man_made === 'antenna' || t.tower === 'communication')
          towers.push({ kind: 'mast', lon: at[0], lat: at[1], h: parseFloat(t.height) || (t.man_made === 'communications_tower' ? 25 : 35) });
        // Torres de vigilancia/control de accesos reales en los puntos de entrada al recinto.
        else if (t.man_made === 'tower' && /observation|watch|guard/i.test(`${t['tower:type']} ${t.surveillance}`)) {
          const h2 = parseFloat(t.height) || 8;
          blocks.push(f('Polygon', [circle(at, 0.5, 6)], { base: 0, top: h2 - 2.2, color: '#8a8f96', small: true }));
          blocks.push(f('Polygon', [circle(at, 1.7, 4)], { base: h2 - 2.2, top: h2, color: '#4f5258', small: true }));
          blocks.push(f('Polygon', [circle(at, 1.75, 4)], { base: h2 - 0.3, top: h2, color: '#cfd3d6', small: true }));
        }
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
        runways.push({ line: c, w: parseFloat(t.width) || 60 });
      } else if (['taxiway', 'taxilane'].includes(t.aeroway)) {
        if (t.aeroway === 'taxiway') {
          taxiways.push({ line: c, w: parseFloat(t.width) || 28 });
          if (t.ref) signs.push(f('Point', c[Math.floor(c.length / 2)], { ref: t.ref, kind: 'taxi' }));
        }
        lines.push(f('LineString', c, { kind: 'taxiway', w: parseFloat(t.width) || (t.aeroway === 'taxilane' ? 18 : 28) }));
      } else if (t.aeroway === 'parking_position') {
        lines.push(f('LineString', c, { kind: 'stand', w: 0.5 }));
        if (t.ref) gates.push(f('Point', c.at(-1), { ref: t.ref }));
        const a = c.at(-2), b = c.at(-1);
        const dx = (b[0] - a[0]) * MX, dy = (b[1] - a[1]) * MY, len = Math.hypot(dx, dy);
        if (!len) continue;
        const ux = dx / len, uy = dy / len;
        marks.push(bar(b, ux, uy, -0.5, 0.5, 0, 8));
        for (const side of [-14, 14]) { // rombos rojos de seguridad
          const o = move(b, -uy * side, ux * side);
          const d = f('Polygon', [circle(o, 2.2, 4)], { color: '#d9553f' });
          marks.push(d);
        }
      } else if (t.aeroway === 'jet_bridge') {
        if (c.length > 1) bridges.push(c);
      } else if (t.highway) {
        const major = /^(motorway|trunk|primary)/.test(t.highway);
        // El tráfico simulado y el alumbrado "plano" de lighting() van siempre a nivel del
        // suelo: en un viaducto real quedarían flotando bajo o sobre el tablero, igual que
        // antes pasaba con el propio tablero. roadDeck ya pone sus propias farolas a la altura
        // correcta del tablero (ver más abajo), así que un tramo elevado no se apunta aquí.
        // Los viaductos y túneles llevan su altura (h) para que Traffic dibuje los coches sobre el tablero o en la trinchera.
        if (major) { const lay = parseInt(t.layer) || 0, br = t.bridge && t.bridge !== 'no', tu = (t.tunnel && t.tunnel !== 'no') || lay < 0;
          roads.push({ line: c, w: { motorway: 22, trunk: 18, primary: 14 }[t.highway.replace('_link', '')] || 14, h: br ? 5.5 * Math.max(1, lay) + 1.0 : tu ? -(4 + Math.max(0, -lay) * 2) : 0 }); if (t.ref) signs.push(f('Point', c[Math.floor(c.length / 2)], { ref: t.ref, kind: 'road' })); }
        else if (major && t.ref) signs.push(f('Point', c[Math.floor(c.length / 2)], { ref: t.ref, kind: 'road' }));
        // Si OpenStreetMap trae el número de carriles reales, se usa eso (carril de 3,5 m +
        // arcén) en vez de adivinar solo por el tipo de vía.
        const byClass = { motorway: 22, trunk: 18, primary: 14, secondary: 11, tertiary: 9 }[t.highway.replace('_link', '')] || 6;
        const lanes = parseFloat(t.lanes);
        const w = lanes > 0 ? lanes * 3.5 + 3 : byClass;
        const layer = parseInt(t.layer) || 0;
        const tunnel = (t.tunnel && t.tunnel !== 'no') || layer < 0;
        // Solo cuenta como viaducto real la etiqueta explícita bridge=*: un layer>0 suelto en
        // OpenStreetMap casi siempre es solo para desambiguar el orden de dibujo en un cruce
        // (rotondas, enlaces), no una elevación de verdad. Confundir ambas cosas fue lo que
        // antes sacaba cápsulas sueltas y mal orientadas sobre rotondas y enlaces.
        const bridge = t.bridge && t.bridge !== 'no';
        if (major) {
          // Autovías/nacionales: carretera real en 3D (firme + carriles pintados), a la altura
          // real (tierra o, si es un viaducto de verdad, la del tablero). No lleva ya la línea
          // plana de debajo: el firme en 3D la sustituye del todo.
          // roadDeck ya resuelve el terraplén de acceso y los pilares del tramo central
          // internamente (con rampa real, nunca un salto en el aire): no hace falta además
          // apuntarla en `elevated`, que dibujaba un tablero plano a altura constante.
          // Un túnel real baja la calzada por debajo del terreno en vez de solo oscurecerla:
          // así una vía como la M-11 nunca parece cruzar el aeródromo por la superficie.
          const deckH = bridge ? 5.5 * Math.max(1, layer) + 1.0 : tunnel ? -(4 + Math.max(0, -layer) * 2) : 0;
          roadDeck(blocks, laneMarks, c, w, deckH, tunnel, lights);
        } else {
          lines.push(f('LineString', c, { kind: 'road', w, tunnel }));
          if (bridge) elevated.push({ line: c, w, layer: Math.max(1, layer) });
        }
      } else if (t.railway) {
        const layer = parseInt(t.layer) || 0;
        const tunnel = (t.tunnel && t.tunnel !== 'no') || layer < 0;
        const bridge = t.bridge && t.bridge !== 'no';
        lines.push(f('LineString', c, { kind: 'rail', w: 4, tunnel }));
        if (bridge) elevated.push({ line: c, w: 4, layer: Math.max(1, layer) });
      } else if (t.waterway && !closed) {
        // Ríos y arroyos reales (p. ej. el Jarama, al este del aeródromo) como cinta de agua
        // con el ancho real de OpenStreetMap cuando lo trae, o uno típico por tipo de cauce.
        const w = parseFloat(t.width) || { river: 14, canal: 10, stream: 2.5, drain: 1.5, ditch: 1 }[t.waterway] || 3;
        lines.push(f('LineString', c, { kind: 'river', w }));
      } else if (t.natural === 'tree_row' && !closed) {
        // Hilera de árboles real (alineación de bordillo, mediana de autovía, paseo...): un
        // árbol cada pocos metros a lo largo de la línea, no un bosque en bloque.
        small = true;
        walk(c, 6, (p) => {
          const r = 2 + hash(p[0] * 9000 + p[1] * 9000) * 1.4;
          const crown = Array.from({ length: 7 }, (_, i) => move(p, Math.cos(i * Math.PI / 3) * r, Math.sin(i * Math.PI / 3) * r));
          crown[6] = crown[0];
          block([crown], 0, r * 2, hash(p[0] + p[1]) > 0.5 ? '#4f8f46' : '#639f4d');
        });
      } else if (t.barrier === 'hedge' && !closed) {
        lines.push(f('LineString', c, { kind: 'hedge', w: 1.2 }));
      } else if ((t.barrier === 'fence' || t.barrier === 'wall') && !closed) {
        lines.push(f('LineString', c, { kind: 'fence', w: 0.3 }));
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
    // En césped suelto (medianas, rotondas, jardines) solo unos pocos árboles dispersos,
    // no una rejilla densa como en un bosque.
    for (const poly of grassy) {
      tries = 0;
      const xs = poly[0].map((p) => p[0]), ys = poly[0].map((p) => p[1]);
      for (let x = Math.min(...xs); x < Math.max(...xs) && trees < 2500 && tries < 20000; x += 16 / MX)
        for (let y = Math.min(...ys); y < Math.max(...ys) && trees < 2500 && tries++ < 20000; y += 16 / MY) {
          if (hash(x * 7000 + y + 0.3) > 0.16) continue; // disperso: ~1 de cada 6 huecos
          const p = move([x, y], hash(x * 9000 + y) * 7, hash(y * 9000 + x) * 7);
          if (!inside(p, poly[0]) || poly.slice(1).some((h) => inside(p, h))) continue;
          const r = 2.2 + hash(trees) * 1.6;
          const crown = Array.from({ length: 7 }, (_, i) => move(p, Math.cos(i * Math.PI / 3) * r, Math.sin(i * Math.PI / 3) * r));
          crown[6] = crown[0];
          block([crown], 0, r * 2, hash(trees++) > 0.5 ? '#4f8f46' : '#639f4d');
        }
    }
    for (const b of blocks) if (b.properties.color === '#4f93bd') // ventanas de las terminales
      walk(b.geometry.coordinates[0], 14, (p) => { if (within(p)) lights.push(f('Point', p, { c: '#ffe3a1', k: 'lamp', small: true })); });
    // El extremo fijo de cada pasarela es el más cercano a una terminal.
    const near = (p) => Math.min(Infinity, ...terminals.flatMap((r) => r.map((q) => Math.hypot((q[0] - p[0]) * MX, (q[1] - p[1]) * MY))));
    for (const b of bridges) if (near(b[0]) > near(b.at(-1))) b.reverse();
    lighting(runways, taxiways, roads, aprons, lights, marks, within);
    // Tablero elevado de los viaductos reales (bridge=yes/viaduct/..., nunca un layer>0 suelto:
    // ver el filtro más arriba). Gálibo mínimo real de una autovía española: 5,5 m libres bajo
    // el tablero (Norma 3.1-IC), más el canto del tablero (~1 m) -> base a 5,5 m, cara superior
    // a ~6,5 m por nivel de "layer". Pilares de hormigón cada ~28 m, como en un viaducto real
    // de tablero continuo de vigas, no en cada rotonda o enlace (esos ya no llevan bridge=yes).
    // Viaductos de ferrocarril y de carreteras menores (las autovías/nacionales ya se
    // resuelven dentro de roadDeck): mismo terraplén real de acceso en rampa, nunca un salto
    // en el aire, con el tablero y los pilares solo en el tramo ya a su altura final.
    for (const e of elevated) {
      const clearance = 5.5 * e.layer, deckTop = clearance + 1.0;
      const { centerLine } = roadStrip(blocks, e.line, e.w, deckTop, '#d9d5cc', '#9a9480');
      if (centerLine && clearance >= 2) { // pasarela peatonal baja: sin pilares de viaducto
        const pierR = Math.max(0.9, Math.min(1.8, e.w * 0.08));
        walkS(centerLine, 28, (p) => blocks.push(f('Polygon', [circle(p, pierR, 8)], { base: 0, top: clearance, color: '#8a8f96', small: false })));
      }
    }
    ground.sort((a, b) => a.properties.order - b.properties.order);
    // Los volúmenes fuera del límite quedarían bajo las nubes: no se generan.
    return { ground, lines, marks, blocks: blocks.filter((b) => within(b.geometry.coordinates[0][0])), lights, gates, signs, bridges: bridges.filter((b) => within(b[0])), limit, roads, towers };
  }

  // Ancho en metros reales para cualquier zoom.
  const metres = (extra = 0) => ['interpolate', ['exponential', 2], ['zoom'],
    10, ['*', ['+', ['get', 'w'], extra], 1024 / (78271.5 * Math.cos(LAT0 * Math.PI / 180))],
    20, ['*', ['+', ['get', 'w'], extra], 1048576 / (78271.5 * Math.cos(LAT0 * Math.PI / 180))]];

  function addLayers(map, tiled) {
    const empty = { type: 'FeatureCollection', features: [] };
    if (tiled) map.addSource('tiles', { type: 'vector', tiles: [location.origin + '/tiles/{z}/{x}/{y}.pbf'], minzoom: tiled.minzoom, maxzoom: tiled.maxzoom, bounds: [tiled.limit?.[0] - 0.03 || -3.66, tiled.limit?.[1] - 0.025 || 40.41, tiled.limit?.[2] + 0.03 || -3.48, tiled.limit?.[3] + 0.025 || 40.58] });
    else for (const id of ['ground', 'lines', 'marks', 'blocks', 'lights']) map.addSource(id, { type: 'geojson', data: empty, maxzoom: 19, tolerance: 0.1 });
    const add = (id, type, source, paint, extra = {}) => map.addLayer({ id, type, paint, ...extra, ...(tiled ? { source: 'tiles', 'source-layer': source } : { source }) });
    const only = (kind) => ({ filter: ['==', ['get', 'kind'], kind], layout: { 'line-join': 'round', 'line-cap': 'round' } });
    add('ground', 'fill', 'ground', { 'fill-color': ['match', ['get', 'kind'], 'field', '#8fae58', 'urban', '#d9cbb0', 'grass', '#86b455', 'wood', '#6c9c4b', 'parking', '#8e9096', 'solar', '#b8b2a4', 'apron', '#d6c3a4', 'water', '#3f7d87', '#8fae58'] });
    // En túnel se ve más tenue, como si estuviera cubierta (no se excava el terreno encima).
    const tunnelFade = ['case', ['==', ['get', 'tunnel'], true], 0.35, 1];
    add('road-edge', 'line', 'lines', { 'line-color': '#eee7d6', 'line-width': metres(3), 'line-opacity': tunnelFade }, only('road'));
    add('road', 'line', 'lines', { 'line-color': '#5d6068', 'line-width': metres(), 'line-opacity': tunnelFade }, only('road'));
    add('rail', 'line', 'lines', { 'line-color': '#6b5a4c', 'line-width': metres(), 'line-dasharray': [2, 1], 'line-opacity': tunnelFade }, { filter: ['==', ['get', 'kind'], 'rail'] });
    add('taxi-edge', 'line', 'lines', { 'line-color': '#e8d7b4', 'line-width': metres(10) }, only('taxiway'));
    add('taxi', 'line', 'lines', { 'line-color': '#6f7076', 'line-width': metres() }, only('taxiway'));
    add('taxi-axis', 'line', 'lines', { 'line-color': '#f2c230', 'line-width': 1.2 }, { ...only('taxiway'), minzoom: 13.5 });
    add('taxi-sides', 'line', 'lines', { 'line-color': '#f2c230', 'line-width': 1, 'line-gap-width': metres(-4) }, { ...only('taxiway'), minzoom: 15 });
    add('runway-edge', 'line', 'lines', { 'line-color': '#cbbd9c', 'line-width': metres(24) }, { filter: ['==', ['get', 'kind'], 'runway'] });
    add('runway', 'line', 'lines', { 'line-color': '#4b4d53', 'line-width': metres() }, { filter: ['==', ['get', 'kind'], 'runway'] });
    add('joint', 'line', 'lines', { 'line-color': '#bba888', 'line-width': 0.7 }, { filter: ['==', ['get', 'kind'], 'joint'], minzoom: 15 });
    add('stand', 'line', 'lines', { 'line-color': '#f2c230', 'line-width': metres() }, { filter: ['==', ['get', 'kind'], 'stand'], minzoom: 14 });
    add('foot', 'line', 'lines', { 'line-color': '#4a4540', 'line-opacity': 0.35, 'line-width': metres(3) }, only('foot'));
    // Ríos/arroyos reales: doble trazo, como una lámina de agua con una orilla algo más clara.
    add('river-edge', 'line', 'lines', { 'line-color': '#5a9aa3', 'line-width': metres(2) }, only('river'));
    add('river', 'line', 'lines', { 'line-color': '#3f7d87', 'line-width': metres() }, only('river'));
    add('hedge', 'line', 'lines', { 'line-color': '#4f8f46', 'line-width': metres() }, only('hedge'));
    // Valla perimetral: trazo discontinuo fino, visible solo a partir de cierto zoom.
    add('fence', 'line', 'lines', { 'line-color': '#9a9480', 'line-width': metres(), 'line-dasharray': [3, 2] }, { ...only('fence'), minzoom: 13 });
    add('marks', 'fill', 'marks', { 'fill-color': ['coalesce', ['get', 'color'], '#f5f3ea'] });
    // Contorno a tinta en la base de cada edificio, a juego con el trazo de la ilustración del suelo.
    add('block-outline', 'line', 'blocks', { 'line-color': '#2a2824', 'line-width': 1, 'line-opacity': 0.55 });
    add('houses', 'fill-extrusion', 'blocks', { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'] }, { filter: ['==', ['get', 'small'], true], minzoom: 13.8 });
    add('blocks', 'fill-extrusion', 'blocks', { 'fill-extrusion-color': ['get', 'color'], 'fill-extrusion-base': ['get', 'base'], 'fill-extrusion-height': ['get', 'top'], 'fill-extrusion-vertical-gradient': true }, { filter: ['==', ['get', 'small'], false] });
  }
  // Con la ortofoto de base sobran los dibujos planos: pistas, calles y césped ya están en la foto.
  function usePhoto(map, ortho) {
    map.addSource('ortho', { type: 'raster', tileSize: 256, minzoom: ortho.minzoom, maxzoom: ortho.maxzoom, bounds: ortho.bounds,
      tiles: [location.origin + '/ortho/{z}/{x}/{y}.webp'],
      attribution: 'Ortofoto PNOA (modificada) CC BY 4.0 <a href="https://www.scne.es">scne.es</a>' });
    map.addLayer({ id: 'ortho', type: 'raster', source: 'ortho' }, 'ground');
    for (const id of ['ground', 'road-edge', 'road', 'rail', 'taxi-edge', 'taxi', 'taxi-sides', 'runway-edge', 'runway', 'joint', 'foot', 'river-edge', 'river'])
      if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    // Sobre la ilustración van las pintadas nítidas: ejes amarillos, puestos y marcas de pista.
    // Los coches ya salen en la foto.
    map.setFilter('houses', ['all', ['==', ['get', 'small'], true], ['!', ['has', 'car']]]);
  }
  // Origen de cada capa, tanto en local como con teselas.
  const source = (tiled) => (name) => (tiled ? { source: 'tiles', 'source-layer': name } : { source: name });
  return { build, addLayers, source, usePhoto };
})();
if (typeof module !== 'undefined') module.exports = Scene;

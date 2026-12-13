// Tiny Barajas - (c) 2026 ECVGG - MIT
// Aviones 3D propios, generados por código y dibujados con WebGL.
// Ejes del modelo en metros: x derecha, y morro, z arriba.
const Planes3D = (() => {
  const BODY = 0, TAIL = 1, ENGINE = 2, DARK = 3, WING = 4, RED = 5, GREEN = 6, WHITE = 7, STROBE = 8, BELLY = 9, GEAR = 10;
  let night = 0;
  const QUAD = /^(A34|A38|B74)/, REAR = /^(CRJ)/, PROP = /^(AT[47]|DH8)/;

  function mesh(span, len, type) {
    const v = []; // x,y,z, nx,ny,nz, material
    const tri = (a, b, c, m) => {
      const u = b.map((n, i) => n - a[i]), w = c.map((n, i) => n - a[i]);
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n) || 1;
      for (const p of [a, b, c]) v.push(...p, n[0] / l, n[1] / l, n[2] / l, m);
    };
    const quad = (a, b, c, d, m) => { tri(a, b, c, m); tri(a, c, d, m); };
    // Cuerpo de revolución a partir de secciones [y, radio, altura del eje].
    const tube = (x, sections, m, paint) => {
      const N = 20;
      const at = ([y, r, z], i) => [x + Math.cos(i / N * 2 * Math.PI) * r, y, z + Math.sin(i / N * 2 * Math.PI) * r];
      for (let s = 1; s < sections.length; s++)
        for (let i = 0; i < N; i++)
          quad(at(sections[s - 1], i), at(sections[s - 1], i + 1), at(sections[s], i + 1), at(sections[s], i), paint ? paint(s, i) : m);
    };
    // Superficie con grosor a partir de cuatro puntos.
    const slab = (pts, t, m) => {
      const top = pts.map(([x, y, z]) => [x, y, z + t]);
      quad(...top, m); quad(...pts, m);
      pts.forEach((p, i) => quad(p, pts[(i + 1) % 4], top[(i + 1) % 4], top[i], m));
    };

    const R = Math.max(1.4, len * 0.052), Z = R + len * 0.045, half = len / 2;
    tube(0, [[half, 0.05, Z - R * 0.25], [half - R * 0.5, R * 0.55, Z - R * 0.15], [half - R * 1.4, R * 0.88, Z], [half - R * 2.6, R, Z],
      [-half * 0.45, R, Z], [-half * 0.8, R * 0.62, Z + R * 0.25], [-half, R * 0.12, Z + R * 0.55]], BODY,
      (s, i) => (s === 2 && i >= 2 && i <= 7 ? DARK : s >= 5 && type !== 'prop' && i < 10 ? TAIL : i >= 12 && i <= 17 ? BELLY : BODY));
    // Línea de ventanillas.
    for (const side of [-1, 1])
      for (let y = half - R * 3.2; y > -half * 0.45; y -= 1.6)
        quad([side * R * 1.01, y, Z + 0.15], [side * R * 1.01, y - 0.7, Z + 0.15], [side * R * 0.99, y - 0.7, Z + 0.65], [side * R * 0.99, y, Z + 0.65], DARK);

    const high = type === 'prop', wz = high ? Z + R * 0.8 : Z - R * 0.45;
    const sweep = high ? 0.02 : 0.24, chord = len * 0.17, root = len * 0.09;
    for (const side of [-1, 1]) {
      const tipX = side * span / 2, tipY = root - span / 2 * sweep * 1.9;
      const tipZ = high ? wz : wz + span * 0.035;
      slab([[side * R * 0.7, root, wz], [tipX, tipY, tipZ], [tipX, tipY - chord * 0.25, tipZ], [side * R * 0.7, root - chord, wz]], 0.35, WING);
      if (!high) slab([[tipX, tipY, tipZ], [tipX, tipY - chord * 0.22, tipZ + span * 0.05], [tipX, tipY - chord * 0.4, tipZ + span * 0.05], [tipX, tipY - chord * 0.25, tipZ]], 0.15, TAIL);
      // Estabilizador horizontal (en T si los motores van atrás).
      const hz = type === 'rear' || type === 'prop' ? Z + R + len * 0.14 : Z + R * 0.2, back = type === 'rear' || type === 'prop' ? -len * 0.06 : 0;
      slab([[side * R * 0.2, -half * 0.74 + back, hz], [side * span * 0.19, -half * 0.94 + back, hz], [side * span * 0.19, -half * 1.0 + back, hz], [side * R * 0.2, -half * 0.9 + back, hz]], 0.25, WING);

      const engine = (ex, ey, ez, er) => {
        const l = er * 3.6;
        tube(ex, [[ey, er * 0.1, ez], [ey, er, ez], [ey - l * 0.7, er * 0.95, ez], [ey - l, er * 0.55, ez], [ey - l, 0.05, ez]], ENGINE,
          (s) => (s === 1 ? DARK : s === 4 ? DARK : ENGINE));
      };
      const er = R * (type === 'wide' || type === 'quad' ? 0.62 : 0.55);
      if (type === 'rear') engine(side * (R + er * 0.9), -half * 0.45, Z + R * 0.3, er);
      else if (type === 'prop') {
        engine(side * span * 0.18, root + 1.5, wz - 0.4, R * 0.38);
        quad([side * span * 0.18 - 2, root + 1.6, wz - 0.5], [side * span * 0.18 + 2, root + 1.6, wz - 0.5], [side * span * 0.18 + 2, root + 1.6, wz - 0.2], [side * span * 0.18 - 2, root + 1.6, wz - 0.2], DARK);
      } else for (const f of type === 'quad' ? [0.32, 0.62] : [0.33]) {
        const x = side * span / 2 * f;
        engine(x, root - Math.abs(x) * sweep * 1.9 + er * 2.2, wz - er * 0.9, er);
      }
    }
    // Luces de navegación (roja a la izquierda, verde a la derecha), cola y destellos.
    const bulb = (x, y, z, m, r = 0.55) => slab([[x - r, y - r, z], [x + r, y - r, z], [x + r, y + r, z], [x - r, y + r, z]], r, m);
    const ty = root - span / 2 * sweep * 1.9 - chord * 0.1, tz = high ? wz : wz + span * 0.035;
    bulb(-span / 2, ty, tz, RED); bulb(span / 2, ty, tz, GREEN);
    bulb(0, -half - 0.3, Z + R * 0.55, WHITE, 0.4); bulb(0, 0, Z + R, STROBE, 0.5);
    bulb(-span / 2, ty - 1.4, tz, STROBE, 0.35); bulb(span / 2, ty - 1.4, tz, STROBE, 0.35);
    // Puertas.
    for (const side of [-1, 1]) for (const y of [half - R * 3, -half * 0.5])
      quad([side * R * 1.015, y, Z - 0.6], [side * R * 1.015, y - 0.9, Z - 0.6], [side * R * 1.015, y - 0.9, Z + 0.9], [side * R * 1.015, y, Z + 0.9], WING);
    // Deriva.
    const h = len * 0.17, base = Z + R * 0.6;
    slab([[0, -half * 0.58, base], [0, -half * 0.9, base + h], [0, -half * 1.02, base + h], [0, -half * 0.95, base]].map(([x, y, z]) => [x - 0.15, y, z]), 0.01, TAIL);
    for (const x of [-0.25, 0.25]) quad([x, -half * 0.58, base], [x, -half * 0.9, base + h], [x, -half * 1.02, base + h], [x, -half * 0.95, base], TAIL);
    // Tren de aterrizaje.
    for (const [x, y] of [[0, half - R * 2.4], [-R * 1.5, -len * 0.02], [R * 1.5, -len * 0.02]])
      slab([[x - 0.35, y + 0.7, 0], [x + 0.35, y + 0.7, 0], [x + 0.35, y - 0.7, 0], [x - 0.35, y - 0.7, 0]], Z - R * 0.8, GEAR);
    const out = new Float32Array(v);
    out.gearTop = Z - R * 0.8; // altura a la que se pliega el tren dentro del fuselaje
    return out;
  }

  const kind = (t, span) => (QUAD.test(t) ? 'quad' : REAR.test(t) ? 'rear' : PROP.test(t) ? 'prop' : span > 45 ? 'wide' : 'narrow');
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mul = (a, b) => {
    const o = new Float64Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };

  let list = [];
  const meshes = new Map();
  let program, loc;
  const layer = {
    id: 'planes3d', type: 'custom', renderingMode: '3d',
    onAdd(map, gl) {
      const shader = (type, src) => {
        const s = gl.createShader(type);
        gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        return s;
      };
      program = gl.createProgram();
      gl.attachShader(program, shader(gl.VERTEX_SHADER, `
        attribute vec3 pos; attribute vec3 normal; attribute float mat;
        uniform mat4 matrix; uniform vec2 turn; uniform vec3 colors[11]; uniform float shadow; uniform float night; uniform float flash; uniform float gear; uniform float gearTop;
        varying vec4 color;
        void main() {
          vec3 n = vec3(normal.x * turn.x + normal.y * turn.y, normal.y * turn.x - normal.x * turn.y, normal.z);
          float light = 0.62 + 0.38 * abs(dot(normalize(n), normalize(vec3(-0.45, -0.35, 0.82))));
          int m = int(mat + 0.5);
          bool lamp = m >= 5 && m <= 8;
          vec3 lit = colors[m] * light * (1.0 - 0.55 * night) + vec3(0.02, 0.03, 0.07) * night;
          if (lamp) lit = m == 8 ? mix(vec3(0.55), vec3(1.0), flash) : colors[m];
          color = shadow > 0.5 ? vec4(0.05, 0.07, 0.12, 0.28 * (1.0 - night)) : vec4(lit, 1.0);
          float z = pos.z;
          if (m == 10) z = mix(gearTop, pos.z, gear); // el tren sube dentro del fuselaje al despegar
          gl_Position = matrix * vec4(pos.xy, shadow > 0.5 ? 0.3 : z, 1.0);
        }`));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec4 color; void main() { gl_FragColor = vec4(color.rgb * color.a, color.a); }'));
      gl.linkProgram(program);
      loc = {};
      for (const n of ['pos', 'normal', 'mat']) loc[n] = gl.getAttribLocation(program, n);
      for (const n of ['matrix', 'turn', 'colors', 'shadow', 'night', 'flash', 'gear', 'gearTop']) loc[n] = gl.getUniformLocation(program, n);
    },
    render(gl, matrix) {
      gl.useProgram(program);
      gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(loc.night, night);
      gl.uniform1f(loc.flash, performance.now() % 1200 < 90 ? 1 : 0);
      for (const shadow of [1, 0]) {
        gl.uniform1f(loc.shadow, shadow);
        gl.depthMask(!shadow);
        for (const p of list) {
          const key = `${p.type}|${p.span}|${p.length}`;
          let m = meshes.get(key);
          if (!m) {
            const data = mesh(p.span, p.length, kind(p.type, p.span));
            m = { buffer: gl.createBuffer(), count: data.length / 7, gearTop: data.gearTop };
            gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
            meshes.set(key, m);
          }
          gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer);
          for (const [name, size, offset] of [['pos', 3, 0], ['normal', 3, 12], ['mat', 1, 24]]) {
            gl.enableVertexAttribArray(loc[name]);
            gl.vertexAttribPointer(loc[name], size, gl.FLOAT, false, 28, offset);
          }
          const at = maplibregl.MercatorCoordinate.fromLngLat([p.lon, p.lat], 0);
          const k = at.meterInMercatorCoordinateUnits() * p.scale;
          const r = p.heading * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
          const local = [k * c, k * s, 0, 0, k * s, -k * c, 0, 0, 0, 0, k, 0, at.x, at.y, p.alt * at.meterInMercatorCoordinateUnits(), 1];
          // La sombra se queda en el suelo aunque el avión vuele.
          if (shadow) local[14] = 0;
          gl.uniformMatrix4fv(loc.matrix, false, new Float32Array(mul(matrix, local)));
          gl.uniform2f(loc.turn, c, s);
          gl.uniform1f(loc.gear, Math.min(1, Math.max(0, 1 - (p.alt - 12) / 40))); // abajo en tierra, arriba pasados ~50 m
          gl.uniform1f(loc.gearTop, m.gearTop);
          gl.uniform3fv(loc.colors, [p.selected ? '#ff7fb0' : p.livery[0], p.livery[1], p.livery[2], '#27313f', p.selected ? '#ff4f93' : '#c9ced6', '#ff2d20', '#22ff6a', '#ffffff', '#ffffff', '#b9c0c9', '#27313f'].flatMap(rgb));
          gl.drawArrays(gl.TRIANGLES, 0, m.count);
        }
      }
      gl.depthMask(true);
    },
  };
  return { layer, mesh, set: (next) => { list = next; }, night: (n) => { night = n; } };
})();

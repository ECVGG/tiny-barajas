// Tiny Barajas - (c) 2026 ECVGG - MIT
// Edificios singulares en 3D real, generados por código y dibujados con WebGL (mismo
// patrón que planes3d.js: nada de modelos importados, todo vértices a escala real en metros).
// Primera pieza: la torre de control, con las proporciones reales (fuste cónico, núcleo,
// cabina acristalada en voladizo, mástil y baliza) que se validaron antes en Blender
// (3D Jutsu) a 71 m de altura total. Aquí se migra esa misma geometría a WebGL para que
// aparezca de verdad en el mapa, en vez de la aproximación anterior a base de cilindros.
const Buildings3D = (() => {
  const CONCRETE = 0, CORE = 1, GLASS = 2, METAL = 3, BEACON = 4;

  function tower() {
    const v = []; // x,y,z, nx,ny,nz, material
    const tri = (a, b, c, m) => {
      const u = b.map((n, i) => n - a[i]), w = c.map((n, i) => n - a[i]);
      let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(...n) || 1;
      for (const p of [a, b, c]) v.push(...p, n[0] / l, n[1] / l, n[2] / l, m);
    };
    const quad = (a, b, c, d, m) => { tri(a, b, c, m); tri(a, c, d, m); };
    // Tubo de revolución (eje z) a partir de secciones [z, radio], con una elipsidad opcional en y.
    const tube = (sections, m, ey = 1, N = 24) => {
      const at = ([z, r], i) => [Math.cos(i / N * 2 * Math.PI) * r, Math.sin(i / N * 2 * Math.PI) * r * ey, z];
      for (let s = 1; s < sections.length; s++)
        for (let i = 0; i < N; i++) quad(at(sections[s - 1], i), at(sections[s - 1], i + 1), at(sections[s], i + 1), at(sections[s], i), m);
    };
    const cap = (z, r, m, ey = 1, N = 24, up = true) => {
      const center = [0, 0, z];
      for (let i = 0; i < N; i++) {
        const a = [Math.cos(i / N * 2 * Math.PI) * r, Math.sin(i / N * 2 * Math.PI) * r * ey, z];
        const b = [Math.cos((i + 1) / N * 2 * Math.PI) * r, Math.sin((i + 1) / N * 2 * Math.PI) * r * ey, z];
        up ? tri(center, a, b, m) : tri(center, b, a, m);
      }
    };

    // Datos reales de la torre de control de Barajas (T4, 1998): altura total 71 m.
    const TOTAL_H = 71, CAB_H = 9, MAST_H = 3, SHAFT_H = TOTAL_H - CAB_H - MAST_H;
    const BASE_R = 6, TOP_R = 4.2, CORE_R = 1.8, CAB_R = 8.5, CAB_EY = 0.82;

    // Fuste cónico de hormigón, ligeramente estrechado hacia arriba.
    tube([[0, BASE_R], [SHAFT_H, TOP_R]], CONCRETE);
    cap(0, BASE_R, CONCRETE, 1, 24, false);
    // Núcleo de ascensores/escaleras, asoma un poco por encima del fuste.
    tube([[0, CORE_R], [SHAFT_H + 2, CORE_R]], CORE, 1, 16);
    cap(SHAFT_H + 2, CORE_R, CORE, 1, 16, true);
    // Cabina de control: disco elíptico en voladizo, con losas de hormigón arriba y abajo
    // y una banda de cristal intermedia.
    const cabZ0 = SHAFT_H, cabZ1 = SHAFT_H + CAB_H;
    tube([[cabZ0, BASE_R * 0.75], [cabZ0, CAB_R], [cabZ0 + CAB_H * 0.12, CAB_R]], CONCRETE, CAB_EY, 28); // losa inferior
    cap(cabZ0 + CAB_H * 0.12, CAB_R, CONCRETE, CAB_EY, 28, false);
    tube([[cabZ0 + CAB_H * 0.12, CAB_R], [cabZ1 - CAB_H * 0.18, CAB_R]], GLASS, CAB_EY, 28); // banda de cristal
    tube([[cabZ1 - CAB_H * 0.18, CAB_R], [cabZ1, CAB_R * 0.97], [cabZ1, CORE_R]], CONCRETE, CAB_EY, 28); // losa/cubierta superior
    cap(cabZ1 - CAB_H * 0.12, CAB_R, CONCRETE, CAB_EY, 28, true);
    // Mástil de antenas y baliza roja de aviso en la punta.
    tube([[cabZ1, 0.35], [TOTAL_H, 0.35]], METAL, 1, 8);
    cap(TOTAL_H, 0.35, METAL, 1, 8, true);
    for (let la = -3; la <= 3; la++)
      for (let lo = 0; lo < 6; lo++) {
        const r0 = Math.cos(la * Math.PI / 8) * 0.5, r1 = Math.cos((la + 1) * Math.PI / 8) * 0.5;
        const z0 = TOTAL_H + 0.3 + Math.sin(la * Math.PI / 8) * 0.5, z1 = TOTAL_H + 0.3 + Math.sin((la + 1) * Math.PI / 8) * 0.5;
        const pt = (r, z, i) => [Math.cos(i / 6 * 2 * Math.PI) * r, Math.sin(i / 6 * 2 * Math.PI) * r, z];
        quad(pt(r0, z0, lo), pt(r0, z0, lo + 1), pt(r1, z1, lo + 1), pt(r1, z1, lo), BEACON); // baliza (esfera a baja resolución)
      }
    return new Float32Array(v);
  }

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mul = (a, b) => {
    const o = new Float64Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    return o;
  };

  let list = [];
  let night = 0;
  const MESHES = { tower };
  let program, loc, cache = new Map();
  const layer = {
    id: 'buildings3d', type: 'custom', renderingMode: '3d',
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
        uniform mat4 matrix; uniform vec3 colors[5]; uniform float night;
        varying vec4 color;
        void main() {
          float light = 0.58 + 0.42 * abs(dot(normalize(normal), normalize(vec3(-0.45, -0.35, 0.82))));
          int m = int(mat + 0.5);
          vec3 lit = m == 4 ? colors[4] : colors[m] * light * (1.0 - 0.45 * night) + vec3(0.03, 0.04, 0.08) * night;
          color = vec4(lit, 1.0);
          gl_Position = matrix * vec4(pos, 1.0);
        }`));
      gl.attachShader(program, shader(gl.FRAGMENT_SHADER, 'precision mediump float; varying vec4 color; void main() { gl_FragColor = color; }'));
      gl.linkProgram(program);
      loc = {};
      for (const n of ['pos', 'normal', 'mat']) loc[n] = gl.getAttribLocation(program, n);
      for (const n of ['matrix', 'colors', 'night']) loc[n] = gl.getUniformLocation(program, n);
    },
    render(gl, matrix) {
      if (!list.length) return;
      gl.useProgram(program);
      gl.disable(gl.CULL_FACE); gl.disable(gl.STENCIL_TEST);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true);
      gl.disable(gl.BLEND);
      gl.uniform1f(loc.night, night);
      gl.uniform3fv(loc.colors, ['#c9c4ba', '#a8a299', '#3f7fa8', '#8a8f96', '#e8463a'].flatMap(rgb));
      for (const p of list) {
        let m = cache.get(p.kind);
        if (!m) {
          const data = MESHES[p.kind]();
          m = { buffer: gl.createBuffer(), count: data.length / 7 };
          gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
          cache.set(p.kind, m);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, m.buffer);
        for (const [name, size, offset] of [['pos', 3, 0], ['normal', 3, 12], ['mat', 1, 24]]) {
          gl.enableVertexAttribArray(loc[name]);
          gl.vertexAttribPointer(loc[name], size, gl.FLOAT, false, 28, offset);
        }
        // Escala real (metros) e invariable con el zoom: misma técnica que aviones y coches.
        const at = maplibregl.MercatorCoordinate.fromLngLat([p.lon, p.lat], 0);
        const k = at.meterInMercatorCoordinateUnits();
        const local = [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, at.x, at.y, 0, 1];
        gl.uniformMatrix4fv(loc.matrix, false, new Float32Array(mul(matrix, local)));
        gl.drawArrays(gl.TRIANGLES, 0, m.count);
      }
    },
  };
  return { layer, set: (next) => { list = next; }, night: (n) => { night = n; } };
})();

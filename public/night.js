// Tiny Barajas - (c) 2026 ECVGG - MIT
// Ciclo día/noche según la posición real del sol sobre Barajas, y luces del aeropuerto.
const Night = (() => {
  const LAT = 40.47, LON = -3.56, RAD = Math.PI / 180;
  let forced = null; // null = hora real

  // Altura del sol en grados (aproximación suficiente para la luz).
  function sunElevation(date) {
    const days = date.getTime() / 86400000 - 10957.5;
    const g = (357.529 + 0.98560028 * days) * RAD;
    const L = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const e = 23.439 * RAD;
    const dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const hour = (280.46061837 + 360.98564736629 * days + LON) * RAD - ra;
    return Math.asin(Math.sin(LAT * RAD) * Math.sin(dec) + Math.cos(LAT * RAD) * Math.cos(dec) * Math.cos(hour)) / RAD;
  }
  // Azimut del sol en grados desde el norte, en sentido horario.
  function sunAzimuth(date) {
    const days = date.getTime() / 86400000 - 10957.5;
    const g = (357.529 + 0.98560028 * days) * RAD;
    const L = (280.459 + 0.98564736 * days + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
    const e = 23.439 * RAD, dec = Math.asin(Math.sin(e) * Math.sin(L)), ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
    const h = (280.46061837 + 360.98564736629 * days + LON) * RAD - ra;
    return (Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(LAT * RAD) - Math.tan(dec) * Math.cos(LAT * RAD)) / RAD + 180 + 360) % 360;
  }
  // 0 = pleno día, 1 = noche cerrada.
  const factor = () => forced ?? Math.min(1, Math.max(0, (6 - sunElevation(new Date())) / 14));

  const size = (a, b) => ['interpolate', ['exponential', 1.6], ['zoom'], 12.4, a, 18, b];
  // Se añade encima del mapa y de las nubes: primero la penumbra, después las luces.
  function add(map, source) {
    map.addSource('dusk', { type: 'geojson', data: { type: 'Polygon', coordinates: [[[-5, 39.5], [-2, 39.5], [-2, 41.5], [-5, 41.5], [-5, 39.5]]] } });
    map.addLayer({ id: 'dusk', type: 'fill', source: 'dusk', paint: { 'fill-color': '#141a33', 'fill-opacity': 0 } });
    const common = source('lights');
    map.addLayer({ id: 'flood', type: 'circle', ...common, filter: ['==', ['get', 'k'], 'flood'],
      paint: { 'circle-color': '#ffd9a0', 'circle-blur': 1, 'circle-opacity': 0, 'circle-pitch-alignment': 'map',
        'circle-radius': ['interpolate', ['exponential', 2], ['zoom'], 12, 4, 18, 260] } });
    map.addLayer({ id: 'glow', type: 'circle', ...common, filter: ['!=', ['get', 'k'], 'flood'],
      paint: { 'circle-color': ['get', 'c'], 'circle-blur': 1, 'circle-opacity': 0, 'circle-radius': size(1.7, 10) } });
    map.addLayer({ id: 'lamps', type: 'circle', ...common, filter: ['!=', ['get', 'k'], 'flood'],
      paint: { 'circle-color': ['get', 'c'], 'circle-opacity': 0, 'circle-radius': size(0.8, 3) } });
  }
  function apply(map) {
    const n = factor();
    // Luz direccional según el sol real: al amanecer/atardecer las sombras de los edificios se alargan y se calientan.
    const el = forced === null ? sunElevation(new Date()) : forced ? -10 : 45;
    const az = forced === null ? sunAzimuth(new Date()) : 180;
    const low = Math.max(0, Math.min(1, 1 - Math.abs(el - 4) / 14)); // 1 en la hora dorada
    map.setLight({ anchor: 'map', position: [1.4, az, Math.max(20, Math.min(88, 90 - Math.max(el, 2)))],
      color: low > 0.2 ? '#ffc58a' : '#ffffff', intensity: n > 0.9 ? 0.12 : 0.3 + 0.25 * low });
    if (!map.getLayer('dusk')) return n;
    map.setPaintProperty('dusk', 'fill-color', low > 0.2 ? '#4a2c3a' : '#141a33');
    if (low > 0.2 && n < 0.8) { map.setPaintProperty('dusk', 'fill-opacity', 0.22 * low); }
    if (!(low > 0.2 && n < 0.8)) map.setPaintProperty('dusk', 'fill-opacity', 0.58 * n);
    // Las luces se encienden al empezar a oscurecer.
    const on = Math.min(1, Math.max(0, (n - 0.2) * 2.5));
    map.setPaintProperty('lamps', 'circle-opacity', on);
    map.setPaintProperty('glow', 'circle-opacity', 0.36 * on);
    map.setPaintProperty('flood', 'circle-opacity', 0.16 * on);
    for (const id of ['flood', 'glow', 'lamps']) map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none');
    return n;
  }
  // Alterna: hora real -> día -> noche.
  function cycle() {
    forced = forced === null ? 0 : forced === 0 ? 1 : null;
    return forced === null ? 'Luz: hora real' : forced ? 'Luz: noche' : 'Luz: día';
  }
  return { add, apply, cycle, factor, sunElevation };
})();
if (typeof module !== 'undefined') module.exports = Night;

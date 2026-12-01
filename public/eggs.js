// Tiny Barajas - (c) 2026 ECVGG - MIT
// Huevos de pascua escondidos por el mapa y manga de viento con el viento real.
const Eggs = (() => {
  const LIST = [
    ['oso', '🐻🌳', -3.6040, 40.4760, 'El oso y el madroño se han acercado a ver aviones.'],
    ['churros', '🥨☕', -3.5712, 40.4668, 'Puesto de churros imaginario: abierto las 24 horas.'],
    ['toro', '🐂', -3.5400, 40.5200, 'Un toro pasta junto a las pistas. Que no se entere la torre.'],
    ['ovni', '🛸', -3.5300, 40.4560, 'Este no emite ADS-B.'],
    ['globo', '🎈', -3.6000, 40.5300, 'Globo perdido. Sin plan de vuelo.'],
    ['gato', '🐈', -3.5925, 40.4915, 'El gato madrileño de la T4.'],
    ['paella', '🥘', -3.5480, 40.4630, 'Alguien se ha dejado la paella en la plataforma.'],
  ];
  let found = new Set(), sock = null;
  try { found = new Set(JSON.parse(localStorage.getItem('eggs') || '[]')); } catch {}
  const count = () => { const el = document.getElementById('eggs'); if (el) el.textContent = `${found.size} de ${LIST.length}`; };

  function add(map) {
    const markers = LIST.map(([id, icon, lon, lat, text]) => {
      const el = Object.assign(document.createElement('button'), { className: 'egg', textContent: icon, ariaLabel: 'Sorpresa' });
      el.onclick = (e) => {
        e.stopPropagation();
        found.add(id);
        try { localStorage.setItem('eggs', JSON.stringify([...found])); } catch {}
        count();
        new maplibregl.Popup({ offset: 14 }).setLngLat([lon, lat]).setText(text).addTo(map);
      };
      return new maplibregl.Marker({ element: el }).setLngLat([lon, lat]);
    });
    let shown = false;
    const toggle = () => {
      const show = map.getZoom() >= 14.5;
      if (show !== shown) markers.forEach((m) => (show ? m.addTo(map) : m.remove()));
      shown = show;
    };
    map.on('zoom', toggle);
    toggle(); count();
  }
  // from: dirección de la que viene el viento, en grados.
  function wind(map, from, knots) {
    if (typeof from !== 'number') return;
    if (!sock) {
      const el = Object.assign(document.createElement('div'), { className: 'sock', innerHTML: '<i></i>' });
      sock = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([-3.5555, 40.4850]).addTo(map);
    }
    sock.setRotation(from + 90); // la manga apunta hacia donde va el viento
    sock.getElement().title = `Viento ${from}° a ${knots} kt`;
  }
  return { add, wind };
})();

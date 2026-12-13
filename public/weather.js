// Tiny Barajas - (c) 2026 ECVGG - MIT
// Tiempo real a partir del METAR: niebla/calima, nubes bajas, lluvia y nieve en un lienzo sobre el mapa.
// MapLibre puro no tiene partículas ni niebla volumétrica; este lienzo 2D es la alternativa más cercana.
const Weather = (() => {
  let cv, ctx, drops = [], kind = 'clear', fog = 0, dark = 0, W = 0, H = 0, running = false;
  const state = { label: 'Despejado', temp: null, vis: null, kind };

  // Interpreta el METAR en JSON de aviationweather.gov (y, si falta, el texto bruto).
  function parse(m) {
    const raw = m.rawOb || '', wx = (m.wxString || raw).toUpperCase();
    const vis = typeof m.visib === 'number' ? m.visib * 1609 : /\b(\d{4})\b/.test(raw) ? +RegExp.$1 : 9999;
    const clouds = Array.isArray(m.clouds) ? m.clouds : [];
    const cover = clouds.reduce((n, c) => Math.max(n, { FEW: 1, SCT: 2, BKN: 3, OVC: 4, VV: 4 }[c.cover] || 0), 0);
    const low = clouds.some((c) => ['BKN', 'OVC', 'VV'].includes(c.cover) && c.base != null && c.base < 1500);
    let k = 'clear', label = 'Despejado';
    if (/TS/.test(wx)) { k = 'storm'; label = 'Tormenta'; }
    else if (/SN|SG/.test(wx)) { k = 'snow'; label = 'Nieve'; }
    else if (/RA|DZ|SH/.test(wx)) { k = 'rain'; label = /DZ/.test(wx) ? 'Llovizna' : 'Lluvia'; }
    else if (/FG|BR|HZ|FU/.test(wx) || vis < 5000) { k = 'fog'; label = vis < 1000 ? 'Niebla' : 'Neblina'; }
    else if (cover >= 3) { k = 'cloud'; label = cover === 4 ? 'Cubierto' : 'Nuboso'; }
    else if (cover) label = 'Poco nuboso';
    fog = Math.min(0.75, Math.max(0, (6000 - vis) / 6000) * 0.8 + (k === 'fog' ? 0.1 : 0) + (low ? 0.12 : 0));
    dark = { storm: 0.38, rain: 0.22, snow: 0.16, fog: 0.08, cloud: 0.1 }[k] || (cover === 2 ? 0.03 : 0);
    const wet = /RA|DZ|SH|TS/.test(wx);
    Object.assign(state, { wet, kind: k, label, temp: m.temp ?? null, vis, cover });
    kind = k;
    const q = typeof LITE !== 'undefined' && LITE ? 0.4 : 1;
    const n = Math.round((k === 'storm' ? 700 : k === 'rain' ? 420 : k === 'snow' ? 260 : 0) * q);
    drops = Array.from({ length: n }, () => ({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() }));
    if (n && !running) { running = true; requestAnimationFrame(tick); }
    paint();
    return state;
  }

  function init(mapEl) {
    cv = document.createElement('canvas');
    cv.id = 'weather';
    Object.assign(cv.style, { position: 'fixed', inset: 0, width: '100%', height: '100%', pointerEvents: 'none', zIndex: 2 });
    mapEl.parentNode.insertBefore(cv, mapEl.nextSibling);
    ctx = cv.getContext('2d');
    const size = () => { W = cv.width = Math.ceil(innerWidth / 2); H = cv.height = Math.ceil(innerHeight / 2); paint(); };
    addEventListener('resize', size); size();
  }

  // Velo de niebla + oscurecimiento por nubosidad; el gradiente deja más claro el centro.
  function paint() {
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    if (fog > 0.01 || dark > 0.01) {
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, `rgba(205,212,220,${Math.min(0.9, fog + 0.15)})`); // el horizonte se pierde antes
      g.addColorStop(0.55, `rgba(214,219,224,${fog * 0.55})`);
      g.addColorStop(1, `rgba(214,219,224,${fog * 0.3})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = `rgba(40,48,62,${dark})`; ctx.fillRect(0, 0, W, H);
    }
  }

  let flash = 0, last = 0;
  function tick(t) {
    if (!drops.length) { running = false; return; }
    requestAnimationFrame(tick);
    if (document.hidden || t - last < 33) return;
    last = t; paint();
    const snow = kind === 'snow';
    ctx.strokeStyle = snow ? 'rgba(255,255,255,.85)' : 'rgba(190,210,235,.55)';
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (const d of drops) {
      const x = d.x * W, y = d.y * H;
      if (snow) { ctx.moveTo(x + 1.5, y); ctx.arc(x, y, 1.4 * d.s, 0, 6.3); d.y += 0.004 * d.s; d.x += Math.sin(y / 20) * 0.0008; }
      else { ctx.moveTo(x, y); ctx.lineTo(x - 2 * d.s, y + 9 * d.s); d.y += 0.03 * d.s; d.x -= 0.004 * d.s; }
      if (d.y > 1) { d.y = -0.02; d.x = Math.random(); }
      if (d.x < 0) d.x += 1;
    }
    snow ? ctx.fill() : ctx.stroke();
    if (kind === 'storm' && (flash > 0 || Math.random() < 0.004)) {
      flash = flash > 0 ? flash - 1 : 4;
      ctx.fillStyle = `rgba(255,255,255,${flash * 0.07})`; ctx.fillRect(0, 0, W, H);
    }
  }
  return { init, parse, state };
})();
if (typeof module !== 'undefined') module.exports = Weather;

// Tiny Barajas - (c) 2026 ECVGG - MIT
// Proxy de datos en vivo para Cloudflare Workers. La web y las teselas se sirven como archivos estáticos.
const LAT = 40.4936, LON = -3.5668;
const UA = { 'User-Agent': 'tiny-barajas (github.com/ECVGG)' };
const memory = new Map();

async function get(url, ttl) {
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(6000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': ttl, '300-599': 0 } } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  const t = await r.text();
  return t ? JSON.parse(t) : null;
}

let lastAircraft = null;
// airplanes.live y adsb.lol van primero: adsb.fi (uso personal/no comercial) es el que más falla o se satura.
async function aircraft() {
  let error;
  for (const url of [
    `https://api.airplanes.live/v2/point/${LAT}/${LON}/25`,
    `https://api.adsb.lol/v2/point/${LAT}/${LON}/25`,
    `https://opendata.adsb.fi/api/v3/lat/${LAT}/lon/${LON}/dist/25`,
  ]) {
    try {
      const d = await get(url, 3);
      const ac = d?.ac || d?.aircraft;
      if (Array.isArray(ac)) { lastAircraft = { t: Date.now(), d: { ac } }; return { ac }; }
      error = new Error('respuesta no válida');
    } catch (e) { error = e; }
  }
  // Si las tres fallan a la vez, se sigue mostrando el último dato bueno durante 90 s en vez de cortar.
  if (lastAircraft && Date.now() - lastAircraft.t < 90000) return lastAircraft.d;
  throw error;
}

// Comparte cada respuesta entre visitantes durante unos segundos.
function cached(key, ms, load) {
  const hit = memory.get(key);
  if (hit && Date.now() - hit.t < ms) return hit.p;
  if (memory.size > 500) memory.clear();
  const p = load();
  memory.set(key, { t: Date.now(), p });
  p.catch(() => memory.delete(key));
  return p;
}

export default {
  async fetch(request) {
    const [, root, name, arg] = new URL(request.url).pathname.split('/');
    const json = (body, status = 200) => Response.json(body, { status });
    if (root !== 'api') return new Response('No encontrado', { status: 404 });
    try {
      if (name === 'aircraft') return json({ demo: false, data: await cached('ac', 2500, aircraft) });
      if (name === 'metar') return json({ demo: false, data: await cached('metar', 300000, () => get('https://aviationweather.gov/api/data/metar?ids=LEMD&format=json', 300)) });
      if (name === 'route' && /^[A-Z0-9]{3,8}$/.test(arg || ''))
        return json({ demo: false, data: await cached('r' + arg, 3600000, () => get(`https://api.adsbdb.com/v0/callsign/${arg}`, 3600)) });
      return json({}, 404);
    } catch (e) {
      console.error(e.message);
      return json({ error: String(e.message || e).slice(0, 120) }, 502);
    }
  },
};

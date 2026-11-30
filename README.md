# Tiny Barajas

Maqueta en vivo de Madrid-Barajas (MAD / LEMD). Autor y colaborador: [ECVGG](https://github.com/ECVGG).
Idea inspirada en [Tiny SFO](https://tinysfo.com) de Eliot Hertenstein; código y dibujos propios.

## Arrancar
Requiere Node 18 o superior. Sin dependencias.

    npm run build-map   # una sola vez: prepara la maqueta para carga rápida
    npm start       # datos reales, http://localhost:3000
    npm run demo    # datos ficticios, sin conexión

La primera carga descarga el mapa de OpenStreetMap por capas y lo guarda en `map-cache-*.json`.

## Datos y condiciones
- Aviones de respaldo: adsb.lol y airplanes.live
- Visor 3D: MapLibre GL JS (desde unpkg)
- Mapa: © colaboradores de OpenStreetMap (ODbL)
- Aviones: [adsb.fi](https://adsb.fi), solo uso personal y no comercial
- Rutas: adsbdb (ruta habitual del indicativo, puede no coincidir con el vuelo de hoy)
- METAR: aviationweather.gov

La licencia MIT cubre el código, no los datos.

## Pendiente
Puertas y horarios de Aena, Metro L8 y Cercanías, audio ATC, libreas dibujadas.

# Tiny Barajas

Maqueta en vivo de Madrid-Barajas (MAD / LEMD). Autor y colaborador: [ECVGG](https://github.com/ECVGG).

## Arrancar
Requiere Node 18 o superior. Para usarlo en local no hacen falta dependencias.

    npm run build-map   # una sola vez: prepara la maqueta para carga rápida
    npm start       # datos reales, http://localhost:3000
    npm run demo    # datos ficticios, sin conexión

La primera carga descarga el mapa de OpenStreetMap por capas y lo guarda en `map-cache-*.json`.

## Publicar (mapa ya generado)
1. Crea en GitHub, con la cuenta ECVGG, un repositorio vacío llamado `tiny-barajas` (sin README ni licencia).
2. Desde esta carpeta:

        git remote add origin https://github.com/ECVGG/tiny-barajas.git
        git push -u origin main

3. En Cloudflare crea un token de API con la plantilla "Edit Cloudflare Workers" y copia el ID de cuenta.
4. En GitHub: Settings → Secrets and variables → Actions → añade `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID`.
5. Pestaña Actions → "Publicar" → Run workflow. La dirección de la web aparece al final del paso "Publicar en Cloudflare".

Sin los secretos, el flujo genera el mapa y lo deja como artefacto `web`, sin publicar.

## Vista
Cámara fija (sin giro), nubes como límite del mapa y aviones 3D generados por código. Los volúmenes fuera del aeropuerto no se generan.
Cochecitos de tráfico en las carreteras principales y carteles verdes de autovía con su referencia (M-40, A-2...).

## Datos y condiciones
- Ilustración del terreno generada a partir de la ortofoto, con pistas/rodaduras/plataformas trazadas desde el plano (`paint.js`)
- Ortofoto: PNOA (modificada) CC BY 4.0 scne.es (IGN / CNIG), preparada al publicar (`npm run build-imagery`)
- Visor 3D: MapLibre GL JS (desde unpkg)
- Mapa: © colaboradores de OpenStreetMap (ODbL)
- Aviones: [airplanes.live](https://airplanes.live) y [adsb.lol](https://adsb.lol), con [adsb.fi](https://adsb.fi) (uso personal, no comercial) como último recurso
- Rutas: adsbdb (ruta habitual del indicativo, puede no coincidir con el vuelo de hoy)
- METAR: aviationweather.gov

La licencia MIT cubre el código, no los datos.

## Pendiente
Puertas y horarios de Aena, Metro L8 y Cercanías, audio ATC, libreas dibujadas.

# Tiny Barajas — guía de trabajo

Maqueta 3D ilustrada de Madrid-Barajas (LEMD) con MapLibre GL JS. Autor único: ECVGG.

## Reglas
- Commits y push directos a `main`, mensajes cortos en español. Sin líneas `Co-Authored-By` ni otras firmas: solo ECVGG.
- Fidelidad real primero: escala real de edificios, coches y aviones; datos de OSM, ADS-B y METAR. Lo simulado se etiqueta como simulado.
- Carga rápida: nada de dependencias nuevas sin justificar compatibilidad con Cloudflare Workers; usar instancias, caché y niveles de detalle.
- No ampliar el alcance: hacer lo pedido, sin añadidos.

## Cómo trabajar
1. Leer el código afectado antes de editar (`public/map.js` genera la escena; `public/*.js` son las capas).
2. Cambios pequeños y verificables: `node --check`, `fixture.js`/pruebas de escena y una captura renderizada.
3. Informar con honestidad qué se ha verificado y qué no; nunca dar por hecho un despliegue sin mirar `gh run list`.
4. Limitaciones del entorno: sin Overpass ni workers.dev; el mapa real solo se regenera en GitHub Actions.
5. Comandos: `npm run demo` (datos ficticios), `npm start`, `npm run build-map`, `npm run build-heights`.

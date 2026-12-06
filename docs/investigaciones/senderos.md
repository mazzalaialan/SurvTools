# Capa de senderos oficiales y conocidos en el mapa sin conexión

Pedido del dueño (2026-12-06): una capa con los senderos oficiales y conocidos, por ejemplo los del ANPRALE (Área Natural Protegida Río Azul – Lago Escondido, El Bolsón), Bariloche y el Nahuel Huapi, Villa La Angostura, El Chaltén, el Parque Nacional Perito Moreno, Lanín, Los Alerces, Tierra del Fuego, Aconcagua y, en Chile, Torres del Paine y Cerro Castillo. Pendiente 19.

## Fuentes (investigación del agente vikarg-investigador, 2026-12-06)

- **No hay una capa oficial de senderos descargable** que se haya encontrado:
  - **APN:** las páginas por parque (por ejemplo `argentina.gob.ar/senderos-del-parque-nacional-tierra-del-fuego`) traen texto, sin geometría; no hay IDE propia. `sib.gob.ar/api` da 404 y `geonode.ambiente.gob.ar` no respondió.
  - **IGN (WFS `wms.ign.gob.ar/geoserver/ows`):** 192 capas, libre reutilización (Ley 27.275), pero solo caminos (`vial_*`), sin senderos.
  - **datos.gob.ar:** límites de áreas protegidas (CC BY 4.0), sin senderos; «senderos» da 0 resultados.
  - **Chile:** nada oficial descargable (Sendero de Chile no publica una traza continua). Perú, Brasil, Uruguay, las IDE provinciales y el Club Andino Bariloche quedan sin revisar.
  - **Wikiloc y AllTrails: no** (tracks de sus autores; términos restrictivos).
- **La base es OpenStreetMap** (ODbL, el mismo crédito que el mapa): rutas `route=hiking` y `route=foot`, `highway=path` con nombre u operador, y cualquier sendero con `sac_scale` o `trail_visibility`.
- **«Oficial» en OSM es solo un indicio:** `operator` con un organismo público (APN, CONAF…) o `network=lwn/rwn/nwn/iwn` en la ruta. La app lo muestra como «operador declarado en OSM», nunca como dato oficial.
- **Pedido formal sugerido** (desde `contacto.vikarg@gmail.com`, lo decide el dueño): los tracks de los senderos de la APN y de los parques con huecos.

## Medición con los extractos de Geofabrik (2026-12-06)

Se arma con `tools/trails/build.mjs` (osmium; sin Overpass, que estaba saturado):

| País | Senderos | km | Con operador público | Rutas señalizadas | Peso (JSON / gzip) |
|---|---|---|---|---|---|
| Chile (extracto del 2026-12-04) | 2.801 | 11.340 | 71 (CONAF) | 268 | 3,2 MB / 0,8 MB |

Torres del Paine: 40 senderos (La Ruta del W, Circuito O, Mirador Grey, Glaciar Puma…).

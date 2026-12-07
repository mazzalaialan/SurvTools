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

Primera medición, sin recorte por frontera ni filtro urbano (osmium sobre el extracto; sin Overpass, que estaba saturado):

| País | Senderos | km | Con operador público | Rutas señalizadas | Peso (JSON / gzip) |
|---|---|---|---|---|---|
| Chile (extracto del 2026-12-04) | 2.801 | 11.340 | 71 (CONAF) | 268 | 3,2 MB / 0,8 MB |

Torres del Paine: 40 senderos (La Ruta del W, Circuito O, Mirador Grey, Glaciar Puma…).

Con el recorte por frontera (el mismo de producción) y sin el ruido urbano (circuitos aeróbicos, bicisendas, tramos de menos de 300 m sin dificultad de montaña):

| País | Senderos | km | Operador público | Rutas | Archivo |
|---|---|---|---|---|---|
| Argentina (extracto del 2026-12-05) | 2.397 | 5.669 | 5 | 82 | `trails-AR.json`, 1,8 MB (0,5 MB comprimido) |
| Chile (extracto del 2026-12-04) | 2.160 | 10.699 | 70 | 248 | `trails-CL.json`, 3,0 MB (0,8 MB comprimido) |

Cobertura de las zonas pedidas (Argentina, antes del recorte): ANPRALE 15 senderos (Cajón del Azul, Piltriquitrón, Cerro Lindo, Dedo Gordo), Bariloche y Nahuel Huapi 170, El Chaltén 136 (Laguna de los Tres, Laguna Torre, Pliegue Tumbado), Villa La Angostura 37 (Arrayanes, Cajón Negro, Huella Andina), Aconcagua 57, PN Perito Moreno 6 (el más flojo: Circuito Azara).

## Cómo quedó (etapa 1, 2026-12-06)

- **Datos:** `tools/osm-index/trails.mjs` (OPL de osmium → GeoJSON) y los pasos en `tools/osm-index/countries.sh`, que en producción corre dos veces por mes con el extracto de Sudamérica (`server/src/maps/update-maps.sh`); `server/src/data/update-data.sh` pasa `trails-AR.json` y `trails-CL.json` a los paquetes. Un sendero que cruza la frontera queda partido (cada país con sus tramos y el mismo id) y la app lo junta.
- **App:** vienen con los datos del país (Argentina y Chile bajan los dos). Capa «Senderos» en el mapa sin conexión, prendida por defecto y también en el menú de pantalla completa: cobre = operador público en OSM, amarillo = ruta señalizada, punteado = sendero; nombre a lo largo desde el zoom 12. Al tocar uno, su ficha (tipo, operador, dificultad SAC, visibilidad de la huella y km) con la aclaración de que no es información oficial y el crédito de OSM.

**Seguir un sendero (2026-12-06):** «Seguir este sendero» en la ficha lo convierte en un track (`app/src/modules/maps/trailTrack.ts`): encadena los tramos de OSM, que vienen sueltos y en cualquier sentido, sigue el recorrido continuo más largo (los ramales que no empalman quedan afuera, y lo dice la descripción del track), toma las alturas del relieve guardado si la zona está bajada y abre la pantalla de seguimiento de siempre. Queda en Tracks con el enlace a OSM; seguirlo otra vez reemplaza el mismo track.

**Senderos partidos o sueltos (2026-12-06, aviso del dueño en el ANPRALE):** en OSM un sendero suele venir en varios tramos con el nombre escrito distinto («Sendero Cabeza del Indio» y «Cabeza del Indio»), con un tramo del medio sin nombre o con huecos chicos entre tramos. La herramienta ahora:
- junta los tramos por conexión y nombre normalizado (sin tildes, mayúsculas ni la palabra genérica del principio);
- suma al sendero las cadenas de path sin nombre que lo tocan a él solo;
- une partes del mismo nombre separadas por hasta 300 m;
- suma a una ruta (relación) los tramos de su mismo nombre que están pegados a ella.

Al seguirlo, la app arma la red uniendo los empalmes en T (25 m) y cruzando en recta los huecos de hasta 300 m (`BRIDGE_M` en `trailRoute.ts`). Además se corrigió un redondeo (los tramos de dos puntos no se redondeaban y los nodos compartidos quedaban a medio metro): partía La Ruta del W en 52 pedazos.

Revisión por zona después del arreglo: ANPRALE (22 con nombre), Bariloche (83), El Chaltén (16), Villa La Angostura (23), Aconcagua (9), Perito Moreno (4), Los Alerces (15), Tierra del Fuego (12) y Torres del Paine (17) quedaron todos enteros. Siguen partidos solo los recorridos largos con huecos reales en OSM: el Sendero de Chile cerca del Lanín (7 partes) y la sección 33 del Greater Patagonian Trail. Los nombres repetidos que quedan (Cerro López, Laguna Llum, Laguna Escondida) están a 500–900 m, así que son senderos distintos. Datos nuevos: Argentina 2.854 senderos y 7.185 km (0,5 MB comprimido); Chile 2.425 senderos y 11.266 km (0,8 MB).

## Falta

- **Los demás países, hechos el 2026-12-07:** Uruguay, Paraguay, Bolivia, Perú y Brasil por sector, con el extracto de Sudamérica del 2026-11-03. Cantidades y pesos, y cómo sumar otro país, en `docs/investigaciones/buscador-geografia.md` (van juntos con los cerros y lagos del buscador). Perú es el grande (8,8 MB, 1,8 MB comprimido) por los caminos rurales andinos con `sac_scale`.
- Verlo con datos reales en el celular (El Chaltén, Bariloche, ANPRALE).
- El pedido formal a la APN por los tracks oficiales, si el dueño quiere.
- En el tema rojo, operador público y ruta señalizada se ven del mismo color (los dos con trazo continuo).

# Buscador del mapa: cerros, volcanes, pasos, glaciares y lagos (pendiente 20, etapa b)

Pedido del dueño (2026-12-07): que «Buscar» del mapa sin conexión encuentre cerros, lagos, glaciares y pasos, primero de Argentina y Chile y
después de los demás países. Antes (etapas a y a2) el buscador solo tenía localidades, parques, refugios, senderos, emergencias, calles y cruces.

## Fuente

- **OpenStreetMap** (ODbL, el mismo crédito que el mapa y los senderos: «© colaboradores de OpenStreetMap»). Etiquetas:
  - cerro: `natural=peak`; volcán: `natural=volcano` (con `ele` si viene);
  - paso: `mountain_pass=yes` (nodo o el camino sobre la ruta) y `natural=saddle` (portezuelos, abras);
  - glaciar: `natural=glacier`; lago: `natural=water` con `water=lake`, `reservoir`, `lagoon`, `pond`, `oxbow` o sin `water` (se dejan
    afuera ríos, canales y piletas: `water=river`, `canal`, `stream`, `wastewater`…).
  - Solo con `name`.
- **Por qué no una fuente oficial:** no hay un nomenclátor abierto que junte todo. Quedan anotadas para una etapa futura (sin revisar la
  licencia a fondo): el **IGN** (WFS `wms.ign.gob.ar/geoserver/ows`, libre reutilización por Ley 27.275, tiene capas de orografía e
  hidrografía), el **Inventario Nacional de Glaciares** (IANIGLA, 16.968 glaciares de Argentina, sin nombre la mayoría) y en Chile el
  **Inventario de Glaciares de la DGA** y los pasos fronterizos de la Dirección de Fronteras y Límites. Servirían para validar alturas o
  sumar glaciares sin nombre, no para reemplazar a OSM en el buscador.

## Medición (extractos de Geofabrik: Argentina 2026-12-05, Chile 2026-12-05; recorte por la frontera de OSM)

| País | Cerros | Volcanes | Pasos | Glaciares | Lagos | Total | `geo-XX.json` | gzip |
|---|---|---|---|---|---|---|---|---|
| Argentina | 6.190 | 86 | 539 | 141 | 2.726 | 9.682 | 617 KB | 205 KB |
| Chile | 4.723 | 241 | 317 | 229 | 1.496 | 7.006 | 435 KB | 144 KB |

Antes del recorte y de juntar duplicados: AR 6.553 cerros con nombre, 108 volcanes, 84 + 605 pasos y portezuelos, 170 glaciares; CL 5.394,
251, 117 + 472 y 273. Los de la frontera (Lanín, Ojos del Salado, Perito Moreno, Samoré) quedan en los dos países y la app los junta.

Pruebas a ojo: Aconcagua (6.961 m), Lanín (3.776 m), Ojos del Salado (6.891 m), Osorno, Villarrica, Glaciar Perito Moreno, Glaciar Grey, Lago
Nahuel Huapi, Lago Todos los Santos; pasos Cardenal Samoré, Pehuenche, Pino Hachado, Mamuil Malal, Agua Negra y Sico.

**Huecos conocidos:** algunos pasos internacionales grandes no están como paso en OSM sino como aduana (`barrier=border_control`) o solo
como nombre de la ruta: **Cristo Redentor / Los Libertadores** (sale «Pico del Cristo Redentor»), **Jama**. Para cubrirlos, una etapa
futura puede sumar la lista oficial de pasos internacionales (Argentina: Ministerio de Seguridad, `argentina.gob.ar/seguridad/pasosinternacionales`;
Chile: `pasosfronterizos.gov.cl`), revisando licencia y formato.

## Formato del paquete

`geo-<PAÍS>.json` (tools/osm-index/features.mjs):

```json
{ "country": "AR", "generatedAt": "2026-12-07", "osmDate": "2026-12-05", "license": "© colaboradores de OpenStreetMap (ODbL)",
  "items": [["Cerro Aconcagua", "peak", -32.65315, -70.01196, 6961], ["Lago Nahuel Huapi", "lake", -40.92, -71.49, null, [s, w, n, e]]] }
```

`[nombre, clase, lat, lon, altura?, caja?]`. La caja es la de los glaciares y lagos (para encuadrarlos al tocarlos). Un mismo lago partido en
varios polígonos con el mismo nombre queda una vez (por nombre y clase en ~2 km, el de caja más grande).

## Cómo se arma

- **Producción:** `tools/osm-index/countries.sh` (lo corre `server/src/maps/update-maps.sh` con el extracto de Sudamérica) filtra, recorta
  por la frontera y deja `deploy/osm/countries/geo-<PAÍS>.json`; `server/src/data/update-data.sh` lo pasa a `data-packs` (igual que los
  senderos). Hasta la primera corrida quedan los del repo (`app/public/data/geo-AR.json` y `geo-CL.json`).
- **A mano:** los comandos están en el encabezado de `features.mjs`.

## En la app

- Va con el paquete del país (`countryFiles`); Argentina y Chile bajan los dos, por la cordillera (como los senderos y los parques de Chile).
- En «Buscar»: tipos nuevos `peak`, `volcano` (los dos con la altura), `pass`, `glacier` y `lake` (`app/src/modules/maps/geoFeatures.ts` y
  `search.ts`). Al tocar, un cerro o paso va al punto; un glaciar o lago se encuadra con la marca en el centro de su caja (en un lago con
  forma rara, como el Nahuel Huapi, ese centro puede caer en la costa: si molesta, guardar en la herramienta un punto interior).
- La palabra de la clase al principio («Cerro», «Volcán», «Lago», «Glaciar», «Paso»…) no cuenta al comparar: «aconcagua» es el nombre exacto
  del «Cerro Aconcagua» y va antes que el «Cerro Aconcagua Sur». Solo en estas clases: «Lago Puelo» también es una localidad.

## Para los demás países (Uruguay, Paraguay, Bolivia, Perú y Brasil)

Lo que hay que hacer, en orden, cuando se sumen (igual para los senderos, pendiente 19):

1. **Medir** con el extracto de Sudamérica (`deploy/osm/`, o bajar `south-america-latest.osm.pbf` de Geofabrik): correr `countries.sh` con
   los países; para Brasil, `tools/osm-index/brazil.sh` (por sector). Anotar acá cantidades y peso, y en `senderos.md` lo de los senderos.
2. **Herramienta:** `countries.sh` ya recorre `AR CL UY BO PE PY`; los `geo-*` y `trails-*` salen para todos. Para Brasil, sumar el mismo
   paso en `brazil.sh` con la frontera de cada sector (`border-BR-<sector>.geojson`) y archivos `geo-BR-<sector>.json`.
3. **Servidor:** sumar los nombres a la lista de `server/src/routes/data.ts` y al bucle de `server/src/data/update-data.sh`; prueba en
   `server/test/data.test.ts`.
4. **App:** `GEO_FILES` / `TRAIL_FILES`, `countryFiles` (Brasil: `sectorFiles` en `modules/emergency/sectors.ts`) y `data-sizes.json`.
   Bolivia y Perú comparten la cordillera con Chile: decidir si bajan también los vecinos (hoy solo AR↔CL).
5. **Pruebas:** unitarias con una muestra real y la e2e del buscador.

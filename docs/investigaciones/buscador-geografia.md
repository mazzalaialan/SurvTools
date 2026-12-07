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
como nombre de la ruta: **Cristo Redentor / Los Libertadores** (sale «Pico del Cristo Redentor»), **Jama**.

**Rellenado el 2026-12-07** con el listado oficial del Ministerio de Seguridad Nacional (el que usa su mapa
`argentina.gob.ar/seguridad/pasosinternacionales`; JSON en `/seguridad/pasosinternacionales/listado`; CC BY 4.0, aviso del pie del sitio):
155 pasos de Argentina con Chile (75), Paraguay (39), Brasil (22), Uruguay (14) y Bolivia (5), terrestres y fluviales. Lo arma
`tools/emergency-data/passes-ar.mjs` en `app/public/data/passes-AR.json` (9 KB, mismo formato que `geo-<zona>.json`; el servidor lo rehace
cada mes en update-data.sh). Lo bajan Argentina y sus cinco vecinos. El nombre queda «Paso » + el oficial («Paso Jama»; «Sistema Cristo
Redentor» → «Paso Cristo Redentor»). La ubicación es la del Ministerio (en general el complejo fronterizo o el puente): si OSM ya tiene un
paso con el mismo nombre a menos de ~40 km (Cardenal Samoré, a 11 km), queda solo el de OSM (`mergeGeoPacks`). El listado también trae
el estado (abierto o cerrado) y los horarios del día: no se guardan, porque cambian. Desde el mismo día el
servidor da ese estado en vivo (`GET /api/passes/status`, `server/src/routes/passes.ts`, 10 minutos) y el buscador muestra «Abierto ahora»
o «Cerrado ahora» al lado del paso cuando hay conexión (`app/src/modules/maps/passStatus.ts`); sin conexión, el paso sale igual, sin estado.

Chile con Perú y Bolivia: `passes-CL.json` (5 complejos de la Unidad de Pasos Fronterizos con la ubicación de su aduana en OSM; ver
FUENTES-DE-DATOS). Chile no publica el estado. Brasil (Receita Federal, 19) y Perú (Migraciones, 6) con los demás vecinos: `passes-BR.json` y `passes-PE.json`
(ver FUENTES-DE-DATOS). Paraguay con Bolivia: Mayor Infante Rivarola (Migraciones de Paraguay), `passes-PY.json`. Con eso están todas las fronteras
entre los países de la app.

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

## Los demás países (hecho el 2026-12-07, con los senderos del punto 19)

Medido y armado con el extracto de Sudamérica de producción (Geofabrik del **2026-11-03**; la corrida mensual lo actualiza), recortado con
la frontera de OSM de cada país y, en Brasil, con la de los estados de cada sector (igual que el resto de los datos de Brasil):

| Zona | Cerros | Volcanes | Pasos | Glaciares | Lagos | `geo` (gzip) | Senderos | km | `trails` (gzip) |
|---|---|---|---|---|---|---|---|---|---|
| Uruguay | 749 | 0 | 8 | 0 | 79 | 46 KB (14) | 434 | 308 | 112 KB (21) |
| Paraguay | 245 | 0 | 0 | 0 | 152 | 26 KB (9) | 112 | 1.372 | 138 KB (28) |
| Bolivia | 1.891 | 56 | 66 | 23 | 1.539 | 244 KB (79) | 1.490 | 3.372 | 1,0 MB (236) |
| Perú | 2.075 | 36 | 145 | 44 | 3.041 | 387 KB (127) | 19.636 | 20.162 | 8,8 MB (1,8 MB) |
| BR Sul | 1.301 | 0 | 1 | 0 | 991 | 158 KB (52) | 1.473 | 2.716 | 1,0 MB (234) |
| BR Sudeste | 3.021 | 3 | 55 | 2 | 2.238 | 373 KB (121) | 3.810 | 6.694 | 2,7 MB (647) |
| BR Centro-Oeste | 116 | 0 | 0 | 0 | 555 | 59 KB (20) | 551 | 5.102 | 723 KB (174) |
| BR Nordeste | 1.944 | 1 | 2 | 2 | 4.686 | 526 KB (172) | 1.892 | 1.790 | 760 KB (168) |
| BR Norte | 215 | 1 | 1 | 0 | 586 | 63 KB (23) | 748 | 392 | 206 KB (41) |

- **Perú es el grande:** 17.355 de sus senderos son caminos rurales andinos sin nombre etiquetados `sac_scale=hiking` en OSM (13.672 km).
  Se dejan todos (son huellas reales y sin conexión sirven ahí). Si pesa demasiado, la alternativa es dejar solo los que tienen nombre,
  las rutas y los de SAC 2 o más (bajaría a ~1,5 MB); lo decide el dueño.
- Pruebas a ojo: Huascarán Norte (6.768 m), Misti, Sajama (6.542 m), Illimani, Lago Titicaca (queda una vez aunque está en PE y BO), Pão de
  Açúcar, Pico da Bandeira, Agulhas Negras, Laguna Merín.
- Brasil va **por sector** (`trails-BR-<sector>.json`, `geo-BR-<sector>.json`): bajan y se borran con el sector (`sectorPackFiles`).

## Cómo está armado para todos los países

1. **Herramientas:** `countries.sh` hace senderos y `geo` de `AR CL UY BO PE PY`; `brazil.sh`, de cada sector (al preparar filtra senderos y
   accidentes del extracto en una sola pasada; al armar recorta con el contorno de los estados).
2. **Servidor:** `DATA_FILES` (`server/src/routes/data.ts`) sirve `trails-` y `geo-` de cada país y sector; `update-data.sh` los pasa de
   `deploy/osm/countries/` a `data-packs`.
3. **App:** `app/src/modules/maps/packAreas.ts` dice qué zonas baja cada país (AR y CL las dos; Brasil sus sectores; el resto la suya);
   `countryFiles` las suma si hay archivo. Para sumar un país nuevo (Ecuador, Colombia…): su frontera en `countries.sh`, la zona en
   `PACK_AREAS` y en `SERVICE_COUNTRIES` del servidor, y `npm run data-sizes`.
4. **Pendiente posible:** que Bolivia y Perú bajen también los de Chile (y al revés) por la cordillera; hoy solo AR↔CL.

# Grafo de calles para rutas en auto sin conexión (punto 24)

Arma, por zona, el grafo que baja el teléfono para calcular rutas en auto sin red. Plan y decisiones: `docs/PENDIENTES-HISTORICO.md`, «Rutas en auto sin conexión: plan».

```sh
sh tools/route-graph/routes.sh <extracto.osm.pbf> <carpeta-de-salida> [AMBA]
node --test tools/route-graph/build.test.mjs
```

- Necesita solo Docker (la imagen `vikarg-osmium` de `tools/osm-index` y `node:26-alpine`), como `streets.sh`.
- `zone.mjs` arma el contorno de la zona con los límites de OSM. **AMBA** es la Ciudad de Buenos Aires (AR-C) más los 24 partidos del conurbano del INDEC.
- `build.mjs` lee el OPL de la zona y escribe el binario (formato al principio del archivo):
  - Nodos: cruces y extremos de calle.
  - Aristas: tramos con largo, velocidad promedio por clase (la `maxspeed` solo la baja), mano única y forma.
  - Giros prohibidos u obligatorios por un nodo. Los que pasan por una calle (`via` = camino) se descartan por ahora.
  - Queda solo la componente conexa más grande.
  - Marcas de cada tramo (`flags`): bits 0 a 3 la clase, bit 4 mano única, **bit 5 rotonda** (`junction=roundabout` o `circular`) y **bit 6 ramal** (`*_link`), para decir «en la rotonda, tomá la tercera salida» y «mantenete a la derecha hacia…».
  - **Carriles y carteles (2026-12-14, sin cambiar la versión: las apps anteriores los ignoran):** van **al final de los nombres de calle**, como entradas que empiezan con `\x01`: `\x01estado\tturn:lanes\tdestination:lanes\tdestino`, donde `estado` es `2e` (de `from` a `to`) o `2e+1` (al revés). Los carriles van en el tramo con que la calle llega a su fin (donde está el cruce); el cartel (`destination`, o `destination:street` o `destination:ref`), en el primer tramo de la rama. En una de doble mano se leen los sufijos `:forward` y `:backward`.
  - **Semáforos (2026-12-14, también sin cambiar la versión):** después de los carriles, entradas `\x02lat\tlon` (millonésimas de grado) de cada `highway=traffic_signals`, una vez por lugar. La app muestra el próximo sobre la ruta a menos de 250 m (`lightsAlong` en `search.ts`, sobre la línea, a 1 m).
  - Versión 2 del formato (2026-12-14): el nombre de cada calle (`name`, o `ref` si falta; cada nombre una sola vez), la máxima cargada en OSM (para mostrarla al manejar) y los radares de velocidad (`highway=speed_camera`, con su `maxspeed`). La app sigue leyendo la versión 1.
- **Zonas (2026-12-14):** `AMBA`, cada provincia por su código ISO sin «AR-» (Buenos Aires, `B`, lleva la Ciudad adentro) y `RED`, la red vial del país (autopistas, rutas y avenidas principales y secundarias con sus accesos). `ALL` las arma todas en una corrida. La app une en el worker todo lo bajado (`mergeRouteGraphs` en `graph.ts`, por los cruces con las mismas coordenadas) y de la red toma solo lo que queda fuera de las zonas detalladas: con AMBA y la red se puede ir de Hurlingham a Mendoza por la ruta 7. **Todas las zonas tienen que salir del mismo extracto** (si no, los cruces no coinciden).
- Salida: `routes/routes-AR-<ZONA>.bin` y `routes/routes-AR.json` (la lista, como `streets-AR.json`).

Corrida del 2026-12-13 (OSM del 2026-12-05), 28 s:

| Zona | Nodos | Tramos | Km | Giros | Peso | gzip | brotli |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AMBA | 221.253 | 351.723 | 34.667 | 5.004 | 10,1 MB | 4,8 MB | 3,5 MB |

Giros descartados: 204 por calle, 60 con miembros raros y 67 fuera de la zona. Las rutas de prueba (con Dijkstra, sin ajustar el punto a la calle) dan tiempos razonables: Obelisco → Ezeiza 26 min y 32 km; Quilmes → Moreno 49 min y 60 km.

**Para la etapa 2:** ajustar el punto a una calle a la que se pueda llegar, no al nodo más cercano. Por ejemplo, Aeroparque cae en la mano sur de la costanera y la ruta pasa de largo hasta el retorno.

Corrida del 2026-12-14 (Argentina de Geofabrik del 2026-12-06, `ALL`): red 13,2 MB (110 mil km, 1.182 radares; gzip 8,5), AMBA 12,1, Buenos Aires con la Ciudad 33,4, Córdoba 16,7, Chubut 13,2, Misiones 11,5 y el resto de 1,1 (Tierra del Fuego) a 9,8 MB. Hurlingham → Mendoza capital con AMBA y la red: 1.043 km por Acceso Oeste, ruta 6 y ruta nacional 7, en 1 s en la PC (unión de los dos grafos 1,3 s). Las velocidades por clase son de ciudad (una primaria a 45 km/h); la app las sube en ruta al leer el paquete (`roadSpeeds` en `app/src/modules/maps/routing/graph.ts`, según la máxima cargada o el largo del tramo): ese viaje pasó de 14,9 h a 11,1 h.

En noviembre (experimento ya borrado), Argentina entera daba 58 MB con brotli: por eso se baja por zona.

Datos © colaboradores de OpenStreetMap, ODbL.

## En el servidor

`server/src/maps/update-maps.sh` corre `routes.sh` con el extracto de Sudamérica si `deploy/osm/routes/routes-AR.json` tiene más de 90 días (o con `ROUTES_FORCE=1`). `server/src/data/update-data.sh` copia los `.bin` (si empiezan con `VKRG` y no son mucho más chicos que los anteriores) y la lista a los paquetes. `GET /api/data/routes-AR-AMBA.bin` los manda comprimidos con gzip.

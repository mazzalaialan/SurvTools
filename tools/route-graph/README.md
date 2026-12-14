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
  - Versión 2 del formato (2026-12-14): el nombre de cada calle (`name`, o `ref` si falta; cada nombre una sola vez), la máxima cargada en OSM (para mostrarla al manejar) y los radares de velocidad (`highway=speed_camera`, con su `maxspeed`). La app sigue leyendo la versión 1.
- Salida: `routes/routes-AR-<ZONA>.bin` y `routes/routes-AR.json` (la lista, como `streets-AR.json`).

Corrida del 2026-12-13 (OSM del 2026-12-05), 28 s:

| Zona | Nodos | Tramos | Km | Giros | Peso | gzip | brotli |
| --- | --- | --- | --- | --- | --- | --- | --- |
| AMBA | 221.253 | 351.723 | 34.667 | 5.004 | 10,1 MB | 4,8 MB | 3,5 MB |

Giros descartados: 204 por calle, 60 con miembros raros y 67 fuera de la zona. Las rutas de prueba (con Dijkstra, sin ajustar el punto a la calle) dan tiempos razonables: Obelisco → Ezeiza 26 min y 32 km; Quilmes → Moreno 49 min y 60 km.

**Para la etapa 2:** ajustar el punto a una calle a la que se pueda llegar, no al nodo más cercano. Por ejemplo, Aeroparque cae en la mano sur de la costanera y la ruta pasa de largo hasta el retorno.

En noviembre (experimento ya borrado), Argentina entera daba 58 MB con brotli: por eso se baja por zona.

Datos © colaboradores de OpenStreetMap, ODbL.

## En el servidor

`server/src/maps/update-maps.sh` corre `routes.sh` con el extracto de Sudamérica si `deploy/osm/routes/routes-AR.json` tiene más de 90 días (o con `ROUTES_FORCE=1`). `server/src/data/update-data.sh` copia los `.bin` (si empiezan con `VKRG` y no son mucho más chicos que los anteriores) y la lista a los paquetes. `GET /api/data/routes-AR-AMBA.bin` los manda comprimidos con gzip.

# Datos de pesca (`app/public/data/fish-AR.json`)

Ver `docs/PESCA.md`. Los pasos, con la carpeta de trabajo `~/vikarg-fishing-work/` (fuera del repo: fuentes descargadas, transcripción del
reglamento y la tabla de carnadas):

1. `sh tools/fishing-data/prepare.sh <argentina-latest.osm.pbf de Geofabrik> ~/vikarg-fishing-work/osm`: ríos, lagos, presas, puentes y
   lugares con nombre de la Patagonia (osmium).
2. `node tools/fishing-data/locate.mjs ~/vikarg-fishing-work/osm ~/vikarg-fishing-work/ambientes.json <Jurisdicción> ~/vikarg-fishing-work/geo-<Jurisdicción>.json`:
   ubica cada tramo. Los ríos y lagos enteros salen solos por el nombre; las zonas se cortan con los puntos de `cuts.json` (confluencia,
   lago, presa, primer puente, distancia por el cauce, lugar con nombre o coordenada). Informa lo que no encontró.
3. `node tools/fishing-data/build.mjs ~/vikarg-fishing-work <Jurisdicción>[,<Jurisdicción>…]`: arma el paquete (modalidad, temporada,
   cupo y devolución leídos del texto del tramo; el texto literal va siempre en `notes`), y después `npm run data-sizes` en `app/`.
   Se escribe partido (`split.mjs`): el catálogo común de peces `fish-especies.json` (ficha, foto, carnadas) y el paquete del país
   `fish-AR.json` (tramos, normas, permisos y, por pez, los nombres locales y si es nativo). Los crustáceos y moluscos usan la ficha y la
   foto de Fauna (`fauna-especies.json`, `public/fauna/<id>.webp`): hay que armar Fauna antes. Un paquete de la forma vieja se parte con
   `node tools/fishing-data/split.mjs`.
4. Fichas de peces que no están en Argentina (Chile: `fichas-cl.json`, fotos en `public/fish/`, créditos en `images.json`): las suma al
   catálogo común `extra-species.mjs`, también al rearmar Argentina; para sumarlas sin rearmar Argentina, `node tools/fishing-data/extra-species.mjs`.

5. **Chile** (`fish-CL.json`): `build-cl.mjs` con la transcripción de `chile/continental.json`; pasos en su encabezado (`ambientes`, `locate`,
   `build`). Qué peces hay en cada región sale de `chile/presencia-gbif.json` (GBIF). Plan y decisiones: `docs/investigaciones/chile-pesca.md`.

Licencias: reglamento sin licencia declarada (atribución); OpenStreetMap ODbL; dieta de FishBase CC BY-NC (se usa mientras la app sea
gratuita). Las carnadas son una tabla propia, orientativa.

## Litoral

Los ríos y lagunas del Litoral no salen de un reglamento por ambiente (cada provincia regula por especie), así que la lista está a mano en
`litoral-waters.json` (copia de `~/vikarg-fishing-work/litoral/ambientes.json`): cada ambiente con las jurisdicciones que rigen en él
(los ríos de borde, como el Paraná, en tramos compartidos por las dos provincias de cada orilla; el río Uruguay desde el Cuareim, de la
CARU). Extracto: `prepare.sh <pbf> ~/vikarg-fishing-work/osm-litoral -62.9,-38.6,-53.5,-21.9`; ubicación:
`locate.mjs ~/vikarg-fishing-work/osm-litoral ~/vikarg-fishing-work/litoral/ambientes.json Litoral ~/vikarg-fishing-work/geo-Litoral.json`.
Los cortes del Paraná van por coordenada (los nombres «arroyo del Medio» y «Guayquiraró» se repiten en otros arroyos) y con `gapM`
(el Paraná está dibujado en pedazos con huecos entre islas).

**Río de la Plata costero:** OSM lo tiene como costa de mar (`natural=coastline`), no como agua. La línea se arma con la costa entre San Isidro y Punta Rasa (camino más corto sobre los tramos de costa, simplificado a 150 m) y se guarda en `~/vikarg-fishing-work/litoral/rio-de-la-plata-costa.json`; en `cuts.json` va como `line`.

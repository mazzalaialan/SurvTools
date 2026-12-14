#!/bin/sh
# Grafo de calles para rutas en auto sin conexión (punto 24, etapa 1), por zona. Descarga opcional («Rutas en auto»).
#   sh tools/route-graph/routes.sh <extracto.osm.pbf> <carpeta-de-salida> [AMBA]
# Zonas: RED (la red vial principal de todo el país, para unir zonas), AMBA o el código de una provincia sin «AR-» (B, X, M…; lista en zone.mjs; ALL = todas).
# Deja <salida>/routes/routes-AR-<ZONA>.bin (formato en build.mjs) y routes-AR.json con la lista (nombre, peso y fecha de OSM).
# Usa osmium y Node en Docker, como tools/osm-index/streets.sh. Datos © colaboradores de OpenStreetMap, ODbL.
set -eu

PBF=$(readlink -f "${1:?Uso: routes.sh extracto.osm.pbf carpeta-de-salida [AMBA]}")
OUT=$(mkdir -p "$2/routes" && cd "$2/routes" && pwd)
shift 2
ZONES=${*:-AMBA}
[ "$ZONES" = ALL ] && ZONES="RED AMBA B K H U X W E P Y L F M N Q R A J D Z S G V T"
HERE=$(cd "$(dirname "$0")" && pwd)
WORK="$OUT/work"
mkdir -p "$WORK"
SRC_DIR=$(dirname "$PBF")
SRC_NAME=$(basename "$PBF")

docker build -q -t vikarg-osmium "$HERE/../osm-index" >/dev/null
osm() { docker run --rm -v "$SRC_DIR:/in:ro" -v "$WORK:/w" -w /w vikarg-osmium "$@"; }
jsnode() { docker run --rm -i -v "$HERE:/t:ro" -v "$WORK:/w" node:26-alpine node "$@"; }

echo "filtrando calles, giros prohibidos, radares, semáforos y límites"
# Todas las clases que puede usar un auto (el filtro fino, acceso y mano, lo hace build.mjs), las relaciones de giro y los radares de
# velocidad y los semáforos (para avisar al manejar).
osm tags-filter "/in/$SRC_NAME" \
  w/highway=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link,tertiary,tertiary_link,unclassified,residential,living_street,service,track \
  r/type=restriction n/highway=speed_camera,traffic_signals -o hw.pbf --overwrite
# La red del país: solo autopistas, rutas y avenidas principales y secundarias (con sus accesos), para viajar entre zonas.
osm tags-filter hw.pbf w/highway=motorway,motorway_link,trunk,trunk_link,primary,primary_link,secondary,secondary_link \
  r/type=restriction n/highway=speed_camera,traffic_signals -o hw-RED.pbf --overwrite
osm tags-filter "/in/$SRC_NAME" r/admin_level=4,5 -o adm.pbf --overwrite
osm export adm.pbf -f geojsonseq --add-unique-id=type_id --geometry-types=polygon -o adm.geojsonseq --overwrite
OSM_DATE=$(osm fileinfo -g header.option.osmosis_replication_timestamp "/in/$SRC_NAME" | cut -c1-10)
[ -n "$OSM_DATE" ] || OSM_DATE=$(osm fileinfo -g header.option.timestamp "/in/$SRC_NAME" | cut -c1-10)

list=""
for zone in $ZONES; do
  echo "$zone: recorte"
  jsnode /t/zone.mjs "$zone" < "$WORK/adm.geojsonseq" > "$WORK/zone-$zone.geojson"
  src=hw.pbf
  [ "$zone" = RED ] && src=hw-RED.pbf
  osm extract -p "zone-$zone.geojson" -s complete_ways "$src" -o "zone-$zone.pbf" --overwrite
  osm add-locations-to-ways "zone-$zone.pbf" -o "zone-loc-$zone.pbf" --overwrite
  osm tags-filter "zone-$zone.pbf" n/highway=speed_camera,traffic_signals -o "cams-$zone.pbf" --overwrite
  echo "$zone: grafo"
  { osm cat "zone-loc-$zone.pbf" -t way -t relation -f opl,locations_on_ways=true -o -; osm cat "cams-$zone.pbf" -t node -f opl -o -; } \
    | jsnode --max-old-space-size=6000 /t/build.mjs > "$OUT/routes-AR-$zone.bin.new"
  mv "$OUT/routes-AR-$zone.bin.new" "$OUT/routes-AR-$zone.bin"
  size=$(wc -c < "$OUT/routes-AR-$zone.bin")
  name=$(jsnode /t/zone.mjs --name "$zone")
  list="$list{\"region\":\"AR-$zone\",\"name\":\"$name\",\"file\":\"routes-AR-$zone.bin\",\"bytes\":$size},"
done
# Lista del país: la usa la app para ofrecer la descarga (nombre y peso de cada zona).
printf '{"country":"AR","osmDate":"%s","generatedAt":"%s","license":"ODbL","regions":[%s]}' "$OSM_DATE" "$(date +%F)" "${list%,}" > "$OUT/routes-AR.json"
docker run --rm -v "$WORK:/w" alpine:3.20 sh -c 'rm -rf /w/*'
echo "listo: $(ls "$OUT"/routes-AR-*.bin | wc -l) zonas en $OUT"

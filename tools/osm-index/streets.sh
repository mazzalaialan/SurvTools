#!/bin/sh
# Calles y cruces de calles por provincia o región, para el buscador del mapa sin conexión (pendiente 20, etapa a2). Descarga opcional.
#   sh tools/osm-index/streets.sh <extracto.osm.pbf> <carpeta-de-salida> [AR CL]
# Deja <salida>/streets/streets-<ISO3166-2>.json (uno por provincia o región; formato en streets.mjs) y streets-<PAÍS>.json con la lista.
# Las provincias se recortan con su frontera de OpenStreetMap (relaciones boundary=administrative, admin_level=4, con ISO3166-2 del
# país; en Argentina las 23 provincias y CABA, en Chile las 16 regiones). Un tramo que cruza el límite entra en las dos (complete_ways).
# Usa osmium y Node en Docker, como countries.sh. Datos © colaboradores de OpenStreetMap, ODbL.
set -eu

PBF=$(readlink -f "${1:?Uso: streets.sh extracto.osm.pbf carpeta-de-salida [AR CL]}")
OUT=$(mkdir -p "$2/streets" && cd "$2/streets" && pwd)
shift 2
COUNTRIES=${*:-AR CL}
HERE=$(cd "$(dirname "$0")" && pwd)
WORK="$OUT/work"
mkdir -p "$WORK"
SRC_DIR=$(dirname "$PBF")
SRC_NAME=$(basename "$PBF")

docker build -q -t vikarg-osmium "$HERE" >/dev/null
osm() { docker run --rm -v "$SRC_DIR:/in:ro" -v "$WORK:/w" -w /w vikarg-osmium "$@"; }
jsnode() { docker run --rm -i -v "$HERE:/t:ro" -v "$WORK:/w" node:26-alpine node "$@"; }
clean() { docker run --rm -v "$WORK:/w" alpine:3.20 sh -c 'rm -rf /w/*'; }

echo "filtrando las calles con nombre y las localidades"
# Las mismas clases que streets.mjs (el filtro fino lo hace él); el Y de highway y name se hace filtrando dos veces.
osm tags-filter "/in/$SRC_NAME" \
  w/highway=motorway,trunk,primary,secondary,tertiary,unclassified,residential,living_street,pedestrian,road,service,track \
  -o hw-all.pbf --overwrite
osm tags-filter hw-all.pbf w/name -o hw.pbf --overwrite
osm tags-filter "/in/$SRC_NAME" n/place=city,town,village,suburb,hamlet,locality -o places.pbf --overwrite
osm merge hw.pbf places.pbf -o streets-in.pbf --overwrite
OSM_DATE=$(osm fileinfo -g header.option.osmosis_replication_timestamp "/in/$SRC_NAME" | cut -c1-10)
[ -n "$OSM_DATE" ] || OSM_DATE=$(osm fileinfo -g header.option.timestamp "/in/$SRC_NAME" | cut -c1-10)

echo "buscando las provincias y regiones"
osm tags-filter "/in/$SRC_NAME" r/admin_level=4 -R -o admin4.pbf --overwrite
osm cat admin4.pbf -f opl -o admin4.opl --overwrite

for cc in $COUNTRIES; do
  echo "$cc: fronteras de las provincias"
  ids=$(awk -v re="ISO3166-2=$cc-" '/^r/ && /boundary=administrative/ && $0 ~ re { sub(/^r/, "", $1); print "r" $1 }' "$WORK/admin4.opl" | sort -u)
  [ -n "$ids" ] || { echo "$cc: no hay provincias en el extracto" >&2; exit 1; }
  # shellcheck disable=SC2086
  osm getid -r "/in/$SRC_NAME" $ids -o "admin-$cc.pbf" --overwrite
  osm export "admin-$cc.pbf" -f geojsonseq --add-unique-id=type_id --geometry-types=polygon -o - | jsnode /t/regions.mjs /w "$cc"

  echo "$cc: recorte por provincia"
  list=""
  for iso in $(jsnode -e 'for (const r of JSON.parse(require("fs").readFileSync("/w/regions.json"))) console.log(r.iso)'); do
    name=$(jsnode -e "console.log(JSON.parse(require('fs').readFileSync('/w/regions.json')).find((r) => r.iso === '$iso').name)")
    # Una región por vez: las 16 de Chile juntas (extract --config) se quedaban sin memoria.
    osm extract -p "region-$iso.geojson" -s complete_ways streets-in.pbf -o "streets-$iso.pbf" --overwrite
    osm add-locations-to-ways "streets-$iso.pbf" -o "streets-loc-$iso.pbf" --overwrite
    osm tags-filter "streets-$iso.pbf" n/place -f opl -o "places-$iso.opl" --overwrite
    osm cat "streets-loc-$iso.pbf" -t way -f opl,locations_on_ways=true -o - \
      | jsnode --max-old-space-size=6000 /t/streets.mjs "$iso" "$name" "$OSM_DATE" "/w/places-$iso.opl" > "$OUT/streets-$iso.json.new"
    [ -s "$OUT/streets-$iso.json.new" ] || { echo "$iso: streets.mjs no generó nada" >&2; exit 1; }
    mv "$OUT/streets-$iso.json.new" "$OUT/streets-$iso.json"
    size=$(wc -c < "$OUT/streets-$iso.json")
    list="$list{\"region\":\"$iso\",\"name\":\"$name\",\"file\":\"streets-$iso.json\",\"bytes\":$size},"
    docker run --rm -v "$WORK:/w" alpine:3.20 rm -f "/w/streets-$iso.pbf" "/w/streets-loc-$iso.pbf" "/w/places-$iso.opl"
  done
  # Lista de las provincias del país: la usa la app para ofrecer la descarga (nombre y peso de cada una).
  printf '{"country":"%s","osmDate":"%s","generatedAt":"%s","license":"ODbL","regions":[%s]}' "$cc" "$OSM_DATE" "$(date +%F)" "${list%,}" > "$OUT/streets-$cc.json"
  docker run --rm -v "$WORK:/w" alpine:3.20 sh -c 'rm -f /w/region-*.geojson /w/regions.json'
done
clean
echo "listo: $(ls "$OUT"/streets-*-*.json | wc -l) provincias y regiones en $OUT"

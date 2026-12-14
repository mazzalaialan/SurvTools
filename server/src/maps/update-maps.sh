#!/bin/sh
# Revisa si hay datos de OpenStreetMap más nuevos que el mapa del servidor y,
# si los hay, vuelve a armar vector.pmtiles. Pensado para cron (una vez por mes; el criterio de MIN_DAYS evita reconstruir si no hay datos nuevos):
#
#   0 4 1 * * sh ~/vikarg/server/src/maps/update-maps.sh ~/vikarg/deploy/maps
#
# La elevación (Terrain Tiles de AWS) es un conjunto fijo: no se regenera.
# El archivo nuevo reemplaza al anterior recién cuando está completo, y el
# servidor lo abre solo al ver que cambió. Deja el registro en update.log.
set -eu

MAPS=$(cd "${1:?Uso: update-maps.sh /ruta/maps}" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
LOG="$MAPS/update.log"
SRC="$MAPS/planetiler/sources"
PBF_URL=https://download.geofabrik.de/south-america-latest.osm.pbf
WATER=https://osmdata.openstreetmap.de/download/water-polygons-split-3857.zip
WATER_COPY=https://web.archive.org/web/20260107000623id_/$WATER
MIN_DAYS=${MIN_DAYS:-30}

exec >>"$LOG" 2>&1
echo "== $(date '+%F %T') revisando"

# Una sola corrida a la vez.
exec 9>"$MAPS/.update.lock"
if ! flock -n 9; then echo "ya hay otra actualización corriendo"; exit 0; fi

remote=$(curl -sSfIL -m 60 "$PBF_URL" | tr -d '\r' | awk -F': ' 'tolower($1)=="last-modified"{v=$2} END{print v}')
if [ -z "$remote" ]; then echo "Geofabrik no responde; se reintenta en la próxima corrida"; exit 1; fi
remote_s=$(date -d "$remote" +%s)
local_s=$(stat -c %Y "$MAPS/vector.pmtiles" 2>/dev/null || echo 0)
if [ $((remote_s - local_s)) -lt $((MIN_DAYS * 86400)) ]; then
  echo "el mapa está al día (OSM del $(date -d "$remote" +%F))"
  exit 0
fi
echo "hay datos nuevos (OSM del $(date -d "$remote" +%F)); armando el mapa"

# Los archivos bajados quedan de root (los crea Docker): se borran con Docker.
clean() { docker run --rm -v "$SRC:/s" alpine:3.20 rm -f "$@"; }
mkdir -p "$SRC"
clean /s/south_america.osm.pbf /s/south_america.osm.pbf_inprogress
water_url=$WATER
if curl -sSf -m 30 -o /dev/null -I "$WATER"; then
  clean /s/water-polygons-split-3857.zip
elif [ -n "$(ls "$SRC"/water-polygons-split-3857.zip 2>/dev/null)" ]; then
  echo "osmdata no responde: se usa el agua de la corrida anterior"
else
  echo "osmdata no responde: se usa la copia del Wayback Machine"
  water_url=$WATER_COPY
fi

before=$(stat -c %s "$MAPS/vector.pmtiles" 2>/dev/null || echo 0)
MEMORY=${MEMORY:-7g} WATER_URL=$water_url sh "$HERE/build-vector.sh" "$MAPS"
after=$(stat -c %s "$MAPS/vector.pmtiles")
echo "listo: $((before / 1048576)) MB -> $((after / 1048576)) MB"
# La base de calles y números (para «Mi ubicación» y «Buscar cercanos») se arma con este mismo extracto antes de borrarlo. Si falla, el mapa
# ya quedó listo y el servidor sigue con la base anterior (o con los servicios públicos si no había).
OSM_BUILD="$HERE/../../../tools/osm-index/build.sh"
if [ -f "$OSM_BUILD" ]; then
  echo "armando la base de calles y números"
  sh "$OSM_BUILD" "$SRC/south_america.osm.pbf" "$MAPS/../osm" || echo "no se pudo armar la base de calles y números"
fi
# Un archivo de OpenStreetMap por país para las herramientas de datos (países, emergencias y servicios), sin Overpass (tools/lib/osm-local.mjs).
OSM_COUNTRIES="$HERE/../../../tools/osm-index/countries.sh"
if [ -f "$OSM_COUNTRIES" ]; then
  echo "armando los archivos por país para las herramientas de datos"
  sh "$OSM_COUNTRIES" "$SRC/south_america.osm.pbf" "$MAPS/../osm" || echo "no se pudieron armar los archivos por país (las herramientas usan Overpass)"
fi
# Calles y cruces por provincia o región de Argentina y Chile (buscador del mapa, descarga opcional): quedan en $MAPS/../osm/streets y los
# copia server/src/data/update-data.sh a los paquetes que sirve /api/data. Si falla, quedan los de la corrida anterior.
OSM_STREETS="$HERE/../../../tools/osm-index/streets.sh"
if [ -f "$OSM_STREETS" ]; then
  echo "armando las calles y cruces por provincia"
  sh "$OSM_STREETS" "$SRC/south_america.osm.pbf" "$MAPS/../osm" AR CL UY PY BO PE BR || echo "no se pudieron armar las calles y cruces (quedan los anteriores)"
fi
# Rutas en auto sin conexión por zona (punto 24, descarga opcional): la red vial cambia poco, así que se rearman cada 90 días (decisión del
# dueño: cada 3 a 6 meses) o con ROUTES_FORCE=1. Quedan en $MAPS/../osm/routes y las copia server/src/data/update-data.sh. Si falla, quedan
# las anteriores.
OSM_ROUTES="$HERE/../../../tools/route-graph/routes.sh"
ROUTES_LIST="$MAPS/../osm/routes/routes-AR.json"
if [ -f "$OSM_ROUTES" ]; then
  if [ "${ROUTES_FORCE:-0}" = 1 ] || [ ! -f "$ROUTES_LIST" ] || [ -n "$(find "$ROUTES_LIST" -mtime +90 2>/dev/null)" ]; then
    echo "armando las rutas en auto"
    sh "$OSM_ROUTES" "$SRC/south_america.osm.pbf" "$MAPS/../osm" AMBA || echo "no se pudieron armar las rutas en auto (quedan las anteriores)"
  else
    echo "rutas en auto: tienen menos de 90 días, no se rearman"
  fi
fi
# Brasil va por sectores (macrorregiones del IBGE) y no se consulta a Overpass: se recorta del mismo extracto de Sudamérica, que trae las
# fronteras completas de todos los estados (con los extractos de Geofabrik por región, los bordes entre regiones quedaban cortados).
# Lo usa server/src/data/update-data.sh para los paquetes BR-<sector> y los servicios. Si un sector falla, queda el de la corrida anterior.
OSM_BRAZIL="$HERE/../../../tools/osm-index/brazil.sh"
if [ -f "$OSM_BRAZIL" ]; then
  for sector in sul sudeste centro-oeste nordeste norte; do
    echo "armando el archivo de Brasil, sector $sector"
    sh "$OSM_BRAZIL" "$sector" "$SRC/south_america.osm.pbf" "$MAPS/../osm/countries" || echo "Brasil $sector: no se pudo armar (queda el anterior)"
  done
fi
clean /s/south_america.osm.pbf

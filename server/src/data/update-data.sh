#!/bin/sh
# Vuelve a generar cada mes los paquetes de datos que cambian (parques de
# Argentina y de Chile, comisarías, bomberos y salud de Chile, Uruguay, Bolivia, Perú,
# Paraguay y Brasil por sectores, los datos de emergencia de Argentina, las repetidoras
# de Chile, los catálogos de Radio AM/FM de los siete países y los servicios de "Buscar cercanos" de todos los países: estaciones, gomerías,
# talleres, farmacias, DEA, veterinarias, agua, refugios y cajeros) con
# las mismas herramientas del repositorio (tools/), y los deja donde los sirve
# el servidor (GET /api/data/:file). La app usa la copia del servidor si es más
# nueva que la que trae. Pensado para cron, igual que los mapas:
#
#   0 5 3,17 * * sh ~/vikarg/server/src/data/update-data.sh ~/vikarg/deploy/data-packs
#
# Dos veces por mes: si una fuente (por ejemplo Overpass) está caída o lenta, queda el
# paquete anterior y se reintenta en la otra corrida.
#
# Cada archivo nuevo reemplaza al anterior solo si es JSON válido, trae fecha
# (generatedAt) y no es mucho más chico que el anterior (si una fuente cambió
# o falló, queda el que estaba). Registro en update.log.
set -u

PACKS=$(mkdir -p "${1:?Uso: update-data.sh /ruta/data-packs}" && cd "$1" && pwd)
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(cd "$HERE/../../.." && pwd)
LOG="$PACKS/update.log"
IMAGE=${NODE_IMAGE:-node:22-alpine}
MIN_RATIO=${MIN_RATIO:-0.6}

exec >>"$LOG" 2>&1
echo "== $(date '+%F %T') regenerando paquetes de datos"

exec 9>"$PACKS/.update.lock"
if ! flock -n 9; then echo "ya hay otra actualización corriendo"; exit 0; fi

TMP=$(mktemp -d "$PACKS/.tmp.XXXXXX")
trap 'rm -rf "$TMP"' EXIT

run() {
  docker run --rm --user "$(id -u):$(id -g)" -v "$REPO:/repo:ro" -v "$TMP:/out" -e VIKARG_DATA_OUT=/out "$IMAGE" node "$@"
}

# Reemplaza solo si el archivo nuevo es razonable.
accept() {
  python3 - "$TMP/$1" "$PACKS/$1" "$MIN_RATIO" <<'PY'
import json, os, sys
new, old, ratio = sys.argv[1], sys.argv[2], float(sys.argv[3])
try:
    data = json.load(open(new, encoding='utf-8'))
except Exception as e:
    print(f"   JSON inválido: {e}"); sys.exit(1)
if not data.get('generatedAt'):
    print("   sin generatedAt"); sys.exit(1)
if os.path.exists(old) and os.path.getsize(new) < ratio * os.path.getsize(old):
    print(f"   mucho más chico que el anterior ({os.path.getsize(new)} contra {os.path.getsize(old)} bytes)"); sys.exit(1)
PY
}

step() {
  file=$1
  shift
  echo "-- $file"
  if ! run "$@"; then echo "   falló la herramienta: queda el anterior"; return; fi
  if [ ! -s "$TMP/$file" ]; then echo "   no se generó: queda el anterior"; return; fi
  if accept "$file"; then
    mv -f "$TMP/$file" "$PACKS/$file"
    echo "   listo ($(wc -c <"$PACKS/$file") bytes)"
  else
    echo "   descartado: queda el anterior"
  fi
}

step parks-AR.json /repo/tools/emergency-data/parks.mjs
step parks-CL.json /repo/tools/emergency-data/parks-cl.mjs
step parks-BO.json /repo/tools/emergency-data/parks-bo.mjs
step parks-PE.json /repo/tools/emergency-data/parks-pe.mjs
step parks-PY.json /repo/tools/emergency-data/parks-py.mjs
step parks-UY.json /repo/tools/emergency-data/parks-uy.mjs
step CL.json /repo/tools/country-data/build.mjs CL
step UY.json /repo/tools/country-data/build.mjs UY
step BO.json /repo/tools/country-data/build.mjs BO
step PE.json /repo/tools/country-data/build.mjs PE
step PY.json /repo/tools/country-data/build.mjs PY
# Datos de emergencia de Argentina (bomberos, seguridad, salud y Radio Nacional): la app trae una copia y usa esta si es más nueva.
step emergency-AR.json /repo/tools/emergency-data/build.mjs
# Pasos internacionales de Argentina (Ministerio de Seguridad Nacional, CC BY 4.0): rellenan los que OSM no marca como paso (buscador del mapa).
step passes-AR.json /repo/tools/emergency-data/passes-ar.mjs

# Senderos, vías de tren y subte (el grupo: «va en tren») y accidentes geográficos del buscador (cerros, pasos, glaciares, lagos; OpenStreetMap, ODbL): los arma tools/osm-index/countries.sh desde el extracto de Sudamérica (server/src/maps/update-maps.sh).
for f in $(for a in AR CL UY BO PE PY BR-sul BR-sudeste BR-centro-oeste BR-nordeste BR-norte; do printf "trails-%s.json geo-%s.json rails-%s.json " "$a" "$a" "$a"; done); do
  src="$REPO/deploy/osm/countries/$f"
  echo "-- $f"
  if [ ! -s "$src" ]; then echo "   sin recorte de OpenStreetMap: queda el anterior"; continue; fi
  cp "$src" "$TMP/$f"
  if accept "$f"; then mv -f "$TMP/$f" "$PACKS/$f"; echo "   listo ($(wc -c <"$PACKS/$f") bytes)"; else echo "   descartado: queda el anterior"; fi
done

# Calles y cruces por provincia (OpenStreetMap, ODbL; buscador del mapa): los arma tools/osm-index/streets.sh en update-maps.sh. Cada provincia
# se acepta o no por separado; la lista del país (streets-<PAÍS>.json, con el peso de cada una) se copia al final, si pasó.
for cc in AR CL UY PY BO PE BR; do
  dir="$REPO/deploy/osm/streets"
  [ -s "$dir/streets-$cc.json" ] || { echo "-- streets-$cc.json: sin recorte de OpenStreetMap, quedan los anteriores"; continue; }
  ok=0; bad=0
  for src in "$dir"/streets-"$cc"-*.json; do
    f=$(basename "$src")
    cp "$src" "$TMP/$f"
    if accept "$f"; then mv -f "$TMP/$f" "$PACKS/$f"; ok=$((ok + 1)); else echo "   $f descartado: queda el anterior"; rm -f "$TMP/$f"; bad=$((bad + 1)); fi
  done
  f="streets-$cc.json"
  cp "$dir/$f" "$TMP/$f"
  if [ "$bad" -eq 0 ] && accept "$f"; then mv -f "$TMP/$f" "$PACKS/$f"; echo "-- $f listo ($ok provincias)"; else echo "-- $f: $bad provincias descartadas, queda la lista anterior"; rm -f "$TMP/$f"; fi
done

# Rutas en auto por zona (OpenStreetMap, ODbL): las arma tools/route-graph/routes.sh en update-maps.sh (cada 90 días). Cada zona se acepta
# si empieza con la firma del grafo (VKRG) y no es mucho más chica que la anterior; la lista se copia al final, si pasaron todas.
dir="$REPO/deploy/osm/routes"
if [ -s "$dir/routes-AR.json" ]; then
  bad=0
  for src in "$dir"/routes-AR-*.bin; do
    [ -s "$src" ] || continue
    f=$(basename "$src")
    old="$PACKS/$f"
    if [ "$(head -c 4 "$src")" != VKRG ]; then echo "   $f: no es un grafo de rutas"; bad=$((bad + 1)); continue; fi
    if [ -s "$old" ] && [ "$(wc -c <"$src")" -lt "$(python3 -c "print(int($MIN_RATIO * $(wc -c <"$old")))")" ]; then
      echo "   $f: mucho más chico que el anterior, queda el anterior"; bad=$((bad + 1)); continue
    fi
    cp "$src" "$TMP/$f" && mv -f "$TMP/$f" "$PACKS/$f"
  done
  cp "$dir/routes-AR.json" "$TMP/routes-AR.json"
  if [ "$bad" -eq 0 ] && accept routes-AR.json; then mv -f "$TMP/routes-AR.json" "$PACKS/routes-AR.json"; echo "-- routes-AR.json listo"; else echo "-- routes-AR.json: quedan los anteriores"; rm -f "$TMP/routes-AR.json"; fi
else
  echo "-- routes-AR.json: sin grafo de rutas, quedan los anteriores"
fi

# Repetidoras de Chile (SUBTEL): corre en el equipo, no en Docker (necesita pdftotext).
echo "-- repeaters-CL.json"
if VIKARG_DATA_OUT="$TMP" sh "$REPO/tools/country-data/repeaters-cl.sh"; then
  if accept repeaters-CL.json; then mv -f "$TMP/repeaters-CL.json" "$PACKS/repeaters-CL.json"; echo "   listo"; else echo "   descartado: queda el anterior"; fi
else
  echo "   falló la herramienta: queda el anterior"
fi

# Catálogos de Radio AM/FM (Radio Browser y los registros oficiales de emisoras; el de Brasil cambia a diario): corren en el equipo, no
# en Docker (las planillas de Chile y Uruguay se leen con LibreOffice y los PDF de Paraguay con pdftotext). Desde cron no está el node de
# nvm en el PATH (se usa el último instalado) ni LANG (sin él, LibreOffice escribe mal los nombres de hoja con Ñ).
NODE=${NODE:-$(command -v node || ls -d "$HOME"/.nvm/versions/node/*/bin/node 2>/dev/null | sort -V | tail -1)}
for cc in AR CL UY PY BO PE BR; do
  f="radio-$cc.json"
  echo "-- $f"
  if [ -z "$NODE" ] || ! LANG=C.UTF-8 VIKARG_DATA_OUT="$TMP" "$NODE" "$REPO/tools/radio-data/build.mjs" "$cc"; then echo "   falló la herramienta: queda el anterior"; continue; fi
  if [ ! -s "$TMP/$f" ]; then echo "   no se generó: queda el anterior"; continue; fi
  if accept "$f"; then mv -f "$TMP/$f" "$PACKS/$f"; echo "   listo ($(wc -c <"$PACKS/$f") bytes)"; else echo "   descartado: queda el anterior"; fi
done

# Brasil, por sectores: solo los que tienen su recorte de OpenStreetMap (lo arma server/src/maps/update-maps.sh con tools/osm-index/brazil.sh
# en deploy/osm/countries; sin él, Brasil no se consulta a Overpass). Los parques de Brasil (parks-br.mjs) no se regeneran acá: salen de
# una edición fija del CNUC (MMA) y darían siempre lo mismo.
BR_SECTORS=
for sector in sul sudeste centro-oeste nordeste norte; do
  [ -f "$REPO/deploy/osm/countries/places-BR-$sector.jsonl" ] && BR_SECTORS="$BR_SECTORS $sector"
done
if [ -n "$BR_SECTORS" ]; then
  # Paquete del país (bomberos, policía y salud de OpenStreetMap) y, encima, los establecimientos de salud del CNES (Ministério da Saúde,
  # CSV nacional actualizado a diario): sin el CNES el paquete perdería esos pines, así que si no se puede bajar no se reemplaza ninguno.
  for sector in $BR_SECTORS; do
    echo "-- BR-$sector.json (OpenStreetMap)"
    run /repo/tools/country-data/build.mjs "BR-$sector" || { echo "   falló la herramienta"; rm -f "$TMP/BR-$sector.json"; }
  done
  echo "-- CNES (establecimientos de salud de Brasil)"
  if curl -sSf -m 900 --retry 3 -A "VikArg-Prepping-Tools/1.0" -o "$TMP/cnes.zip" https://s3.sa-east-1.amazonaws.com/ckan.saude.gov.br/CNES/cnes_estabelecimentos_csv.zip \
    && unzip -o -q "$TMP/cnes.zip" -d "$TMP/cnes" && csv=$(ls "$TMP"/cnes/*.csv | head -1) && [ -n "$csv" ] \
    && run /repo/tools/country-data/cnes-br.mjs "/out/cnes/$(basename "$csv")" --sal /out; then
    for sector in $BR_SECTORS; do
      f="BR-$sector.json"
      [ -s "$TMP/$f" ] || continue
      if accept "$f"; then mv -f "$TMP/$f" "$PACKS/$f"; echo "   $f listo"; else echo "   $f descartado: queda el anterior"; fi
    done
  else
    echo "   no se pudo sumar el CNES: quedan los paquetes de Brasil anteriores"
  fi
  rm -rf "$TMP/cnes.zip" "$TMP/cnes"
else
  echo "-- Brasil: sin recortes de OpenStreetMap (deploy/osm/countries/places-BR-*.jsonl): se saltea"
fi

# Servicios de "Buscar cercanos": un archivo por categoría y país (Brasil, por sector y solo con su recorte).
for cc in AR CL UY BO PE PY $(for sector in $BR_SECTORS; do printf 'BR-%s ' "$sector"; done); do
  for cat in fuel tyres repair pharmacy aed vet water shelter atm nautical hunting transport; do step "$cat-$cc.json" /repo/tools/services-data/build.mjs "$cc" "$cat"; done
done
echo "== $(date '+%F %T') terminado"

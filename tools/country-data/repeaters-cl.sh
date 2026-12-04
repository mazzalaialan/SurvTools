#!/bin/sh
# Repetidoras de Chile para el servidor (server/src/data/update-data.sh): busca en la página de radioaficionados de SUBTEL el enlace al
# «Listado oficial de repetidoras» vigente (el nombre del PDF cambia con cada edición), lo baja y lo convierte con repeaters-cl.py.
# La fecha del listado (`listedAt`) es la de modificación del PDF en el servidor de SUBTEL (Last-Modified).
# Uso: VIKARG_DATA_OUT=<carpeta> sh tools/country-data/repeaters-cl.sh   (necesita curl, pdftotext de poppler-utils y python3)
# El servidor de SUBTEL a veces corta la conexión TLS: se reintenta con TLS 1.2 (no es una protección, es su configuración).
set -eu
PAGE=https://www.subtel.gob.cl/inicio-concesionario/servicios-de-telecomunicaciones/servicios-de-radio-aficionados/
UA=VikArg-Prepping-Tools/1.0
HERE=$(cd "$(dirname "$0")" && pwd)
W=$(mktemp -d)
trap 'rm -rf "$W"' EXIT
get() { curl -sS -f -m 60 --retry 4 --retry-all-errors --retry-delay 5 --tlsv1.2 --tls-max 1.2 -A "$UA" "$@"; }
get -o "$W/page.html" "$PAGE"
URL=$(grep -oiE 'https://www\.subtel\.gob\.cl/wp-content/uploads/[^"]*REPETIDORAS[^"]*\.pdf' "$W/page.html" | head -1)
[ -n "$URL" ] || { echo "no está el enlace al listado de repetidoras en $PAGE" >&2; exit 1; }
get -D "$W/headers" -o "$W/rep.pdf" "$URL"
LM=$(grep -i '^last-modified:' "$W/headers" | tail -1 | cut -d' ' -f2- | tr -d '\r')
LISTED=$(date -u -d "$LM" +%F 2>/dev/null || date -u +%F)
cd "$HERE/../.." && python3 tools/country-data/repeaters-cl.py "$W/rep.pdf" "$URL" "$LISTED"

#!/bin/sh
# Respaldo diario cifrado de lo de VikArg que no se puede rehacer si se pierde la máquina (que es la de desarrollo y la de producción):
# - la base del servidor (usuarios, avisos y claves VAPID), la configuración real de producción (deploy/.env, override, secrets),
# - la clave que firma la APK (~/.android/debug.keystore) y google-services.json,
# - el repositorio entero como `git bundle` (con el stash y las ramas que no están en GitHub), el crontab,
# - la memoria y el historial de las sesiones de Claude del proyecto, las llaves ssh,
# - y las carpetas de trabajo que se le pasen (material bajado a mano: pesca y geología, la biblioteca, el presupuesto de la EAAM).
# Lo demás (mapas, calles, senderos, paquetes de datos, SDK, node_modules) se regenera con las herramientas y no se respalda. Usa restic
# (cifra, deduplica y guarda versiones) sobre un remoto de rclone (por ejemplo Google Drive).
#
#   0 3 * * * sh ~/vikarg/server/src/backup/backup.sh ~/vikarg-fishing-work ~/vikarg-library ~/EAAM
#
# Configuración (por variables o en ~/.config/vikarg-backup/env):
#   RESTIC_REPOSITORY      dónde va el respaldo (por defecto rclone:gdrive:vikarg-backup)
#   RESTIC_PASSWORD_FILE   la clave de cifrado (por defecto ~/.config/vikarg-backup/restic-pass). SIN ELLA EL RESPALDO NO SIRVE:
#                          guardar una copia fuera del equipo.
#   CONTAINER              contenedor del servidor (por defecto deploy-vikarg-1)
# Restaurar: restic restore latest --target /ruta (ver docs/SERVIDOR.md, «Respaldo»).
set -eu

CONF="$HOME/.config/vikarg-backup"
[ -f "$CONF/env" ] && . "$CONF/env"
export RESTIC_REPOSITORY="${RESTIC_REPOSITORY:-rclone:gdrive:vikarg-backup}"
export RESTIC_PASSWORD_FILE="${RESTIC_PASSWORD_FILE:-$CONF/restic-pass}"
CONTAINER="${CONTAINER:-deploy-vikarg-1}"
REPO="${REPO:-$HOME/PrepperApp}"
DEPLOY="${DEPLOY:-$HOME/vikarg/deploy}"
RCLONE="${RCLONE:-$(command -v rclone || echo "$HOME/.local/bin/rclone")}"
LOG="$CONF/backup.log"
STAGE="$CONF/stage"

mkdir -p "$STAGE"
exec >>"$LOG" 2>&1
echo "== $(date '+%F %T') respaldo"

# Copia coherente de la base con el servidor andando (VACUUM INTO respeta el WAL), y se saca del contenedor.
docker exec "$CONTAINER" node -e "const {DatabaseSync}=require('node:sqlite');const fs=require('node:fs');try{fs.rmSync('/data/.backup.db')}catch{};new DatabaseSync('/data/vikarg.db').exec(\"VACUUM INTO '/data/.backup.db'\")"
docker cp "$CONTAINER:/data/.backup.db" "$STAGE/vikarg.db"
docker exec "$CONTAINER" rm -f /data/.backup.db

# El repositorio entero (con el stash y lo que no se empujó) y el crontab.
git -C "$REPO" bundle create "$STAGE/PrepperApp.bundle" --all
crontab -l > "$STAGE/crontab.txt" 2>/dev/null || true

# Lo que exista de esta lista (en otra máquina puede faltar algo).
EXTRA=""
for f in "$DEPLOY/.env" "$DEPLOY/docker-compose.override.yml" "$DEPLOY/secrets" "$HOME/.android/debug.keystore" \
  "$REPO/app/android/app/google-services.json" "$HOME/.ssh" "$HOME/.claude/projects/-home-alan-PrepperApp" "$HOME/historial-claude"; do
  [ -e "$f" ] && EXTRA="$EXTRA $f"
done

# Drive limita los pedidos por minuto (sobre todo con el client_id compartido de rclone): de a pocos pedidos y paquetes grandes.
R() { restic -o rclone.program="$RCLONE" -o rclone.args="serve restic --stdio --tpslimit 4 --drive-pacer-min-sleep 300ms --low-level-retries 20" "$@"; }
R cat config >/dev/null 2>&1 || R init
# $EXTRA sin comillas a propósito: son rutas sin espacios, una por palabra.
# shellcheck disable=SC2086
R backup --tag vikarg --pack-size 64 --exclude node_modules "$STAGE" $EXTRA "$@"
R forget --tag vikarg --keep-daily 7 --keep-weekly 4 --keep-monthly 6 --prune
echo "== $(date '+%F %T') listo"

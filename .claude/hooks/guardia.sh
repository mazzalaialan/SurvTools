#!/usr/bin/env bash
# Guardia de las dos reglas que no se discuten (CLAUDE.md), como hook PreToolUse de Bash.
# Corre Claude Code antes de cada comando, así que no depende de que el modelo se acuerde.
#
# 1. Publicar: git push, gh release, publish-apk.sh, el despliegue de producción
#    (docker compose up/build) y el aviso de actualización (announce) piden
#    confirmación al dueño. Commitear y probar en local sigue libre.
# 2. Mail personal: antes de un git commit busca correos en lo que se agrega
#    (cambios de archivos seguidos y archivos nuevos de texto) y en el comando.
#    Si aparece alguno fuera de la lista permitida, pide confirmación: puede ser
#    el correo institucional de una fuente, pero nunca el personal de nadie.
#
# Salida: JSON con permissionDecision "ask" cuando hay que preguntar; nada si no.
set -u

# Pausa: si existe .claude/hooks/guardia.pausada (pedido del dueño, 2026-12-05), no pregunta nada. Para reactivarla, borrar el archivo.
[ -f "${CLAUDE_PROJECT_DIR:-.}/.claude/hooks/guardia.pausada" ] && exit 0

cmd=$(jq -r '.tool_input.command // empty')
[ -z "$cmd" ] && exit 0

preguntar() {
  jq -n --arg r "$1" '{hookSpecificOutput: {hookEventName: "PreToolUse",
    permissionDecision: "ask", permissionDecisionReason: $r}}'
  exit 0
}

# --- 1. Publicar ---
if printf '%s' "$cmd" | grep -Eq '(^|[^[:alnum:]_-])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+push([[:space:]]|$)'; then
  preguntar "Guardia VikArg: git push publica (la release y la página salen solas). Solo con aprobación explícita del dueño."
fi
if printf '%s' "$cmd" | grep -Eq '(^|[^[:alnum:]_-])gh[[:space:]]+release[[:space:]]+(create|upload|edit|delete)'; then
  preguntar "Guardia VikArg: gh release cambia una versión publicada. Solo con aprobación explícita del dueño."
fi
if printf '%s' "$cmd" | grep -Eq 'publish-apk\.sh'; then
  preguntar "Guardia VikArg: publish-apk.sh sube la APK a la release. Solo con aprobación explícita del dueño."
fi
if printf '%s' "$cmd" | grep -Eq 'docker[[:space:]]+compose[[:space:]].*(up|build)' && printf '%s' "$cmd" | grep -q 'vikarg'; then
  preguntar "Guardia VikArg: esto despliega producción (~/vikarg). Solo con aprobación explícita del dueño."
fi
if printf '%s' "$cmd" | grep -Eq 'announce\.ts' && ! printf '%s' "$cmd" | grep -q -- '--dry-run'; then
  preguntar "Guardia VikArg: announce.ts sin --dry-run manda el aviso de actualización a los teléfonos."
fi

# --- 2. Mail personal en un commit ---
if printf '%s' "$cmd" | grep -Eq '(^|[^[:alnum:]_-])git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+commit([[:space:]]|$)'; then
  raiz=$(git rev-parse --show-toplevel 2>/dev/null) || exit 0
  cd "$raiz" || exit 0
  # Lo agregado (con el stage y sin él, por si el comando hace git add o -a antes),
  # más los archivos nuevos de texto de hasta 2 MB, más el propio comando (mensaje).
  texto=$( {
    git diff HEAD -U0 --no-color --no-ext-diff 2>/dev/null | grep -a '^+' | grep -av '^+++'
    git ls-files --others --exclude-standard -z 2>/dev/null |
      while IFS= read -r -d '' f; do
        [ -f "$f" ] && [ "$(stat -c %s "$f")" -le 2097152 ] && grep -Iah '@' "$f" 2>/dev/null
      done
    printf '%s\n' "$cmd"
  } | tr -d '\000'
  )
  # Correos permitidos: el del proyecto, los «noreply» de las firmas de commit, los de ejemplo
  # y los de organismos públicos (.gob, .gov, .gub), que son de fuentes y no de personas.
  malos=$(printf '%s\n' "$texto" |
    grep -aoiE '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}' |
    grep -viE '^contacto\.vikarg@gmail\.com$|^noreply@anthropic\.com$|noreply\.github\.com$|^noreply@github\.com$|@example\.(com|org|net)$|@ejemplo\.|@([[:alnum:]-]+\.)*(gob|gov|gub)(\.[[:alpha:]]{2})?$|\.(png|jpe?g|webp|svg|gif|js|ts|tsx|css|json|mjs)$' |
    sort -u | head -5 | paste -sd ', ')
  if [ -n "$malos" ]; then
    preguntar "Guardia VikArg: el commit lleva correos que no son contacto.vikarg@gmail.com: $malos. Nunca el mail personal de nadie; si es el correo institucional de una fuente, confirmalo."
  fi
fi
exit 0

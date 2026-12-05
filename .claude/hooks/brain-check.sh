#!/usr/bin/env bash
# Hook Stop: avisa si hay cambios en src/ o docs/flows/ más nuevos que el último cambio en docs/brain/.
# Avisa una sola vez por cada tanda de cambios (guarda la última fecha avisada).
input="$(cat 2>/dev/null)"
printf '%s' "$input" | grep -Eq '"stop_hook_active"[[:space:]]*:[[:space:]]*true' && exit 0

root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
if [ -n "$BRAIN_CHECK_REPO" ]; then
  repos="$BRAIN_CHECK_REPO"
else
  repos="$(git -C "$root/cloudvalley-platform" worktree list --porcelain 2>/dev/null | sed -n 's/^worktree //p')"
  [ -z "$repos" ] && repos="$(git -C "$root" rev-parse --show-toplevel 2>/dev/null)"
fi

newest() { # repo, rutas...: fecha de modificación más nueva entre los archivos con cambios sin commitear
  local repo="$1"; shift
  local max=0 t f
  while IFS= read -r f; do
    [ -f "$repo/$f" ] || continue
    t="$(stat -c %Y "$repo/$f" 2>/dev/null || echo 0)"
    [ "$t" -gt "$max" ] && max="$t"
  done < <(git -C "$repo" -c core.quotepath=off ls-files -m -o --exclude-standard -- "$@" 2>/dev/null)
  echo "$max"
}

status=0
while IFS= read -r repo; do
  [ -n "$repo" ] && [ -d "$repo/docs/brain" ] || continue
  product="$(newest "$repo" src docs/flows)"
  [ "$product" -gt 0 ] || continue
  brain="$(newest "$repo" docs/brain)"
  state="$(git -C "$repo" rev-parse --git-path brain-check-state 2>/dev/null)"
  case "$state" in /*|?:*) ;; *) state="$repo/$state" ;; esac
  seen="$(cat "$state" 2>/dev/null || echo 0)"
  if [ "$product" -gt "$brain" ] && [ "$product" -gt "$seen" ]; then
    echo "$product" > "$state"
    status=2
  fi
done <<< "$repos"

if [ "$status" -eq 2 ]; then
  echo "Hubo cambios de producto sin registro en el brain. Si se tomó alguna decisión, regístrala; si no, confírmalo en una línea." >&2
fi
exit "$status"

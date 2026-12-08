#!/usr/bin/env bash
# Reglas de estilo de CloudValley: colores, tipografía, medidas, sombras y gradientes escritos a mano.
# Dos usos con las mismas reglas:
#   1) Hook PostToolUse de Claude Code: JSON por stdin (tool_input.file_path). Con hallazgos sale con 2.
#   2) Lint (npm run lint:styles y CI): no-raw-colors.sh --files <archivo>...
# El frontend guarda una copia idéntica en scripts/lint/no-raw-colors.sh: al cambiar uno, copia el otro.

# ¿El archivo entra en el alcance?
relevant() {
  case "/$1" in
    */src/*) ;;
    *) return 1 ;;
  esac
  case "$1" in
    *.css|*.scss|*.ts|*.tsx|*.js|*.jsx|*.vue|*.svelte|*.html) ;;
    *) return 1 ;;
  esac
  case "/$1" in
    */src/styles/tokens.css|*/tailwind.config.*) return 1 ;;
    *.test.*|*.spec.*|*.stories.*|*/__tests__/*|*/__mocks__/*|*/__stories__/*|*/stories/*|*/src/test/*|*/src/tests/*) return 1 ;;
  esac
  [ -f "$1" ]
}

files=()
if [ "$1" = "--files" ]; then
  shift
  for file in "$@"; do
    file="${file//\\//}"
    relevant "$file" && files+=("$file")
  done
else
  input="$(cat)"
  if command -v jq >/dev/null 2>&1; then
    file="$(printf '%s' "$input" | jq -r '.tool_input.file_path // empty')"
    status=$?
  else
    file="$(printf '%s' "$input" | python3 -c '
import json, sys
data = json.loads(sys.stdin.buffer.read().decode("utf-8"))
sys.stdout.buffer.write(((data.get("tool_input") or {}).get("file_path") or "").encode("utf-8"))
')"
    status=$?
  fi
  if [ "$status" -ne 0 ]; then
    echo "no-raw-colors: no se pudo leer el JSON de entrada (hace falta jq o python3). No se revisó el archivo." >&2
    exit 1
  fi
  file="${file//$'\r'/}"
  file="${file//\\//}"
  [ -n "$file" ] && relevant "$file" && files+=("$file")
fi
[ "${#files[@]}" -gt 0 ] || exit 0

found="$(LC_ALL=C awk '
function report(line, value,    out) {
  out = FILENAME ":" line ": " value
  if (!(out in seen)) { seen[out] = 1; print out }
}

# Todas las coincidencias de una expresion en la linea.
function scan(text, re, line,    rest) {
  rest = text
  while (match(rest, re)) {
    report(line, substr(rest, RSTART, RLENGTH))
    rest = substr(rest, RSTART + RLENGTH)
  }
}

# Igual, para clases: la expresion empieza con un caracter separador que no se informa.
function scan_class(text, re, line,    rest, hit) {
  rest = " " text
  while (match(rest, re)) {
    hit = substr(rest, RSTART + 1, RLENGTH - 1)
    sub(/[ \t"\047`]+$/, "", hit)
    report(line, hit)
    rest = substr(rest, RSTART + RLENGTH - 1)
  }
}

function scan_hex(text, line,    rest, prev, hit, after, n, before) {
  rest = text; prev = ""
  while (match(rest, /#[0-9A-Fa-f]+/)) {
    hit = substr(rest, RSTART, RLENGTH)
    before = RSTART > 1 ? substr(rest, RSTART - 1, 1) : prev
    after = substr(rest, RSTART + RLENGTH, 1)
    n = RLENGTH - 1
    # &#123; es una entidad HTML; seguido de letra, numero, _ o - es un ancla o un selector
    if ((n == 3 || n == 6 || n == 8) && before != "&" && after !~ /[0-9A-Za-z_-]/) report(line, hit)
    prev = substr(hit, length(hit), 1)
    rest = substr(rest, RSTART + RLENGTH)
  }
}

function scan_family(text, line,    rest, value, whole, done) {
  rest = text; done = 0
  while (match(rest, /(font-family|fontFamily)["\047]?[ \t]*[:=][ \t]*/)) {
    whole = substr(rest, RSTART, RLENGTH)
    done += RSTART + RLENGTH - 1
    rest = substr(rest, RSTART + RLENGTH)
    # Unica excepcion: el nombre que declara un @font-face abierto en esta misma linea, y solo para las fuentes de
    # marca. Lo usa el HTML del PDF (src/lib/reportPdf.ts), que incrusta las fuentes; usarlas sigue siendo con var().
    if (substr(text, 1, done) ~ /@font-face[ \t]*[{][^}]*$/ && rest ~ /^("Inter"|"Instrument Serif"|\047Inter\047|\047Instrument Serif\047)[ \t]*;/) continue
    value = rest
    sub(/^[{]?[ \t]*["\047`]?/, "", value)
    if (value !~ /^var\(--font-(sans|display)\)[ \t]*(!important)?[ \t]*($|[;}"\047`,>\/])/) {
      value = rest
      sub(/[;}].*$/, "", value)
      report(line, whole value)
    }
  }
}

# El valor de una propiedad: lo entrecomillado, o hasta ; } (y la coma en JS).
function value_of(rest, is_js,    value, quote, end) {
  value = rest
  sub(/^[{]?[ \t]*/, "", value)
  quote = substr(value, 1, 1)
  if (quote == "\"" || quote == "\047" || quote == "`") {
    value = substr(value, 2)
    end = index(value, quote)
    if (end) value = substr(value, 1, end - 1)
    return value
  }
  if (is_js) sub(/[;},"\047`].*$/, "", value)
  else sub(/[;}"\047`].*$/, "", value)
  return value
}

# true si el valor tiene un numero distinto de 0 con px, rem o em.
function has_unit(value,    rest, hit, number, after) {
  rest = value
  while (match(rest, /[0-9]*[.]?[0-9]+(px|rem|em)/)) {
    hit = substr(rest, RSTART, RLENGTH)
    after = substr(rest, RSTART + RLENGTH, 1)
    number = hit
    sub(/(px|rem|em)$/, "", number)
    if (after !~ /[0-9A-Za-z_-]/ && number + 0 != 0) return 1
    rest = substr(rest, RSTART + RLENGTH)
  }
  return 0
}

function scan_measures(text, line, is_js,    rest, prop, value) {
  if (text ~ /^[ \t]*@(media|container)/) return
  rest = " " text
  # el caracter previo descarta --card-radius, border-width, line-height, rect.width y (max-width: 760px)
  while (match(rest, "[^A-Za-z0-9_$.(-](" measure_props ")[\"\047]?[ \t]*[:=][ \t]*")) {
    prop = substr(rest, RSTART + 1, RLENGTH - 1)
    rest = " " substr(rest, RSTART + RLENGTH)
    value = value_of(substr(rest, 2), is_js)
    if (has_unit(value)) report(line, prop value)
  }
}

# style={{ padding: 18 }}: en React un numero suelto son pixeles.
function scan_style_numbers(segment, line,    rest, hit, number) {
  rest = " " segment
  while (match(rest, "[^A-Za-z0-9_$.-](" camel_props ")[ \t]*:[ \t]*-?[0-9]*[.]?[0-9]+[ \t]*($|[,}])")) {
    hit = substr(rest, RSTART + 1, RLENGTH - 1)
    sub(/[ \t]*[,}]$/, "", hit)
    number = hit
    sub(/^[^:]*:[ \t]*/, "", number)
    if (number + 0 != 0) report(line, hit " (px implicito)")
    rest = " " substr(rest, RSTART + RLENGTH)
  }
}

function scan_shadow(text, line, is_js,    rest, prop, value) {
  rest = " " text
  while (match(rest, /[^A-Za-z0-9_$.-](box-shadow|boxShadow)["\047]?[ \t]*:[ \t]*/)) {
    prop = substr(rest, RSTART + 1, RLENGTH - 1)
    rest = " " substr(rest, RSTART + RLENGTH)
    value = value_of(substr(rest, 2), 0)
    sub(/[ \t]*!important/, "", value)
    sub(/[ \t]+$/, "", value)
    if (value != "var(--focus-ring)") report(line, prop value)
  }
  # clases de sombra de Tailwind (shadow-none no dibuja sombra)
  scan_class(text, "[ \t\"\047`:!{(]shadow-(2xs|xs|sm|md|lg|xl|2xl|inner)($|[ \t\"\047`/!])", line)
  rest = " " text
  while (match(rest, /[ \t"\047`:!{(]shadow-\[[^] "\047]*\]?/)) {
    value = substr(rest, RSTART + 1, RLENGTH - 1)
    if (value != "shadow-[var(--focus-ring)]") report(line, value)
    rest = substr(rest, RSTART + RLENGTH)
  }
  if (is_js && text ~ /["\047`][^"\047`]*(bg-|border|rounded|text-)[^"\047`]*["\047`]/)
    scan_class(text, "[ \t\"\047`:!]shadow($|[ \t\"\047`!])", line)
}

function scan_gradient(text, line) {
  scan(text, "[A-Za-z-]*gradient\\(", line)
  scan(text, "<(linear|radial)Gradient", line)
  scan_class(text, "[ \t\"\047`:!]bg-(gradient|linear|radial|conic)(-[A-Za-z0-9-]+)?", line)
}

BEGIN {
  utility = "(bg|text|border|border-[trblxyse]|ring|ring-offset|outline|fill|stroke|from|via|to|shadow|decoration|divide|placeholder|caret|accent)"
  palette = "(slate|gray|zinc|neutral|blue|indigo|violet|purple)"
  heavy_css = "(font-weight|fontWeight)[\"\047]?[ \t]*[:=][ \t]*[{]?[\"\047]?(500|600|700)"
  heavy_class = "(^|[ \t\"\047`:{])font-(medium|semibold|bold|\\[(500|600|700)\\])($|[ \t\"\047`}])"
  display_class = "(^|[ \t\"\047`:{.])font-display($|[ \t\"\047`},])"

  camel_props = "(padding|margin)(Top|Right|Bottom|Left|Inline|Block|InlineStart|InlineEnd|BlockStart|BlockEnd)?|gap|rowGap|columnGap|borderRadius|border(TopLeft|TopRight|BottomLeft|BottomRight)Radius|width|height|minWidth|maxWidth|minHeight|maxHeight|fontSize"
  css_props = "(padding|margin)(-(top|right|bottom|left|inline|block)(-(start|end))?)?|gap|row-gap|column-gap|border-radius|border-(top|bottom|start|end)-(left|right|start|end)-radius|(min-|max-)?(width|height)|font-size"
  measure_props = css_props "|" camel_props

  # clases arbitrarias de espaciado, radio y tamano
  arbitrary = "[ \t\"\047`:!{(.-](p[xytrblse]?|m[xytrblse]?|gap(-[xy])?|space-[xy]|rounded(-[a-z][a-z]?)?|((min|max)-)?[wh]|size|text)-\\[[^] \"\047`]*(\\]([(][^)]*[)])?)?"
}

FNR == 1 { depth = 0; split("", block_display); split("", block_heavy); style_depth = 0 }

{
  sub(/\r$/, "")
  is_js = (FILENAME ~ /\.(ts|tsx|js|jsx|vue|svelte)$/)

  scan_hex($0, FNR)
  scan($0, "(rgb|rgba|hsl|hsla)\\(", FNR)
  scan($0, utility "-\\[(#|rgb|rgba|hsl|hsla|oklch|color:)[^] \"\047]*\\]?", FNR)
  scan($0, utility "-" palette "-[0-9]+", FNR)
  scan_class($0, "[^A-Za-z0-9_]font-\\[[^] \"\047]*\\]?", FNR)
  scan_family($0, FNR)
  scan_measures($0, FNR, is_js)
  scan_class($0, arbitrary, FNR)
  scan_shadow($0, FNR, is_js)
  scan_gradient($0, FNR)
  # alto suelto de 44px: usar Button, control-h, hit-target o h-control-touch
  scan_class($0, "[ \t\"\047`:!{(](min-)?h-11($|[ \t\"\047`])", FNR)

  # objetos de estilo en linea, aunque ocupen varias lineas
  segment = ""
  if (style_depth > 0) segment = $0
  else if (match($0, /[sS]tyle=[{][{]/)) segment = substr($0, RSTART + RLENGTH - 2)
  if (segment != "") {
    scan_style_numbers(segment, FNR)
    if (style_depth == 0) style_depth = gsub(/[{]/, "{", segment) - gsub(/[}]/, "}", segment) + 0
    else style_depth += gsub(/[{]/, "{", segment) - gsub(/[}]/, "}", segment)
    if (style_depth < 0) style_depth = 0
  }

  # Peso 500/600/700 junto a la serif: en la misma linea (clases o estilo en linea) ...
  uses_display = ($0 ~ /var\(--font-display\)/ || $0 ~ display_class)
  heavy_here = ($0 ~ heavy_css || $0 ~ heavy_class)
  if (uses_display && heavy_here) report(FNR, "peso 500/600/700 junto a la fuente display")

  # ... o en el mismo bloque { } de una regla o de un objeto de estilo.
  chars = length($0)
  segment_heavy = ($0 ~ heavy_css) ? FNR : 0
  if (uses_display) block_display[depth] = FNR
  if (segment_heavy) block_heavy[depth] = FNR
  for (i = 1; i <= chars; i++) {
    c = substr($0, i, 1)
    if (c == "{") {
      depth++; block_display[depth] = 0; block_heavy[depth] = 0
      if (uses_display) block_display[depth] = FNR
      if (segment_heavy) block_heavy[depth] = FNR
    } else if (c == "}" && depth > 0) {
      if (block_display[depth] && block_heavy[depth] && block_display[depth] != block_heavy[depth])
        report(block_heavy[depth], "peso 500/600/700 en el mismo bloque que la fuente display (linea " block_display[depth] ")")
      depth--
    }
  }
}
' "${files[@]}")"

if [ -n "$found" ]; then
  printf '%s\n' "$found" >&2
  echo "Usá un token de src/styles/tokens.css (ver skill cloudvalley-brand). Si falta el token, detenete y proponelo." >&2
  exit 2
fi
exit 0

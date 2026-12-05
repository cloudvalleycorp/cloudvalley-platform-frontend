#!/usr/bin/env bash
# Hook UserPromptSubmit: recordatorio de revisión y cuestionamiento en cada mensaje.
# No bloquea, no toca archivos y no hace llamadas: lo que imprime se suma al contexto del modelo.
# Hay copias idénticas en el workspace y en cada repo (.claude/hooks/): al cambiar una, copia las otras.
# La regla completa: .claude/rules/decisiones-e-historias.md del workspace.
cat >/dev/null 2>&1
root="${CLAUDE_PROJECT_DIR:-$(pwd)}"
echo "Revisión CloudValley, antes de proponer o cambiar algo:
1. Compuerta de valor: origen concreto, efecto en cada perfil (FD, FM, INVD, INVM, PSO, ADM, invitado sin cuenta y Asistente), opción con menos piezas y nada extra. Si no pasa, te detienes y lo dices.
2. Cambio visible, por chico que sea: ux-critic antes de implementar (sin \"pasa\" no se empieza) y design-reviewer después, en navegador (sin \"aprobado\" no se propone publicar).
3. Escala: toda lista que puede crecer usa DataTable con búsqueda, filtros, orden, paginación, vacío por filtro y CRUD, probada con 200 filas sintéticas.
4. Historias por cada perfil afectado y ciclo completo antes de recomendar. Diseño nuevo: product-architect-ux, owners-stakeholders y, si toca permisos o datos compartidos, cybersecurity."
if [ ! -f "$root/.claude/rules/decisiones-e-historias.md" ]; then
  echo "En este repo no están la regla, ux-critic, design-reviewer ni cloudvalley-criterio: viven en el workspace (cloudvalley-workspace). Para un cambio visible o una decisión, haz la revisión desde una sesión en la raíz del workspace; si no puedes, detente y avisa."
fi
exit 0

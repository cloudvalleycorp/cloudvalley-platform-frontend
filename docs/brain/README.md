# Brain de CloudValley

Memoria permanente de decisiones de producto y diseño. Una decisión que no está aquí no existe.

## Jerarquía de verdad
Decisión vigente del brain (ADR) > especificación en `docs/flows/` > código actual. Si dos fuentes se contradicen y ninguna ADR lo resuelve, no se elige: va a `preguntas-abiertas.md`.

## Cómo se usa
- Antes de cambiar una pantalla, texto, flujo o plan: leer este archivo, la ficha de la sección y sus ADR.
- Al decidir algo: crear la ADR (con Análisis de cambio) y actualizar la ficha y el INDEX en el mismo turno.
- Una decisión que cambia otra no la borra: marca la anterior como "reemplazada por".
- El alcance manda: `scope-lanzamiento.md`.

## Índice
| Archivo | Contenido |
|---|---|
| `producto.md` | Qué es, para quién y principios |
| `planes.md` | Fuente única de textos sobre planes |
| `roles.md` | Roles, superficies compartidas y matriz sección por rol |
| `secciones/` | Una ficha por sección |
| `decisiones/INDEX.md` | Todas las ADR |
| `glosario.md` | Un concepto, una palabra |
| `preguntas-abiertas.md` | Lo que falta decidir |
| `scope-lanzamiento.md`, `backlog-post-lanzamiento.md` | Alcance cerrado y lo que quedó fuera |
| `auditorias/` | Informes de consistency-auditor |

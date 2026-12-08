# ADR-0051: El PDF del reporte se rediseña y todo su estilo sale de tokens

- Fecha: 2026-12-05
- Estado: vigente en la intención (decisión del dueño: "corrijamos eso", "el diseño del PDF es muy feo", "todo lo hardcodeado debe pasarse a tokens"); el diseño concreto está pendiente de revisión de agentes y de su aprobación
- Reemplaza a: la excepción propuesta en PA-20 (a) para las medidas del PDF
- Secciones afectadas: Reporting (PDF del founder y Update del investor), gráficos de series

## Decisión
- No se extiende ninguna excepción del lint al PDF: colores, tamaños y fuentes salen de `src/styles/tokens.css`.
- El PDF se rediseña con el brand (poco color, mucho aire, cifras en Instrument Serif, acento casi ausente).
- Las series de los gráficos pasan a tokens `--chart-1..4`, sin acento ni azul.

## Decidido después (2026-12-05, dueño en el chat)
- La portada se conserva: el mismo PDF se puede usar como presentación. `ux-critic` había propuesto quitarla; se rediseña con jerarquía en lugar de quitarla.
- El logo de la startup en la portada no debe verse gigante: tamaño acotado con tokens.

- Se quita el rótulo "Comentario de la startup" de las notas: por UX se siente forzado. La nota queda como texto simple.
- Las fuentes se incrustan en el HTML del PDF con un plugin de Vite (opción A) y el lint acepta el nombre de la fuente solo dentro de un `@font-face`, solo para "Inter" e "Instrument Serif" (P1). El dueño lo autorizó ("Hazlo pero debes probarlo"); queda condicionado a probarlo con el motor real del backend.

## Pendiente
- Aprobar los tokens nuevos y el diseño tras la revisión de `ux-critic` y `design-reviewer`.
- PA-20 (b), (c) y (d) siguen sin respuesta.

## Análisis de cambio
1. Sentido común: el documento que el fondo recibe es la cara de la startup. 2. Clics: sin cambio. 3. Roles: founder (Reporte) e investor (Update) ven el mismo PDF. 4. Estética: premium por contención. 5. Coherencia: alinea el PDF con ADR-0033 (todo a tokens).

# Alcance del lanzamiento (cerrado)

Agregar algo a esta lista requiere la aprobación explícita del dueño, en el chat. Lo que no entra se anota en `docs/brain/backlog-post-lanzamiento.md`.

## Entra
- Rebranding visual de las pantallas y secciones que YA existen: tokens, tipografía, botones, componentes base y migración de cada sección.
- Cambios de texto y de orden de bloques dentro de una pantalla existente, solo si corrigen un problema concreto: contradicciones, repeticiones, estados sin acción o textos confusos.
- Estados vacíos y de error de las pantallas existentes.
- Accesibilidad: contraste AA, foco visible y área táctil.
- Primer ingreso del dueño de un fondo nuevo por el onboarding del fondo, una sola vez (ADR-0093, aprobado por el dueño el 2026-12-31): corrige un flujo existente que no se alcanzaba.

## No entra (va a `docs/brain/backlog-post-lanzamiento.md`)
- Funcionalidades, pantallas, secciones o flujos nuevos.
- Cualquier cosa marcada "Requiere desarrollo" (backend, datos o endpoints nuevos). La pantalla sale sin ese dato o con un texto que no prometa lo que no existe.
- Componentes nuevos que no sean imprescindibles para migrar una pantalla existente. Si un patrón existente cubre el caso aunque no sea ideal, se usa ese.
- Rediseño de la navegación o de la arquitectura de información.
- Animaciones, microinteracciones y mejoras que "estaría bueno tener".
- La regresión visual (Prompt 4b) y la paleta de gráficos, salvo que Métricas no se pueda migrar sin ella.

## Aclaración registrada
- `/design-system` es una página interna, solo en desarrollo, que el dueño pidió revisar (mensaje del 2026-11-29 con `design-reviewer` e `/impeccable critique`). No es una pantalla del producto.
- Los componentes base de `components.md` entran como "componentes base".
- Rebranding de los correos transaccionales que ya existen (plantillas de Resend), solo presentación: pedido del dueño en el chat el 2026-11-30 (ADR-0039).
- Selector de mes en el Overview de Métricas (`?mes=AAAA-MM`): aprobado por el dueño en el chat el 2026-12-15 (ADR-0091).
- Guía de documentos del Data Room (catálogo de 26 documentos, `catalog_key` en el servidor y el fondo sin ver documentos sin subir): aprobado por el dueño en el chat el 2026-12-15 (ADR-0092).
- Escritura a mano de la memoria (crear, editar, archivar y deshacer): entra en el alcance por D221, aprobada por el dueño en el chat el 2026-12-22. Ver `docs/flows/memoria.md`.
- El plan de un fondo nace con las invitaciones de startups activas: pedido del dueño en el chat el 2026-12-31 (ADR-0116). No incluye el enlace reutilizable (D116; la pregunta sigue abierta).

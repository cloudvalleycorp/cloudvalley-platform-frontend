# ADR-0035: Los seats asignados siempre se ven

- Fecha: 2026-11-30
- Estado: vigente (aprobada por el dueño)
- Secciones afectadas: Conexiones del fondo, Tu plan del fondo, onboarding del fondo

## Contexto
Si el cupo de seats de un fondo bajaba a 0 con seats ya asignados, la sección se ocultaba y el dueño no podía verlos ni liberarlos.

## Decisión
Con al menos un seat asignado, la sección se muestra aunque el cupo sea 0: el dueño puede liberar (según el período mínimo) y no puede asignar nuevos. El texto dice que ya no hay cupo y cuántos hay asignados, no que "todavía no tiene seats". Sin cupo y sin nada asignado, o sin startups en la lista, la sección sigue oculta. El servidor sigue siendo quien autoriza.

## Alternativas descartadas
Mostrar la sección siempre, también sin cupo ni asignaciones (ruido sin acción posible).

## Consecuencias
El mismo texto se usa en el resumen del plan del fondo y en su onboarding.

## Análisis de cambio
1. Sentido común: lo asignado no puede quedar invisible. 2. Clics: liberar vuelve a ser posible en la misma pantalla. 3. Roles: dueño del fondo (libera), miembro del fondo (lee); la startup no cambia. 4. Estética: sin componentes nuevos. 5. Coherencia: no cambia permisos ni el período mínimo.

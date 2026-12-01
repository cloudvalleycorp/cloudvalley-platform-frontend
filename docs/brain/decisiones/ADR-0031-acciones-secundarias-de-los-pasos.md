# ADR-0031: Acciones secundarias de los pasos del onboarding

- Fecha: 2026-11-30
- Estado: vigente (pedida por el dueño)
- Secciones afectadas: Acceso y onboarding (startup y fondo)

## Contexto
Atrás y Completar después eran dos enlaces subrayados, del tamaño del texto, apilados y centrados bajo el botón principal. Parecían texto suelto y no acciones.

## Decisión
Bajo el botón principal van dos botones discretos (variante ghost) en una fila: Atrás a la izquierda, con una flecha, y la salida a la derecha (Completar después, Omitir o Ir al inicio). Cuando no hay Atrás, la salida va centrada. Un solo botón principal por paso. Se implementa en la pieza StepActions del onboarding.

## Alternativas descartadas
Dejar los enlaces subrayados apilados; dos botones secundarios con borde, que compiten con el principal.

## Consecuencias
StepActions todavía no está en el catálogo del design system: pendiente de decisión del dueño sobre sumarla como patrón, junto con una muestra del botón ghost con ícono.

## Análisis de cambio
1. Sentido común: las acciones secundarias se leen como acciones y no como texto. 2. Clics: sin cambios. 3. Roles: founder y fondo, todos los pasos del onboarding. 4. Estética: botón ghost del catálogo con su ícono; se descartó el subrayado. 5. Coherencia: respeta ADR-0003 y mantiene una sola acción principal por pantalla.

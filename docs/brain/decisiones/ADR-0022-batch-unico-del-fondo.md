# ADR-0022: Batch, un solo concepto que maneja el fondo

- Fecha: 2026-11-29
- Estado: vigente (aprobada por el dueño). Implementación en curso en la pantalla; falta el cierre en el servidor
- Secciones afectadas: Conexiones, Resumen y Portfolio del fondo
- Reemplaza: de D114, la asignación por la startup. De ADR-0015 y ADR-0016 no cambia nada

## Contexto
Convivían "Lote y año" (texto libre) y la cohorte (lista del fondo). La fila se ocultaba sin batches creados. El fondo usa el dato para filtrar y ver el desarrollo de sus startups en Resumen y Portfolio.

## Decisión
Queda solo la lista, con el nombre "Batch" y el año dentro de cada opción. La crea y la asigna el fondo (dueño). La startup y los miembros del fondo solo la ven. La línea se muestra siempre en cada conexión activa ("Sin asignar" si falta). "Lote y año" sale de la pantalla; sus campos y su endpoint no se borran hasta revisar si hay datos en producción. El servidor debe rechazar la asignación por la startup.

## Alternativas descartadas
Mantener los dos mecanismos; que la startup asigne; mostrar una etiqueta de color.

## Consecuencias
Cambian la vista de la startup y la del fondo. Identificadores y contratos internos siguen llamándose cohort.

## Análisis de cambio
1. Sentido común: un dato, un lugar; una fila que desaparece parece inexistente.
2. Clics: la startup lo ve con 0; el fondo lo asigna en la tarjeta sin abrir otro diálogo.
3. Roles: startup (solo lectura), fondo dueño (edita), miembro del fondo (lee), admin y reportes por revisar.
4. Estética: línea "Batch: valor"; se descartó etiqueta de color porque decora y no permite editar.
5. Coherencia: cambia D114 y suma la fila Batch al glosario.

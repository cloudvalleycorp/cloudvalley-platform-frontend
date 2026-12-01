# ADR-0001: Brain como memoria de decisiones

- Fecha: 2026-11-29
- Estado: vigente
- Secciones afectadas: Todas

## Contexto
Lo decidido se perdía entre conversaciones y los agentes se contradecían.

## Decisión
docs/brain/ es la memoria permanente. Jerarquía de verdad: ADR vigente > especificación en docs/flows/ > código. Una decisión que no está en el brain no existe.

## Alternativas descartadas
Usar solo el registro raíz docs/decisiones/registro-decisiones.json (D1 a D131). Se conserva: cubre negocio y backend; el brain cubre producto y diseño y apunta a esos IDs.

## Consecuencias
Un cambio posterior respeta esta decisión o la reemplaza con una ADR nueva, que marca esta como "reemplazada por".

## Análisis de cambio
No se hizo: la decisión es anterior al criterio (ADR-0020).

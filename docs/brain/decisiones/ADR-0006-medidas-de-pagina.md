# ADR-0006: Medidas de página en un solo contenedor

- Fecha: 2026-11-29
- Estado: vigente
- Secciones afectadas: Todas

## Contexto
Márgenes y anchos distintos entre pantallas.

## Decisión
Tokens --page-max-w 1536, --page-narrow-w 768, --page-px 32, --page-px-mobile 16, --page-py 32 y clases page-container y page-container-narrow. Prohibido max-w, mx-auto y px para el ancho de página.

## Alternativas descartadas
Valores escritos a mano por pantalla.

## Consecuencias
Un cambio posterior respeta esta decisión o la reemplaza con una ADR nueva, que marca esta como "reemplazada por".

## Análisis de cambio
No se hizo: la decisión es anterior al criterio (ADR-0020).

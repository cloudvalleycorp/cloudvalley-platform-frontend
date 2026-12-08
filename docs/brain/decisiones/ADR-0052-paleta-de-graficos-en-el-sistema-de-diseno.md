# ADR-0052: La paleta de gráficos se define en el sistema de diseño

- Fecha: 2026-12-05
- Estado: vigente (decisión del dueño: "es el momento de definirlos y hacer los tokens", "corrige todo lo anterior")
- Reemplaza a: BL-04 (paleta de gráficos fuera del lanzamiento)
- Secciones afectadas: Design system, Métricas, Portfolio del fondo, PDF del reporte

## Responsable
Los gráficos y sus tokens están a cargo de la sesión del PDF (indicado por el dueño el 2026-12-05, mientras hay otras sesiones trabajando). Archivos reservados: `src/styles/tokens.css`, `src/components/ui/chart.tsx`, `src/components/metrics/{UnitGroupCharts,MetricHistoryChart,MetricValueCard}.tsx`, `src/components/investor/PortfolioMetricBarChart.tsx`, `src/lib/{reportChartGroups,reportPdf,reportPdfSections,reportPdfExport}.ts`, `src/pages/{PdfPreview,ReportEditor,InvestorCompany}.tsx`.

## Decisión
- El sistema de diseño define la paleta y las reglas de gráficos (series, ejes, grilla, tooltip, leyenda) con tokens, para claro y oscuro, y todos los gráficos de la app la usan.
- Ninguna serie se distingue solo por el color.
- Se corrigen los hallazgos de la revisión del PDF (2026-12-05), incluida la exportación del PDF desde la vista del fondo y que las secciones sin métricas ni nota no salgan en el PDF.
- Los gráficos dentro del PDF siguen fuera: son contenido nuevo, no una corrección.

## Análisis de cambio
1. Sentido común: un mismo dato debe verse igual en todas las pantallas. 2. Clics: sin cambio; el fondo pasa de un error a descargar el PDF. 3. Roles: founder, fondo y admin donde haya gráficos. 4. Estética: sin acento ni azul; se descarta distinguir series solo por tonos. 5. Coherencia: extiende ADR-0033 y ADR-0051.

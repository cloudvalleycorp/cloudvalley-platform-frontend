# ADR-0069: Los gráficos, la hoja de detalle y las tarjetas de Reporting usan el formato de numeración de la startup

- Fecha: 2026-12-08
- Estado: parcial (revisada por `product-architect-ux` y `ux-critic`, dos rondas; el dueño liberó la reserva de archivos de ADR-0052 para este cambio el 2026-12-08; falta la verificación en navegador)
- Origen: backlog PRD-11 (con PRD-14 como seguimiento). Decisión de constructor, no ratificada por el dueño: regla del % de cambio. Decisión del dueño (2026-12-08): mientras carga el formato se muestra el skeleton, no números con el formato por defecto.
- Secciones afectadas: Métricas, Reporting, ficha de la startup del fondo

## Problema
Las tarjetas usan `formatMetricUnit` con el `number_format` de la startup; los gráficos y la hoja de detalle usan `formatMetricValue` con punto decimal fijo. Una startup `es` ve `$84,0k` en la tarjeta y `84.0k` en el eje. En Reporting en edición las tarjetas usan es-AR fijo: una startup `en` leería `$84.000` (84 dólares) donde son 84 mil.

## Decisión
- `numberFormat: NumberFormat | null` es una prop **obligatoria** en `MetricHistoryChart`, `UnitGroupCharts` y `MetricInfoSheet`; `tsc` marca cada llamador. Sin formato se lee como `es`.
- Ejes, tooltip, leyenda y `MetricInfoSheet:96` usan `formatMetricUnit(v, unit, nf, true)`.
- % de cambio: helper `formatSignedChangePercent`, un decimal fijo (los ejes alinean decimales), `+` solo si es mayor que cero, `0,0%` en cero. `MetricValueCard` rellena a un decimal. `formatChangePercent` no se toca.
- `ReportEditor` pasa el formato a `ReportSectionView` y usa `formatNumber` en `formatCardValue` y en el texto de cambio, con el número completo.
- `InvestorCompany` pasa `shared.numberFormat` a la grilla y a la hoja.
- Mientras `useCompanySettings` carga, los gráficos, la hoja y las tarjetas del founder muestran el Skeleton del catálogo (decisión del dueño, para no confundir con el sistema de numeración). Distinto de "sin formato configurado" ya cargado: se lee como `es`. El investor usa `shared.numberFormat`, sin carga extra.
- El formato es vivo: "versión fija" congela valores, no formato. El PDF no cambia (no tiene gráficos con ejes y ya usa el formato de la startup).
- No se usa un hook dentro del gráfico: `useCompanySettings` no corre para el investor y, para el admin, leería otra organización.

## Análisis de cambio
1. Sentido común: un solo número, un solo formato; la alternativa más simple (hook) falla para el investor.
2. Clics: 0 a 0. El detalle sigue a 1 clic.
3. Roles: founder dueño y miembro e investor ven su formato; admin y persona sin cuenta sin efecto (ninguna de sus pantallas usa estos componentes).
4. Estética: solo cambia separador y relleno; descartada la regla `+15%` porque los ejes deben alinear decimales.
5. Coherencia: encaja con ADR-0052 ("un dato se ve igual en todas las pantallas") y ADR-0056. Sin contradicción.

## Ratificado por el dueño (2026-12-08)
- El Skeleton con pulso (el que ya usa la app, apagado con movimiento reducido) es el estado de carga del formato.
- Se suma el Skeleton al Dashboard del founder (`StatTile`, 0 clics), a la pestaña Explorador y a la lista agrupada de Métricas. Roles: founder dueño y miembro. Sin efecto en investor, admin ni persona invitada.
- Alternativas descartadas: skeleton fijo (se confunde con un bloque vacío) y sin skeleton (riesgo de leer `$84.000` como 84 dólares).
- El dueño aprobó el componente Skeleton en el catálogo del sistema de diseño (2026-12-08). Lo documenta `design-system-architect` en `components.md` y `SKILL.md`.
- Decisión del asistente, sin ratificar: no se construye un aviso si falla la lectura del formato; queda en PRD-20.

## Fuera de alcance (PRD-14)
`formatChangePercent` fijo, `CompanyHealthStrip`, `MetricLineagePanel`, `MetricsOverviewTab:87`, `metricRequirements.ts:236`, unidades `$` o ISO, negativo `$-84,0k`, `Math.round` del eje, sufijo `B`, y la guía del frontend con es-AR fijo.

## Pendiente
- Hecho: el dueño liberó en el chat (2026-12-08) la reserva de archivos de ADR-0052 solo para este cambio.
- Verificación en navegador a 1280 y 375 px por rol (`qa-e2e`) y revisión de `design-reviewer`.

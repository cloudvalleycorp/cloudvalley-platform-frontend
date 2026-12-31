import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { chartTokenNumber, chartTokenValue, groupByUnit, seriesColor, seriesDash, splitByScale, splitSeriesGroups } from "@/lib/reportChartGroups";
import { buildValueAxis } from "@/lib/formatAmount";
import { formatCardValue } from "@/lib/reportCardValue";
import { NOT_APPLICABLE_LABEL } from "@/lib/metricApplicability";
import type { NumberFormat } from "@/lib/companySettings";
import { Button, Skeleton, SkeletonGroup } from "@/components/ds";

// Gráficos de KPIs del reporte (ADR-0052): un gráfico por unidad, para no mezclar escalas, de hasta cuatro series cada
// uno. Cada serie se distingue por color y por patrón de trazo (por posición dentro de su gráfico), nunca solo por
// color. Los KPIs son botones que prenden y apagan su línea. Un período sin dato corta la línea (connectNulls=false):
// nunca se dibuja un cero.

export type ChartSeries = {
  name: string;
  unit: string | null;
  // Serie de los seis meses, del más viejo al actual. null = sin dato ese mes.
  spark: (number | null)[];
  // Valor del período del reporte. null = sin dato.
  current: number | null;
  // El período del reporte, o algún mes de la serie, no aplica (llegan en null): no es lo mismo que "sin dato".
  notApplicable?: boolean;
  notApplicableAt?: boolean[];
};

type Props = {
  series: ChartSeries[];
  // Meses abreviados del eje X ("may", "jun", ...).
  months: string[];
  // Qué hacer cuando no hay ningún valor (según quién mira) y, si puede, el botón.
  emptyHint?: string;
  emptyAction?: { label: string; onClick: () => void };
  // Formato de numeración de la startup (ADR-0069); null = sin configurar, se lee como es.
  numberFormat: NumberFormat | null;
  // true mientras se carga ese formato: no se dibujan cifras con un formato que puede no ser el suyo.
  numberFormatLoading: boolean;
};

// "jun", "jun y jul", "abr, may y jul".
function joinMonths(list: string[]): string {
  return list.length > 1 ? `${list.slice(0, -1).join(", ")} y ${list[list.length - 1]}` : list[0];
}

// Los huecos de cada serie se dicen con palabras: la línea se corta, nunca se une ni se pinta un cero.
function gapNotes(series: ChartSeries, months: string[]): string[] {
  const missing = months.filter((_, i) => series.spark[i] == null && !series.notApplicableAt?.[i]);
  const notApplicable = months.filter((_, i) => series.notApplicableAt?.[i]);
  return [
    ...(missing.length ? [`${series.name}: sin dato en ${joinMonths(missing)}.`] : []),
    ...(notApplicable.length ? [`${series.name}: no aplica en ${joinMonths(notApplicable)}.`] : []),
  ];
}

// Muestra de la leyenda: un tramo de línea con el color y el patrón de la serie. Apagada, va en --text-muted.
function SeriesSwatch({ color, dash, on }: { color: string; dash: string | undefined; on: boolean }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 4" preserveAspectRatio="none" className="shrink-0" style={{ width: "var(--chart-swatch-w)", height: "var(--space-1)" }}>
      <line x1="0" y1="2" x2="16" y2="2" stroke={on ? color : "var(--text-muted)"} strokeWidth="var(--chart-stroke)" strokeDasharray={dash} />
    </svg>
  );
}

export function UnitGroupCharts({ series, months, emptyHint, emptyAction, numberFormat, numberFormatLoading }: Props) {
  // Series apagadas por clave. Por defecto todas prendidas.
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const toggle = (key: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  if (series.length === 0) return null;
  // Clave por posición en la lista completa: dos KPIs con el mismo nombre no se pisan.
  const keyOf = (s: ChartSeries) => `s${series.indexOf(s)}`;
  // Hasta cuatro series por gráfico: un grupo con más se parte en gráficos de "(continuación)".
  const allGroups = splitSeriesGroups(splitByScale(groupByUnit(series)));
  // Color y patrón estables por posición dentro de su gráfico, iguales que en el PDF.
  const styleOf = new Map<string, { color: string; dash: string | undefined }>();
  for (const group of allGroups) group.items.forEach((s, i) => styleOf.set(keyOf(s), { color: seriesColor(i), dash: seriesDash(i) }));
  // Solo gráficos con alguna serie que tenga dato: uno sin datos no ocupa lugar.
  const groups = allGroups.filter((g) => g.items.some((s) => s.spark.some((v) => v != null)));

  if (numberFormatLoading) {
    return (
      <SkeletonGroup label="Cargando los gráficos de los KPIs" className="mt-6 space-y-4">
        <Skeleton variant="legend" count={series.length} />
        {/* Misma forma que cada gráfico real: rótulo de la unidad (--text-xs), mt-2 y el área de --chart-h-md. */}
        {groups.map((g) => (
          <div key={g.key}>
            <Skeleton variant="text" size="xs" width="xs" />
            <div className="mt-2">
              <Skeleton variant="chart" size="md" />
            </div>
          </div>
        ))}
      </SkeletonGroup>
    );
  }

  const margin = { top: chartTokenNumber("--space-2"), right: chartTokenNumber("--space-4"), bottom: 0, left: 0 };
  const tickMargin = chartTokenNumber("--space-2");
  const axisWidth = chartTokenNumber("--chart-axis-w-lg");
  const gridDash = chartTokenValue("--chart-grid-dash");
  const dotRadius = chartTokenNumber("--chart-dot-r");

  // La leyenda es de cada gráfico: color y patrón salen de la posición dentro de su grupo, así que una sola leyenda
  // para todos repetía la misma línea para series de unidades distintas.
  const legend = (items: ChartSeries[], label: string) => (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {items.map((s) => {
        const key = keyOf(s);
        const pressed = !hidden.has(key);
        const style = styleOf.get(key) ?? { color: seriesColor(0), dash: seriesDash(0) };
        return (
          <Button key={key} variant={pressed ? "secondary" : "ghost"} aria-pressed={pressed} onClick={() => toggle(key)}>
            <SeriesSwatch color={style.color} dash={style.dash} on={pressed} />
            <span>{s.name}</span>
            <span className="tabular-nums">{s.notApplicable ? NOT_APPLICABLE_LABEL : s.current == null ? "Sin dato" : formatCardValue(s.current, s.unit, numberFormat)}</span>
          </Button>
        );
      })}
    </div>
  );
  const shownKeys = new Set(groups.flatMap((g) => g.items.map(keyOf)));
  const withoutChart = series.filter((s) => !shownKeys.has(keyOf(s)));

  return (
    <div className="mt-6 space-y-4">
      {/* Series de grupos sin gráfico (sin ningún dato): se listan aquí para que su nombre y su "Sin dato" no se pierdan. */}
      {withoutChart.length > 0 && legend(withoutChart, "KPIs sin datos para graficar")}

      {groups.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-6 text-center text-base text-text-secondary">
          <p>
            Aquí verás cómo cambian estos KPIs en los últimos seis meses, para leer la tendencia. Todavía no tienen valores. {emptyHint}
          </p>
          {emptyAction && (
            <Button size="sm" onClick={emptyAction.onClick}>
              {emptyAction.label}
            </Button>
          )}
        </div>
      ) : null}

      {groups.map((group) => {
        const unit = group.items[0]?.unit ?? null;
        const visible = group.items.filter((s) => !hidden.has(keyOf(s)) && s.spark.some((v) => v != null));
        const rows = months.map((m, idx) => {
          const row: Record<string, string | number | null> = { m };
          for (const s of visible) row[keyOf(s)] = s.spark[idx] ?? null;
          return row;
        });
        const axis = buildValueAxis(visible.flatMap((s) => s.spark), unit, numberFormat);
        return (
          <section key={group.key} aria-label={`Gráfico en ${group.key}`}>
            <p className="text-xs font-medium text-text-secondary">{group.key}</p>
            <div className="mt-2">{legend(group.items, `KPIs del gráfico en ${group.key}`)}</div>
            {visible.length === 0 ? (
              // Aquí el grupo sí tiene datos: está vacío porque se apagaron sus KPIs (filtro, no falta de datos).
              <div className="flex flex-col items-center gap-3 py-6 text-center text-base text-text-secondary">
                <p>Ocultaste los KPIs con datos de este gráfico. Muéstralos para volver a ver su tendencia.</p>
                <Button
                  size="sm"
                  onClick={() => setHidden((prev) => new Set([...prev].filter((key) => !group.items.some((s) => keyOf(s) === key))))}
                >
                  Mostrar KPIs
                </Button>
              </div>
            ) : (
              <div className="mt-2" style={{ height: "var(--chart-h-md)" }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rows} margin={margin}>
                    <CartesianGrid vertical={false} syncWithTicks stroke="var(--chart-grid)" strokeDasharray={gridDash} />
                    <XAxis dataKey="m" tick={{ fontSize: "var(--text-xs)", fill: "var(--chart-axis-text)" }} stroke="var(--chart-axis)" tickLine={false} tickMargin={tickMargin} />
                    <YAxis
                      tick={{ fontSize: "var(--text-xs)", fill: "var(--chart-axis-text)" }}
                      stroke="var(--chart-axis)"
                      width={axisWidth}
                      interval={0}
                      tickLine={false}
                      tickMargin={tickMargin}
                      domain={axis.domain}
                      ticks={axis.ticks}
                      tickFormatter={(v) => axis.format(Number(v))}
                    />
                    {visible.map((s) => {
                      const style = styleOf.get(keyOf(s)) ?? { color: seriesColor(0), dash: seriesDash(0) };
                      return (
                        <Line
                          key={keyOf(s)}
                          type="linear"
                          dataKey={keyOf(s)}
                          stroke={style.color}
                          strokeWidth="var(--chart-stroke)"
                          strokeDasharray={style.dash}
                          // Con punto, un mes con dato entre dos huecos también se ve.
                          dot={{ ...(dotRadius !== undefined && { r: dotRadius }), fill: style.color, stroke: style.color, strokeDasharray: "0" }}
                          connectNulls={false}
                          isAnimationActive={false}
                        />
                      );
                    })}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
            {group.items
              .filter((s) => !hidden.has(keyOf(s)))
              .flatMap((s) => gapNotes(s, months).map((note) => ({ key: `${keyOf(s)}-${note}`, note })))
              .map(({ key, note }) => (
                <p key={key} className="mt-1 text-xs text-text-secondary">
                  {note}
                </p>
              ))}
          </section>
        );
      })}
    </div>
  );
}

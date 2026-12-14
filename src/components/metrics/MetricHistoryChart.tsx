import { useMemo, useState } from "react";
import { Button, Skeleton } from "@/components/ds";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { percentChange, type MetricDef } from "@/lib/metrics";
import { buildValueAxis, formatSignedChangePercent } from "@/lib/formatAmount";
import { formatCardValue } from "@/lib/reportCardValue";
import { applicableValue, NOT_APPLICABLE_HELP, NOT_APPLICABLE_LABEL, notApplicable } from "@/lib/metricApplicability";
import type { NumberFormat } from "@/lib/companySettings";
import { MONTH_LABELS } from "@/lib/metricPeriod";
import { chartTokenNumber, chartTokenValue } from "@/lib/reportChartGroups";

export type MetricHistoryPoint = { year: number; month: number; value: number };
type Mode = "change" | "absolute";

// Shared by MetricChartDialog (founder-facing, larger) and MetricInfoSheet
// (investor/compact) — callers are expected to already have confirmed
// `history.length >= 2` (they each show their own "not enough data yet"
// message otherwise, since that copy/layout differs between the two).
// Todas las medidas salen de los tokens de gráficos (ADR-0052). Las que Recharts recibe como número se leen con
// chartTokenNumber (fuera del navegador no hay tokens y Recharts usa su valor por defecto).
const SIZES = {
  lg: {
    height: "var(--chart-h-lg)",
    marginTop: "--space-2",
    marginRight: "--space-4",
    strokeWidth: "var(--chart-stroke)",
    dotRadius: "--chart-dot-r",
  },
  sm: {
    height: "var(--chart-h-md)",
    marginTop: "--space-3",
    marginRight: "--space-2",
    strokeWidth: "var(--chart-stroke-sm)",
    dotRadius: "--chart-dot-r-sm",
  },
};

type Props = {
  metric: MetricDef;
  history?: MetricHistoryPoint[];
  size?: "lg" | "sm";
  // Formato de numeración de la startup (ADR-0069); null = sin configurar, se lee como es.
  numberFormat: NumberFormat | null;
  // true mientras se carga ese formato: no se dibujan cifras con un formato que puede no ser el suyo.
  numberFormatLoading: boolean;
};

export function MetricHistoryChart({ metric, history, size = "lg", numberFormat, numberFormatLoading }: Props) {
  const [mode, setMode] = useState<Mode>("change");
  const s = SIZES[size];
  const margin = { top: chartTokenNumber(s.marginTop), right: chartTokenNumber(s.marginRight), left: 0, bottom: 0 };
  const dotRadius = chartTokenNumber(s.dotRadius);
  const tickMargin = chartTokenNumber("--space-2");
  const axisWidth = chartTokenNumber("--chart-axis-w");
  const gridDash = chartTokenValue("--chart-grid-dash");

  const absoluteLabel =
    metric.unit === "USD"
      ? "$"
      : metric.unit === "%"
      ? "%"
      : metric.unit === "x"
      ? "x"
      : metric.unit === "meses"
      ? "meses"
      : "valor";

  const sorted = useMemo(
    () => (history ?? []).slice().sort((a, b) => (a.year === b.year ? a.month - b.month : a.year - b.year)),
    [history]
  );

  const chartData = useMemo(
    () =>
      sorted.map((p, i) => {
        const label = `${MONTH_LABELS[p.month - 1]} ${String(p.year).slice(2)}`;
        // Un mes que no aplica corta la línea, igual que uno sin dato; el tooltip dice cuál de los dos es.
        const current = applicableValue(metric, p.value);
        const na = notApplicable(metric, p.value);
        if (mode === "absolute") return { label, na, value: current };
        const prev = i === 0 ? null : applicableValue(metric, sorted[i - 1].value);
        return { label, na, value: percentChange(current, prev) };
      }),
    [sorted, mode, metric]
  );

  const validPoints = chartData.filter((d) => d.value !== null && d.value !== undefined).length;
  const anyNotApplicable = chartData.some((d) => d.na);
  // El eje puede abreviar cifras grandes; el tooltip dice el valor completo.
  const axis = buildValueAxis(chartData.map((d) => d.value), metric.unit, numberFormat, { includeZero: true, percentChange: mode === "change" });
  const formatPoint = (v: number) =>
    mode === "absolute" ? formatCardValue(v, metric.unit, numberFormat) : formatSignedChangePercent(v, numberFormat);

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h4 className="text-xs text-text-secondary">Evolución</h4>
        <div className="inline-flex gap-1">
          <Button size="sm" variant={mode === "change" ? "secondary" : "ghost"} onClick={() => setMode("change")} aria-pressed={mode === "change"}>
            % cambio
          </Button>
          <Button size="sm" variant={mode === "absolute" ? "secondary" : "ghost"} onClick={() => setMode("absolute")} aria-pressed={mode === "absolute"}>
            {absoluteLabel}
          </Button>
        </div>
      </div>

      {numberFormatLoading ? (
        <Skeleton variant="chart" size={size === "lg" ? "lg" : "md"} label={`Cargando el gráfico de ${metric.name}`} />
      ) : (
      <div className="border border-border rounded-btn p-3 bg-surface-card" style={{ height: s.height }}>
        {validPoints >= 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            {/* key por modo: al pasar de % cambio a valor, Recharts animaba desde los puntos del modo anterior
                (con null en el primero) y dejaba la línea recortada. Se remonta para dibujar la serie nueva completa. */}
            <LineChart key={mode} data={chartData} margin={margin}>
              <CartesianGrid syncWithTicks stroke="var(--chart-grid)" strokeDasharray={gridDash} vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: "var(--text-xs)", fill: "var(--chart-axis-text)" }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={chartTokenNumber("--space-6")}
                tickMargin={tickMargin}
              />
              <YAxis
                tick={{ fontSize: "var(--text-xs)", fill: "var(--chart-axis-text)" }}
                tickLine={false}
                axisLine={false}
                width={axisWidth}
                interval={0}
                domain={axis.domain}
                ticks={axis.ticks}
                tickFormatter={(v) => axis.format(Number(v))}
              />
              {mode === "change" && <ReferenceLine y={0} stroke="var(--chart-reference)" strokeDasharray={gridDash} />}
              <RTooltip
                wrapperClassName="shadow-float"
                cursor={{ stroke: "var(--chart-cursor)" }}
                contentStyle={{
                  background: "var(--chart-tooltip-bg)",
                  border: "var(--border-width) solid var(--chart-tooltip-border)",
                  borderRadius: "var(--chart-tooltip-radius)",
                  fontSize: "var(--text-xs)",
                  color: "var(--chart-tooltip-text)",
                  padding: "var(--space-2) var(--space-3)",
                }}
                formatter={(v: unknown, _name: unknown, item?: { payload?: { na?: boolean } }) =>
                  v === null || v === undefined
                    ? [item?.payload?.na ? NOT_APPLICABLE_LABEL : "Sin dato", metric.name]
                    : [formatPoint(Number(v)), mode === "change" ? "% cambio" : metric.name]
                }
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--chart-1)"
                strokeWidth={s.strokeWidth}
                dot={{ ...(dotRadius !== undefined && { r: dotRadius }), fill: "var(--chart-1)" }}
                connectNulls={false}
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-text-secondary">
            {mode === "change" ? "Aquí verás cuánto cambia cada mes. Aparece cuando haya dos meses con dato para comparar." : "Aquí verás la evolución mes a mes. Todavía no hay valores."}
          </div>
        )}
      </div>
      )}
      <p className="text-xs text-text-secondary mt-2">
        {mode === "change" ? "Variación porcentual respecto al mes anterior." : `Valor absoluto por mes (${absoluteLabel}).`}
      </p>
      {anyNotApplicable && <p className="text-xs text-text-secondary mt-1">{NOT_APPLICABLE_HELP}</p>}
    </div>
  );
}

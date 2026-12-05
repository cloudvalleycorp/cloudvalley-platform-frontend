import { useMemo, useState } from "react";
import { Button } from "@/components/ds";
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
import { formatMetricValue, percentChange, type MetricDef } from "@/lib/metrics";
import { MONTH_LABELS } from "@/lib/metricPeriod";
import { cn } from "@/lib/utils";

export type MetricHistoryPoint = { year: number; month: number; value: number };
type Mode = "change" | "absolute";

// Shared by MetricChartDialog (founder-facing, larger) and MetricInfoSheet
// (investor/compact) — callers are expected to already have confirmed
// `history.length >= 2` (they each show their own "not enough data yet"
// message otherwise, since that copy/layout differs between the two).
const SIZES = {
  lg: {
    heightClass: "h-96",
    margin: { top: 8, right: 16, left: 0, bottom: 0 },
    fontSize: "var(--text-xs)",
    axisWidth: 60,
    strokeWidth: 2,
    dotRadius: 3,
  },
  sm: {
    heightClass: "h-48",
    margin: { top: 5, right: 8, left: 0, bottom: 0 },
    fontSize: "var(--text-xs)",
    axisWidth: 56,
    strokeWidth: 1.5,
    dotRadius: 2,
  },
};

type Props = {
  metric: MetricDef;
  history?: MetricHistoryPoint[];
  size?: "lg" | "sm";
};

export function MetricHistoryChart({ metric, history, size = "lg" }: Props) {
  const [mode, setMode] = useState<Mode>("change");
  const s = SIZES[size];

  // Un monto se rotula "valor": la unidad "USD" de la definición no dice en qué moneda está (B8-02).
  const absoluteLabel =
    metric.unit === "%"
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

  const chartData = useMemo(() => {
    if (mode === "absolute") {
      return sorted.map((p) => ({
        label: `${MONTH_LABELS[p.month - 1]} ${String(p.year).slice(2)}`,
        value: p.value as number | null,
      }));
    }
    return sorted.map((p, i) => {
      if (i === 0) return { label: `${MONTH_LABELS[p.month - 1]} ${String(p.year).slice(2)}`, value: null as number | null };
      const prev = sorted[i - 1].value;
      return { label: `${MONTH_LABELS[p.month - 1]} ${String(p.year).slice(2)}`, value: percentChange(p.value, prev) };
    });
  }, [sorted, mode]);

  const validPoints = chartData.filter((d) => d.value !== null && d.value !== undefined).length;
  const formatValue = (v: number) =>
    mode === "absolute" ? formatMetricValue(v, metric.unit) : `${v >= 0 ? "+" : ""}${formatMetricValue(v, "%")}`;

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

      <div className={cn(s.heightClass, "border border-border rounded-btn p-3 bg-surface-card")}>
        {validPoints >= 1 ? (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={s.margin}>
              <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: s.fontSize, fill: "var(--text-secondary)" }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={24}
                tickMargin={8}
              />
              <YAxis
                tick={{ fontSize: s.fontSize, fill: "var(--text-secondary)" }}
                tickLine={false}
                axisLine={false}
                width={s.axisWidth}
                tickFormatter={(v) => formatValue(Number(v))}
              />
              {mode === "change" && <ReferenceLine y={0} stroke="var(--border)" strokeDasharray="2 2" />}
              <RTooltip
                contentStyle={{
                  background: "var(--surface-card)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--btn-radius)",
                  fontSize: "var(--text-xs)",
                  color: "var(--text)",
                }}
                formatter={(v: unknown) =>
                  v === null || v === undefined
                    ? ["Sin dato", metric.name]
                    : [formatValue(Number(v)), mode === "change" ? "% cambio" : metric.name]
                }
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--text)"
                strokeWidth={s.strokeWidth}
                dot={{ r: s.dotRadius, fill: "var(--text)" }}
                connectNulls
              />
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-full flex items-center justify-center text-xs text-text-secondary">
            {mode === "change" ? "Aquí verás cuánto cambia cada mes. Aparece cuando haya dos meses con dato para comparar." : "Aquí verás la evolución mes a mes. Todavía no hay valores."}
          </div>
        )}
      </div>
      <p className="text-xs text-text-secondary mt-2">
        {mode === "change" ? "Variación porcentual respecto al mes anterior." : `Valor absoluto por mes (${absoluteLabel}).`}
      </p>
    </div>
  );
}

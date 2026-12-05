import { useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { groupByUnit, moneyGroupLabel, seriesColor } from "@/lib/reportChartGroups";
import { formatMetricValue } from "@/lib/metrics";
import { Button } from "@/components/ds";

// Gráficos de KPIs del reporte, opción A aprobada: un gráfico por unidad, para no
// mezclar escalas. Los KPIs son chips que prenden y apagan su línea. Un período
// sin dato corta la línea (connectNulls=false): nunca se dibuja un cero.

export type ChartSeries = {
  name: string;
  unit: string | null;
  // Serie de los seis meses, del más viejo al actual. null = sin dato ese mes.
  spark: (number | null)[];
  // Valor del período del reporte. null = sin dato.
  current: number | null;
  // Moneda del valor actual y de cada mes (solo montos): código, null = cargado sin moneda, undefined = no se sabe.
  currency?: string | null;
  sparkCurrencies?: (string | null | undefined)[];
};

type Props = {
  series: ChartSeries[];
  // Meses abreviados del eje X ("may", "jun", ...).
  months: string[];
  // Qué hacer cuando no hay ningún valor (según quién mira) y, si puede, el botón.
  emptyHint?: string;
  emptyAction?: { label: string; onClick: () => void };
};

// Contraste en oscuro (BL-04: sin paleta nueva). El azul y el gris frío de la paleta compartida con el PDF no llegan a 3:1
// sobre la tarjeta oscura (2,90 y 2,61). Solo en pantalla, esas dos posiciones usan los tokens --text y --text-muted
// (16,7:1 y 6,9:1 en oscuro; 17,5:1 y 4,8:1 en claro). El PDF no cambia.
function chartColor(index: number): string {
  const i = index % 4;
  if (i === 1) return "var(--text)";
  if (i === 2) return "var(--text-muted)";
  return seriesColor(index);
}

// Tick del eje: es-AR y sin moneda. La moneda del grupo va una sola vez, en su rótulo (B8-02).
function axisValue(value: number, unit: string | null): string {
  return formatMetricValue(Math.round(value), unit);
}

export function UnitGroupCharts({ series, months, emptyHint, emptyAction }: Props) {
  // Series apagadas por nombre. Por defecto todas prendidas.
  const [hidden, setHidden] = useState<Set<string>>(() => new Set());
  const toggle = (name: string) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });

  if (series.length === 0) return null;
  // Clave por posición en la lista completa: dos KPIs con el mismo nombre no se pisan.
  const keyOf = (s: ChartSeries) => `s${series.indexOf(s)}`;
  // Solo grupos con alguna serie que tenga dato: un grupo sin datos no ocupa lugar.
  const groups = groupByUnit(series).filter((g) => g.items.some((s) => s.spark.some((v) => v != null)));
  // Color estable por posición dentro del grupo, igual que en el PDF.
  const colorOf = new Map<string, string>();
  for (const group of groups) group.items.forEach((s, i) => colorOf.set(s.name, chartColor(i)));

  return (
    <div className="mt-6 space-y-4">
      <div role="group" aria-label="KPIs del gráfico" className="flex flex-wrap gap-2">
        {series.map((s) => {
          const pressed = !hidden.has(s.name);
          const color = colorOf.get(s.name) ?? chartColor(0);
          return (
            <Button key={s.name} variant={pressed ? "secondary" : "ghost"} aria-pressed={pressed} onClick={() => toggle(s.name)}>
              <span aria-hidden="true" className="h-3 w-3 rounded-full" style={{ background: pressed ? color : "transparent", border: `1px solid ${color}` }} />
              <span>{s.name}</span>
              <span className="tabular-nums">{s.current == null ? "Sin dato" : formatMetricValue(s.current, s.unit, s.currency)}</span>
            </Button>
          );
        })}
      </div>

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
        // Montos: el rótulo dice la moneda solo si todos los valores la comparten; nunca "USD" por la unidad.
        const label = group.key === "USD" ? moneyGroupLabel(group.items) : group.key;
        const visible = group.items.filter((s) => !hidden.has(s.name) && s.spark.some((v) => v != null));
        const rows = months.map((m, idx) => {
          const row: Record<string, string | number | null> = { m };
          for (const s of visible) row[keyOf(s)] = s.spark[idx] ?? null;
          return row;
        });
        return (
          <section key={group.key} aria-label={`Gráfico en ${label}`}>
            <p className="text-xs font-medium text-text-secondary">{label}</p>
            {visible.length === 0 ? (
              // Aquí el grupo sí tiene datos: está vacío porque se apagaron sus KPIs (filtro, no falta de datos).
              <div className="flex flex-col items-center gap-3 py-6 text-center text-base text-text-secondary">
                <p>Ocultaste los KPIs con datos de este gráfico. Muéstralos para volver a ver su tendencia.</p>
                <Button
                  size="sm"
                  onClick={() => setHidden((prev) => new Set([...prev].filter((name) => !group.items.some((s) => s.name === name))))}
                >
                  Mostrar KPIs
                </Button>
              </div>
            ) : (
              <div className="mt-2">
                <ResponsiveContainer width="100%" height={200}>
                  <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
                    <CartesianGrid vertical={false} stroke="var(--border)" />
                    <XAxis dataKey="m" tick={{ fontSize: "var(--text-xs)", fill: "var(--text-secondary)" }} stroke="var(--border-strong)" tickLine={false} />
                    <YAxis tick={{ fontSize: "var(--text-xs)", fill: "var(--text-secondary)" }} stroke="var(--border-strong)" width={96} tickLine={false} domain={["auto", "auto"]} tickFormatter={(v) => axisValue(Number(v), unit)} />
                    {visible.map((s) => (
                      <Line
                        key={keyOf(s)}
                        type="linear"
                        dataKey={keyOf(s)}
                        stroke={colorOf.get(s.name) ?? chartColor(0)}
                        strokeWidth={2}
                        dot={false}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                    ))}
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>
        );
      })}
    </div>
  );
}

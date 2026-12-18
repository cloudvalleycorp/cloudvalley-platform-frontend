import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import type { MetricRequirement } from "@/lib/metricRequirements";
import { chartTokenNumber } from "@/lib/reportChartGroups";
import { categoryAxisWidth, labelReserve, categoryTickProps, portfolioBarData, type PortfolioBarRow as Row } from "./portfolioBarData";

type BarLabelProps = { x?: number | string; y?: number | string; width?: number | string; height?: number | string; value?: unknown };

// Rótulo propio de cada barra. Una fila sin valor (displayValue null) no dibuja barra y Recharts le pasa width y height
// NaN: sin este contenido el rótulo salía 12 px más arriba y el SVG recibía NaN. Si la medida no es finita, el rótulo
// va pegado al eje (x + --space-1) y centrado en la altura de una barra (y + --chart-bar-size / 2).
export function BarLabel({ x, y, width, height, value }: BarLabelProps) {
  const left = Number(x);
  const top = Number(y);
  if (!Number.isFinite(left) || !Number.isFinite(top) || value == null) return null;
  const w = Number(width);
  const h = Number(height);
  const gap = chartTokenNumber("--space-1") ?? 0;
  const hasBar = Number.isFinite(w) && Number.isFinite(h);
  const tx = hasBar ? left + w + gap : left + gap;
  const ty = hasBar ? top + h / 2 : top + (chartTokenNumber("--chart-bar-size") ?? 0) / 2;
  return (
    <text x={tx} y={ty} dominantBaseline="central" fontSize="var(--text-xs)" fill="var(--chart-axis-text)">
      {String(value)}
    </text>
  );
}

// Comparación de magnitud entre startups para UNA métrica (ADR-0052): una sola serie en --chart-bar (la identidad
// la da el nombre en el eje, no hace falta paleta). Un faltante NO dibuja barra (displayValue null, nunca 0) y su
// rótulo dice "Sin dato"; una celda oculta dice "No visible".
export function PortfolioMetricBarChart({ requirement, rows }: { requirement: MetricRequirement; rows: Row[] }) {
  const data = portfolioBarData(rows, requirement);

  const radius = chartTokenNumber("--chart-bar-radius");
  const margin = { top: chartTokenNumber("--space-1"), right: labelReserve(data.map((d) => d.label)), left: chartTokenNumber("--space-1"), bottom: chartTokenNumber("--space-1") };

  return (
    <div style={{ height: `max(var(--chart-h-min), calc(${data.length} * var(--chart-bar-row) + var(--space-4)))` }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={margin} barCategoryGap={chartTokenNumber("--space-2")}>
          {/* Sin ningún valor el dominio automático queda vacío y Recharts no ubica los rótulos: el piso en 1 mantiene la escala
              finita para que cada fila diga "Sin dato". No dibuja barras (displayValue null). */}
          <XAxis type="number" hide domain={[0, (dataMax: number) => (Number.isFinite(dataMax) && dataMax > 0 ? dataMax : 1)]} />
          <YAxis
            type="category"
            dataKey="name"
            width={categoryAxisWidth(data.map((d) => d.name))}
            tick={categoryTickProps()}
            tickLine={false}
            axisLine={false}
          />
          <RTooltip
            wrapperClassName="shadow-float"
            cursor={{ fill: "var(--chart-cursor)" }}
            contentStyle={{
              background: "var(--chart-tooltip-bg)",
              border: "var(--border-width) solid var(--chart-tooltip-border)",
              borderRadius: "var(--chart-tooltip-radius)",
              fontSize: "var(--text-xs)",
              color: "var(--chart-tooltip-text)",
              padding: "var(--space-2) var(--space-3)",
            }}
            formatter={(_: unknown, __: string, item: { payload?: Row & { label: string } }) => [
              item?.payload?.label ?? "Sin dato",
              requirement.name,
            ]}
          />
          <Bar
            dataKey="displayValue"
            fill="var(--chart-bar)"
            radius={radius === undefined ? undefined : [0, radius, radius, 0]}
            maxBarSize={chartTokenNumber("--chart-bar-size")}
            isAnimationActive={false}
          >
            <LabelList dataKey="label" content={(props) => <BarLabel {...(props as BarLabelProps)} />} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

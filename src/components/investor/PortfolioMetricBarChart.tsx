import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip as RTooltip, XAxis, YAxis } from "recharts";
import type { MetricRequirement } from "@/lib/metricRequirements";
import { portfolioBarData, type PortfolioBarRow as Row } from "./portfolioBarData";

// Comparación de magnitud entre startups para UNA métrica — un solo hue
// (identidad ya la da el nombre en el eje, no hace falta paleta categórica).
// Barras sin dato se pintan con el token muted, nunca 0 inventado: la
// etiqueta dice "Sin datos" en vez de un valor real de 0 indistinguible.
export function PortfolioMetricBarChart({ requirement, rows }: { requirement: MetricRequirement; rows: Row[] }) {
  const data = portfolioBarData(rows, requirement);

  const height = Math.max(120, data.length * 40 + 16);

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 56, left: 4, bottom: 4 }} barCategoryGap={10}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" horizontal={false} />
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            width={130}
            tick={{ fontSize: "var(--text-xs)", fill: "var(--text)" }}
            tickLine={false}
            axisLine={false}
          />
          <RTooltip
            cursor={{ fill: "var(--surface-sidebar)" }}
            contentStyle={{
              background: "var(--bg)",
              border: "var(--border-width) solid var(--border)",
              borderRadius: "var(--btn-radius)",
              fontSize: "var(--text-xs)",
            }}
            formatter={(_: unknown, __: string, item: { payload?: Row & { label: string } }) => [
              item?.payload?.label ?? "Sin dato",
              requirement.name,
            ]}
          />
          <Bar dataKey="displayValue" radius={[0, 4, 4, 0]} maxBarSize={22}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.value === null ? "var(--border)" : "var(--progress-fill)"} />
            ))}
            <LabelList dataKey="label" position="right" fontSize="var(--text-xs)" fill="var(--text-secondary)" />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

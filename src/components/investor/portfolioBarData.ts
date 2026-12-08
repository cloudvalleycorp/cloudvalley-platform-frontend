import { formatRequirementValue, type MetricRequirement } from "@/lib/metricRequirements";

export type PortfolioBarRow = { name: string; value: number | null; status: string };

// S-D4: una celda oculta por la startup ("hidden") nunca usa su valor: sin barra y rotulada "No visible".
// Un faltante tampoco dibuja barra (displayValue null, nunca 0): el rótulo dice "Sin dato" (ADR-0052).
export function portfolioBarData(rows: PortfolioBarRow[], requirement: MetricRequirement) {
  return rows
    .map((r) => (r.status === "hidden" ? { ...r, value: null } : r))
    .sort((a, b) => (b.value ?? -Infinity) - (a.value ?? -Infinity))
    .map((r) => ({
      name: r.name,
      value: r.value,
      displayValue: r.value,
      label: r.status === "hidden" ? "No visible" : r.value === null ? "Sin dato" : formatRequirementValue(r.value, requirement),
    }));
}

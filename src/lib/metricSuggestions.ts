import type { MetricDef } from "@/lib/metrics";

// Orden del catálogo para el selector. El parecido de significado entre una columna de la planilla
// y una métrica lo decide la IA del backend, no esta pantalla: acá no se adivina nada.

// Lo que el backend recomienda para una fila (por ejemplo `recommended`), con su motivo.
export type MetricSuggestion = { metricId: string; reason: string; score: number };

export type MetricGroups = {
  suggested: MetricDef[];
  assignable: MetricDef[];
  // Existen pero se calculan solas: se muestran para que se vea que no faltan, sin poder elegirlas.
  calculated: MetricDef[];
};

// Todas las métricas de la empresa, ordenadas por categoría y nombre. Lo sugerido va primero y sin repetirse.
export function groupMetrics(metrics: MetricDef[], suggestedIds: readonly string[]): MetricGroups {
  const byName = (a: MetricDef, b: MetricDef) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name, "es");
  const byId = new Map(metrics.map((m) => [m.id, m]));
  const suggested = suggestedIds.map((id) => byId.get(id)).filter((m): m is MetricDef => !!m && m.metric_type === "input");
  const taken = new Set(suggested.map((m) => m.id));
  const rest = metrics.filter((m) => !taken.has(m.id));
  return {
    suggested,
    assignable: rest.filter((m) => m.metric_type === "input").sort(byName),
    calculated: rest.filter((m) => m.metric_type !== "input").sort(byName),
  };
}

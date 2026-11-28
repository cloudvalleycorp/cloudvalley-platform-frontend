import type { MetricDef } from "@/lib/metrics";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";
import type { QuerySpec } from "@/lib/querySpec";

function refsInQuery(q: QuerySpec | null, out: Set<string>) {
  if (!q) return;
  if (q.type === "metric_ref") out.add(q.metric_id);
  else if (q.type === "arithmetic") {
    refsInQuery(q.left, out);
    refsInQuery(q.right, out);
  }
}

function identifiersIn(expression: string): Set<string> {
  return new Set(expression.match(/[a-z_][a-z0-9_]*/gi) ?? []);
}

// No vemos los KPIs del Overview ni los reportes armados: no se afirma que no se use en ningún lado.
export const NO_USAGE =
  "No la usa ninguna otra métrica ni pedido de un fondo que veamos desde aquí. Revisa también tus KPIs y reportes.";

export type MetricUsage = {
  // Otras métricas calculadas que usan esta en su cuenta.
  calculatedBy: MetricDef[];
  // Pedidos de fondos que esta métrica cumple.
  requirements: FundRequiredMetricRow[];
};

// Dónde se usa una métrica con lo que el cliente ya tiene. Los reportes armados no están acá:
// no hay un dato que diga qué métricas incluye cada uno, así que no se afirma nada sobre ellos.
export function usageOf(metric: MetricDef, allMetrics: MetricDef[], fundRequired: FundRequiredMetricRow[]): MetricUsage {
  const calculatedBy = allMetrics.filter((m) => {
    if (m.id === metric.id || m.metric_type !== "calculated") return false;
    const refs = new Set<string>();
    refsInQuery(m.query, refs);
    if (refs.has(metric.id)) return true;
    if (m.formula_expression) {
      const ids = identifiersIn(m.formula_expression);
      return ids.has(metric.id) || (!!metric.input_key && ids.has(metric.input_key));
    }
    return false;
  });
  const requirements = fundRequired.filter((r) => r.linked_own_metric_id === metric.id);
  return { calculatedBy, requirements };
}

// Frase para el diálogo de eliminar. Sin lista de reportes: no se puede saber desde acá.
export function usageSentence(usage: MetricUsage): string {
  const parts: string[] = [];
  if (usage.calculatedBy.length > 0) parts.push(`en el cálculo de ${usage.calculatedBy.map((m) => m.name).join(", ")}`);
  if (usage.requirements.length > 0) {
    parts.push(`en ${usage.requirements.length === 1 ? "el pedido" : "los pedidos"} ${usage.requirements.map((r) => `«${r.name}» de ${r.source_fund_name}`).join(", ")}`);
  }
  return parts.length > 0 ? `Se usa ${parts.join(" y ")}. Revisa también tus KPIs y reportes.` : NO_USAGE;
}

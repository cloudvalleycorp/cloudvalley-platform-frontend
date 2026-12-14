import { humanFormula } from "@/lib/metricInputs";
import { sourceLabel, type MetricDef } from "@/lib/metrics";
import { extractRawFieldQueries } from "@/lib/formulaEngine";
import type { QuerySpec } from "@/lib/querySpec";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";
import { NO_USAGE, usageOf } from "@/lib/metricUsage";

type Props = {
  metric: MetricDef;
  allMetrics?: MetricDef[];
  // Pedidos de fondos de la startup. Sin ellos no se dice nada de "Dónde se usa".
  fundRequired?: FundRequiredMetricRow[];
};

const usesMetrics = (q: QuerySpec): boolean =>
  q.type === "metric_ref" || (q.type === "arithmetic" && (usesMetrics(q.left) || usesMetrics(q.right)));

// ¿La calculada lee solo campos de una planilla, sin apoyarse en otras métricas?
function fromSheetOnly(metric: MetricDef): boolean {
  if (metric.query) return !usesMetrics(metric.query);
  const expr = metric.formula_expression ?? "";
  if (extractRawFieldQueries(expr).length === 0) return false;
  // Sacando las funciones FIELD* y su columna no queda ningún identificador.
  return !/[a-z_]/i.test(expr.replace(/FIELD[A-Z]*\s*\([^)]*\)/gi, ""));
}

// De dónde sale el número. Una fuente que la interfaz no conoce no se presenta como carga manual.
function originText(metric: MetricDef): string {
  if (metric.metric_type !== "input") return fromSheetOnly(metric) ? "Se calcula con datos de una planilla." : "Se calcula con otras métricas.";
  const label = sourceLabel(metric.source);
  if (!label) return "Se carga a mano cada mes.";
  if (metric.source === "sheet") return `Viene de la planilla ${label}.`;
  return label === metric.source ? "Llega desde una fuente conectada." : `Viene de ${label}.`;
}

// Lectura primero: de dónde viene, cómo se calcula y dónde se usa, con nombres legibles. La edición viene después.
export function MetricReadSummary({ metric, allMetrics, fundRequired }: Props) {
  const formula = humanFormula(metric, allMetrics ?? []);
  const usage = allMetrics && fundRequired ? usageOf(metric, allMetrics, fundRequired) : null;

  // Un dato de entrada no tiene fórmula: el apartado no aparece.
  let how: string | null = null;
  if (metric.metric_type !== "input") how = formula || (metric.formula ? metric.formula.replace(/_/g, " ") : null);

  const hasUsage = !!usage && (usage.calculatedBy.length > 0 || usage.requirements.length > 0);

  return (
    <div className="space-y-4">
      <section aria-labelledby={`origen-${metric.id}`}>
        <h4 id={`origen-${metric.id}`} className="text-xs text-text-secondary mb-2">
          De dónde viene
        </h4>
        <p className="text-base">{originText(metric)}</p>
      </section>
      {how && (
        <section aria-labelledby={`como-${metric.id}`}>
          <h4 id={`como-${metric.id}`} className="text-xs text-text-secondary mb-2">
            Cómo se calcula
          </h4>
          <p className="text-base bg-surface-sidebar p-3 rounded-btn break-words">{how}</p>
        </section>
      )}
      {usage && (
        <section aria-labelledby={`donde-${metric.id}`}>
          <h4 id={`donde-${metric.id}`} className="text-xs text-text-secondary mb-2">
            Dónde se usa
          </h4>
          {hasUsage ? (
            <ul className="space-y-1 text-base">
              {usage.calculatedBy.map((m, i) => (
                <li key={`calc-${m.id}-${i}`}>Cálculo de {m.name}</li>
              ))}
              {usage.requirements.map((r, i) => (
                <li key={`req-${r.requirement_id}-${i}`}>
                  Pedido «{r.name}» de {r.source_fund_name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-base text-text-secondary">{NO_USAGE}</p>
          )}
        </section>
      )}
    </div>
  );
}

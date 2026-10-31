import { humanFormula } from "@/lib/metricInputs";
import { sourceLabel, type MetricDef } from "@/lib/metrics";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";
import { usageOf } from "@/lib/metricUsage";

type Props = {
  metric: MetricDef;
  allMetrics?: MetricDef[];
  // Pedidos de fondos de la startup. Sin ellos no se dice nada de "Dónde se usa".
  fundRequired?: FundRequiredMetricRow[];
};

// Lectura primero: cómo se calcula y dónde se usa, con nombres legibles. La edición viene después.
export function MetricReadSummary({ metric, allMetrics, fundRequired }: Props) {
  const synced = sourceLabel(metric.source);
  const formula = allMetrics ? humanFormula(metric, allMetrics) : "";
  const usage = allMetrics && fundRequired ? usageOf(metric, allMetrics, fundRequired) : null;

  let how: string | null = null;
  if (metric.metric_type === "input") how = synced ? `Viene de la planilla ${synced}.` : "Se carga a mano cada mes.";
  else if (formula) how = formula;
  else if (metric.formula) how = metric.formula.replace(/_/g, " ");

  const hasUsage = !!usage && (usage.calculatedBy.length > 0 || usage.requirements.length > 0);

  return (
    <div className="space-y-4">
      {how && (
        <section aria-labelledby={`como-${metric.id}`}>
          <h4 id={`como-${metric.id}`} className="text-xs uppercase tracking-wide text-muted-foreground mb-2">
            Cómo se calcula
          </h4>
          <p className="text-sm bg-surface p-3 rounded-md break-words">{how}</p>
        </section>
      )}
      {usage && (
        <section aria-labelledby={`donde-${metric.id}`}>
          <h4 id={`donde-${metric.id}`} className="text-xs uppercase tracking-wide text-muted-foreground mb-2">
            Dónde se usa
          </h4>
          {hasUsage ? (
            <ul className="space-y-1 text-sm">
              {usage.calculatedBy.map((m) => (
                <li key={m.id}>Cálculo de {m.name}</li>
              ))}
              {usage.requirements.map((r) => (
                <li key={r.requirement_id}>
                  Pedido «{r.name}» de {r.source_fund_name}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No la usa ninguna otra métrica ni pedido de un fondo.</p>
          )}
        </section>
      )}
    </div>
  );
}

import { Button } from "@/components/ds";
import { QueryNodeEditor } from "@/components/metrics/query-builder/QueryNodeEditor";
import { QuerySummary } from "@/components/metrics/query-builder/QuerySummary";
import type { MetricOption } from "@/components/metrics/query-builder/MetricRefPicker";
import { blankAggregationNode, blankMetricRefNode, blankConstantNode, type QuerySpec } from "@/lib/querySpec";
import type { RawField } from "@/lib/metrics";
import { SHEETS_VISIBLE } from "@/lib/features";

type Props = {
  value: QuerySpec | null;
  onChange: (next: QuerySpec | null) => void;
  rawFields: RawField[];
  metricOptions: MetricOption[];
};

// Raíz del árbol de consulta — reemplaza al viejo editor de fórmula por
// texto (FormulaField.tsx) para métricas calculadas nuevas. value===null
// muestra el picker inicial; "arithmetic" nunca es un punto de partida
// válido (solo se llega ahí envolviendo un nodo existente vía "Combinar
// con…", ver NodeShell.tsx) — así el anidado ilimitado sale gratis del
// mismo mecanismo que arma el primer nivel.
export function QueryBuilder({ value, onChange, rawFields, metricOptions }: Props) {
  if (!value) {
    return (
      <div className="space-y-2">
        <p className="text-xs text-text-secondary">Elige cómo empieza la consulta:</p>
        <div className="flex flex-wrap gap-2">
          {SHEETS_VISIBLE && (
            <Button type="button" variant="secondary" size="sm" onClick={() => onChange(blankAggregationNode())}>
              Agregación de datos
            </Button>
          )}
          <Button type="button" variant="secondary" size="sm" onClick={() => onChange(blankMetricRefNode())}>
            Otra métrica
          </Button>
          <Button type="button" variant="secondary" size="sm" onClick={() => onChange(blankConstantNode())}>
            Número fijo
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <QueryNodeEditor
        value={value}
        onChange={onChange}
        onRemove={() => onChange(null)}
        rawFields={rawFields}
        metricOptions={metricOptions}
        depth={0}
      />
      <div className="rounded-btn border border-border bg-surface-sidebar px-3 py-2">
        <span className="text-xs font-medium text-text-secondary mr-2">Vista previa:</span>
        <QuerySummary query={value} rawFields={rawFields} metricOptions={metricOptions} className="text-xs" />
      </div>
    </div>
  );
}

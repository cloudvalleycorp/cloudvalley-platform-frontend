import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { NodeShell } from "@/components/metrics/query-builder/NodeShell";
import { AggregationFields } from "@/components/metrics/query-builder/AggregationFields";
import { MetricRefPicker, type MetricOption } from "@/components/metrics/query-builder/MetricRefPicker";
import {
  blankAggregationNode,
  blankMetricRefNode,
  blankConstantNode,
  wrapInArithmetic,
  type QuerySpec,
  type ArithmeticOperator,
} from "@/lib/querySpec";
import type { RawField } from "@/lib/metrics";
import { SHEETS_VISIBLE } from "@/lib/features";

type LeafType = "aggregation" | "metric_ref" | "constant";

const ARITHMETIC_LABELS: Record<ArithmeticOperator, string> = { "+": "+ Sumar", "-": "− Restar", "*": "× Multiplicar", "/": "÷ Dividir" };

// Presets del selector "Comparar contra" de un metric_ref — cualquier otro
// entero <= 0 es válido para el backend (ver querySpec.ts), pero estos 3 son
// los únicos casos de uso reales hoy (KPIs "vs. mes anterior"/"vs. año
// anterior"). Ampliar la lista si aparece un caso real nuevo, no antes.
const PERIOD_OFFSET_OPTIONS: { value: number; label: string }[] = [
  { value: 0, label: "Período actual" },
  { value: -1, label: "Mes anterior" },
  { value: -12, label: "Mismo mes, año anterior" },
];

type Props = {
  value: QuerySpec;
  onChange: (next: QuerySpec) => void;
  // Solo lo pasa el padre arithmetic a cada uno de sus dos operandos —
  // invocarlo colapsa el arithmetic reemplazándolo por el OTRO operando.
  // undefined en la raíz (ahí "quitar" lo maneja QueryBuilder, vacía todo).
  onRemove?: () => void;
  rawFields: RawField[];
  metricOptions: MetricOption[];
  depth: number;
};

// El componente recursivo real del árbol: se auto-referencia para renderizar
// left/right de un nodo arithmetic. Cada nodo es controlado (value/onChange),
// sin estado global ni ids sintéticos — el árbol completo vive en un solo
// useState más arriba (draft.query en useMetricPropertyForm.ts).
export function QueryNodeEditor({ value, onChange, onRemove, rawFields, metricOptions, depth }: Props) {
  // Planillas ocultas: el segundo operando nuevo es una métrica, no una agregación de columnas de planilla.
  const handleCombine = (op: ArithmeticOperator) => onChange(wrapInArithmetic(op, value, SHEETS_VISIBLE ? undefined : blankMetricRefNode()));

  if (value.type === "arithmetic") {
    return (
      <NodeShell depth={depth} onCombine={handleCombine} onRemove={onRemove}>
        <Select value={value.operator} onValueChange={(op) => onChange({ ...value, operator: op as ArithmeticOperator })}>
          <SelectTrigger className="h-8 w-field-md text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.entries(ARITHMETIC_LABELS) as [ArithmeticOperator, string][]).map(([op, label]) => (
              <SelectItem key={op} value={op}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <div className="space-y-2 border-l-2 border-border ml-1 pl-3">
          <QueryNodeEditor
            value={value.left}
            onChange={(left) => onChange({ ...value, left })}
            onRemove={() => onChange(value.right)}
            rawFields={rawFields}
            metricOptions={metricOptions}
            depth={depth + 1}
          />
          <QueryNodeEditor
            value={value.right}
            onChange={(right) => onChange({ ...value, right })}
            onRemove={() => onChange(value.left)}
            rawFields={rawFields}
            metricOptions={metricOptions}
            depth={depth + 1}
          />
        </div>
      </NodeShell>
    );
  }

  const setLeafType = (t: LeafType) => {
    if (t === "aggregation") onChange(blankAggregationNode());
    else if (t === "metric_ref") onChange(blankMetricRefNode());
    else onChange(blankConstantNode());
  };

  return (
    <NodeShell depth={depth} onCombine={handleCombine} onRemove={onRemove}>
      <Select value={value.type} onValueChange={(t) => setLeafType(t as LeafType)}>
        <SelectTrigger className="h-8 w-field-lg text-xs">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {/* Una métrica que ya usa una agregación la conserva y se abre completa. */}
          {(SHEETS_VISIBLE || value.type === "aggregation") && <SelectItem value="aggregation">Agregación de datos</SelectItem>}
          <SelectItem value="metric_ref">Otra métrica</SelectItem>
          <SelectItem value="constant">Número fijo</SelectItem>
        </SelectContent>
      </Select>

      {value.type === "aggregation" && <AggregationFields value={value} onChange={onChange} rawFields={rawFields} />}
      {value.type === "metric_ref" && (
        <div className="flex flex-wrap items-center gap-2">
          <MetricRefPicker value={value.metric_id} onChange={(id) => onChange({ ...value, metric_id: id })} metricOptions={metricOptions} />
          <Select
            value={String(value.period_offset ?? 0)}
            onValueChange={(v) => {
              const offset = Number(v);
              onChange(offset === 0 ? { type: "metric_ref", metric_id: value.metric_id } : { ...value, period_offset: offset });
            }}
          >
            <SelectTrigger className="h-8 w-field-md text-xs shrink-0" aria-label="Comparar contra">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIOD_OFFSET_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={String(o.value)}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}
      {value.type === "constant" && (
        <Input
          type="number"
          className="h-8 text-xs w-field-md"
          value={value.value}
          onChange={(e) => onChange({ type: "constant", value: Number(e.target.value) })}
          aria-label="Valor constante"
        />
      )}
    </NodeShell>
  );
}

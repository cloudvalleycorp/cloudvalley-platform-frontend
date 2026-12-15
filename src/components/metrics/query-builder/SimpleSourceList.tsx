import { Plus, X } from "lucide-react";
import { Button } from "@/components/ds";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { RawFieldPicker } from "@/components/metrics/query-builder/RawFieldPicker";
import { blankAggregationNode, wrapInArithmetic, type AggregationNode, type AggregationFn, type QuerySpec } from "@/lib/querySpec";
import type { RawField } from "@/lib/metrics";
import { SHEETS_VISIBLE } from "@/lib/features";

// ¿Esta query se puede mostrar como una lista plana "fuente + fuente + ..."?
// Solo agregaciones sin filtros/ventana, combinadas por suma — cualquier otra
// forma (filtros, ventana, referencia a otra métrica, resta/multiplicación)
// no es representable acá y cae al editor avanzado (QueryBuilder), que sigue
// intacto y con toda su capacidad. null = no representable, [] = vacía (punto
// de partida), N = N fuentes.
export function flattenSimpleSources(q: QuerySpec | null): AggregationNode[] | null {
  if (!q) return [];
  if (q.type === "aggregation") return q.filters.length === 0 && !q.window ? [q] : null;
  if (q.type === "arithmetic" && q.operator === "+") {
    const left = flattenSimpleSources(q.left);
    const right = flattenSimpleSources(q.right);
    return left && right ? [...left, ...right] : null;
  }
  return null;
}

export function buildSimpleSources(leaves: AggregationNode[]): QuerySpec | null {
  if (leaves.length === 0) return null;
  return leaves.slice(1).reduce<QuerySpec>((acc, leaf) => wrapInArithmetic("+", acc, leaf), leaves[0]);
}

const AGGREGATION_LABEL: Record<AggregationFn, string> = { sum: "Suma", count: "Cantidad", count_distinct: "Únicos", average: "Promedio" };

type Props = {
  leaves: AggregationNode[];
  onChange: (next: QuerySpec | null) => void;
  rawFields: RawField[];
  onSwitchToAdvanced: () => void;
};

// Vista por default de "Consulta" para el caso más común (sumar 1+ fuentes) —
// reemplaza al árbol crudo del QueryBuilder como primera pantalla: acá
// combinar una 2ª fuente es un botón siempre visible, no algo escondido
// dentro de un nodo ya agregado ("Combinar con…").
export function SimpleSourceList({ leaves, onChange, rawFields, onSwitchToAdvanced }: Props) {
  const numericFields = rawFields.filter((f) => f.value_type === "number");

  const updateLeaf = (i: number, next: AggregationNode) => {
    const copy = leaves.slice();
    copy[i] = next;
    onChange(buildSimpleSources(copy));
  };
  const removeLeaf = (i: number) => {
    const copy = leaves.slice();
    copy.splice(i, 1);
    onChange(buildSimpleSources(copy));
  };
  const addLeaf = () => onChange(buildSimpleSources([...leaves, blankAggregationNode()]));

  // Planillas ocultas (ADR-0090): la fuente ya configurada se lee, no se edita. Así nadie la pierde al guardar,
  // tampoco el miembro, que no carga los campos de la planilla.
  if (!SHEETS_VISIBLE && leaves.length > 0) {
    return (
      <div className="space-y-2">
        <p className="text-xs font-medium">Esta métrica sale de:</p>
        <ul className="space-y-1">
          {leaves.map((leaf, i) => {
            const key = leaf.aggregation === "count_distinct" ? leaf.distinct_field_key : leaf.field_key;
            const field = rawFields.find((f) => f.field_key === key);
            return (
              <li key={i} className="border border-border rounded-btn p-2 bg-surface-sidebar text-base">
                {AGGREGATION_LABEL[leaf.aggregation]} de {field ? [field.sample_column, field.connection_label].filter(Boolean).join(" · ") : "un dato de planilla"}
              </li>
            );
          })}
        </ul>
        <button type="button" onClick={onSwitchToAdvanced} className="hit-target text-xs text-text-secondary underline underline-offset-2 hover:text-text">
          Cambiar la fórmula en el editor avanzado
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium">
        {leaves.length === 0
          ? "Elige de dónde sale esta métrica"
          : leaves.length === 1
            ? "Esta métrica sale de:"
            : `Esta métrica combina valores de ${leaves.length} fuentes:`}
      </p>

      {leaves.length > 0 && (
        <div className="space-y-2">
          {leaves.map((leaf, i) => (
            <div key={i} className="flex items-center gap-2 border border-border rounded-btn p-2 bg-surface-sidebar">
              <Select
                value={leaf.aggregation}
                onValueChange={(v) => {
                  const aggregation = v as AggregationFn;
                  updateLeaf(i, {
                    ...leaf,
                    aggregation,
                    field_key: aggregation === "sum" || aggregation === "average" ? leaf.field_key : null,
                    distinct_field_key: aggregation === "count_distinct" ? leaf.distinct_field_key : null,
                  });
                }}
              >
                <SelectTrigger className="h-8 w-field-sm text-xs shrink-0" aria-label="Función de agregación">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sum">Suma</SelectItem>
                  <SelectItem value="count">Cantidad</SelectItem>
                  <SelectItem value="count_distinct">Únicos</SelectItem>
                  <SelectItem value="average">Promedio</SelectItem>
                </SelectContent>
              </Select>
              {leaf.aggregation === "count" ? (
                <span className="flex-1 text-xs text-text-secondary px-1">de todas las filas</span>
              ) : leaf.aggregation === "count_distinct" ? (
                <RawFieldPicker value={leaf.distinct_field_key} onChange={(k) => updateLeaf(i, { ...leaf, distinct_field_key: k })} rawFields={rawFields} />
              ) : (
                <RawFieldPicker value={leaf.field_key} onChange={(k) => updateLeaf(i, { ...leaf, field_key: k })} rawFields={numericFields} />
              )}
              <button
                type="button"
                onClick={() => removeLeaf(i)}
                className="shrink-0 text-text-secondary hover:text-danger p-1 -m-1"
                aria-label="Quitar esta fuente"
              >
                <X size={13} strokeWidth={1.5} />
              </button>
            </div>
          ))}
        </div>
      )}

      {SHEETS_VISIBLE && (
        <Button type="button" variant="secondary" size="sm" className="w-full border-dashed" onClick={addLeaf}>
          <Plus size={13} /> Agregar {leaves.length > 0 ? "otra" : "una"} fuente
        </Button>
      )}

      {leaves.length > 0 && (
        <p className="text-xs text-text-secondary">
          Cada fuente se suma tal cual. Nunca se combina en silencio.
        </p>
      )}
      <button type="button" onClick={onSwitchToAdvanced} className="text-xs text-text-secondary underline underline-offset-2 hover:text-text">
        ¿Necesitas filtros, restar, o sumarle una métrica cargada a mano (como un ajuste puntual)? Usa el editor avanzado.
      </button>
    </div>
  );
}

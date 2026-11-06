// Qué datos de carga necesita una métrica calculada y cómo se lee su fórmula
// sin identificadores internos. Funciones puras: no evalúan nada (el cálculo
// es del motor de fórmulas o del backend), solo recorren la definición.
//
// Limitación conocida (no se resuelve sin backend): una métrica puramente
// agregada (agregación de campos crudos de una fuente, sin `metric_ref` a una
// métrica de carga) no aporta referencias, así que acá no se sabe qué le falta:
// nunca se marca "arrastrada" ni dice "te falta cargar". Lo honesto en ese caso
// es el estado por defecto de la interfaz, "Sin dato en este período.".
// Ejemplo: MRR y ARR (acumulados de campos crudos) repiten el último valor en meses
// sin datos. Eso lo resuelve `has_source_data` de evaluate-metrics (M2): la grilla y las
// tarjetas lo usan cuando viene; esta deducción por referencias queda solo como respaldo
// cuando el servidor no lo manda. No se intenta con otras heurísticas: darían falsos positivos.
//
// Limitaciones de `period_offset`: la grilla anual solo resuelve el período desplazado
// dentro del mismo año (en enero, un offset -1 cae en diciembre del año anterior: no se
// puede comprobar y no se marca); las tarjetas mensuales solo resuelven el offset -1
// (mes anterior); cualquier otro offset no se marca.
import type { MetricDef, InputsMap } from "@/lib/metrics";
import { requiredInputs } from "@/lib/formulaEngine";
import { summarizeQuery, type QuerySpec } from "@/lib/querySpec";

// Leyenda única de un valor repetido porque ese mes no tiene dato (sin jerga contable).
export const CARRIED_LEGEND = "Sin dato este mes: se muestra el último valor";

type Ref = { id: string; offset: number };

function collectRefs(q: QuerySpec, out: Ref[]): void {
  if (q.type === "metric_ref") {
    if (q.metric_id) out.push({ id: q.metric_id, offset: q.period_offset ?? 0 });
  } else if (q.type === "arithmetic") {
    collectRefs(q.left, out);
    collectRefs(q.right, out);
  }
}

/**
 * Métricas de carga que esta métrica calculada necesita y no tienen valor en el período. Recorre la fórmula o la query y las
 * calculadas que referencia, sin ciclos. Una referencia con `period_offset` se mira en el período desplazado: `valuesAt(offset)`
 * devuelve los valores de ese período, o null si no se conocen. Sin `valuesAt` (o con null) esa referencia no se marca:
 * no se declara "falta" lo que no se puede comprobar.
 */
export function missingInputsFor(
  metric: MetricDef,
  definitions: MetricDef[],
  values: InputsMap,
  valuesAt?: (offset: number) => InputsMap | null
): MetricDef[] {
  const byId = new Map(definitions.map((d) => [d.id, d]));
  const inputByKey = new Map(
    definitions.filter((d) => d.metric_type === "input" && d.input_key).map((d) => [d.input_key as string, d])
  );
  const visited = new Set<string>();
  const found = new Map<string, MetricDef>();

  const addInput = (d: MetricDef, offset = 0) => {
    let source: InputsMap | null = values;
    if (offset !== 0) source = valuesAt ? valuesAt(offset) : null;
    if (!source) return;
    const v = d.input_key ? source[d.input_key] : undefined;
    if (d.input_key && !(typeof v === "number" && Number.isFinite(v))) found.set(d.id, d);
  };

  const visit = (m: MetricDef) => {
    if (visited.has(m.id)) return;
    visited.add(m.id);
    if (m.formula_expression) {
      for (const id of requiredInputs(m.formula_expression)) {
        const input = inputByKey.get(id);
        if (input) {
          addInput(input);
          continue;
        }
        const ref = byId.get(id);
        if (!ref) continue;
        if (ref.metric_type === "input") addInput(ref);
        else visit(ref);
      }
    } else if (m.query) {
      const refs: Ref[] = [];
      collectRefs(m.query, refs);
      for (const { id, offset } of refs) {
        const ref = byId.get(id);
        if (!ref) continue;
        if (ref.metric_type === "input") addInput(ref, offset);
        else if (offset === 0) visit(ref);
      }
    }
  };

  visit(metric);
  return Array.from(found.values()).filter((d) => d.id !== metric.id);
}

function humanizeIdentifier(id: string): string {
  const t = id.replace(/_+/g, " ").trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

/** Fórmula con nombres legibles en vez de identificadores internos. Nunca contiene guiones bajos. */
export function humanFormula(metric: MetricDef, definitions: MetricDef[]): string {
  const nameOf = new Map<string, string>();
  for (const d of definitions) {
    nameOf.set(d.id, d.name);
    if (d.input_key) nameOf.set(d.input_key, d.name);
  }
  let out = "";
  if (metric.formula_expression) {
    out = metric.formula_expression
      .trim()
      .replace(/^=/, "")
      .replace(/([a-z_][a-z0-9_]*)(\s*\()?/gi, (whole, id: string, call?: string) =>
        call ? whole : (nameOf.get(id) ?? humanizeIdentifier(id))
      );
  } else if (metric.query) {
    out = summarizeQuery(metric.query, {
      metricLabel: (id) => nameOf.get(id) ?? humanizeIdentifier(id),
      rawFieldLabel: (key) => humanizeIdentifier(key),
    });
  }
  return out.replace(/_/g, " ");
}

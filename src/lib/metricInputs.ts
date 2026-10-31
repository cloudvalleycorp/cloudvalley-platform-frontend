// Qué datos de carga necesita una métrica calculada y cómo se lee su fórmula
// sin identificadores internos. Funciones puras: no evalúan nada (el cálculo
// es del motor de fórmulas o del backend), solo recorren la definición.
import type { MetricDef, InputsMap } from "@/lib/metrics";
import { requiredInputs } from "@/lib/formulaEngine";
import { summarizeQuery, type QuerySpec } from "@/lib/querySpec";

function collectRefs(q: QuerySpec, out: string[]): void {
  if (q.type === "metric_ref") {
    if (q.metric_id) out.push(q.metric_id);
  } else if (q.type === "arithmetic") {
    collectRefs(q.left, out);
    collectRefs(q.right, out);
  }
}

/** Métricas de carga que esta métrica calculada necesita y no tienen valor en el período. Recorre la fórmula o la query y las calculadas que referencia, sin ciclos. */
export function missingInputsFor(metric: MetricDef, definitions: MetricDef[], values: InputsMap): MetricDef[] {
  const byId = new Map(definitions.map((d) => [d.id, d]));
  const inputByKey = new Map(
    definitions.filter((d) => d.metric_type === "input" && d.input_key).map((d) => [d.input_key as string, d])
  );
  const visited = new Set<string>();
  const found = new Map<string, MetricDef>();

  const addInput = (d: MetricDef) => {
    const v = d.input_key ? values[d.input_key] : undefined;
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
      const refs: string[] = [];
      collectRefs(m.query, refs);
      for (const id of refs) {
        const ref = byId.get(id);
        if (!ref) continue;
        if (ref.metric_type === "input") addInput(ref);
        else visit(ref);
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

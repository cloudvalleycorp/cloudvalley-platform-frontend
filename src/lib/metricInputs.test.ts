import { describe, expect, it } from "vitest";
import type { MetricDef } from "@/lib/metrics";
import { humanFormula, missingInputsFor } from "@/lib/metricInputs";

function def(p: Partial<MetricDef> & { id: string; name: string }): MetricDef {
  return {
    category: "revenue",
    metric_type: "input",
    input_key: null,
    value_type: "money",
    source: null,
    source_connection_id: null,
    formula_expression: null,
    query: null,
    unit: null,
    formula: null,
    description: null,
    why_it_matters: null,
    benchmark: null,
    order_index: 0,
    metric_class: "custom",
    standard_key: null,
    currency: null,
    source_role: null,
    ...p,
  };
}

const cac = def({ id: "m_cac", name: "CAC", input_key: "cac" });
const nuevos = def({ id: "m_nuevos", name: "Clientes nuevos", input_key: "clientes_nuevos", value_type: "count" });
const ingresos = def({ id: "m_ing", name: "Ingresos", input_key: "ingresos" });
const ratio = def({ id: "ratio", name: "Ratio", metric_type: "calculated", formula_expression: "ingresos / cac" });
const total = def({
  id: "ingresos_totales_calculados",
  name: "Ingresos totales calculados",
  metric_type: "calculated",
  formula_expression: "ratio * clientes_nuevos",
});
const porQuery = def({
  id: "q1",
  name: "Gasto por cliente",
  metric_type: "calculated",
  query: {
    type: "arithmetic",
    operator: "/",
    left: { type: "metric_ref", metric_id: "m_cac" },
    right: { type: "metric_ref", metric_id: "m_nuevos", period_offset: -1 },
  },
});
const defs = [cac, nuevos, ingresos, ratio, total, porQuery];

describe("missingInputsFor", () => {
  it("devuelve las métricas de carga sin valor, también a través de otras calculadas", () => {
    expect(missingInputsFor(total, defs, { ingresos: 10 }).map((m) => m.name)).toEqual(["CAC", "Clientes nuevos"]);
  });

  it("no devuelve nada cuando están todos los datos", () => {
    expect(missingInputsFor(total, defs, { ingresos: 1, cac: 2, clientes_nuevos: 3 })).toEqual([]);
  });

  it("recorre una query estructurada", () => {
    expect(missingInputsFor(porQuery, defs, { cac: 5 }, () => ({})).map((m) => m.name)).toEqual(["Clientes nuevos"]);
  });

  it("no se cuelga con referencias circulares", () => {
    const a = def({ id: "a", name: "A", metric_type: "calculated", formula_expression: "b + cac" });
    const b = def({ id: "b", name: "B", metric_type: "calculated", formula_expression: "a + ingresos" });
    expect(missingInputsFor(a, [a, b, cac, ingresos], {}).map((m) => m.name).sort()).toEqual(["CAC", "Ingresos"]);
    const q = def({ id: "q", name: "Q", metric_type: "calculated", query: { type: "metric_ref", metric_id: "q" } });
    expect(missingInputsFor(q, [q], {})).toEqual([]);
  });

  it("ignora métricas inexistentes sin lanzar", () => {
    const rota = def({ id: "r", name: "R", metric_type: "calculated", query: { type: "metric_ref", metric_id: "no_existe" } });
    expect(missingInputsFor(rota, [rota], {})).toEqual([]);
    const rota2 = def({ id: "r2", name: "R2", metric_type: "calculated", formula_expression: "fantasma + 1" });
    expect(missingInputsFor(rota2, [rota2], {})).toEqual([]);
  });

  it("una métrica de carga no necesita nada", () => {
    expect(missingInputsFor(cac, defs, {})).toEqual([]);
  });
});

describe("humanFormula", () => {
  it("reemplaza identificadores por nombres legibles", () => {
    expect(humanFormula(total, defs)).toBe("Ratio * Clientes nuevos");
    expect(humanFormula(ratio, defs)).toBe("Ingresos / CAC");
  });

  it("describe una query con nombres de métricas", () => {
    expect(humanFormula(porQuery, defs)).toContain("CAC");
    expect(humanFormula(porQuery, defs)).not.toContain("m_cac");
  });

  it("nunca devuelve guiones bajos, ni con identificadores desconocidos ni circulares", () => {
    const x = def({ id: "x", name: "X", metric_type: "calculated", formula_expression: "ingresos_totales_calculados + algo_raro" });
    const out = humanFormula(x, [x, total]);
    expect(out).not.toContain("_");
    expect(out).toContain("Ingresos totales calculados");
    const q = def({ id: "q", name: "Q", metric_type: "calculated", query: { type: "metric_ref", metric_id: "id_fantasma" } });
    expect(humanFormula(q, [q])).not.toContain("_");
  });

  it("devuelve texto vacío sin fórmula", () => {
    expect(humanFormula(cac, defs)).toBe("");
  });
});

describe("missingInputsFor con period_offset", () => {
  const conOffset = def({
    id: "qo",
    name: "Variación de CAC",
    metric_type: "calculated",
    query: { type: "metric_ref", metric_id: "m_cac", period_offset: -1 },
  });
  const all = [cac, conOffset];

  it("con el dato en el mes anterior no dice que falta", () => {
    expect(missingInputsFor(conOffset, all, {}, (o) => (o === -1 ? { cac: 5 } : null))).toEqual([]);
  });

  it("con el dato ausente en el mes anterior sí dice que falta", () => {
    expect(missingInputsFor(conOffset, all, { cac: 5 }, () => ({})).map((m) => m.name)).toEqual(["CAC"]);
  });

  it("si el período desplazado no se puede resolver, no marca nada", () => {
    expect(missingInputsFor(conOffset, all, {})).toEqual([]);
    expect(missingInputsFor(conOffset, all, {}, () => null)).toEqual([]);
  });
});

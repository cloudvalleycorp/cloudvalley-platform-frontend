import { describe, expect, it } from "vitest";
import type { MetricDef } from "@/lib/metrics";
import { groupMetrics } from "@/lib/metricSuggestions";

const m = (id: string, name: string, over: Partial<MetricDef> = {}): MetricDef =>
  ({ id, name, category: "general", metric_type: "input", value_type: "money", unit: "USD", currency: null, ...over }) as unknown as MetricDef;

const catalog = [
  m("new_customers", "Clientes Nuevos", { value_type: "count", unit: null }),
  m("churned_customers", "Clientes Perdidos", { value_type: "count", unit: null }),
  m("new_mrr_carga", "Nuevo MRR (carga)"),
  m("headcount", "Headcount", { value_type: "count", unit: null }),
  m("runway", "Runway", { metric_type: "calculated", value_type: "count", unit: "meses" }),
];

describe("groupMetrics", () => {
  it("muestra todas las métricas: lo recomendado primero, las de carga, y las calculadas aparte", () => {
    const g = groupMetrics(catalog, ["new_mrr_carga"]);
    expect(g.suggested.map((x) => x.id)).toEqual(["new_mrr_carga"]);
    expect(g.assignable.map((x) => x.id)).not.toContain("new_mrr_carga");
    expect(g.calculated.map((x) => x.id)).toEqual(["runway"]);
    expect(g.suggested.length + g.assignable.length + g.calculated.length).toBe(catalog.length);
  });

  it("una recomendación que no recibe valores no se agrupa como sugerida", () => {
    const g = groupMetrics(catalog, ["runway"]);
    expect(g.suggested).toEqual([]);
    expect(g.calculated.map((x) => x.id)).toEqual(["runway"]);
  });

  it("sin recomendaciones lista todo, ordenado por categoría y nombre", () => {
    const g = groupMetrics(catalog, []);
    expect(g.suggested).toEqual([]);
    expect(g.assignable.map((x) => x.name)).toEqual(["Clientes Nuevos", "Clientes Perdidos", "Headcount", "Nuevo MRR (carga)"]);
  });
});

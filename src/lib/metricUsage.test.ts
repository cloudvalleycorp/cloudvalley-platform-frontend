import { describe, expect, it } from "vitest";
import { usageOf, usageSentence } from "@/lib/metricUsage";
import type { MetricDef } from "@/lib/metrics";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";

const def = (over: Partial<MetricDef>) => ({ id: "x", name: "X", metric_type: "input", input_key: null, query: null, formula_expression: null, ...over }) as unknown as MetricDef;

const revenue = def({ id: "m-rev", name: "Revenue", input_key: "revenue" });
const margin = def({
  id: "m-margin",
  name: "Margen",
  metric_type: "calculated",
  query: { type: "arithmetic", operator: "/", left: { type: "metric_ref", metric_id: "m-rev" }, right: { type: "constant", value: 2 } },
});
const legacy = def({ id: "m-old", name: "Vieja", metric_type: "calculated", formula_expression: "revenue * 2" });
const other = def({ id: "m-other", name: "Otra", metric_type: "calculated", formula_expression: "otra_cosa + 1" });
const req = { requirement_id: "r1", name: "Revenue mensual", source_fund_name: "Fondo Norte", linked_own_metric_id: "m-rev" } as unknown as FundRequiredMetricRow;

describe("usageOf", () => {
  it("encuentra las métricas que la usan por query o por fórmula anterior, y los pedidos de fondos que cumple", () => {
    const u = usageOf(revenue, [revenue, margin, legacy, other], [req]);
    expect(u.calculatedBy.map((m) => m.id).sort()).toEqual(["m-margin", "m-old"]);
    expect(u.requirements).toEqual([req]);
  });
  it("sin usos, la frase lo dice sin inventar reportes", () => {
    const u = usageOf(other, [revenue, other], []);
    expect(usageSentence(u)).toBe("No la usa ninguna otra métrica ni pedido de un fondo.");
  });
  it("la frase nombra métricas y pedidos", () => {
    const s = usageSentence(usageOf(revenue, [revenue, margin], [req]));
    expect(s).toContain("Margen");
    expect(s).toContain("«Revenue mensual» de Fondo Norte");
  });
});

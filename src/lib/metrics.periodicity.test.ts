import { describe, expect, it } from "vitest";
import { toMetricDef } from "@/lib/metrics";
import type { FinancialMetricDef } from "@/lib/financialData";

const base = { metric_id: "m1", name: "MRR", category: "x", metric_type: "input", input_key: "k", formula_expression: null, unit: "USD", display_order: 1 } as unknown as FinancialMetricDef;

describe("toMetricDef: periodicity", () => {
  it("conserva la periodicidad que manda el servidor", () => {
    expect(toMetricDef({ ...base, periodicity: "quarterly" }).periodicity).toBe("quarterly");
  });
  it("sin periodicidad queda null", () => {
    expect(toMetricDef(base).periodicity).toBeNull();
  });
});

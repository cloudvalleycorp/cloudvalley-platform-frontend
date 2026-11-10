import { describe, expect, it } from "vitest";
import { currenciesFromRecordMeta, isWithoutCurrency } from "@/lib/valueCurrency";
import { formatMetricValue, type MetricDef } from "@/lib/metrics";
import { formatMetricUnit } from "@/lib/formatAmount";

const revenue = { id: "m1", metric_type: "input", input_key: "revenue", value_type: "money", unit: "USD" } as unknown as MetricDef;
const customers = { id: "m2", metric_type: "input", input_key: "customers", value_type: "count", unit: "" } as unknown as MetricDef;

describe("currenciesFromRecordMeta", () => {
  it("lee la moneda de cada valor y conserva el null de un valor sin moneda", () => {
    const out = currenciesFromRecordMeta({ "2026-10": { revenue: { currency: null }, cac: { currency: "ARS" } } });
    expect(out).toEqual({ "2026-10": { revenue: null, cac: "ARS" } });
  });
  it("ignora lo que no tiene la forma esperada", () => {
    expect(currenciesFromRecordMeta(undefined)).toEqual({});
    expect(currenciesFromRecordMeta("x")).toEqual({});
  });
});

describe("isWithoutCurrency (D-07)", () => {
  const cur = { "2026-10": { revenue: null as string | null, customers: null as string | null } };
  it("es verdadero solo para un valor de dinero cargado sin moneda", () => {
    expect(isWithoutCurrency(revenue, cur, "2026-10")).toBe(true);
    expect(isWithoutCurrency(customers, cur, "2026-10")).toBe(false);
  });
  it("sin información de moneda no afirma nada", () => {
    expect(isWithoutCurrency(revenue, {}, "2026-10")).toBe(false);
    expect(isWithoutCurrency(revenue, { "2026-10": { revenue: "USD" } }, "2026-10")).toBe(false);
  });
});

describe("formatos sin moneda (D-07)", () => {
  it("formatMetricValue no pone $ si el valor no tiene moneda", () => {
    expect(formatMetricValue(15000, "USD", true)).toBe("15.0k (sin moneda)");
    expect(formatMetricValue(15000, "USD")).toBe("$15.0k");
  });
  it("formatMetricUnit no pone $ si el valor no tiene moneda", () => {
    expect(formatMetricUnit(15000, "USD", "es", true, true)).toBe("15,0k (sin moneda)");
    expect(formatMetricUnit(15000, "USD", "es", true)).toBe("$15,0k");
  });
});

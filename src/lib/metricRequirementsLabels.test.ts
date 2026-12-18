import { describe, expect, it } from "vitest";
import { coverageSummary, formatRequirementValue, isValidCurrencyCode, joinRequirementParts, normalizeCurrencyCode, requirementUnitLabel } from "@/lib/metricRequirements";

describe("coverageSummary (INV-32)", () => {
  it("aclara las startups que no tienen el requisito cuando el denominador no cierra con el portfolio", () => {
    expect(coverageSummary(5, 6, 7)).toBe("5/6 al día (1 no exigido)");
    expect(coverageSummary(2, 3, 6)).toBe("2/3 al día (3 no exigidos)");
  });

  it("sin diferencia, o sin total del portfolio, queda como antes", () => {
    expect(coverageSummary(5, 6, 6)).toBe("5/6 al día");
    expect(coverageSummary(5, 6)).toBe("5/6 al día");
    expect(coverageSummary(1, 4, 3)).toBe("1/4 al día");
  });
});

describe("requirementUnitLabel (INV-59, INV-40)", () => {
  it("Cantidad muestra la unidad o, sin ella, Cantidad", () => {
    expect(requirementUnitLabel("", "count")).toBe("Cantidad");
    expect(requirementUnitLabel("   ", "count")).toBe("Cantidad");
    expect(requirementUnitLabel(null, "count")).toBe("Cantidad");
    expect(requirementUnitLabel("clientes", "count")).toBe("clientes");
  });
  it("Dinero muestra la moneda o Dinero; Porcentaje siempre %; Texto nada", () => {
    expect(requirementUnitLabel("USD", "money")).toBe("USD");
    expect(requirementUnitLabel(null, "money")).toBe("Dinero");
    expect(requirementUnitLabel("pct", "percentage")).toBe("%");
    expect(requirementUnitLabel(null, "percentage")).toBe("%");
    expect(requirementUnitLabel("algo", "text")).toBe("");
    expect(requirementUnitLabel(null, "text")).toBe("");
  });
  it("la línea descarta las partes vacías: Texto no empieza con ' · '", () => {
    expect(joinRequirementParts([requirementUnitLabel(null, "text"), "Mensual", false, null])).toBe("Mensual");
    expect(joinRequirementParts([requirementUnitLabel(null, "count"), "Mensual"])).toBe("Cantidad · Mensual");
  });
});

describe("moneda (INV-40)", () => {
  it("normaliza a mayúsculas y valida contra la librería, no contra una lista a mano", () => {
    expect(normalizeCurrencyCode(" usd ")).toBe("USD");
    expect(isValidCurrencyCode("USD")).toBe(true);
    expect(isValidCurrencyCode("EUR")).toBe(true);
    expect(isValidCurrencyCode("ZZZ")).toBe(false);
    expect(isValidCurrencyCode("US")).toBe(false);
    expect(isValidCurrencyCode("dólares")).toBe(false);
  });
  it("formatRequirementValue usa la moneda válida en lugar del $ fijo", () => {
    expect(formatRequirementValue(1500, { value_type: "money", unit: "EUR" })).toBe(`${(1500).toLocaleString()} EUR`);
    expect(formatRequirementValue(1500, { value_type: "money", unit: null })).toBe(`$${(1500).toLocaleString()}`);
    expect(formatRequirementValue(1500, { value_type: "money", unit: "dólares" })).toBe(`$${(1500).toLocaleString()}`);
    expect(formatRequirementValue(null, { value_type: "money", unit: "EUR" })).toBe("Sin dato");
  });
});

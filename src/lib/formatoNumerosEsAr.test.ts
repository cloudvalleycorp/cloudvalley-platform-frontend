// B8-02: números es-AR y moneda nunca asumida en gráficos, tarjetas y PDF del reporte.
import { describe, expect, it } from "vitest";
import { formatMetricUnit } from "@/lib/formatAmount";
import { formatMetricValue, type MetricDef } from "@/lib/metrics";
import { formatPdfValue } from "@/lib/reportPdf";
import { moneyGroupLabel } from "@/lib/reportChartGroups";
import { valueCurrencyOf } from "@/lib/valueCurrency";
import { formatRequirementValue } from "@/lib/metricRequirements";

describe("formatMetricValue: formato es-AR (B8-02)", () => {
  it("abrevia con coma decimal, como la tarjeta", () => {
    expect(formatMetricValue(18_000, null)).toBe("18,0k");
    expect(formatMetricValue(10_500, null)).toBe("10,5k");
    expect(formatMetricValue(1_700_000, null)).toBe("1,7M");
  });
  it("decimales con coma y sin abreviar debajo de mil", () => {
    expect(formatMetricValue(4.2, "%")).toBe("4,2%");
    expect(formatMetricValue(3.456, "x")).toBe("3,46x");
    expect(formatMetricValue(11.4, "meses")).toBe("11,4 meses");
    expect(formatMetricValue(999.5, null)).toBe("999,5");
  });
  it("negativos con signo y el mismo formato", () => {
    expect(formatMetricValue(-18_000, null)).toBe("-18,0k");
    expect(formatMetricValue(-4.2, "%")).toBe("-4,2%");
  });
  it("un cero real se muestra como cero y un faltante como Sin dato", () => {
    expect(formatMetricValue(0, "USD")).toBe("0");
    expect(formatMetricValue(0, "%")).toBe("0,0%");
    expect(formatMetricValue(null, "USD")).toBe("Sin dato");
  });
  it("ticks del eje del gráfico (redondeados): es-AR y sin símbolo", () => {
    expect(formatMetricValue(Math.round(9_000.4), "USD")).toBe("9,0k");
    expect(formatMetricValue(Math.round(-10_500), "USD")).toBe("-10,5k");
  });
  it("un monto sin moneda conocida no lleva $ ni USD", () => {
    expect(formatMetricValue(18_000, "USD")).toBe("18,0k");
    expect(formatMetricValue(18_000, "$")).toBe("18,0k");
    expect(formatMetricValue(500, "USD")).toBe("500");
  });
  it("un monto cargado sin moneda lo dice, sin símbolo", () => {
    expect(formatMetricValue(15_000, "USD", null)).toBe("15,0k (sin moneda)");
  });
  it("un monto con moneda explícita lleva su código, como el Explorador", () => {
    expect(formatMetricValue(18_000, "USD", "USD")).toBe("USD 18,0k");
    expect(formatMetricValue(90_000, "USD", "ARS")).toBe("ARS 90,0k");
    expect(formatMetricValue(-500, "USD", "EUR")).toBe("EUR -500");
  });
});

describe("formatMetricUnit: la moneda sale del valor, no de la unidad de la definición (B8-02)", () => {
  it("compacto sin moneda conocida: solo el número", () => {
    expect(formatMetricUnit(1_700_000, "USD", "es", true)).toBe("1,7M");
  });
  it("compacto con moneda: código y número", () => {
    expect(formatMetricUnit(1_700_000, "USD", "es", true, "USD")).toBe("USD 1,7M");
  });
  it("completo con moneda: código y número completo", () => {
    expect(formatMetricUnit(18_000, "USD", "es", false, "USD")).toBe("USD 18.000");
    expect(formatMetricUnit(18_000.5, "USD", "es", false, "ARS")).toBe("ARS 18.000,50");
  });
  it("completo sin moneda conocida no afirma USD", () => {
    expect(formatMetricUnit(18_000, "USD", "es")).toBe("18.000");
  });
});

describe("formatPdfValue: el PDF no asume dólar (B8-02)", () => {
  it("monto con moneda, sin moneda y sin moneda conocida", () => {
    expect(formatPdfValue(18_000, "USD", "USD")).toBe("USD 18.000");
    expect(formatPdfValue(15_000, "USD", null)).toBe("15.000 (sin moneda)");
    expect(formatPdfValue(18_000, "$")).toBe("18.000");
  });
  it("conserva es-AR en porcentajes y decimales", () => {
    expect(formatPdfValue(4.2, "%")).toBe("4,2%");
    expect(formatPdfValue(1234.56, null)).toBe("1.234,56");
  });
});

const revenue = { id: "m1", metric_type: "input", input_key: "revenue", value_type: "money", unit: "USD", currency: null } as unknown as MetricDef;
const declared = { ...revenue, id: "m3", currency: "ARS" } as MetricDef;
const mrr = { id: "m2", metric_type: "calculated", input_key: null, value_type: "money", unit: "USD", currency: null } as unknown as MetricDef;
const churn = { id: "m4", metric_type: "input", input_key: "churn", value_type: "percentage", unit: "%", currency: null } as unknown as MetricDef;

describe("valueCurrencyOf: moneda de un valor (B8-02)", () => {
  it("la del valor cargado, aunque sea null (sin moneda)", () => {
    expect(valueCurrencyOf(revenue, { "2026-10": { revenue: "USD" } }, "2026-10")).toBe("USD");
    expect(valueCurrencyOf(revenue, { "2026-10": { revenue: null } }, "2026-10")).toBeNull();
  });
  it("sin dato del valor, la declarada en la definición; nunca la unidad 'USD'", () => {
    expect(valueCurrencyOf(declared, {}, "2026-10")).toBe("ARS");
    expect(valueCurrencyOf(revenue, {}, "2026-10")).toBeUndefined();
    expect(valueCurrencyOf(mrr, {}, "2026-10")).toBeUndefined();
  });
  it("una métrica que no es un monto no tiene moneda", () => {
    expect(valueCurrencyOf(churn, { "2026-10": { churn: "USD" } }, "2026-10")).toBeUndefined();
  });
});

describe("moneyGroupLabel: el rótulo del gráfico de montos no inventa una moneda (B8-02)", () => {
  const s = (spark: (number | null)[], sparkCurrencies: (string | null | undefined)[]) => ({ spark, sparkCurrencies });
  it("una sola moneda en todos los valores: su código", () => {
    expect(moneyGroupLabel([s([1, null, 2], ["USD", undefined, "USD"])])).toBe("USD");
  });
  it("sin moneda: lo dice; sin moneda conocida: no afirma ninguna", () => {
    expect(moneyGroupLabel([s([15_000, 18_000], [null, null])])).toBe("Montos sin moneda");
    expect(moneyGroupLabel([s([15_000], [undefined])])).toBe("Montos");
    expect(moneyGroupLabel([{ spark: [1, 2] }])).toBe("Montos");
    expect(moneyGroupLabel([s([1, 2], ["USD", undefined])])).toBe("Montos");
  });
  it("monedas distintas o una parte sin moneda: lo dice", () => {
    expect(moneyGroupLabel([s([1], ["USD"]), s([2], ["ARS"])])).toBe("Montos en varias monedas");
    expect(moneyGroupLabel([s([1, 2], ["USD", null])])).toBe("Montos, algunos sin moneda");
  });
  it("los meses sin dato no cuentan", () => {
    expect(moneyGroupLabel([s([null, 2], [null, "USD"])])).toBe("USD");
  });
});

describe("formatRequirementValue: portfolio del fondo en es-AR y sin $ (B8-02)", () => {
  it("monto sin símbolo, porcentaje con coma y cantidad con punto de miles", () => {
    expect(formatRequirementValue(18_000.5, { value_type: "money", unit: null })).toBe("18.000,5");
    expect(formatRequirementValue(4.2, { value_type: "percentage", unit: null })).toBe("4,2%");
    expect(formatRequirementValue(1234, { value_type: "count", unit: null })).toBe("1.234");
    expect(formatRequirementValue(null, { value_type: "money", unit: null })).toBe("Sin dato");
  });
});

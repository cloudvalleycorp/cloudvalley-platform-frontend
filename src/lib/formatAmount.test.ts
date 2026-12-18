import { describe, expect, it } from "vitest";
import { formatAmount, formatMetricNumber, formatMetricUnit, formatNumberExample, formatSignedChangePercent, toPlainNumber } from "@/lib/formatAmount";

describe("formatSignedChangePercent: % de cambio de los gráficos (ADR-0069)", () => {
  it.each([
    // valor, es, en
    [84000, "+84.000,0%", "+84,000.0%"],
    [0.135, "+0,1%", "+0.1%"],
    [15, "+15,0%", "+15.0%"],
    [13.5, "+13,5%", "+13.5%"],
    [-13.5, "-13,5%", "-13.5%"],
    [-0.04, "0,0%", "0.0%"],
    [0.04, "0,0%", "0.0%"],
    [0, "0,0%", "0.0%"],
  ])("%s", (value, es, en) => {
    expect(formatSignedChangePercent(value, "es")).toBe(es);
    expect(formatSignedChangePercent(value, "en")).toBe(en);
    expect(formatSignedChangePercent(value, null)).toBe(es);
  });
});

describe("formatAmount: un solo formateador con el formato de la startup", () => {
  it("formato es: punto de miles y coma decimal", () => {
    expect(formatAmount(1234.56, { numberFormat: "es", valueType: "count" })).toBe("1.234,56");
    expect(formatAmount(1234, { numberFormat: "es", valueType: "count" })).toBe("1.234");
  });
  it("formato en: coma de miles y punto decimal", () => {
    expect(formatAmount(1234.56, { numberFormat: "en", valueType: "count" })).toBe("1,234.56");
  });
  it("la moneda forma parte del valor con su código ISO", () => {
    expect(formatAmount(1234.56, { numberFormat: "es", valueType: "money", currency: "USD" })).toBe("USD 1.234,56");
  });
  it("dinero sin moneda se dice, nunca se inventa USD", () => {
    expect(formatAmount(500, { numberFormat: "es", valueType: "money", currency: null })).toBe("500 (sin moneda)");
  });
  it("porcentaje lleva el símbolo", () => {
    expect(formatAmount(12.5, { numberFormat: "es", valueType: "percentage" })).toBe("12,5%");
  });
  it("sin formato configurado se lee con el formato es y no inventa otro", () => {
    expect(formatAmount(12000, { numberFormat: null, valueType: "count" })).toBe("12.000");
  });
  it("un cero cargado es 0, no un faltante", () => {
    expect(formatAmount(0, { numberFormat: "es", valueType: "count" })).toBe("0");
  });
  it("el ejemplo sigue el formato", () => {
    expect(formatNumberExample("es")).toBe("1.234,56");
    expect(formatNumberExample("en")).toBe("1,234.56");
    expect(formatNumberExample(null)).toBe("1.234,56");
  });
});

describe("toPlainNumber: solo para corregir un valor existente (update-record recibe un número)", () => {
  it("acepta un número sin separadores de miles según el formato", () => {
    expect(toPlainNumber("1234,5", "es")).toBe(1234.5);
    expect(toPlainNumber("1234.5", "en")).toBe(1234.5);
    expect(toPlainNumber("900", "es")).toBe(900);
  });
  it("acepta separadores de miles bien agrupados con el formato de la startup (D-03)", () => {
    expect(toPlainNumber("2.700,25", "es")).toBe(2700.25);
    expect(toPlainNumber("1.234.567", "es")).toBe(1234567);
    expect(toPlainNumber("2,700.25", "en")).toBe(2700.25);
    expect(toPlainNumber("-1,000", "en")).toBe(-1000);
  });
  it("rechaza miles mal agrupados, el separador del otro formato o texto que no es un número", () => {
    expect(toPlainNumber("12.34.5", "es")).toBeNull();
    expect(toPlainNumber("1,234.5", "es")).toBeNull();
    expect(toPlainNumber("2.700,25", "en")).toBeNull();
    expect(toPlainNumber("abc", "es")).toBeNull();
    expect(toPlainNumber("", "es")).toBeNull();
  });
});

describe("toPlainNumber sin formato configurado", () => {
  it("no adivina los miles: un número con puntos queda ambiguo", () => {
    expect(toPlainNumber("1.234", null)).toBeNull();
    expect(toPlainNumber("1234,5", null)).toBe(1234.5);
  });
});

describe("formatMetricUnit: valores de métricas con el formato de la startup", () => {
  it("compacto con coma decimal (es)", () => {
    expect(formatMetricUnit(1_700_000, "USD", "es", true)).toBe("$1,7M");
    expect(formatMetricUnit(155_000, "USD", "es", true)).toBe("$155k");
    expect(formatMetricUnit(72, "%", "es", true)).toBe("72%");
  });
  it("completo con miles (es) y moneda como parte del valor", () => {
    expect(formatMetricUnit(12_500, "USD", "es")).toBe("USD 12.500");
    expect(formatMetricUnit(155_000, "USD", "es")).toBe("USD 155.000");
    expect(formatMetricUnit(72, "%", "es")).toBe("72,0%");
    expect(formatMetricUnit(1234, null, "es")).toBe("1.234");
  });
  it("formato en y sin formato configurado", () => {
    expect(formatMetricUnit(1_700_000, "USD", "en", true)).toBe("$1.7M");
    expect(formatMetricUnit(1234.5, null, null)).toBe("1.234,5");
  });
  it("otras unidades", () => {
    expect(formatMetricUnit(3.456, "x", "es")).toBe("3,46x");
    expect(formatMetricUnit(14.25, "meses", "es")).toBe("14,3 meses");
  });
});

describe("formatAmount: decimales significativos", () => {
  it("no redondea a 2 un valor guardado con más decimales", () => {
    expect(formatAmount(1.234, { numberFormat: "es", valueType: "money", currency: "ARS" })).toBe("ARS 1,234");
    expect(formatAmount(1234.5, { numberFormat: "en", valueType: "money", currency: "USD" })).toBe("USD 1,234.50");
  });
  it("los valores calculados siguen con hasta 2 decimales", () => {
    expect(formatMetricUnit(3.14159, null, "es")).toBe("3,14");
  });
});

describe("formatAmount: el cero final de un monto con decimales no se pierde (D-06)", () => {
  it("muestra 2.500,50 y no 2.500,5", () => {
    expect(formatAmount(2500.5, { numberFormat: "es", valueType: "money", currency: "USD" })).toBe("USD 2.500,50");
    expect(formatAmount(2500.5, { numberFormat: "en", valueType: "money", currency: "USD" })).toBe("USD 2,500.50");
  });
  it("un monto entero no suma decimales y uno con más de dos los conserva", () => {
    expect(formatAmount(10000, { numberFormat: "es", valueType: "money", currency: "USD" })).toBe("USD 10.000");
    expect(formatAmount(2500.125, { numberFormat: "es", valueType: "money", currency: "USD" })).toBe("USD 2.500,125");
  });
});

describe("FND-17: el dinero lleva los mismos decimales en toda la serie", () => {
  const serie = [466, 468.29, 468.2, 0];
  it("formatMetricUnit completo y formatMetricNumber", () => {
    expect(serie.map((v) => formatMetricUnit(v, "USD", "es"))).toEqual(["USD 466,00", "USD 468,29", "USD 468,20", "USD 0,00"]);
    expect(serie.map((v) => formatMetricNumber(v, "USD", "en"))).toEqual(["466.00", "468.29", "468.20", "0.00"]);
  });
  it("compacto bajo 1.000 también fija 2 decimales", () => {
    expect(serie.map((v) => formatMetricUnit(v, "USD", "es", true))).toEqual(["$466,00", "$468,29", "$468,20", "$0,00"]);
  });
});

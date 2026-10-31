import { describe, expect, it } from "vitest";
import { formatAmount, formatNumberExample, toPlainNumber } from "@/lib/formatAmount";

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
  it("rechaza lo que tiene separadores de miles o no es un número", () => {
    expect(toPlainNumber("1.234,5", "es")).toBeNull();
    expect(toPlainNumber("abc", "es")).toBeNull();
    expect(toPlainNumber("", "es")).toBeNull();
  });
});

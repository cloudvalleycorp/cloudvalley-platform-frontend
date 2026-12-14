import { describe, expect, it } from "vitest";
import { lastCompletePeriod, compareWithPrevious, formatChangePercent, previousCalendarPeriod, variationLabel, variationDelta, roundsToNoChange } from "@/lib/variation";

describe("variación rotulada (F.4)", () => {
  it("el mes anterior calendario cruza el año", () => {
    expect(previousCalendarPeriod("2026-01")).toBe("2025-12");
    expect(previousCalendarPeriod("2026-10")).toBe("2026-09");
  });
  it("compara contra el mes calendario anterior y lo nombra", () => {
    const r = compareWithPrevious({ "2026-08": 50, "2026-09": 100, "2026-10": 110 }, "2026-10");
    expect(r.comparedPeriod).toBe("2026-09");
    expect(r.change).toBeCloseTo(10);
    expect(r.label).toBe("vs. septiembre");
  });
  it("si falta el mes anterior compara contra el último dato anterior y lo rotula con su mes", () => {
    const r = compareWithPrevious({ "2026-07": 100, "2026-10": 150 }, "2026-10");
    expect(r.comparedPeriod).toBe("2026-07");
    expect(r.label).toBe("vs. julio");
    expect(r.change).toBeCloseTo(50);
  });
  it("agrega el año cuando el mes comparado es de otro año", () => {
    expect(compareWithPrevious({ "2025-12": 10, "2026-01": 12 }, "2026-01").label).toBe("vs. diciembre 2025");
    expect(variationLabel("2025-12", "2026-01")).toBe("vs. diciembre 2025");
  });
  it("sin dato anterior o dato actual no inventa nada", () => {
    expect(compareWithPrevious({ "2026-10": 5 }, "2026-10")).toEqual({ change: null, comparedPeriod: null, label: null });
    expect(compareWithPrevious({ "2026-09": 5 }, "2026-10").label).toBeNull();
  });
  it("una base en cero no da variación ni rótulo", () => {
    expect(compareWithPrevious({ "2026-09": 0, "2026-10": 5 }, "2026-10").label).toBeNull();
  });
  it("formatea con coma decimal", () => {
    expect(formatChangePercent(-12.34)).toBe("12,3");
  });
  it("usa el formato de la startup y no rellena un decimal en cero", () => {
    expect(formatChangePercent(124900.04, "es")).toBe("124.900");
    expect(formatChangePercent(640.1, "es")).toBe("640,1");
    expect(formatChangePercent(640.1, "en")).toBe("640.1");
    expect(formatChangePercent(124900, "en")).toBe("124,900");
    expect(variationDelta(124900, "vs. noviembre", "es").text).toBe("124.900% vs. noviembre");
    expect(variationDelta(-12.34, "vs. mayo", "en").text).toBe("12.3% vs. mayo");
  });
});

describe("último mes completo (Portfolio)", () => {
  it("es el mes anterior al actual y cruza el año", () => {
    expect(lastCompletePeriod(new Date(2026, 10, 14))).toBe("2026-10");
    expect(lastCompletePeriod(new Date(2026, 0, 2))).toBe("2025-12");
  });
});

describe("variationDelta (INV-22)", () => {
  const label = "vs. octubre";
  it("sin comparación no lleva flecha", () => {
    expect(variationDelta(null, null)).toEqual({ text: "Sin comparación" });
  });
  it("un cambio de 0 es Sin cambios y no lleva flecha", () => {
    expect(variationDelta(0, label)).toEqual({ text: "Sin cambios vs. octubre" });
  });
  it("un cambio que redondea a 0,0 no se muestra como 0,0% con flecha", () => {
    expect(variationDelta(0.04, label).trend).toBeUndefined();
    expect(variationDelta(-0.04, label).trend).toBeUndefined();
  });
  it("sube y baja con su flecha y el valor absoluto", () => {
    expect(variationDelta(12.34, label)).toEqual({ text: "12,3% vs. octubre", trend: "up" });
    expect(variationDelta(-12.34, label)).toEqual({ text: "12,3% vs. octubre", trend: "down" });
  });
});

describe("roundsToNoChange", () => {
  it("trata como sin cambio lo que redondea a 0,0 (editor, PDF y tarjeta coinciden)", () => {
    expect([0, 0.04, -0.04].map(roundsToNoChange)).toEqual([true, true, true]);
    expect([0.05, -0.1, 5].map(roundsToNoChange)).toEqual([false, false, false]);
  });
});

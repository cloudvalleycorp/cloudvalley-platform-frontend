import { describe, expect, it } from "vitest";
import { formatCardValue } from "@/lib/reportCardValue";

describe("formatCardValue", () => {
  it.each([
    // valor, unidad, es, en
    [84000, "USD", "$84.000", "$84,000"],
    [0.135, "x", "0,14 x", "0.14 x"],
    [15, "%", "15,0%", "15.0%"],
    [13.5, "%", "13,5%", "13.5%"],
    [-13.5, "%", "-13,5%", "-13.5%"],
    [-0.04, "%", "0,0%", "0.0%"],
    [0, "%", "0,0%", "0.0%"],
    [35, "meses", "35,0 meses", "35.0 meses"],
    [13.5, "meses", "13,5 meses", "13.5 meses"],
    [84000, null, "84.000", "84,000"],
  ])("%s en %s", (value, unit, es, en) => {
    expect(formatCardValue(value, unit, "es")).toBe(es);
    expect(formatCardValue(value, unit, "en")).toBe(en);
    expect(formatCardValue(value, unit, null)).toBe(es);
  });

  it("un monto sin moneda no afirma $", () => {
    expect(formatCardValue(84000, "USD", "es", true)).toBe("84.000 (sin moneda)");
    expect(formatCardValue(84000, "USD", "en", true)).toBe("84,000 (sin moneda)");
    expect(formatCardValue(84000, "USD", null, true)).toBe("84.000 (sin moneda)");
  });
});

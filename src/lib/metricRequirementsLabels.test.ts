import { describe, expect, it } from "vitest";
import { coverageSummary, requirementUnitLabel } from "@/lib/metricRequirements";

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

describe("requirementUnitLabel (INV-59)", () => {
  it("muestra Cantidad cuando falta la unidad y respeta la que existe", () => {
    expect(requirementUnitLabel("")).toBe("Cantidad");
    expect(requirementUnitLabel("   ")).toBe("Cantidad");
    expect(requirementUnitLabel(null)).toBe("Cantidad");
    expect(requirementUnitLabel(undefined)).toBe("Cantidad");
    expect(requirementUnitLabel("USD")).toBe("USD");
  });
});

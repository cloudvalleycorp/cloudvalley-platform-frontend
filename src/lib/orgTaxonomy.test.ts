import { describe, expect, it } from "vitest";
import { businessModelLabel } from "@/lib/orgTaxonomy";

describe("businessModelLabel (FND-36)", () => {
  it("muestra la etiqueta del catálogo igual para todos los roles", () => {
    expect(businessModelLabel("saas")).toBe("SaaS");
    expect(businessModelLabel("ecommerce")).toBe("E-commerce");
  });
  it("un valor fuera del catálogo se muestra sin guiones bajos y sin cambiar mayúsculas", () => {
    expect(businessModelLabel("saas_b2b")).toBe("saas b2b");
  });
  it("sin valor devuelve null", () => {
    expect(businessModelLabel(null)).toBeNull();
    expect(businessModelLabel("")).toBeNull();
  });
});

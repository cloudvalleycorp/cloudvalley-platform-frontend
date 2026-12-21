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
  it("ignora mayúsculas y espacios de los bordes al buscar en el catálogo (ADM-12)", () => {
    expect(businessModelLabel("Saas")).toBe("SaaS");
    expect(businessModelLabel(" saas ")).toBe("SaaS");
    expect(businessModelLabel("MARKETPLACE")).toBe("Marketplace");
  });
  it("sin valor devuelve null", () => {
    expect(businessModelLabel(null)).toBeNull();
    expect(businessModelLabel("")).toBeNull();
  });
});

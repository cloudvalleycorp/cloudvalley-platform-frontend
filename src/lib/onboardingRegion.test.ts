import { afterEach, describe, expect, it, vi } from "vitest";
import { suggestCurrency, suggestNumberFormat, suggestTimezone, FORMAT_PREVIEW } from "@/lib/onboardingRegion";

afterEach(() => vi.restoreAllMocks());

describe("sugerencias del onboarding", () => {
  it("el huso sale del navegador", () => {
    vi.spyOn(Intl, "DateTimeFormat").mockImplementation(
      () => ({ resolvedOptions: () => ({ timeZone: "America/Argentina/Buenos_Aires" }) }) as unknown as Intl.DateTimeFormat
    );
    expect(suggestTimezone()).toBe("America/Argentina/Buenos_Aires");
  });

  it("el formato se infiere de la configuración regional solo si es inequívoco", () => {
    expect(suggestNumberFormat("es-AR")).toBe("es");
    expect(suggestNumberFormat("de-DE")).toBe("es");
    expect(suggestNumberFormat("en-US")).toBe("en");
    expect(suggestNumberFormat("fr-FR")).toBeNull(); // separador con espacio: no se adivina
    expect(suggestNumberFormat("x")).toBeNull();
  });

  it("la vista previa muestra ambos formatos", () => {
    expect(FORMAT_PREVIEW).toEqual({ es: "1.234,56", en: "1,234.56" });
  });

  it("la moneda se sugiere solo con un país inequívoco", () => {
    expect(suggestCurrency("America/Argentina/Cordoba")).toBe("ARS");
    expect(suggestCurrency("America/Sao_Paulo")).toBe("BRL");
    expect(suggestCurrency("America/Panama")).toBeNull();
    expect(suggestCurrency("UTC")).toBeNull();
    expect(suggestCurrency(null)).toBeNull();
  });
});

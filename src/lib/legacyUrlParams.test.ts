import { describe, expect, it } from "vitest";
import { normalizeLegacySearch } from "@/lib/legacyUrlParams";

describe("normalizeLegacySearch", () => {
  it("una URL ya nueva no cambia", () => {
    expect(normalizeLegacySearch("?tab=explorer&month=2026-01")).toBeNull();
    expect(normalizeLegacySearch("")).toBeNull();
  });

  it("convierte claves viejas y conserva las demás", () => {
    expect(normalizeLegacySearch("?paso=1&next=%2Fdashboard")).toBe("?step=1&next=%2Fdashboard");
    expect(normalizeLegacySearch("?empresa=c1&periodo=2026-11")).toBe("?company=c1&period=2026-11");
  });

  it("convierte valores viejos de pestañas y vistas", () => {
    expect(normalizeLegacySearch("?tab=accesos")).toBe("?tab=access");
    expect(normalizeLegacySearch("?vista=mensual&categoria=revenue")).toBe("?view=monthly&category=revenue");
    expect(normalizeLegacySearch("?modo=vista-previa")).toBe("?mode=preview");
    expect(normalizeLegacySearch("?estado=borradores")).toBe("?status=drafts");
    expect(normalizeLegacySearch("?tab=sources&section=planillas")).toBe("?tab=sources&section=sheets");
  });

  it("convierte los ids de bloque viejos, también con la clave vieja", () => {
    expect(normalizeLegacySearch("?block=zona-peligro")).toBe("?block=danger-zone");
    expect(normalizeLegacySearch("?bloque=conexiones-ia")).toBe("?block=ai-connections");
    expect(normalizeLegacySearch("?block=no-enviar")).toBe("?block=do-not-send");
    expect(normalizeLegacySearch("?block=historial")).toBe("?block=history");
    expect(normalizeLegacySearch("?block=plan")).toBeNull();
  });

  it("convierte solo el prefijo de ?panel= y no toca el id", () => {
    expect(normalizeLegacySearch("?panel=fondo-abc-123")).toBe("?panel=fund-abc-123");
    expect(normalizeLegacySearch("?panel=compartir-documento-d1")).toBe("?panel=share-document-d1");
    expect(normalizeLegacySearch("?panel=fund-abc")).toBeNull();
  });

  it("si ya viene la clave nueva, gana la nueva", () => {
    expect(normalizeLegacySearch("?mes=2026-01&month=2026-02")).toBe("?month=2026-02");
  });

  it("no lee propiedades heredadas del objeto como si fueran equivalencias", () => {
    expect(normalizeLegacySearch("?constructor=1")).toBeNull();
    expect(normalizeLegacySearch("?__proto__=1")).toBeNull();
    expect(normalizeLegacySearch("?toString=1&hasOwnProperty=2")).toBeNull();
    expect(normalizeLegacySearch("?view=constructor")).toBeNull();
    expect(normalizeLegacySearch("?view=__proto__")).toBeNull();
    expect(normalizeLegacySearch("?constructor=1&paso=2")).toBe("?constructor=1&step=2");
  });
});

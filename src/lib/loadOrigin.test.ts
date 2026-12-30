import { describe, expect, it } from "vitest";
import { loadOriginLabel } from "@/lib/loadOrigin";

describe("loadOriginLabel", () => {
  it("traduce cada origen conocido", () => {
    expect(loadOriginLabel("manual")).toBe("Carga manual");
    expect(loadOriginLabel("mcp")).toBe("Cargado con IA");
    expect(loadOriginLabel("schedule")).toBe("Sincronización");
    expect(loadOriginLabel("admin_correction")).toBe("Corrección del equipo de CloudValley");
    expect(loadOriginLabel("admin_deletion")).toBe("Eliminado por el equipo de CloudValley");
  });
  it("desconocido, vacío o propiedad heredada: Otro origen, nunca el valor crudo", () => {
    expect(loadOriginLabel("algo_nuevo")).toBe("Otro origen");
    expect(loadOriginLabel("")).toBe("Otro origen");
    expect(loadOriginLabel(null)).toBe("Otro origen");
    expect(loadOriginLabel(undefined)).toBe("Otro origen");
    expect(loadOriginLabel("constructor")).toBe("Otro origen");
  });
});

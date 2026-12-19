import { describe, expect, it } from "vitest";
import { titleForPath } from "./routeTitle";

describe("título de la pestaña del navegador (INV-19, INV-20)", () => {
  it.each([
    ["/overview", "Resumen | CloudValley"],
    ["/tasks", "Tareas | CloudValley"],
    ["/settings", "Configuración | CloudValley"],
    ["/account", "Configuración | CloudValley"],
  ])("%s dice %s", (path, titulo) => {
    expect(titleForPath(path)).toBe(titulo);
  });

  it("ADM-13: /admin/plans se llama Ajustes de la plataforma y /admin/roadmap conserva su título", () => {
    expect(titleForPath("/admin/plans")).toBe("Admin: ajustes de la plataforma | CloudValley");
    expect(titleForPath("/admin/roadmap")).toBe("Admin: catálogo de tareas | CloudValley");
    expect(titleForPath("/admin/financial-data")).toBe("Admin: planes y datos | CloudValley");
  });

  it("ninguna ruta usa las formas en inglés ni Ajustes", () => {
    for (const path of ["/overview", "/tasks", "/settings", "/portfolio", "/requisitos", "/companies/x"]) {
      expect(titleForPath(path)).not.toMatch(/Overview|Tasks|Activity|Ajustes|Inversor/);
    }
  });

  it("Valores: el Explorador y el detalle de una métrica dicen Valores; el resto de /metrics sigue Métricas", () => {
    expect(titleForPath("/metrics", "?tab=explorer")).toBe("Valores | CloudValley");
    expect(titleForPath("/metrics/abc")).toBe("Valores | CloudValley");
    expect(titleForPath("/metrics/abc", "?tab=overview")).toBe("Valores | CloudValley");
    expect(titleForPath("/metrics")).toBe("Métricas | CloudValley");
    for (const tab of ["overview", "sources", "health", "zzz"]) {
      expect(titleForPath("/metrics", `?tab=${tab}`)).toBe("Métricas | CloudValley");
    }
  });
});

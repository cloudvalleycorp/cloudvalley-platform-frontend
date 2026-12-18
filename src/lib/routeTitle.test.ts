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

  it("ninguna ruta usa las formas en inglés ni Ajustes", () => {
    for (const path of ["/overview", "/tasks", "/settings", "/portfolio", "/requisitos", "/companies/x"]) {
      expect(titleForPath(path)).not.toMatch(/Overview|Tasks|Activity|Ajustes|Inversor/);
    }
  });
});

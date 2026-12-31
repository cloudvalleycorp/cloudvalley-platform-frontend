import { describe, expect, it } from "vitest";
import { assistantLocation } from "@/lib/assistantLocation";

describe("botón de ubicación del Asistente", () => {
  it("acepta una ruta interna conocida y conserva ?block=", () => {
    expect(assistantLocation("/admin/plans?block=seats")).toEqual({ to: "/admin/plans?block=seats", name: "Ajustes de la plataforma" });
    expect(assistantLocation("/data-room")).toEqual({ to: "/data-room", name: "Data Room" });
  });

  it("usa el nombre que manda el servidor, sin saltarse la validación de la ruta", () => {
    expect(assistantLocation("/metrics?tab=explorer", "Valores")).toEqual({ to: "/metrics?tab=explorer", name: "Valores" });
    expect(assistantLocation("//evil.com", "Valores")).toBeNull();
  });

  it("rechaza lo que no es una ruta interna de una pantalla", () => {
    for (const bad of [undefined, null, 3, "", "data-room", "//evil.com", "https://evil.com", "javascript:alert(1)", "/\\evil.com", "/%2F%2Fevil.com", "/no-existe", "/login"]) {
      expect(assistantLocation(bad), String(bad)).toBeNull();
    }
  });
});

import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// jsdom no mide el diseño: se fija en la hoja de estilos la regla que se midió en el navegador.
const css = readFileSync(resolve(__dirname, "../../styles/touch.css"), "utf-8");
const source = readFileSync(resolve(__dirname, "FundOwnerOnboarding.tsx"), "utf-8");

describe("lista Dónde encontrar cada cosa en táctil", () => {
  it("las filas miden al menos el área táctil para que los enlaces no se pisen", () => {
    const coarse = css.slice(css.indexOf("@media (pointer: coarse)"));
    expect(coarse).toMatch(/\.touch-link-list\s*>\s*li\s*\{[^}]*min-height:\s*var\(--hit-target\)/);
  });

  it("la lista usa esa clase", () => {
    expect(source).toMatch(/<ul className="[^"]*touch-link-list/);
  });
});

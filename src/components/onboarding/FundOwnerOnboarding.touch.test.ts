import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// jsdom no mide el diseño: se fija en la hoja de estilos la regla que se midió en el navegador.
const css = readFileSync(resolve(__dirname, "../../styles/touch.css"), "utf-8");
const source = readFileSync(resolve(__dirname, "FundOwnerOnboarding.tsx"), "utf-8");

// Cuerpo de la regla `.touch-link-list > li` dentro del bloque táctil.
const coarse = css.slice(css.indexOf("@media (pointer: coarse)"));
const rule = coarse.match(/\.touch-link-list\s*>\s*li\s*\{([^}]*)\}/)?.[1] ?? "";

describe("lista Dónde encontrar cada cosa en táctil", () => {
  it("la separación no depende de cuántos renglones tenga el texto (texto de uno o de dos renglones)", () => {
    // El área táctil de 44 px de un enlace de 1 renglón (24 px) sobresale 10 px por lado; con 2 renglones queda dentro.
    // Contenido arriba + relleno vertical >= --space-3 (11,5 px) en cada fila: las áreas vecinas no se pisan.
    expect(rule).toMatch(/align-items:\s*flex-start/);
    expect(rule).not.toMatch(/align-items:\s*center/);
    expect(rule).toMatch(/padding-block:\s*var\(--space-3\)|padding:\s*var\(--space-3\)\s+0/);
  });

  it("la lista usa esa clase", () => {
    expect(source).toMatch(/<ul className="[^"]*touch-link-list/);
  });
});

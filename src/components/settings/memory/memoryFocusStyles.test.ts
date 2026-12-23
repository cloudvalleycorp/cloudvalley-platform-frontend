import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// jsdom no dibuja ni mide el anillo de foco: se fija en la hoja de estilos lo que se midió en el navegador.
const css = readFileSync(resolve(__dirname, "memory.module.css"), "utf-8");
const rule = (selector: string) => {
  const m = css.match(new RegExp(`(?:^|\\n)${selector.replace(/[.]/g, "\\.")}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : "";
};

describe("estilos de foco de Memoria", () => {
  it(".focusable es de bloque: un span inline dibuja el anillo sobre fragmentos de 0 px y casi no se ve (WCAG 2.4.7)", () => {
    expect(rule(".focusable")).toMatch(/display:\s*block/);
  });

  it(".reauthPanel deja aire abajo para que el anillo de 4 px del botón no quede recortado al hacer scroll nearest", () => {
    expect(rule(".reauthPanel")).toMatch(/scroll-margin-block-end:\s*var\(--space-\d+\)/);
  });
});

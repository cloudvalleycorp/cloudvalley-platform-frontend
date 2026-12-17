// INV-30: el anillo de foco es de tinta en toda la plataforma; el rojo de marca (--accent) queda solo para errores.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const root = process.cwd();
const tokens = readFileSync(join(root, "src/styles/tokens.css"), "utf8");
const declarations = [...tokens.matchAll(/--focus-ring\s*:\s*([^;]+);/g)].map((m) => m[1].trim());

describe("anillo de foco (INV-30)", () => {
  it("se declara en el tema claro y en el oscuro", () => {
    expect(declarations.length).toBeGreaterThanOrEqual(2);
  });

  it("es doble (hueco de --bg y anillo de --text) y nunca usa --accent", () => {
    for (const value of declarations) {
      expect(value).toBe("0 0 0 2px var(--bg), 0 0 0 4px var(--text)");
      expect(value).not.toMatch(/accent/);
    }
  });

  it("el ring por defecto de Tailwind es de tinta, no del acento", () => {
    const require = createRequire(import.meta.url);
    const config = require(join(root, "tailwind.tokens.config.cjs"));
    const theme = config.theme?.extend?.ringColor ?? config.theme?.ringColor;
    const colors = typeof theme === "function" ? theme({ theme: () => ({}) }) : theme;
    expect(colors.DEFAULT).toBe("var(--text)");
  });
});

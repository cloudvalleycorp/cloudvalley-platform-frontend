import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const css = readFileSync(resolve(__dirname, "index.css"), "utf8");
const bulk = readFileSync(resolve(__dirname, "components/admin/BulkSelectionBar.module.css"), "utf8");

describe("shell con el Asistente abierto (INV-36)", () => {
  it(".app-shell-body puede achicarse (min-width: 0) para que el contenido no quede bajo el panel", () => {
    const block = css.match(/\.app-shell-body\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(block).toMatch(/min-width:\s*0/);
  });

  it("el margen derecho lo lleva el contenido debajo de la barra, no el shell completo", () => {
    expect(css).toMatch(/body\.agent-panel-open \.app-shell-body\s*\{[^}]*margin-right/);
    expect(css).not.toMatch(/body\.agent-panel-open \.app-shell\s*\{/);
  });

  it("el corte es 761px (margen 0 por debajo) y es el mismo que el del aviso fijo de selección", () => {
    expect(css).toMatch(/@media \(min-width: 761px\)\s*\{\s*body\.agent-panel-open \.app-shell-body/);
    expect(bulk).toMatch(/@media \(min-width: 761px\)\s*\{\s*:global\(body\.agent-panel-open\) \.anchor/);
    expect(bulk).not.toMatch(/aria-hidden="false"/);
    expect(bulk).not.toMatch(/min-width: 640px/);
  });
});

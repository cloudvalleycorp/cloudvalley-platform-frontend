import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

describe("shell con el Asistente abierto", () => {
  it(".app-shell puede achicarse (min-width: 0) para que el contenido no quede bajo el panel", () => {
    const css = readFileSync(resolve(__dirname, "index.css"), "utf8");
    const block = css.match(/\.app-shell\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(block).toMatch(/min-width:\s*0/);
    expect(css).toMatch(/body\.agent-panel-open \.app-shell\s*\{[^}]*margin-right/);
  });
});

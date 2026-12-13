import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");

describe("index.css: scrollbar-gutter global (INV-50)", () => {
  it("reserva el lugar de la barra de scroll en html, una sola vez", () => {
    expect(css.match(/scrollbar-gutter:\s*stable/g)).toHaveLength(1);
    expect(css).toMatch(/html\s*\{[^}]*scrollbar-gutter:\s*stable/);
  });
  it("anula el margen que react-remove-scroll suma al abrir un diálogo (si no, el fondo se corre al abrir)", () => {
    expect(css).toMatch(/html body\[data-scroll-locked\]\s*\{\s*margin-right:\s*0\s*!important/);
  });
});

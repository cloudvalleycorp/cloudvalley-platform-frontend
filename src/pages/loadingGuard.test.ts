import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const PATRON = /oading\)\s*\{?\s*return null/;

// Una pantalla que devuelve null mientras carga la sesión se ve en blanco.
// Debe mostrar <LoadingState variant="fullScreen" />.
describe("pantallas de carga", () => {
  it("ninguna página devuelve null mientras carga", () => {
    const dir = __dirname;
    const infractores = readdirSync(dir)
      .filter((f) => f.endsWith(".tsx"))
      .filter((f) => PATRON.test(readFileSync(join(dir, f), "utf8")));
    expect(infractores, `Páginas con "loading) return null": ${infractores.join(", ")}`).toEqual([]);
  });
});

describe("patrón del guardia", () => {
  it("atrapa return null con y sin llaves", () => {
    expect(PATRON.test("if (loading) return null;")).toBe(true);
    expect(PATRON.test("if (isLoading) { return null; }")).toBe(true);
    expect(PATRON.test("if (loading) {\n    return null;\n}")).toBe(true);
  });
  it("no atrapa el estado de carga correcto", () => {
    expect(PATRON.test('if (loading) return <LoadingState variant="fullScreen" />;')).toBe(false);
    expect(PATRON.test("if (!user) return null;")).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Una pantalla que devuelve null mientras carga la sesión se ve en blanco.
// Debe mostrar <LoadingState variant="fullScreen" />.
describe("pantallas de carga", () => {
  it("ninguna página devuelve null mientras carga", () => {
    const dir = __dirname;
    const infractores = readdirSync(dir)
      .filter((f) => f.endsWith(".tsx"))
      .filter((f) => /oading\)\s*return null/.test(readFileSync(join(dir, f), "utf8")));
    expect(infractores, `Páginas con "loading) return null": ${infractores.join(", ")}`).toEqual([]);
  });
});

// Foco visible y error en campos base (hallazgos de INV-30): se leen las clases del código fuente.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(join(process.cwd(), p), "utf8");

describe("foco y error de campos", () => {
  it("las pestañas del Explorador no anulan la sombra de foco al estar activas", () => {
    expect(read("src/components/metrics/MetricsExplorerTab.tsx")).not.toContain("data-[state=active]:shadow-none");
  });

  it.each(["input", "textarea", "select"])("%s base marca el error con borde danger", (name) => {
    expect(read(`src/components/ui/${name}.tsx`)).toContain("aria-[invalid=true]:border-danger");
  });

  it("el anillo de foco del Ctrl+K va en el contenedor de la búsqueda, no en el campo pelado", () => {
    const src = read("src/components/ui/command.tsx");
    const bloque = src.slice(src.indexOf("const CommandInput"), src.indexOf("CommandInput.displayName"));
    const i = bloque.indexOf("cmdk-input-wrapper");
    expect(bloque.slice(i - 120, i)).toContain("focus-within:shadow-focus");
    expect(bloque.slice(i - 120, i)).toContain("px-3");
    expect(bloque.slice(bloque.indexOf("<CommandPrimitive.Input"))).not.toContain("shadow-focus");
  });

  it("el Ctrl+K deja margen exterior para el anillo y para la X del diálogo", () => {
    const src = read("src/components/ui/command.tsx");
    const bloque = src.slice(src.indexOf("const CommandInput"), src.indexOf("CommandInput.displayName"));
    expect(bloque).toContain('className="border-b p-3 pr-12"');
  });
});

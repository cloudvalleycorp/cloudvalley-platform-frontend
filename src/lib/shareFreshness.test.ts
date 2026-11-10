import { describe, expect, it } from "vitest";
import { freshnessLabels } from "@/lib/shareFreshness";

describe("freshnessLabels (D-09)", () => {
  it("fijo: solo la versión enviada", () => {
    expect(freshnessLabels("fixed", "9 de noviembre de 2026", "9 de noviembre de 2026")).toEqual(["Versión enviada el 9 de noviembre de 2026"]);
    expect(freshnessLabels("fixed", "9 de noviembre de 2026", "12 de noviembre de 2026")).toEqual(["Versión enviada el 9 de noviembre de 2026"]);
  });
  it("mixto con la misma fecha: una sola", () => {
    expect(freshnessLabels("mixed", "9 de noviembre de 2026", "9 de noviembre de 2026")).toEqual(["Versión enviada el 9 de noviembre de 2026"]);
  });
  it("mixto con fechas distintas: las dos, con su rótulo", () => {
    expect(freshnessLabels("mixed", "9 de noviembre de 2026", "12 de noviembre de 2026")).toEqual([
      "Versión enviada el 9 de noviembre de 2026",
      "Actualizado el 12 de noviembre de 2026",
    ]);
  });
  it("vivo o sin modo: solo la actualización", () => {
    expect(freshnessLabels("live", "9 de noviembre de 2026", "12 de noviembre de 2026")).toEqual(["Actualizado el 12 de noviembre de 2026"]);
    expect(freshnessLabels(null, "", "12 de noviembre de 2026")).toEqual(["Actualizado el 12 de noviembre de 2026"]);
  });
  it("sin fechas no hay rótulos", () => {
    expect(freshnessLabels("fixed", "", "")).toEqual([]);
  });
});

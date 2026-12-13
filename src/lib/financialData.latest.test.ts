import { describe, expect, it } from "vitest";
import { latestLoadedPeriod } from "@/lib/financialData";

const e = (period: string, status: "reportado" | "pendiente" | "con_errores") => ({ period, status });

describe("latestLoadedPeriod", () => {
  it("startup nueva sin estados: null", () => {
    expect(latestLoadedPeriod([])).toBeNull();
  });

  it("solo pendientes: null", () => {
    expect(latestLoadedPeriod([e("2026-10", "pendiente"), e("2026-11", "pendiente")])).toBeNull();
  });

  it("11 meses de datos y sin el mes en curso: el último con datos", () => {
    const list = Array.from({ length: 11 }, (_, i) => e(`2026-${String(i + 1).padStart(2, "0")}`, "reportado"));
    expect(latestLoadedPeriod(list)).toEqual({ period: "2026-11", status: "reportado" });
  });

  it("con un salto intermedio toma el mayor período con datos, sin importar el orden", () => {
    expect(latestLoadedPeriod([e("2026-09", "reportado"), e("2026-05", "reportado"), e("2026-07", "pendiente")])).toEqual({
      period: "2026-09",
      status: "reportado",
    });
  });

  it("si el último es con errores lo devuelve con ese estado", () => {
    expect(latestLoadedPeriod([e("2026-10", "reportado"), e("2026-11", "con_errores")])).toEqual({ period: "2026-11", status: "con_errores" });
  });

  it("un pendiente posterior no tapa el último mes con datos", () => {
    expect(latestLoadedPeriod([e("2026-10", "reportado"), e("2026-12", "pendiente")])).toEqual({ period: "2026-10", status: "reportado" });
  });
});

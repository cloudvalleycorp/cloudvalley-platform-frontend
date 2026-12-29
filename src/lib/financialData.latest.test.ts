import { describe, expect, it } from "vitest";
import { latestLoadedPeriod } from "@/lib/financialData";
import type { ReportStatus } from "@/lib/reportStatus";

const e = (period: string, status: ReportStatus | "reportado" | "pendiente" | "con_errores") => ({ period, status });

describe("latestLoadedPeriod", () => {
  it("startup nueva sin estados: null", () => {
    expect(latestLoadedPeriod([])).toBeNull();
  });

  it("solo pendientes: null", () => {
    expect(latestLoadedPeriod([e("2026-10", "pending"), e("2026-11", "pending")])).toBeNull();
  });

  it("11 meses de datos y sin el mes en curso: el último con datos", () => {
    const list = Array.from({ length: 11 }, (_, i) => e(`2026-${String(i + 1).padStart(2, "0")}`, "reported"));
    expect(latestLoadedPeriod(list)).toEqual({ period: "2026-11", status: "reported" });
  });

  it("con un salto intermedio toma el mayor período con datos, sin importar el orden", () => {
    expect(latestLoadedPeriod([e("2026-09", "reported"), e("2026-05", "reported"), e("2026-07", "pending")])).toEqual({
      period: "2026-09",
      status: "reported",
    });
  });

  it("si el último es con errores lo devuelve con ese estado", () => {
    expect(latestLoadedPeriod([e("2026-10", "reported"), e("2026-11", "with_errors")])).toEqual({ period: "2026-11", status: "with_errors" });
  });

  it("un pendiente posterior no tapa el último mes con datos", () => {
    expect(latestLoadedPeriod([e("2026-10", "reported"), e("2026-12", "pending")])).toEqual({ period: "2026-10", status: "reported" });
  });

  it("acepta los valores viejos en español y los normaliza a los nuevos", () => {
    expect(latestLoadedPeriod([e("2026-10", "reportado"), e("2026-11", "con_errores"), e("2026-12", "pendiente")])).toEqual({
      period: "2026-11",
      status: "with_errors",
    });
  });
});

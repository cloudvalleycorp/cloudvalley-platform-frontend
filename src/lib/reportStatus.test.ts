import { describe, expect, it } from "vitest";
import { normalizeReportStatus, normalizeReportStatusEntries } from "@/lib/reportStatus";

describe("normalizeReportStatus", () => {
  it("deja los valores nuevos como están", () => {
    expect(normalizeReportStatus("reported")).toBe("reported");
    expect(normalizeReportStatus("with_errors")).toBe("with_errors");
    expect(normalizeReportStatus("pending")).toBe("pending");
  });

  it("convierte los valores viejos en español a los nuevos", () => {
    expect(normalizeReportStatus("reportado")).toBe("reported");
    expect(normalizeReportStatus("con_errores")).toBe("with_errors");
    expect(normalizeReportStatus("pendiente")).toBe("pending");
  });

  it("un valor desconocido o no textual devuelve null", () => {
    expect(normalizeReportStatus("otro")).toBeNull();
    expect(normalizeReportStatus(undefined)).toBeNull();
  });

  it("normaliza una lista mezclada de valores viejos y nuevos", () => {
    const out = normalizeReportStatusEntries([
      { period: "2026-01", status: "reportado" },
      { period: "2026-02", status: "with_errors" },
    ]);
    expect(out.map((x) => x.status)).toEqual(["reported", "with_errors"]);
  });

  it("un estado desconocido se conserva tal cual y no se vuelve pending", () => {
    const out = normalizeReportStatusEntries([{ period: "2026-03", status: "algo_nuevo" }]);
    expect(out[0].status).toBe("algo_nuevo");
  });
});

describe("normalizeReportStatus con nombres heredados del objeto", () => {
  it("devuelve null y nunca una función", () => {
    expect(normalizeReportStatus("constructor")).toBeNull();
    expect(normalizeReportStatus("__proto__")).toBeNull();
    expect(normalizeReportStatus("toString")).toBeNull();
  });
});

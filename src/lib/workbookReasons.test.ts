import { describe, expect, it } from "vitest";
import { EXCLUDED_REASON, PARTIAL_REASON } from "@/components/ingest/ReviewStep";
import { SKIP_REASONS } from "@/components/ingest/SummaryStep";
import { normalizePreservedReason, PRESERVED_REASON_LABEL, preservedReasonLabel } from "@/lib/workbookSync";
import { normalizeExcludedRowReason, normalizePartialReason, normalizeSkippedReason } from "@/lib/workbookReasons";

describe("normalizeExcludedRowReason", () => {
  it("convierte los códigos viejos y deja pasar los nuevos", () => {
    expect(normalizeExcludedRowReason("sin_fecha")).toBe("missing_date");
    expect(normalizeExcludedRowReason("missing_date")).toBe("missing_date");
    expect(normalizeExcludedRowReason("formula_sin_valor")).toBe("formula_without_value");
  });
  it("un código desconocido se devuelve igual", () => {
    expect(normalizeExcludedRowReason("fila_de_total")).toBe("total_row");
  });
});

describe("normalizePartialReason", () => {
  it("pasa el motivo de mes parcial viejo al nuevo y deja el nuevo igual", () => {
    expect(normalizePartialReason("mes_en_curso")).toBe("current_month");
    expect(normalizePartialReason("pocas_filas")).toBe("few_rows");
    expect(normalizePartialReason("current_month")).toBe("current_month");
    expect(normalizePartialReason("otro")).toBe("otro");
  });
});

describe("normalizeSkippedReason", () => {
  it("convierte los códigos viejos y deja pasar los nuevos", () => {
    expect(normalizeSkippedReason("sin_kpi_asignado")).toBe("no_assigned_kpi");
    expect(normalizeSkippedReason("sin_destino")).toBe("no_destination");
    expect(normalizeSkippedReason("periodo_excluido")).toBe("excluded_period");
    expect(normalizeSkippedReason("sin_periodo")).toBe("missing_period");
    expect(normalizeSkippedReason("sin_valor")).toBe("missing_value");
    expect(normalizeSkippedReason("fila_total")).toBe("total_row");
    expect(normalizeSkippedReason("fila_de_total")).toBe("total_row");
    expect(normalizeSkippedReason("no_assigned_kpi")).toBe("no_assigned_kpi");
  });
});

describe("normalizadores con nombres heredados del objeto", () => {
  it("devuelven el valor tal cual y nunca una función", () => {
    for (const k of ["constructor", "__proto__", "toString"]) {
      expect(normalizeSkippedReason(k)).toBe(k);
      expect(normalizeExcludedRowReason(k)).toBe(k);
      expect(normalizePartialReason(k)).toBe(k);
      expect(normalizePreservedReason(k)).toBe(k);
      expect(preservedReasonLabel(k)).toBeUndefined();
    }
  });
});

// Contrato con el backend: cada código que emite tiene un texto (o es el conjunto exacto que esta pantalla conoce).
describe("cobertura de códigos del backend", () => {
  const keys = (o: Record<string, string>) => Object.keys(o).sort();
  it("excluded_rows: los códigos con texto propio", () => {
    const emitted = ["missing_date", "ambiguous_date", "missing_amount", "invalid_amount", "formula_without_value", "missing_event", "total_row"];
    // formula_without_value no tiene texto propio: la pantalla usa el genérico "no se pudieron leer".
    expect(keys(EXCLUDED_REASON)).toEqual(emitted.filter((c) => c !== "formula_without_value").sort());
  });
  it("skipped: los códigos con texto propio", () => {
    const emitted = ["missing_period", "no_assigned_kpi", "excluded_period", "no_destination", "missing_value", "total_row"];
    // missing_period y missing_value caen en el genérico "No se carga".
    expect(keys(SKIP_REASONS)).toEqual(emitted.filter((c) => !["missing_period", "missing_value"].includes(c)).sort());
  });
  it("partial: todos", () => {
    expect(keys(PARTIAL_REASON)).toEqual(["current_month", "few_rows"]);
  });
  it("preserved: todos", () => {
    expect(keys(PRESERVED_REASON_LABEL)).toEqual(["deleted_by_hand", "edited_by_hand", "manual_entry", "other_currency", "other_source", "partial_month"]);
  });
});

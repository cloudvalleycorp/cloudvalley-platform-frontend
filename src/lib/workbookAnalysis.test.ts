import { describe, expect, it } from "vitest";
import {
  buildDecisions,
  defaultSelectedSheets,
  missingDecisionIds,
  rowDisplay,
  sheetsToInclude,
  WorkbookApiError,
  type Finding,
  type FindingDecision,
} from "@/lib/workbookAnalysis";

const finding = (id: string, needs: boolean): Finding => ({
  finding_id: id,
  kind: "scalar",
  region_ref: { region_id: "r", sheet: "S", range: "B3" },
  confidence: 0.7,
  confidence_basis: "x",
  needs_confirmation: needs,
  concerns: [],
  source: "deterministic",
  label: "Caja",
  value: 10,
  cell: "B3",
  period: { proposed: null, reason: "sin fecha" },
  suggested_metric_id: null,
});

describe("decisiones", () => {
  it("lo que no pide confirmación se acepta, lo que sí queda sin decidir", () => {
    const fs = [finding("a", false), finding("b", true)];
    expect(buildDecisions(fs, new Map())).toEqual([{ finding_id: "a", action: "accept" }]);
    expect(missingDecisionIds(fs, new Map())).toEqual(["b"]);
  });

  it("una decisión explícita reemplaza la de defecto y resuelve el pendiente", () => {
    const fs = [finding("a", false), finding("b", true)];
    const d: FindingDecision = { finding_id: "b", action: "edit", overrides: { metric_id: "cac", period: "2026-09" } };
    const answered = new Map([["b", d]]);
    expect(missingDecisionIds(fs, answered)).toEqual([]);
    expect(buildDecisions(fs, answered)).toEqual([{ finding_id: "a", action: "accept" }, d]);
  });

  it("saltear un pendiente también cuenta como decisión", () => {
    const fs = [finding("b", true)];
    const answered = new Map<string, FindingDecision>([["b", { finding_id: "b", action: "skip" }]]);
    expect(missingDecisionIds(fs, answered)).toEqual([]);
  });
});

describe("hojas", () => {
  const sheets = [
    { name: "A", state: "visible" },
    { name: "B", state: "hidden" },
    { name: "C", state: "very_hidden" },
  ];
  it("las ocultas vienen desmarcadas", () => {
    expect([...defaultSelectedSheets(sheets)]).toEqual(["A"]);
  });
  it("include_sheets sale en el orden del libro y solo con lo elegido", () => {
    const info = sheets.map((s) => ({ ...s, included: true })) as Parameters<typeof sheetsToInclude>[0];
    expect(sheetsToInclude(info, new Set(["C", "A"]))).toEqual(["A", "C"]);
  });
});

describe("valores y errores", () => {
  it("un valor null se muestra como Sin dato, nunca 0", () => {
    expect(rowDisplay({ period: "2026-10", period_label: "oct", value: null, cell: "E5", issue: "formula_sin_calcular" })).toBe("Sin dato");
    expect(rowDisplay({ period: "2026-10", period_label: "oct", value: 0, cell: "E5" })).toBe("0");
  });

  it("clasifica los errores por acción", () => {
    expect(new WorkbookApiError(409, "workbook_changed", "x").needsReanalysis).toBe(true);
    expect(new WorkbookApiError(404, "analysis_not_found", "x").needsReanalysis).toBe(true);
    expect(new WorkbookApiError(400, "missing_decisions", "x").needsReanalysis).toBe(false);
    expect(new WorkbookApiError(503, "x", "x").retryable).toBe(true);
    expect(new WorkbookApiError(0, "network", "x").retryable).toBe(true);
    expect(new WorkbookApiError(400, "invalid_overrides", "x").retryable).toBe(false);
  });
});

describe("WorkbookApiError.retryable", () => {
  it("un error del servidor (5xx) y la red se pueden reintentar", () => {
    expect(new WorkbookApiError(500, "http_500", "x").retryable).toBe(true);
    expect(new WorkbookApiError(503, "x", "x").retryable).toBe(true);
    expect(new WorkbookApiError(0, "network", "x").retryable).toBe(true);
  });
  it("un error del pedido (4xx) no: hay que cambiar algo", () => {
    expect(new WorkbookApiError(400, "sign_required", "x").retryable).toBe(false);
    expect(new WorkbookApiError(409, "partial_period_overwrite", "x").retryable).toBe(false);
  });
});

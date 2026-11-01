import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ReviewStep, type ReviewContext } from "@/components/ingest/ReviewStep";
import type { AnalyzeWorkbookResponse, Finding, FindingDecision, SeriesFinding } from "@/lib/workbookAnalysis";
import type { MetricDef } from "@/lib/metrics";

const metric = (id: string, name: string, unit: string | null = "USD"): MetricDef =>
  ({ id, name, unit, metric_type: "input", category: "x", input_key: id, value_type: "money" }) as unknown as MetricDef;

const base = { region_ref: { region_id: "r", sheet: "Datos", range: "A1:D10" }, confidence: 0.9, confidence_basis: "x", concerns: [], source: "deterministic" as const };

const analysis = (findings: Finding[]): AnalyzeWorkbookResponse => ({
  analysis_id: "a1",
  status: "completed",
  cached: false,
  sheets: [{ name: "Datos", state: "visible", included: true }],
  findings,
  unresolved: [],
  warnings: [],
  totals: { findings: findings.length, findings_needing_confirmation: findings.filter((f) => f.needs_confirmation).length, unresolved: 0 },
});

function ctxWith(overrides: Partial<ReviewContext> = {}): ReviewContext {
  return {
    inputMetrics: [metric("cac", "CAC"), metric("margen", "Margen", "%")],
    unitOf: (id) => (id === "margen" ? "%" : "USD"),
    nameOf: (id) => id,
    decisions: {},
    onAnswer: vi.fn(),
    setExtraNeeding: vi.fn(),
    onTreatAsList: vi.fn(),
    onManualRegion: vi.fn(),
    requestNewMetric: vi.fn(),
    readAsFor: () => "auto",
    onReadAs: vi.fn(),
    busy: false,
    ...overrides,
  };
}

const renderReview = (a: AnalyzeWorkbookResponse, ctx: ReviewContext, needing: string[] = []) =>
  render(<ReviewStep analysis={a} ctx={ctx} busy={false} needsDecisionIds={new Set(needing)} onRetryAi={vi.fn()} onBack={vi.fn()} />);

const scalarOf = (id: string, over: Record<string, unknown> = {}): Finding =>
  ({
    ...base,
    finding_id: id,
    kind: "scalar",
    needs_confirmation: true,
    label: `Dato ${id}`,
    value: 10,
    cell: "B2",
    period: { proposed: "2026-09", reason: "Último mes." },
    suggested_metric_id: "cac",
    ...over,
  }) as Finding;

describe("ReviewStep: casos extremos", () => {
  it("un valor listo que se carga en un porcentaje pide la escala antes de seguir", () => {
    const setExtraNeeding = vi.fn();
    renderReview(analysis([scalarOf("r1", { needs_confirmation: false, suggested_metric_id: "margen" })]), ctxWith({ setExtraNeeding }));
    expect(setExtraNeeding).toHaveBeenCalledWith("r1", true);
    const confirm = screen.getByRole("button", { name: "Confirmar" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/0,72 significa 72%/));
    expect(confirm.disabled).toBe(false);
  });

  it("editar un valor listo guarda el cambio en vez de ignorarlo", () => {
    const onAnswer = vi.fn();
    renderReview(analysis([scalarOf("r2", { needs_confirmation: false, suggested_metric_id: null })]), ctxWith({ onAnswer }));
    fireEvent.change(screen.getByLabelText("Se carga en, Dato r2"), { target: { value: "cac" } });
    expect(onAnswer).toHaveBeenCalledWith("r2", { finding_id: "r2", action: "edit", overrides: { metric_id: "cac", period: "2026-09" } });
  });

  it("dos filas con la misma etiqueta y distinto escenario tienen cada una su selector", () => {
    const twin: SeriesFinding = {
      ...base,
      finding_id: "t1",
      kind: "series",
      needs_confirmation: false,
      period_axis: "columns",
      metrics: [
        { label: "Ventas", suggested_metric_id: "cac", match_basis: "exact", scenario: "actual", rows: [{ period: "2026-09", period_label: "sep", value: 1, cell: "B2" }] },
        { label: "Ventas", suggested_metric_id: null, match_basis: null, scenario: "budget", rows: [{ period: "2026-09", period_label: "sep", value: 2, cell: "B3" }] },
      ],
    };
    renderReview(analysis([twin]), ctxWith());
    expect((screen.getByLabelText("Métrica para Ventas") as HTMLSelectElement).value).toBe("cac");
    expect((screen.getByLabelText("Métrica para Ventas (Presupuesto)") as HTMLSelectElement).value).toBe("");
  });

  it("en la vista Pendientes, lo recién confirmado no desaparece de golpe", () => {
    const findings = Array.from({ length: 9 }, (_, i) => scalarOf(`p${i}`));
    function Harness() {
      const [decisions, setDecisions] = useState<Record<string, FindingDecision>>({});
      const ctx = ctxWith({
        decisions,
        onAnswer: (id, d) =>
          setDecisions((prev) => {
            const next = { ...prev };
            if (d) next[id] = d;
            else delete next[id];
            return next;
          }),
      });
      return (
        <ReviewStep
          analysis={analysis(findings)}
          ctx={ctx}
          busy={false}
          needsDecisionIds={new Set(findings.map((f) => f.finding_id))}
          onRetryAi={vi.fn()}
          onBack={vi.fn()}
        />
      );
    }
    render(<Harness />);
    expect(screen.getAllByRole("button", { name: "Confirmar" })).toHaveLength(9);
    fireEvent.click(screen.getAllByRole("button", { name: "Confirmar" })[0]);
    expect(screen.getByRole("button", { name: "Cambiar respuesta" })).toBeTruthy();
    expect(screen.getByText("Dato p0: 10")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Pendientes \(8\)/ })).toBeTruthy();
  });

  it("los títulos de cada hoja son de nivel 3, debajo del título de la pantalla", () => {
    renderReview(analysis([scalarOf("h1")]), ctxWith(), ["h1"]);
    expect(screen.getByRole("heading", { level: 3, name: "Datos" })).toBeTruthy();
  });

  const noYear = (over: Record<string, unknown> = {}): SeriesFinding =>
    ({
      ...base,
      finding_id: "y1",
      kind: "series",
      needs_confirmation: false,
      period_axis: "columns",
      period_format: "month_no_year",
      metrics: [{ label: "Ventas", suggested_metric_id: "cac", match_basis: "exact", scenario: null, rows: [{ period: null, period_label: "ene", value: 5, cell: "B2" }] }],
      ...over,
    }) as SeriesFinding;

  it("meses sin año: pide el año y lo manda en la decisión", () => {
    const onAnswer = vi.fn();
    const setExtraNeeding = vi.fn();
    renderReview(analysis([noYear()]), ctxWith({ onAnswer, setExtraNeeding }));
    expect(screen.getByText("¿De qué año son estos meses?")).toBeTruthy();
    // Hasta decir el año, el hallazgo figura como pendiente y no se guarda ninguna decisión.
    expect(setExtraNeeding).toHaveBeenCalledWith("y1", true);
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Año de los meses de la planilla"), { target: { value: "2025" } });
    expect(onAnswer).toHaveBeenLastCalledWith("y1", expect.objectContaining({ overrides: expect.objectContaining({ year: 2025 }) }));
  });

  it("meses sin año: un año fuera de rango no se acepta", () => {
    const onAnswer = vi.fn();
    renderReview(analysis([noYear()]), ctxWith({ onAnswer }));
    fireEvent.change(screen.getByLabelText("Año de los meses de la planilla"), { target: { value: "1800" } });
    expect(screen.getByRole("alert").textContent).toContain("entre 1990 y 2100");
    expect(onAnswer).not.toHaveBeenCalledWith("y1", expect.objectContaining({ action: "edit" }));
  });

  it("meses sin año: sin ninguna fila asignada no pide el año", () => {
    renderReview(analysis([noYear({ metrics: [{ label: "Ventas", suggested_metric_id: null, match_basis: null, scenario: null, rows: [] }] })]), ctxWith());
    expect(screen.queryByText("¿De qué año son estos meses?")).toBeNull();
  });

  it("porcentajes con escalas mezcladas piden cómo leerlos aunque la métrica no sea un porcentaje", () => {
    const f = noYear({ period_format: "month", finding_id: "m1", concerns: [{ code: "mixed_percentage_scale", message: "Escalas mezcladas", severity: "review" }] });
    const onAnswer = vi.fn();
    renderReview(analysis([f]), ctxWith({ onAnswer }));
    expect(screen.getByText(/escalas mezcladas\. ¿Cómo leemos los números\?/)).toBeTruthy();
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/0,72 significa 72%/));
    expect(onAnswer).toHaveBeenLastCalledWith("m1", expect.objectContaining({ overrides: expect.objectContaining({ percent_scale: "fraction" }) }));
  });

  it("muestra el motivo de un valor sin dato y las filas que quedaron afuera con su etiqueta", () => {
    const f = noYear({
      period_format: "month",
      finding_id: "x1",
      metrics: [{ label: "Ventas", suggested_metric_id: null, match_basis: null, scenario: null, rows: [{ period: "2026-01", period_label: "ene", value: null, cell: "B2", issue: "uncomputed", issue_message: "La celda es una fórmula y el archivo no guarda su resultado." }] }],
      excluded_rows: [{ reason: "total_row", label: "Fila de total o subtotal (no es un dato)", count: 1, rows: [9] }],
    });
    renderReview(analysis([f]), ctxWith());
    expect(screen.getByText("La celda es una fórmula y el archivo no guarda su resultado.")).toBeTruthy();
    expect(screen.getByText(/1 fila afuera: Fila de total o subtotal/)).toBeTruthy();
  });
});

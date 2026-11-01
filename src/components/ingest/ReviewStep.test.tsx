import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ReviewStep, type ReviewContext } from "@/components/ingest/ReviewStep";
import type { AnalyzeWorkbookResponse, Finding, FindingDecision, SeriesFinding } from "@/lib/workbookAnalysis";
import type { MetricDef } from "@/lib/metrics";

const metric = (id: string, name: string, unit: string | null = "USD"): MetricDef =>
  ({ id, name, unit, metric_type: "input", category: "x", input_key: id, value_type: "money" }) as unknown as MetricDef;

const base = { region_ref: { region_id: "r", sheet: "Datos", range: "A1:D10" }, confidence: 0.9, confidence_basis: "x", concerns: [], source: "deterministic" as const };

const analysis = (findings: Finding[], extra: Partial<AnalyzeWorkbookResponse> = {}): AnalyzeWorkbookResponse => ({
  analysis_id: "a1",
  status: "completed",
  cached: false,
  sheets: [{ name: "Datos", state: "visible", included: true }],
  findings,
  unresolved: [],
  warnings: [],
  totals: { findings: findings.length, findings_needing_confirmation: findings.filter((f) => f.needs_confirmation).length, unresolved: 0 },
  ...extra,
});

function ctxWith(overrides: Partial<ReviewContext> = {}): ReviewContext {
  return {
    inputMetrics: [metric("cac", "CAC"), metric("margen", "Margen", "%")],
    unitOf: (id) => (id === "margen" ? "%" : "USD"),
    nameOf: (id) => (id === "total_monto" ? "Total Monto" : id),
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

const dupSeries: SeriesFinding = {
  ...base,
  finding_id: "s1",
  kind: "series",
  needs_confirmation: true,
  period_axis: "rows",
  question: "Monto no coincide con ningún KPI",
  concerns: [{ code: "ai_suggestion", message: "Monto no coincide con ningún KPI", severity: "review" }],
  metrics: [
    {
      label: "Monto",
      suggested_metric_id: "total_monto",
      match_basis: "ai",
      scenario: null,
      rows: [
        { period: "2026-07", period_label: "3 jul", value: 1500, cell: "B2" },
        { period: "2026-07", period_label: "10 jul", value: 2300, cell: "B3" },
      ],
    },
  ],
};

describe("ReviewStep: varias filas por mes", () => {
  it("avisa que parece un listado y ofrece tratarlo como tal", () => {
    const onTreatAsList = vi.fn();
    renderReview(analysis([dupSeries]), ctxWith({ onTreatAsList }), ["s1"]);
    expect(screen.getByText(/Hay varias filas para el mismo mes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tratarlo como listado" }));
    expect(onTreatAsList).toHaveBeenCalledWith(dupSeries);
  });

  it("no ofrece una sugerencia que no puede recibir valores y lo explica sin nombrar a la IA", () => {
    renderReview(analysis([dupSeries]), ctxWith(), ["s1"]);
    expect(screen.getByText(/se calcula sola y no recibe valores directos/)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/la IA/);
    // la pregunta del backend no se repite dos veces
    expect(screen.queryAllByText("Monto no coincide con ningún KPI")).toHaveLength(0);
  });

  it("deja la fila sin asignar y no deja continuar mientras haya algo por confirmar", () => {
    renderReview(analysis([dupSeries]), ctxWith(), ["s1"]);
    const select = screen.getByLabelText("Métrica para Monto") as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(screen.queryByRole("button", { name: "Revisar y guardar" })).toBeNull();
    expect(screen.getByText(/Faltan 1 confirmación para ver qué se guarda/)).toBeTruthy();
  });
});

describe("ReviewStep: confirmaciones", () => {
  it("un valor suelto exige métrica y mes antes de poder confirmar", () => {
    const onAnswer = vi.fn();
    const scalar: Finding = {
      ...base,
      finding_id: "c1",
      kind: "scalar",
      needs_confirmation: true,
      label: "Caja actual",
      value: 1285280,
      cell: "B3",
      period: { proposed: null, reason: "La celda no tiene fecha." },
      suggested_metric_id: null,
    };
    renderReview(analysis([scalar]), ctxWith({ onAnswer }), ["c1"]);
    const confirm = screen.getByRole("button", { name: "Confirmar" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Se carga en, Caja actual"), { target: { value: "cac" } });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Mes"), { target: { value: "2026-09" } });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    const decision = onAnswer.mock.calls[0][1] as FindingDecision;
    expect(decision).toEqual({ finding_id: "c1", action: "edit", overrides: { metric_id: "cac", period: "2026-09" } });
  });

  it("un porcentaje no se puede confirmar sin elegir la escala", () => {
    const scalar: Finding = {
      ...base,
      finding_id: "c2",
      kind: "scalar",
      needs_confirmation: true,
      label: "Margen",
      value: 72,
      cell: "B4",
      period: { proposed: "2026-09", reason: "Último mes con datos." },
      suggested_metric_id: "margen",
    };
    renderReview(analysis([scalar]), ctxWith(), ["c2"]);
    const confirm = screen.getByRole("button", { name: "Confirmar" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(screen.getByLabelText(/72% \(de 0 a 100\)/));
    expect(confirm.disabled).toBe(false);
  });

  it("muestra 'sin dato' para un valor vacío, nunca cero", () => {
    const withNull: SeriesFinding = {
      ...dupSeries,
      finding_id: "s2",
      needs_confirmation: false,
      question: undefined,
      concerns: [],
      metrics: [
        {
          label: "Ingresos",
          suggested_metric_id: "cac",
          match_basis: "exact",
          scenario: null,
          rows: [
            { period: "2026-09", period_label: "sep", value: 216000, cell: "D2" },
            { period: "2026-10", period_label: "oct", value: null, cell: "E2", issue: "formula_sin_calcular" },
          ],
        },
      ],
    };
    renderReview(analysis([withNull]), ctxWith());
    expect(screen.getByText("Sin dato")).toBeTruthy();
    expect(screen.queryByText("0")).toBeNull();
  });

  it("ofrece reintentar las sugerencias cuando el análisis quedó parcial", () => {
    const onRetryAi = vi.fn();
    render(
      <ReviewStep
        analysis={analysis([], { status: "partial", ai: { status: "failed", error: { code: "ai_timeout", retryable: true, message: "x" } } })}
        ctx={ctxWith()}
        busy={false}
        needsDecisionIds={new Set()}
        onRetryAi={onRetryAi}
        onBack={vi.fn()}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "Probar de nuevo" }));
    expect(onRetryAi).toHaveBeenCalled();
    expect(screen.getByText(/No encontramos datos para cargar/)).toBeTruthy();
  });

  it("sin hallazgos permite marcar un rango a mano y releerlo", () => {
    const onManualRegion = vi.fn();
    renderReview(analysis([]), ctxWith({ onManualRegion }));
    const submit = screen.getByRole("button", { name: "Releer esa zona" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Rango"), { target: { value: "hola" } });
    expect(screen.getByText(/Escribilo como A1:D20/)).toBeTruthy();
    expect(submit.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Rango"), { target: { value: "b2:d9" } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expect(onManualRegion).toHaveBeenCalledWith({ sheet: "Datos", range: "B2:D9", kind: "table" });
  });

  it("sin hallazgos no deja avanzar a guardar y explica qué hacer", () => {
    renderReview(analysis([]), ctxWith());
    expect(screen.getByText(/Todavía no hay nada para guardar/)).toBeTruthy();
    expect(screen.queryByText(/Todo confirmado/)).toBeNull();
  });

  it("una fila que la IA asignó por su significado pide confirmar aunque el hallazgo venga listo, y dice de dónde sale", () => {
    const onAnswer = vi.fn();
    const ready: SeriesFinding = {
      ...base,
      finding_id: "s9",
      kind: "series",
      needs_confirmation: false,
      period_axis: "columns",
      metrics: [
        { label: "Cancelaciones", suggested_metric_id: "cac", match_basis: "ai", scenario: null, rows: [{ period: "2026-07", period_label: "jul", value: 4, cell: "B2" }] },
      ],
    };
    renderReview(analysis([ready]), ctxWith({ onAnswer }), ["s9"]);
    expect(screen.getByText(/Parece ser cac, según tus métricas/)).toBeTruthy();
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    const decision = onAnswer.mock.calls.at(-1)![1] as FindingDecision;
    expect(decision.action).toBe("edit");
    expect(decision.overrides).toMatchObject({ metrics: [{ label: "Cancelaciones", metric_id: "cac" }] });
  });
});

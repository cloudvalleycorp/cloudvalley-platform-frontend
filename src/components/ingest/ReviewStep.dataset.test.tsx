import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ReviewStep, type ReviewContext } from "@/components/ingest/ReviewStep";
import type { AnalyzeWorkbookResponse, DatasetFinding, FindingDecision } from "@/lib/workbookAnalysis";
import type { MetricDef } from "@/lib/metrics";

const metric = (id: string, name: string): MetricDef =>
  ({ id, name, unit: "USD", metric_type: "input", category: "x", input_key: id, value_type: "money" }) as unknown as MetricDef;

const monthly = [
  { period: "2026-01", value: 950, rows: 3 },
  { period: "2026-05", value: 300, rows: 2 },
  { period: "2026-06", value: 350, rows: 1, partial: true, partial_reason: "pocas_filas" as const },
];

const dataset: DatasetFinding = {
  region_ref: { region_id: "r", sheet: "Datos", range: "A1:E23" },
  confidence: 0.9,
  confidence_basis: "x",
  concerns: [],
  source: "deterministic",
  finding_id: "d1",
  kind: "dataset",
  needs_confirmation: true,
  row_count: 22,
  rows_used: 21,
  excluded_rows: [{ reason: "sin_fecha", count: 1 }],
  partial_rule: "Parcial si tiene menos de la mitad de las filas de un mes típico.",
  date_column: "Fecha",
  amount_columns: ["Monto"],
  filter_columns: ["Evento"],
  suggested_aggregations: [
    {
      proposal_id: "p-new",
      aggregation: "sum",
      field: "Monto",
      label: "Suma de Monto (Evento = New)",
      is_proposed: true,
      recommended: { metric_id: "new_mrr", absolute: false, reason: "La suma mensual de New corresponde a new_mrr." },
      monthly,
    },
    { proposal_id: "p-renewal", aggregation: "sum", field: "Monto", label: "Suma de Monto (Evento = Renewal)", is_proposed: false, monthly },
    {
      proposal_id: "p-churn",
      aggregation: "sum",
      field: "Monto",
      label: "Suma de Monto (Evento = Churn)",
      is_proposed: false,
      has_negative_values: true,
      kpi_missing: { metric_id: "churned_mrr", suggested_name: "MRR Perdido (Churn)" },
      monthly,
    },
  ],
};

const analysis = (f: DatasetFinding): AnalyzeWorkbookResponse => ({
  analysis_id: "a1",
  status: "completed",
  cached: false,
  sheets: [{ name: "Datos", state: "visible", included: true }],
  findings: [f],
  unresolved: [],
  warnings: [],
  totals: { findings: 1, findings_needing_confirmation: f.needs_confirmation ? 1 : 0, unresolved: 0 },
});

function ctxWith(overrides: Partial<ReviewContext> = {}): ReviewContext {
  return {
    inputMetrics: [metric("new_mrr", "MRR Nuevo"), metric("arr_input", "ARR cargado")],
    unitOf: () => "USD",
    nameOf: (id) => (id === "new_mrr" ? "MRR Nuevo" : id),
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

const renderReview = (f: DatasetFinding, ctx: ReviewContext) =>
  render(<ReviewStep analysis={analysis(f)} ctx={ctx} busy={false} needsDecisionIds={new Set(f.needs_confirmation ? [f.finding_id] : [])} onRetryAi={vi.fn()} onBack={vi.fn()} />);

const lastDecision = (fn: ReturnType<typeof vi.fn>): FindingDecision => fn.mock.calls.at(-1)![1] as FindingDecision;

describe("ReviewStep: listado con métrica mensual", () => {
  it("muestra el destino recomendado, el motivo, la serie por mes y las filas usadas", () => {
    renderReview(dataset, ctxWith());
    expect(screen.getByText(/corresponde a new_mrr/)).toBeTruthy();
    expect((screen.getByLabelText("Métrica para Suma de Monto (Evento = New)") as HTMLSelectElement).value).toBe("new_mrr");
    expect(screen.getAllByText("950").length).toBeGreaterThan(0);
    expect(screen.getByText(/Usamos 21 de 22 filas/)).toBeTruthy();
    expect(screen.getByText(/1 fila afuera: sin fecha/)).toBeTruthy();
  });

  it("marca el mes parcial y la regla, y confirma mandando monthly_metrics", () => {
    const onAnswer = vi.fn();
    renderReview(dataset, ctxWith({ onAnswer }));
    expect(screen.getAllByText("Parcial").length).toBeGreaterThan(0);
    expect(screen.getByText(/menos de la mitad de las filas/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(lastDecision(onAnswer)).toEqual({
      finding_id: "d1",
      action: "edit",
      overrides: { monthly_metrics: [{ proposal_id: "p-new", label: "Suma de Monto (Evento = New)", metric_id: "new_mrr", absolute: false }] },
    });
  });

  it("deja afuera los meses incompletos si el usuario lo pide", () => {
    const onAnswer = vi.fn();
    renderReview(dataset, ctxWith({ onAnswer }));
    fireEvent.click(screen.getByLabelText(/No cargar los meses incompletos/));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(lastDecision(onAnswer).overrides).toMatchObject({ exclude_periods: ["2026-06"] });
  });

  it("las filas originales son opcionales", () => {
    const onAnswer = vi.fn();
    renderReview(dataset, ctxWith({ onAnswer }));
    expect((screen.getByLabelText(/Guardar también las filas originales/) as HTMLInputElement).checked).toBe(false);
    fireEvent.click(screen.getByLabelText(/Guardar también las filas originales/));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    expect(lastDecision(onAnswer).overrides).toMatchObject({ store_rows: true });
  });

  it("si el KPI correcto no existe, ofrece crearlo con el nombre sugerido y no deja destino asignado", () => {
    const requestNewMetric = vi.fn();
    renderReview(dataset, ctxWith({ requestNewMetric }));
    expect((screen.getByLabelText("Métrica para Suma de Monto (Evento = Churn)") as HTMLSelectElement).value).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Crear MRR Perdido (Churn)" }));
    expect(requestNewMetric).toHaveBeenCalledWith("MRR Perdido (Churn)", expect.any(Function), {
      metricId: "churned_mrr",
      category: undefined,
      unit: undefined,
      valueType: undefined,
    });
  });

  it("con montos negativos pide el signo y lo manda explícito", () => {
    const onAnswer = vi.fn();
    renderReview(dataset, ctxWith({ onAnswer, inputMetrics: [metric("new_mrr", "MRR Nuevo"), metric("churned_mrr", "MRR Perdido")] }));
    fireEvent.change(screen.getByLabelText("Métrica para Suma de Monto (Evento = Churn)"), { target: { value: "churned_mrr" } });
    expect(screen.getByText(/Hay montos en negativo/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText("En positivo (magnitud, ej. 450)"));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    const o = lastDecision(onAnswer).overrides as { monthly_metrics: { proposal_id: string; absolute: boolean }[] };
    expect(o.monthly_metrics.find((m) => m.proposal_id === "p-churn")?.absolute).toBe(true);
  });

  it("dos cálculos a la misma métrica bloquean confirmar y dejan elegir cuál usar", () => {
    const onAnswer = vi.fn();
    renderReview(dataset, ctxWith({ onAnswer }));
    fireEvent.change(screen.getByLabelText("Métrica para Suma de Monto (Evento = Renewal)"), { target: { value: "new_mrr" } });
    const alert = screen.getByRole("alert");
    expect(within(alert).getByText(/2 cálculos van a «MRR Nuevo»/)).toBeTruthy();
    expect((screen.getByRole("button", { name: "Confirmar" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(alert).getByRole("button", { name: /Usar solo «Suma de Monto \(Evento = Renewal\)»/ }));
    expect((screen.getByLabelText("Métrica para Suma de Monto (Evento = New)") as HTMLSelectElement).value).toBe("");
    expect(screen.queryByRole("alert")).toBeNull();
    expect((screen.getByRole("button", { name: "Confirmar" }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("sumar los cálculos manda combine sum y se puede deshacer", () => {
    const onAnswer = vi.fn();
    renderReview(dataset, ctxWith({ onAnswer }));
    fireEvent.change(screen.getByLabelText("Métrica para Suma de Monto (Evento = Renewal)"), { target: { value: "new_mrr" } });
    fireEvent.click(screen.getByRole("button", { name: "Sumar los 2 cálculos" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText(/se guarda la suma mes a mes/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    const o = lastDecision(onAnswer).overrides as { monthly_metrics: { combine?: string }[] };
    expect(o.monthly_metrics.map((m) => m.combine)).toEqual(["sum", "sum"]);
    fireEvent.click(screen.getByRole("button", { name: "Dejar de sumar" }));
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("no ofrece sumar cuando la métrica es un porcentaje", () => {
    renderReview(dataset, ctxWith({ unitOf: () => "%" }));
    fireEvent.change(screen.getByLabelText("Métrica para Suma de Monto (Evento = Renewal)"), { target: { value: "new_mrr" } });
    expect(screen.queryByRole("button", { name: /Sumar los/ })).toBeNull();
  });

  it("si el KPI se calcula solo, lo explica y ofrece crear una métrica de carga con el id sugerido", () => {
    const requestNewMetric = vi.fn();
    const f: DatasetFinding = {
      ...dataset,
      suggested_aggregations: [
        {
          proposal_id: "p-new",
          aggregation: "sum",
          field: "Monto",
          label: "Suma de Monto (Evento = New)",
          priority: "primary",
          kpi_not_assignable: {
            metric_id: "new_mrr",
            metric_name: "Nuevo MRR",
            reason: "calculada",
            message: "«Nuevo MRR» se calcula solo y no recibe valores directos.",
            suggested_name: "Nuevo MRR",
            suggested_unit: "USD",
            suggested_value_type: "money",
            suggested_category: "revenue",
            suggested_metric_id: "new_mrr_carga",
          },
          monthly,
        },
      ],
    };
    renderReview(f, ctxWith({ requestNewMetric }));
    expect(screen.getByText(/se calcula solo y no recibe valores directos/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Crear Nuevo MRR (carga)" }));
    expect(requestNewMetric).toHaveBeenCalledWith("Nuevo MRR (carga)", expect.any(Function), {
      metricId: "new_mrr_carga",
      category: "revenue",
      unit: "USD",
      valueType: "money",
    });
  });

  it("respeta la prioridad del backend: lo secundario va plegado", () => {
    const f: DatasetFinding = {
      ...dataset,
      suggested_aggregations: [
        { proposal_id: "a", aggregation: "sum", field: "Monto", label: "Suma de Monto (Evento = New)", priority: "primary", monthly },
        { proposal_id: "b", aggregation: "average", field: "Monto", label: "Promedio de Monto", priority: "secondary", monthly },
      ],
    };
    renderReview(f, ctxWith());
    expect(screen.getByText(/Otros cálculos posibles \(1\)/)).toBeTruthy();
    const details = document.querySelector("details") as HTMLDetailsElement;
    expect(details.open).toBe(false);
  });

  it("sin nada asignado ni filas, no deja confirmar y explica por qué", () => {
    renderReview(dataset, ctxWith());
    fireEvent.change(screen.getByLabelText("Métrica para Suma de Monto (Evento = New)"), { target: { value: "" } });
    expect((screen.getByRole("button", { name: "Confirmar" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/esto no se va a guardar/)).toBeTruthy();
  });

  it("un listado listo se actualiza solo y vuelve a no cargar si se quita todo", () => {
    const onAnswer = vi.fn();
    renderReview({ ...dataset, needs_confirmation: false }, ctxWith({ onAnswer }));
    fireEvent.change(screen.getByLabelText("Métrica para Suma de Monto (Evento = New)"), { target: { value: "" } });
    expect(lastDecision(onAnswer)).toEqual({ finding_id: "d1", action: "skip" });
  });

  it("lo que se resolvió desde el resumen (meses incompletos) sobrevive a editar otra métrica", () => {
    const onAnswer = vi.fn();
    const decided: FindingDecision = {
      finding_id: "d1",
      action: "edit",
      overrides: {
        monthly_metrics: [{ proposal_id: "p-new", label: "Suma de Monto (Evento = New)", metric_id: "new_mrr", absolute: false }],
        exclude_periods: ["2026-06"],
      },
    };
    renderReview({ ...dataset, needs_confirmation: false }, ctxWith({ onAnswer, decisions: { d1: decided } }));
    // la tarjeta refleja la decisión: el checkbox de meses incompletos queda tildado
    expect((screen.getByLabelText(/No cargar los meses incompletos/) as HTMLInputElement).checked).toBe(true);
    fireEvent.change(screen.getByLabelText("Métrica para Suma de Monto (Evento = Renewal)"), { target: { value: "arr_input" } });
    expect(lastDecision(onAnswer).overrides).toMatchObject({ exclude_periods: ["2026-06"] });
  });

  it("conservar la autorización de reemplazo al editar", () => {
    const onAnswer = vi.fn();
    const decided: FindingDecision = {
      finding_id: "d1",
      action: "edit",
      overrides: {
        monthly_metrics: [{ proposal_id: "p-new", label: "Suma de Monto (Evento = New)", metric_id: "new_mrr", absolute: false }],
        overwrite_partial: true,
      },
    };
    renderReview({ ...dataset, needs_confirmation: false }, ctxWith({ onAnswer, decisions: { d1: decided } }));
    fireEvent.change(screen.getByLabelText("Métrica para Suma de Monto (Evento = Renewal)"), { target: { value: "arr_input" } });
    expect(lastDecision(onAnswer).overrides).toMatchObject({ overwrite_partial: true });
  });

  it("un listado listo con montos negativos pide confirmar el signo y lo manda explícito", () => {
    const onAnswer = vi.fn();
    const f: DatasetFinding = {
      ...dataset,
      needs_confirmation: false,
      suggested_aggregations: [
        {
          proposal_id: "p-churn",
          aggregation: "sum",
          field: "Monto",
          label: "Suma de Monto (Evento = Churn)",
          is_proposed: true,
          has_negative_values: true,
          recommended: { metric_id: "churned_mrr", absolute: true, reason: "Churn se guarda en positivo." },
          monthly,
        },
      ],
    };
    renderReview(f, ctxWith({ onAnswer, inputMetrics: [metric("churned_mrr", "MRR Perdido")] }));
    // el hallazgo viene listo, pero el signo se confirma a la vista
    expect(onAnswer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirmar" }));
    const o = lastDecision(onAnswer).overrides as { monthly_metrics: { proposal_id: string; absolute: boolean }[] };
    expect(o.monthly_metrics).toEqual([expect.objectContaining({ proposal_id: "p-churn", absolute: true })]);
  });
});

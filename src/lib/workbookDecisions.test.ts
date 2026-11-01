import { describe, expect, it } from "vitest";
import {
  absoluteFor,
  datasetConflicts,
  datasetDecision,
  datasetSums,
  datasetProposals,
  initialDatasetPlan,
  partialPeriods,
  resolvePartialDecisions,
  duplicatePeriods,
  initialSeriesChoices,
  isValidPeriod,
  isValidRange,
  manualKindFor,
  mergeManualRegions,
  setReadAs,
  tableRegionFor,
  needsPercentScale,
  periodRangeLabel,
  reviewProgress,
  scalarDecision,
  seriesAssignedCount,
  seriesDecision,
  slugMetricId,
} from "@/lib/workbookDecisions";
import type { DatasetFinding, Finding, ScalarFinding, SeriesFinding } from "@/lib/workbookAnalysis";

const base = { region_ref: { region_id: "r", sheet: "S", range: "A1" }, confidence: 0.9, confidence_basis: "x", concerns: [], source: "deterministic" as const };

const series: SeriesFinding = {
  ...base,
  finding_id: "s1",
  kind: "series",
  needs_confirmation: false,
  period_axis: "columns",
  metrics: [
    { label: "Ingresos", suggested_metric_id: "revenue", match_basis: "exact", scenario: null, rows: [] },
    { label: "Presupuesto ventas", suggested_metric_id: null, match_basis: null, scenario: "budget", rows: [] },
  ],
};

const monthly = (partialJune = false) => [
  { period: "2026-01", value: 950, rows: 3 },
  { period: "2026-05", value: 300, rows: 2 },
  { period: "2026-06", value: 350, rows: 1, ...(partialJune ? { partial: true, partial_reason: "pocas_filas" as const } : {}) },
];

const dataset: DatasetFinding = {
  ...base,
  finding_id: "d1",
  kind: "dataset",
  needs_confirmation: false,
  row_count: 22,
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
      monthly: monthly(true),
    },
    { proposal_id: "p-renewal", aggregation: "sum", field: "Monto", label: "Suma de Monto (Evento = Renewal)", is_proposed: false, monthly: monthly() },
    {
      proposal_id: "p-churn",
      aggregation: "sum",
      field: "Monto",
      label: "Suma de Monto (Evento = Churn)",
      is_proposed: false,
      has_negative_values: true,
      kpi_missing: { metric_id: "churned_mrr", suggested_name: "MRR Perdido (Churn)" },
      monthly: monthly(),
    },
    // mismo cálculo repetido: se muestra una sola vez
    { proposal_id: "p-new", aggregation: "sum", field: "Monto", label: "Suma de Monto (Evento = New)", is_proposed: true, monthly: monthly(true) },
  ],
};

describe("series", () => {
  it("arranca con las métricas sugeridas y deja sin asignar las que no tienen", () => {
    expect(initialSeriesChoices(series, new Set(["revenue"]))).toEqual({ Ingresos: "revenue", "budget::Presupuesto ventas": null });
  });

  it("no usa una sugerencia que no puede recibir valores directos", () => {
    expect(initialSeriesChoices(series, new Set(["cac"]))).toEqual({ Ingresos: null, "budget::Presupuesto ventas": null });
  });

  it("detecta varias filas para el mismo mes", () => {
    const dup: SeriesFinding = {
      ...series,
      metrics: [
        {
          label: "Monto",
          suggested_metric_id: null,
          match_basis: null,
          scenario: null,
          rows: [
            { period: "2026-07", period_label: "3 jul", value: 1, cell: "B2" },
            { period: "2026-07", period_label: "10 jul", value: 2, cell: "B3" },
            { period: "2026-07", period_label: "21 jul", value: 3, cell: "B4" },
            { period: "2026-08", period_label: "2 ago", value: 4, cell: "B5" },
          ],
        },
      ],
    };
    expect(duplicatePeriods(dup)).toEqual([{ period: "2026-07", count: 3 }]);
    expect(duplicatePeriods(series)).toEqual([]);
  });

  it("pide releer la zona como listado y no repite la misma región", () => {
    const region = tableRegionFor(series);
    expect(region).toEqual({ sheet: "S", range: "A1", kind: "table" });
    expect(mergeManualRegions([region], region)).toHaveLength(1);
    expect(mergeManualRegions([region], { sheet: "T", range: "A1", kind: "table" })).toHaveLength(2);
  });

  it("arma el override con escenario solo cuando existe", () => {
    const d = seriesDecision(series, { Ingresos: "revenue", "budget::Presupuesto ventas": "ventas_budget" }, "percent");
    expect(d.action).toBe("edit");
    expect(d.overrides).toEqual({
      metrics: [
        { label: "Ingresos", metric_id: "revenue" },
        { label: "Presupuesto ventas", metric_id: "ventas_budget", scenario: "budget" },
      ],
      percent_scale: "percent",
    });
  });

  it("metric_id null omite la fila", () => {
    const d = seriesDecision(series, { Ingresos: null, "budget::Presupuesto ventas": null });
    expect(seriesAssignedCount({ Ingresos: null, "Presupuesto ventas": null })).toBe(0);
    expect(JSON.stringify(d.overrides)).toContain('"metric_id":null');
  });

  it("pide escala solo si alguna métrica elegida es porcentaje", () => {
    const unit = (id: string) => (id === "margin" ? "%" : "USD");
    expect(needsPercentScale(["revenue", null], unit)).toBe(false);
    expect(needsPercentScale(["revenue", "margin"], unit)).toBe(true);
  });
});

describe("scalar", () => {
  const scalar: ScalarFinding = {
    ...base,
    finding_id: "c1",
    kind: "scalar",
    needs_confirmation: true,
    label: "Caja",
    value: 1285280,
    cell: "B3",
    period: { proposed: null, reason: "sin fecha" },
    suggested_metric_id: null,
  };
  it("lleva métrica y período elegidos", () => {
    expect(scalarDecision(scalar, "cash", "2026-09").overrides).toEqual({ metric_id: "cash", period: "2026-09" });
  });
  it("valida el formato del período", () => {
    expect(isValidPeriod("2026-09")).toBe(true);
    expect(isValidPeriod("2026-13")).toBe(false);
    expect(isValidPeriod("sep 2026")).toBe(false);
    expect(isValidPeriod("")).toBe(false);
  });
});

describe("cómo leer una zona", () => {
  it("por defecto es automático y se puede cambiar y volver", () => {
    expect(manualKindFor([], series)).toBe("auto");
    const asList = setReadAs([], series, "table");
    expect(asList).toEqual([{ sheet: "S", range: "A1", kind: "table" }]);
    expect(manualKindFor(asList, series)).toBe("table");
    // cambiar a otra lectura reemplaza la anterior, no la suma
    expect(setReadAs(asList, series, "grid")).toEqual([{ sheet: "S", range: "A1", kind: "grid" }]);
    // volver a automático quita la marca de esa zona
    expect(setReadAs(asList, series, "auto")).toEqual([]);
  });

  it("no toca las otras zonas al cambiar una", () => {
    const other = { sheet: "T", range: "B2:C9", kind: "scalar" as const };
    expect(setReadAs([other], series, "table")).toHaveLength(2);
    expect(setReadAs([other, { sheet: "S", range: "A1", kind: "table" as const }], series, "auto")).toEqual([other]);
  });
});

describe("rango manual", () => {
  it("acepta rangos A1 y rechaza lo que no lo es", () => {
    expect(isValidRange("A1:D20")).toBe(true);
    expect(isValidRange(" b4:G20 ")).toBe(true);
    expect(isValidRange("A1")).toBe(false);
    expect(isValidRange("A0:D3")).toBe(false);
    expect(isValidRange("hola")).toBe(false);
    expect(isValidRange("")).toBe(false);
  });
});

describe("dataset", () => {
  const assignable = new Set(["new_mrr", "arr"]);

  it("muestra cada cálculo una sola vez", () => {
    expect(datasetProposals(dataset).map((p) => p.key)).toEqual(["p-new", "p-renewal", "p-churn"]);
  });

  it("arranca solo con lo recomendado que la empresa puede recibir", () => {
    const plan = initialDatasetPlan(dataset, assignable);
    expect(plan.choices["p-new"].metricId).toBe("new_mrr");
    expect(plan.choices["p-renewal"].metricId).toBeNull();
    // el KPI correcto no existe: queda sin destino hasta que se cree
    expect(plan.choices["p-churn"].metricId).toBeNull();
    expect(initialDatasetPlan(dataset, new Set(["arr"])).choices["p-new"].metricId).toBeNull();
  });

  it("manda monthly_metrics con proposal_id y el signo explícito, sin lo no asignado", () => {
    const plan = initialDatasetPlan(dataset, assignable);
    expect(datasetDecision(dataset, plan)).toEqual({
      finding_id: "d1",
      action: "edit",
      overrides: { monthly_metrics: [{ proposal_id: "p-new", label: "Suma de Monto (Evento = New)", metric_id: "new_mrr", absolute: false }] },
    });
  });

  it("con montos negativos manda el signo que se eligió", () => {
    const plan = initialDatasetPlan(dataset, assignable);
    plan.choices["p-churn"] = { metricId: "churned_mrr", absolute: true };
    const o = datasetDecision(dataset, plan).overrides as { monthly_metrics: { proposal_id: string; absolute: boolean }[] };
    expect(o.monthly_metrics.find((m) => m.proposal_id === "p-churn")?.absolute).toBe(true);
    plan.choices["p-churn"] = { metricId: "churned_mrr", absolute: false };
    const o2 = datasetDecision(dataset, plan).overrides as { monthly_metrics: { proposal_id: string; absolute: boolean }[] };
    expect(o2.monthly_metrics.find((m) => m.proposal_id === "p-churn")?.absolute).toBe(false);
  });

  it("al cambiar de métrica el signo vuelve a lo recomendado solo si coincide", () => {
    const [newP] = datasetProposals(dataset);
    expect(absoluteFor(newP, "new_mrr")).toBe(false);
    expect(absoluteFor(newP, "arr")).toBe(false);
    expect(absoluteFor({ ...newP, recommended: { metric_id: "churned_mrr", absolute: true, reason: "x" } }, "churned_mrr")).toBe(true);
  });

  it("incluye meses excluidos y filas crudas solo si se piden", () => {
    const plan = { ...initialDatasetPlan(dataset, assignable), excluded: ["2026-06"], storeRows: true };
    expect(datasetDecision(dataset, plan).overrides).toMatchObject({ exclude_periods: ["2026-06"], store_rows: true });
    expect(datasetDecision(dataset, initialDatasetPlan(dataset, assignable)).overrides).not.toHaveProperty("store_rows");
  });

  it("detecta dos cálculos que van a la misma métrica", () => {
    const plan = initialDatasetPlan(dataset, assignable);
    expect(datasetConflicts(plan)).toEqual([]);
    plan.choices["p-renewal"] = { metricId: "new_mrr", absolute: false };
    expect(datasetConflicts(plan)).toEqual([{ metricId: "new_mrr", keys: ["p-new", "p-renewal"] }]);
  });

  it("al sumar dos cálculos manda combine sum en TODAS las entradas de esa métrica", () => {
    const plan = initialDatasetPlan(dataset, assignable);
    plan.choices["p-renewal"] = { metricId: "new_mrr", absolute: false };
    plan.combine = ["new_mrr"];
    expect(datasetConflicts(plan)).toEqual([]);
    expect(datasetSums(plan)).toEqual([{ metricId: "new_mrr", keys: ["p-new", "p-renewal"] }]);
    const o = datasetDecision(dataset, plan).overrides as { monthly_metrics: { metric_id: string; combine?: string }[] };
    expect(o.monthly_metrics.map((m) => m.combine)).toEqual(["sum", "sum"]);
  });

  it("una suma sobre una sola entrada no manda combine", () => {
    const plan = initialDatasetPlan(dataset, assignable);
    plan.combine = ["new_mrr"];
    const o = datasetDecision(dataset, plan).overrides as { monthly_metrics: { combine?: string }[] };
    expect(o.monthly_metrics[0]).not.toHaveProperty("combine");
  });

  it("lista los meses parciales", () => {
    expect(partialPeriods(dataset)).toEqual(["2026-06"]);
  });

  it("resuelve un mes parcial: conservar lo anterior lo excluye, reemplazar lo autoriza", () => {
    const partials = [{ finding_id: "d1", period: "2026-06" }];
    const keep = resolvePartialDecisions([dataset], new Map(), partials, "keep", assignable);
    expect(keep).toHaveLength(1);
    expect(keep[0].overrides).toMatchObject({ exclude_periods: ["2026-06"] });
    expect(keep[0].overrides).not.toHaveProperty("overwrite_partial");
    const replace = resolvePartialDecisions([dataset], new Map(), partials, "replace", assignable);
    expect(replace[0].overrides).toMatchObject({ overwrite_partial: true });
    // conserva las elecciones previas del usuario
    expect(replace[0].overrides).toMatchObject({ monthly_metrics: [{ metric_id: "new_mrr" }] });
  });

  it("conservar suma a los meses que ya estaban excluidos", () => {
    const answered = datasetDecision(dataset, { ...initialDatasetPlan(dataset, assignable), excluded: ["2026-05"] });
    const out = resolvePartialDecisions([dataset], new Map([["d1", answered]]), [{ finding_id: "d1", period: "2026-06" }], "keep", assignable);
    expect(out[0].overrides).toMatchObject({ exclude_periods: ["2026-05", "2026-06"] });
  });

  it("genera ids sin tildes ni símbolos", () => {
    expect(slugMetricId("Cantidad de transacciones")).toBe("cantidad_de_transacciones");
    expect(slugMetricId("Margen (%) año")).toBe("margen_ano");
    expect(slugMetricId("???")).toBe("metrica");
  });
});

describe("progreso y etiquetas", () => {
  const fs: Finding[] = [series, { ...dataset, finding_id: "d2", needs_confirmation: true }];
  it("cuenta pendientes y resueltos solo entre los que piden confirmación", () => {
    expect(reviewProgress(fs, new Set())).toEqual({ total: 2, pending: 1, resolved: 0 });
    expect(reviewProgress(fs, new Set(["d2"]))).toEqual({ total: 2, pending: 0, resolved: 1 });
  });
  it("describe el rango de períodos", () => {
    expect(periodRangeLabel(null, null)).toBe("sin períodos");
    expect(periodRangeLabel("2026-07", "2026-07")).toContain("2026");
  });
});

import { choiceKey, formatNumber, readyNeedsDecision, regionsForSheets } from "@/lib/workbookDecisions";

describe("filas con la misma etiqueta y distinto escenario", () => {
  const twin: SeriesFinding = {
    ...series,
    finding_id: "s9",
    metrics: [
      { label: "Ventas", suggested_metric_id: "revenue", match_basis: "exact", scenario: "actual", rows: [] },
      { label: "Ventas", suggested_metric_id: null, match_basis: null, scenario: "budget", rows: [] },
    ],
  };

  it("cada fila tiene su propia elección", () => {
    const choices = initialSeriesChoices(twin, new Set(["revenue"]));
    expect(Object.keys(choices)).toEqual(["actual::Ventas", "budget::Ventas"]);
    expect(choices[choiceKey(twin.metrics[0])]).toBe("revenue");
    expect(choices[choiceKey(twin.metrics[1])]).toBeNull();
  });

  it("la decisión manda cada elección con su escenario", () => {
    const d = seriesDecision(twin, { "actual::Ventas": "revenue", "budget::Ventas": "presupuesto" });
    expect(d.overrides).toMatchObject({
      metrics: [
        { label: "Ventas", metric_id: "revenue", scenario: "actual" },
        { label: "Ventas", metric_id: "presupuesto", scenario: "budget" },
      ],
    });
  });
});

describe("regionsForSheets", () => {
  const regions = [
    { sheet: "A", range: "A1:B2", kind: "table" as const },
    { sheet: "B", range: "A1:B2", kind: "grid" as const },
  ];
  it("descarta las zonas de hojas que ya no se analizan", () => {
    expect(regionsForSheets(regions, ["A"])).toEqual([regions[0]]);
  });
  it("sin lista explícita deja todas", () => {
    expect(regionsForSheets(regions, undefined)).toEqual(regions);
  });
});

describe("formatNumber", () => {
  it("un valor chico no se muestra como 0", () => {
    expect(formatNumber(0.004)).not.toBe("0");
    expect(formatNumber(0.004)).toContain("0,004");
  });
  it("cero real y vacío se distinguen", () => {
    expect(formatNumber(0)).toBe("0");
    expect(formatNumber(null)).toBe("Sin dato");
    expect(formatNumber(1234.5)).toBe("1.234,5");
  });
});

describe("readyNeedsDecision", () => {
  const unitOf = (id: string) => (id === "churn" ? "%" : "USD");
  const pctSeries: SeriesFinding = {
    ...series,
    finding_id: "s2",
    metrics: [{ label: "Churn", suggested_metric_id: "churn", match_basis: "exact", scenario: null, rows: [] }],
  };
  it("un porcentaje que se puede cargar exige elegir la escala", () => {
    expect(readyNeedsDecision(pctSeries, new Set(["churn"]), unitOf)).toBe(true);
  });
  it("una sugerencia que no recibe valores no deja la revisión trabada", () => {
    expect(readyNeedsDecision(pctSeries, new Set(), unitOf)).toBe(false);
  });
  it("una fila que la IA asignó por su significado exige confirmación, aunque el hallazgo venga listo", () => {
    const ai: SeriesFinding = {
      ...series,
      finding_id: "s3",
      needs_confirmation: false,
      metrics: [{ label: "Cancelaciones", suggested_metric_id: "churned_customers", match_basis: "ai", scenario: null, rows: [] }],
    };
    expect(readyNeedsDecision(ai, new Set(["churned_customers"]), () => "USD")).toBe(true);
    // si la métrica no recibe valores no hay nada que confirmar ni se traba la revisión
    expect(readyNeedsDecision(ai, new Set(), () => "USD")).toBe(false);
    // una coincidencia exacta de nombre no pide nada extra
    const exact = { ...ai, metrics: [{ ...ai.metrics[0], match_basis: "exact" as const }] };
    expect(readyNeedsDecision(exact, new Set(["churned_customers"]), () => "USD")).toBe(false);
  });
  it("un valor suelto listo con porcentaje también exige escala", () => {
    const scalar = { ...base, finding_id: "c1", kind: "scalar", needs_confirmation: false, label: "Churn", value: 3, cell: "B2", period: { proposed: "2026-09", reason: "x" }, suggested_metric_id: "churn" } as ScalarFinding;
    expect(readyNeedsDecision(scalar, new Set(["churn"]), unitOf)).toBe(true);
    expect(readyNeedsDecision({ ...scalar, suggested_metric_id: "revenue" }, new Set(["revenue"]), unitOf)).toBe(false);
  });

  const dsBase = {
    ...base,
    finding_id: "dx",
    kind: "dataset" as const,
    needs_confirmation: false,
    row_count: 10,
    date_column: "Fecha",
    amount_columns: ["Monto"],
    filter_columns: ["Evento"],
  };
  it("un listado listo con dos cálculos recomendados a la misma métrica exige respuesta", () => {
    const f: DatasetFinding = {
      ...dsBase,
      suggested_aggregations: [
        { proposal_id: "a", aggregation: "sum", field: "Monto", label: "A", is_proposed: true, recommended: { metric_id: "m", absolute: false, reason: "x" }, monthly: [] },
        { proposal_id: "b", aggregation: "sum", field: "Monto", label: "B", is_proposed: true, recommended: { metric_id: "m", absolute: false, reason: "x" }, monthly: [] },
      ],
    };
    expect(readyNeedsDecision(f, new Set(["m"]), () => "USD")).toBe(true);
    expect(readyNeedsDecision(f, new Set(), () => "USD")).toBe(false);
  });
  it("un listado listo con montos negativos hacia una métrica exige confirmar el signo", () => {
    const f: DatasetFinding = {
      ...dsBase,
      suggested_aggregations: [
        { proposal_id: "c", aggregation: "sum", field: "Monto", label: "Churn", is_proposed: true, has_negative_values: true, recommended: { metric_id: "churned", absolute: true, reason: "x" }, monthly: [] },
      ],
    };
    expect(readyNeedsDecision(f, new Set(["churned"]), () => "USD")).toBe(true);
    // sin una métrica que reciba valores no hay nada que confirmar
    expect(readyNeedsDecision(f, new Set(), () => "USD")).toBe(false);
  });
  it("un listado listo sin conflictos ni negativos no pide nada", () => {
    const f: DatasetFinding = {
      ...dsBase,
      suggested_aggregations: [{ proposal_id: "d", aggregation: "sum", field: "Monto", label: "New", is_proposed: true, recommended: { metric_id: "m", absolute: false, reason: "x" }, monthly: [] }],
    };
    expect(readyNeedsDecision(f, new Set(["m"]), () => "USD")).toBe(false);
  });
});

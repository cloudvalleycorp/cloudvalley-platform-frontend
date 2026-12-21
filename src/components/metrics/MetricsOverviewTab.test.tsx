import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricsOverviewTab } from "@/components/metrics/MetricsOverviewTab";
import type { MetricDef } from "@/lib/metrics";

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: () => null,
  Line: () => null,
}));

const settingsMock = vi.hoisted(() => ({ isLoading: false }));
vi.mock("@/hooks/useCompanySettings", () => ({
  useCompanySettings: () => ({ settings: settingsMock.isLoading ? null : { number_format: "es", timezone: null }, isLoading: settingsMock.isLoading }),
}));
vi.mock("@/hooks/useReadOnly", () => ({ useReadOnly: () => ({ readOnly: false, reason: null, explanation: null, writeProps: {} }) }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ role: "user", is_owner: true }) }));
vi.mock("@/hooks/useDashboardKpis", () => ({
  useDashboardKpis: () => ({ kpiIds: ["m_mrr"], loading: false, saving: false, saveKpis: vi.fn() }),
}));
// evaluate-metrics omite las métricas de carga (metric_type "input"): devuelve solo las calculadas.
const evaluatedMock = vi.hoisted(() => ({ values: {} as Record<string, Record<string, number>> }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({ values: evaluatedMock.values, loading: false }),
}));
vi.mock("@/hooks/useMetricHighlights", () => ({
  useMetricHighlights: () => ({ highlights: null, loading: false, error: false, load: vi.fn() }),
}));
vi.mock("@/components/metrics/FundRequiredMetricsSection", () => ({ FundRequiredMetricsSection: () => null }));
vi.mock("@/components/metrics/MetricCoverageReviewDialog", () => ({ MetricCoverageReviewDialog: () => null }));
vi.mock("@/components/metrics/KpiPickerDialog", () => ({ KpiPickerDialog: () => null }));

const mrr: MetricDef = {
  id: "m_mrr",
  name: "MRR",
  category: "revenue",
  metric_type: "input",
  input_key: "mrr",
  value_type: "money",
  source: null,
  source_connection_id: null,
  formula_expression: null,
  query: null,
  unit: "USD",
  formula: null,
  description: null,
  why_it_matters: null,
  benchmark: null,
  order_index: 0,
  metric_class: "standard",
  standard_key: "mrr",
  currency: null,
  source_role: null,
};

function renderOverview(extra: Partial<React.ComponentProps<typeof MetricsOverviewTab>> = {}) {
  return render(
    <MetricsOverviewTab
      companyId="c1"
      metrics={[mrr]}
      warnings={[]}
      fundRequired={[]}
      rawFields={[]}
      loading={false}
      onChanged={() => {}}
      onGoToExplorer={() => {}}
      onOpenMetric={() => {}}
      entries={{ m_mrr: { "2026-10": 84000 } }}
      period={{ month: new Date().getMonth() + 1, year: new Date().getFullYear() }}
      onPeriodChange={() => {}}
      {...extra}
    />,
  );
}

beforeEach(() => {
  settingsMock.isLoading = false;
  evaluatedMock.values = {};
});

describe("MetricsOverviewTab: formato de numeración cargando (ADR-0069)", () => {
  it("mientras carga el formato muestra el skeleton de las tarjetas, sin cifras, con un solo anuncio", () => {
    settingsMock.isLoading = true;
    const { container } = renderOverview();
    expect(container.querySelectorAll("[data-skeleton]").length).toBeGreaterThan(0);
    expect(screen.queryByText(/\$84/)).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando los valores de tus KPIs");
    // Ningún status anidado dentro de un aria-live ni dentro de un button.
    expect(container.querySelector("[aria-live] [role='status']")).toBeNull();
    expect(container.querySelector("button [role='status']")).toBeNull();
  });

  it("con el formato cargado muestra la cifra y no hay skeleton ni anuncio", () => {
    const { container } = renderOverview();
    expect(screen.getByText("$84k")).toBeInTheDocument();
    expect(container.querySelector("[data-skeleton]")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("MetricsOverviewTab: las métricas de carga muestran lo cargado", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15));
  });
  afterEach(() => vi.useRealTimers());

  it("una métrica de carga con dato en el período no dice 'Sin dato' aunque evaluate-metrics no la devuelva", () => {
    renderOverview({ entries: { m_mrr: { "2026-11": 84000, "2026-12": 90000 } } });
    expect(screen.getByText("$90k")).toBeInTheDocument();
    expect(screen.queryByText("Sin dato en este período.")).toBeNull();
  });

  it("con el último dato en un mes anterior lo muestra rotulado con su mes", () => {
    renderOverview({ entries: { m_mrr: { "2026-11": 84000 } } });
    expect(screen.getByText("$84k")).toBeInTheDocument();
    expect(screen.getByText("Dato de noviembre")).toBeInTheDocument();
  });

  it("un monto cargado en otra moneda no se muestra con $ y dice su moneda", () => {
    const mrrUsd = { ...mrr, currency: "USD" };
    renderOverview({ metrics: [mrrUsd], entries: { m_mrr: { "2026-12": 1500000 } }, currencies: { "2026-12": { mrr: "ARS" } } });
    expect(screen.getByText("Cargado en ARS")).toBeInTheDocument();
    expect(screen.queryByText(/\$1[.,]5/)).toBeNull();
  });

  it("si falló la lectura de lo cargado, la tarjeta de carga dice error y no 'Sin dato'", () => {
    renderOverview({ entries: { m_mrr: { "2026-12": 90000 } }, recordsFailed: true });
    expect(screen.getByText(/No pudimos leer lo que cargaste/)).toBeInTheDocument();
    expect(screen.queryByText("Sin dato en este período.")).toBeNull();
  });
});

describe("MetricsOverviewTab: comparativo y mes elegido", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15));
  });
  afterEach(() => vi.useRealTimers());

  it("compara contra el mes calendario anterior y lo nombra", () => {
    renderOverview({ entries: { m_mrr: { "2026-11": 100000, "2026-12": 90000 } } });
    expect(screen.getByText("10% vs. noviembre")).toBeInTheDocument();
    expect(screen.queryByText(/vs\. mes anterior/)).toBeNull();
  });

  it("sin el mes anterior compara con el último dato anterior y lo nombra, no dice 'mes anterior'", () => {
    renderOverview({ entries: { m_mrr: { "2026-08": 100000, "2026-12": 90000 } } });
    expect(screen.getByText("10% vs. agosto")).toBeInTheDocument();
    expect(screen.queryByText(/vs\. mes anterior/)).toBeNull();
  });

  it("con un solo mes de dato dice que no hay con qué comparar", () => {
    renderOverview({ entries: { m_mrr: { "2026-12": 90000 } } });
    expect(screen.getByText("Sin un mes anterior para comparar")).toBeInTheDocument();
  });

  it("con el mes anterior en 0 dice por qué no hay variación", () => {
    renderOverview({ entries: { m_mrr: { "2026-11": 0, "2026-12": 90000 } } });
    expect(screen.getByText("Sin variación: en noviembre el valor fue 0")).toBeInTheDocument();
  });

  it("con un mes pasado elegido muestra el dato de ese mes, no uno posterior", () => {
    renderOverview({ entries: { m_mrr: { "2026-09": 50000, "2026-10": 60000 } }, period: { month: 10, year: 2026 } });
    expect(screen.getByText("$60k")).toBeInTheDocument();
    expect(screen.getByText("20% vs. septiembre")).toBeInTheDocument();
    expect(screen.queryByText(/Dato de/)).toBeNull();
  });

  it("con un mes pasado elegido y datos de meses posteriores, la tarjeta muestra el valor de ese mes con su delta, no el último cargado", () => {
    renderOverview({
      entries: { m_mrr: { "2026-07": 70000, "2026-08": 80000, "2026-09": 90000, "2026-10": 100000, "2026-11": 110000, "2026-12": 120000 } },
      period: { month: 11, year: 2026 },
    });
    expect(screen.getByText("$110k")).toBeInTheDocument();
    expect(screen.queryByText("$120k")).toBeNull();
    expect(screen.getByText("10% vs. octubre")).toBeInTheDocument();
  });

  it("con un mes pasado sin datos no pide 'primero carga': muestra las tarjetas", () => {
    renderOverview({ entries: {}, period: { month: 3, year: 2026 } });
    expect(screen.queryByText("Primero carga tus métricas.")).toBeNull();
    expect(screen.getByText("KPIs principales")).toBeInTheDocument();
  });
});

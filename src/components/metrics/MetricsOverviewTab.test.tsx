import { beforeEach, describe, expect, it, vi } from "vitest";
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
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ role: "user", is_owner: true }) }));
vi.mock("@/hooks/useDashboardKpis", () => ({
  useDashboardKpis: () => ({ kpiIds: ["m_mrr"], loading: false, saving: false, saveKpis: vi.fn() }),
}));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({ values: { m_mrr: { "2026-09": 80000, "2026-10": 84000 } }, loading: false }),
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

function renderOverview() {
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
    />,
  );
}

beforeEach(() => {
  settingsMock.isLoading = false;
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
    expect(screen.getByText("$84,0k")).toBeInTheDocument();
    expect(container.querySelector("[data-skeleton]")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });
});

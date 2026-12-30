import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MetricsOverviewTab } from "@/components/metrics/MetricsOverviewTab";

vi.mock("recharts", () => ({ ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, LineChart: () => null, Line: () => null }));
vi.mock("@/hooks/useCompanySettings", () => ({ useCompanySettings: () => ({ settings: { number_format: "es", timezone: null }, isLoading: false }) }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ role: "user", is_owner: true }) }));
vi.mock("@/hooks/useReadOnly", () => ({ useReadOnly: () => ({ readOnly: false, reason: null, explanation: null, writeProps: {} }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {}, loading: false }) }));
vi.mock("@/hooks/useMetricHighlights", () => ({ useMetricHighlights: () => ({ highlights: null, loading: false, error: false, load: vi.fn() }) }));
vi.mock("@/components/metrics/FundRequiredMetricsSection", () => ({ FundRequiredMetricsSection: () => null }));
vi.mock("@/components/metrics/MetricCoverageReviewDialog", () => ({ MetricCoverageReviewDialog: () => null }));

describe("MetricsOverviewTab: fallo de lectura de registros (AUD-539)", () => {
  it("sin entries por un fallo no dice 'Primero carga tus métricas': avisa y reintenta", () => {
    const onChanged = vi.fn();
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MetricsOverviewTab
          companyId="c1" metrics={[]} warnings={[]} fundRequired={[]} rawFields={[]} loading={false}
          onChanged={onChanged} onGoToExplorer={() => {}} onOpenMetric={() => {}}
          entries={{}} recordsFailed period={{ month: 12, year: 2026 }} onPeriodChange={() => {}}
        />
      </QueryClientProvider>,
    );
    expect(screen.queryByText("Primero carga tus métricas.")).not.toBeInTheDocument();
    expect(screen.getByText(/No pudimos leer lo que cargaste/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(onChanged).toHaveBeenCalledTimes(1);
  });
});

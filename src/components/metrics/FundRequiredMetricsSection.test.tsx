import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { FundRequiredMetricsSection } from "@/components/metrics/FundRequiredMetricsSection";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";
import type { MetricDef } from "@/lib/metrics";

vi.mock("@/hooks/useMetricRequirementFulfillment", () => ({
  fetchSuggestedLinks: async () => [],
  useMetricRequirementFulfillment: () => ({ linkMetric: vi.fn(), unlinkMetric: vi.fn(), setApplicability: vi.fn(), saving: false }),
}));

const row = { requirement_id: "r1", name: "MRR", source_fund_name: "Fondo Norte", unit: "USD", periodicity: "monthly", description: null, compliance_status: "ok", linked_own_metric_id: "m1" } as unknown as FundRequiredMetricRow;
const metric = { id: "m1", name: "MRR propio" } as unknown as MetricDef;
const renderIt = (privacy?: Record<string, boolean>) => render(<FundRequiredMetricsSection rows={[row]} ownMetrics={[metric]} privacy={privacy} onChanged={vi.fn()} onCreateNew={vi.fn()} />);

describe("Requisitos de los fondos: consentimiento por vínculo (D96)", () => {
  it("avisa que el fondo ve el valor en vivo de todos los períodos hasta que se desvincule", () => {
    renderIt({ m1: true });
    expect(screen.getByText(/Fondo Norte va a ver el valor en vivo de esta métrica, de todos los períodos, hasta que se desvincule\./)).toBeInTheDocument();
    expect(screen.queryByText(/oculta por privacidad/)).not.toBeInTheDocument();
  });
  it("si la métrica está oculta por privacidad lo dice", () => {
    renderIt({ m1: false });
    expect(screen.getByText(/oculta por privacidad: no se le muestra al fondo mientras esté oculta/)).toBeInTheDocument();
  });
  it("sin vínculo no muestra el aviso", () => {
    render(<FundRequiredMetricsSection rows={[{ ...row, linked_own_metric_id: null } as FundRequiredMetricRow]} ownMetrics={[metric]} onChanged={vi.fn()} onCreateNew={vi.fn()} />);
    expect(screen.queryByText(/va a ver el valor en vivo/)).not.toBeInTheDocument();
  });
});

import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import type { MetricRequirement } from "@/lib/metricRequirements";

const base: MetricRequirement = {
  requirement_id: "r1", fund_id: "f1", fund_name: "Fondo", name: "Clientes", description: null, why_it_matters: null,
  unit: "", value_type: "count", periodicity: "monthly", mandatory: true, effective_from: null,
  target_startup_ids: null, metric_class: "custom", standard_key: null, target_value: null, target_operator: null,
  created_by_name: null, created_at: null,
};

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: ["c1", "c2", "c3"], portfolio_company_names: ["A", "B", "C"],
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({ requirements: [base], loading: false }),
  useMetricRequirementMutations: () => ({ upsertRequirement: vi.fn(), setMandatory: vi.fn(), deleteRequirement: vi.fn(), saving: false }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({
  useMetricRequirementCoverage: () => ({
    coverage: [{ requirement_id: "r1", mandatory: true, target_count: 2, linked_count: 2, ok_count: 1, pending_count: 0, no_data_count: 1, not_applicable_count: 0, error_count: 0, unfulfilled_count: 0, last_updated_period: null }],
    loading: false,
  }),
}));
vi.mock("@/hooks/useSegments", () => ({
  useSegments: () => ({ segments: [], loading: false }),
  useSegmentMutations: () => ({ upsertSegment: vi.fn(), deleteSegment: vi.fn(), saving: false }),
}));

import FundMetricRequirements from "./FundMetricRequirements";

describe("FundMetricRequirements: línea de resumen", () => {
  it("un requisito sin unidad empieza con Cantidad (INV-59) y el denominador aclara lo no exigido (INV-32)", () => {
    render(<MemoryRouter><FundMetricRequirements /></MemoryRouter>);
    expect(screen.getByText(/^Cantidad · Mensual · 1\/2 al día \(1 no exigido\)/)).toBeInTheDocument();
  });
});

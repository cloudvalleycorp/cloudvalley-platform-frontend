import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio, { PortfolioWithoutRequirements } from "@/pages/InvestorPortfolio";
import { lastCompletePeriod } from "@/lib/variation";

// Auditoría de la vista Comparar y del Portfolio sin requisitos. Datos sintéticos y genéricos.
const closed = lastCompletePeriod();
const st = vi.hoisted(() => ({ cohortSelected: null as string | null, chartRows: [] as { name: string }[] }));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: ["c1", "c2", "c3"], portfolio_company_names: ["A", "B", "C"],
    portfolio_companies: [
      { company_id: "c1", name: "A", logo_url: null }, { company_id: "c2", name: "B", logo_url: null }, { company_id: "c3", name: "C", logo_url: null },
    ],
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({
    requirements: [{ requirement_id: "r1", name: "MRR", mandatory: true, metric_class: "standard", value_type: "count", periodicity: "monthly", unit: "", target_startup_ids: ["c1", "c2"] }],
  }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({
  useMetricRequirementCoverage: () => ({
    coverage: [{ requirement_id: "r1", mandatory: true, target_count: 2, linked_count: 2, ok_count: 1, pending_count: 0, no_data_count: 1, not_applicable_count: 0, error_count: 0, unfulfilled_count: 0, last_updated_period: null }],
  }),
}));
vi.mock("@/components/investor/PortfolioMetricBarChart", () => ({
  PortfolioMetricBarChart: ({ rows }: { rows: { name: string }[] }) => {
    st.chartRows = rows;
    return <div data-testid="chart" />;
  },
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: (c: unknown[]) => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: c }),
}));
vi.mock("@/hooks/useCohortFilter", () => ({
  useCohortFilter: (companies: { id: string }[]) => ({
    cohorts: [], cohortByCompany: new Map(), selected: st.cohortSelected, setSelected: vi.fn(), available: false, loadError: null,
    filtered: st.cohortSelected ? companies.filter((c) => c.id !== "c3") : companies,
  }),
}));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({
  usePortfolioMetricsDashboard: () => ({
    rows: [
      { company_id: "c1", requirement_id: "r1", values: { [closed]: 10 }, compliance_status: { [closed]: "ok" } },
      { company_id: "c2", requirement_id: "r1", values: { [closed]: 90 }, compliance_status: { [closed]: "ok" } },
      { company_id: "c3", requirement_id: "r1", values: { [closed]: 1000 }, compliance_status: { [closed]: "ok" } },
    ],
    periods: [closed], portfolioAggregates: { r1: { [closed]: { avg: 400, sum: 1100 } } },
    loading: false, forbidden: false, rateLimited: false, failed: false, refreshing: false, refetch: vi.fn(),
  }),
}));

function Where() {
  const l = useLocation();
  return <div data-testid="state">{JSON.stringify(l.state)}</div>;
}
const renderCompare = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/portfolio?mode=compare"]}>
        <InvestorPortfolio />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  st.cohortSelected = null;
  st.chartRows = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ cohorts: [], connections: [] })));
});

describe("Portfolio > Comparar: aplicabilidad (AUD-426)", () => {
  it("el gráfico solo incluye las startups a las que se les exige la métrica", () => {
    renderCompare();
    expect(st.chartRows.map((r) => r.name)).toEqual(["A", "B"]);
  });
});

describe("Portfolio > Comparar: filtro por batch (AUD-412)", () => {
  it("sin batch usa el promedio y la cobertura del servidor", () => {
    fireEvent.click((renderCompare(), screen.getByRole("radio", { name: "Promedio" })));
    expect(screen.getByText(/promedio del portfolio/)).toHaveTextContent("400");
    expect(screen.getByText(/1\/2 al día/)).toBeInTheDocument();
  });

  it("con batch recalcula el promedio con las startups visibles y oculta el N/M al día", () => {
    st.cohortSelected = "b1";
    fireEvent.click((renderCompare(), screen.getByRole("radio", { name: "Promedio" })));
    expect(screen.getByText(/promedio del portfolio/)).toHaveTextContent(/: 50\b/);
    expect(screen.queryByText(/al día/)).not.toBeInTheDocument();
  });
});

describe("Portfolio sin requisitos: origen del enlace (AUD-443)", () => {
  it("el enlace a la ficha lleva la ruta de esta pantalla como origen, no la del navegador", () => {
    render(
      <MemoryRouter initialEntries={["/portfolio?q=ac"]}>
        <Routes>
          <Route path="/portfolio" element={<PortfolioWithoutRequirements companies={[{ id: "c1", name: "Acme" }]} />} />
          <Route path="/companies/:id" element={<Where />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole("link", { name: /Acme/ }));
    expect(screen.getByTestId("state").textContent).toBe(JSON.stringify({ from: "/portfolio?q=ac" }));
  });
});

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio from "@/pages/InvestorPortfolio";

// PRD-23: mientras la comparación carga no se muestra "Sin dato" (parecía que no había datos), y un fallo del servidor
// (504, 500) se muestra como error con reintento, no como una vista vacía.
const dash = vi.hoisted(() => ({ loading: false, failed: false, refetch: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], portfolio_companies: [{ company_id: "c1", name: "Acme", logo_url: null }],
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({ requirements: [{ requirement_id: "r1", name: "MRR", mandatory: true, metric_class: "standard", value_type: "number", periodicity: "monthly", target_startup_ids: [] }] }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [] }) }));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: (c: unknown[]) => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: c }),
}));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({
  usePortfolioMetricsDashboard: () => ({
    rows: [], periods: [], portfolioAggregates: {}, forbidden: false, rateLimited: false,
    loading: dash.loading, failed: dash.failed, refetch: dash.refetch,
  }),
}));

const renderCompare = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/portfolio?mode=compare"]}>
        <InvestorPortfolio />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Portfolio comparar: carga y error", () => {
  it("mientras carga muestra el estado de carga y no 'Sin dato'", () => {
    dash.loading = true; dash.failed = false;
    renderCompare();
    expect(screen.getByRole("status", { name: "Cargando la comparación del portfolio" })).toBeInTheDocument();
    expect(screen.queryByText(/Sin dato/)).not.toBeInTheDocument();
  });

  it("si el servidor falla muestra el error con Reintentar, que vuelve a pedir", () => {
    dash.loading = false; dash.failed = true; dash.refetch.mockClear();
    renderCompare();
    expect(screen.getByText("No pudimos cargar la comparación.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(dash.refetch).toHaveBeenCalledTimes(1);
  });
});

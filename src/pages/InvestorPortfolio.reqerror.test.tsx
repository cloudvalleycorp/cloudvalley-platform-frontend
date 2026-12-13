import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio from "@/pages/InvestorPortfolio";

// Si falla la carga de los requisitos no se muestra el portfolio "sin requisitos": se avisa del fallo y se puede reintentar.
const req = vi.hoisted(() => ({ retry: vi.fn(), status: 500 as number | null }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], portfolio_companies: [{ company_id: "c1", name: "Acme", logo_url: null }],
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({ requirements: [], loading: false, isError: true, errorStatus: req.status, retry: req.retry }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [] }) }));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: (c: unknown[]) => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: c }),
}));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({
  usePortfolioMetricsDashboard: () => ({
    rows: [], periods: [], portfolioAggregates: {}, forbidden: false, rateLimited: false, loading: false, failed: false, refreshing: false, refetch: vi.fn(),
  }),
}));

const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/portfolio"]}>
        <InvestorPortfolio />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Portfolio: requisitos con error", () => {
  it("muestra el aviso con Reintentar, que vuelve a pedir, y no el portfolio sin requisitos", () => {
    req.status = 500; req.retry.mockClear();
    renderIt();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar los requisitos de tu fondo.");
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(req.retry).toHaveBeenCalledTimes(1);
  });
  it("con 403 explica el permiso", () => {
    req.status = 403;
    renderIt();
    expect(screen.getByRole("alert")).toHaveTextContent("Tu usuario no tiene permiso para verlo.");
  });
});

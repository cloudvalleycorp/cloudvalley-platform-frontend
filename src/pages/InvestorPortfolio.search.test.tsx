import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio from "@/pages/InvestorPortfolio";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Alfa", "Beta"],
    portfolio_companies: [{ company_id: "c1", name: "Alfa", logo_url: null }, { company_id: "c2", name: "Beta", logo_url: null }],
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
  usePortfolioMetricsDashboard: () => ({ rows: [], periods: [], portfolioAggregates: {}, loading: false, forbidden: false, rateLimited: false }),
}));

vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <InvestorPortfolio />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Portfolio: búsqueda sin resultados (INV-55)", () => {
  it.each(["/portfolio", "/portfolio?mode=compare"])("%s: ofrece Limpiar búsqueda y el contador sigue lo que se ve", (url) => {
    renderAt(url);
    expect(screen.getByText(/2 startups\./)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar startup…"), { target: { value: "zzz" } });
    expect(screen.getByText(/0 startups\./)).toBeInTheDocument();
    // En Comparar el vacío es "Para comparar necesitas…" (INV-18) y su acción limpia también segmento y cohorte.
    fireEvent.click(screen.getByRole("button", { name: url.includes("compare") ? "Quitar filtros" : "Limpiar búsqueda" }));
    expect(screen.getByText(/2 startups\./)).toBeInTheDocument();
    expect(screen.queryByText(/Ninguna startup coincide con (la|tu) búsqueda\./)).toBeNull();
  });
});

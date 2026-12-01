import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorOverview from "@/pages/InvestorOverview";
import InvestorPortfolio from "@/pages/InvestorPortfolio";

vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => null }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], portfolio_companies: [{ company_id: "c1", name: "Acme", logo_url: null }], email: "a@b.c" }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: "s1", setSelectedSegmentId: vi.fn(), filteredCompanies: [] }),
}));
vi.mock("@/hooks/useMetricRequirements", () => ({ useMetricRequirements: () => ({ requirements: [] }) }));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [] }) }));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({ usePortfolioMetricsDashboard: () => ({ rows: [], portfolioAggregates: {}, loading: false }) }));
vi.mock("@/hooks/useReportingStatus", () => ({ useReportingStatus: () => ({ rows: [], loading: false }) }));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => ({ events: [], loading: false }) }));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => ({ tasks: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() }) }));

function Where() {
  return <div data-testid="where">{useLocation().search}</div>;
}
const renderAt = (ui: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/x?segmento=s1&cohorte=none&mode=list"]}>
        {ui}
        <Where />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => new Response(JSON.stringify(String(u).includes("entity=cohorts") ? { cohorts: [] } : { connections: [] })));
});
afterEach(() => vi.restoreAllMocks());

describe.each([
  ["Portfolio", () => <InvestorPortfolio />],
  ["Overview", () => <InvestorOverview />],
])("%s: filtros que dejan la lista vacía (UX-01)", (_name, page) => {
  it("lo dice antes que el caso sin requisitos y 'Quitar filtros' limpia segmento y cohorte a la vez", () => {
    renderAt(page());
    expect(screen.getByText("Ninguna startup coincide con estos filtros.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Ir a Requisitos" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(screen.getByTestId("where").textContent).toBe("?mode=list");
  });
});

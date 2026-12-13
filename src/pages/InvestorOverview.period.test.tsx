import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorOverview from "@/pages/InvestorOverview";

const hook = vi.hoisted(() => ({ calls: [] as string[], rows: [] as unknown[] }));
vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => null }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Acme", "Beta"], email: "a@b.c", is_owner: true }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: [{ id: "c1", name: "Acme" }, { id: "c2", name: "Beta" }] }),
}));
vi.mock("@/hooks/useMetricRequirements", () => ({ useMetricRequirements: () => ({ requirements: [] }) }));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({ usePortfolioMetricsDashboard: () => ({ rows: [], portfolioAggregates: {}, loading: false }) }));
vi.mock("@/hooks/useReportingStatus", () => ({
  useReportingStatus: (period: string) => { hook.calls.push(period); return { rows: hook.rows, loading: false }; },
}));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => ({ events: [], loading: false }) }));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => ({ tasks: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() }) }));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><InvestorOverview /></MemoryRouter>
    </QueryClientProvider>
  );

beforeEach(() => {
  hook.calls = [];
  hook.rows = [];
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => new Response(JSON.stringify(String(u).includes("entity=cohorts") ? { cohorts: [] } : { connections: [] })));
});
afterEach(() => vi.useRealTimers());

describe("InvestorOverview: estado de Reporting", () => {
  it("pide el último mes completo y en enero pide diciembre del año anterior", () => {
    vi.setSystemTime(new Date(2026, 11, 11));
    renderPage();
    expect(hook.calls[0]).toBe("2026-11");
    hook.calls = [];
    vi.setSystemTime(new Date(2026, 0, 5));
    renderPage();
    expect(hook.calls[0]).toBe("2025-12");
  });

  it("Atención suma 'Sin update en [mes]' y no 'Sin leer'", async () => {
    vi.setSystemTime(new Date(2026, 11, 11));
    hook.rows = [
      { company_id: "c1", company_name: "Acme", status: "missing_data" },
      { company_id: "c2", company_name: "Beta", status: "needs_review" },
    ];
    const { findAllByText, queryByText } = renderPage();
    expect((await findAllByText("Sin update en noviembre")).length).toBeGreaterThan(0);
    expect(queryByText("Sin leer")).not.toBeInTheDocument();
  });
});

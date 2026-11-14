import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio from "@/pages/InvestorPortfolio";
import { lastCompletePeriod } from "@/lib/variation";

const dash = vi.hoisted(() => ({ calls: [] as unknown[][], rows: [] as unknown[] }));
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
  usePortfolioMetricsDashboard: (...args: unknown[]) => {
    dash.calls.push(args);
    return { rows: dash.rows, periods: [], portfolioAggregates: {}, loading: false, forbidden: false, rateLimited: false };
  },
}));

beforeEach(() => {
  dash.calls = [];
  dash.rows = [];
});

describe("Portfolio: último mes completo (F.4)", () => {
  it("pide el último mes completo, no el mes en curso, y lo dice en pantalla", () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <InvestorPortfolio />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    const expected = lastCompletePeriod();
    expect(dash.calls.some((a) => (a[0] as { period?: string }).period === expected)).toBe(true);
    expect(screen.getByText(/el último mes completo/)).toBeInTheDocument();
    expect(screen.getByText(/"Al día" significa que hay dato de ese mes/)).toBeInTheDocument();
  });
});

describe("Portfolio: requisitos en vivo y métricas ocultas (D96)", () => {
  const period = lastCompletePeriod();
  const row = (status: string, value: number | null, live = true) => ({
    company_id: "c1", company_name: "Acme", origin: "requirement", requirement_id: "r1", metric_id: null,
    values: { [period]: value }, compliance_status: { [period]: status }, live,
  });
  const renderIt = () =>
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <InvestorPortfolio />
        </MemoryRouter>
      </QueryClientProvider>,
    );

  it("rotula el valor del requisito como en vivo", () => {
    dash.rows = [row("ok", 1200)];
    renderIt();
    expect(screen.getByText("en vivo")).toBeInTheDocument();
    expect(screen.getByText(/dato en vivo que la startup vinculó/)).toBeInTheDocument();
  });

  it("una métrica oculta por la startup no muestra valor ni 'Sin reportar'", () => {
    dash.rows = [row("hidden", null)];
    renderIt();
    expect(screen.getByText("No visible")).toBeInTheDocument();
    expect(screen.getByText("Oculta por la startup")).toBeInTheDocument();
    expect(screen.queryByText("Sin reportar")).not.toBeInTheDocument();
    expect(screen.queryByText("en vivo")).not.toBeInTheDocument();
  });
});

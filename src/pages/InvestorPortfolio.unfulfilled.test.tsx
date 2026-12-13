import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio from "@/pages/InvestorPortfolio";
import { lastCompletePeriod } from "@/lib/variation";

// El fondo lee "Pendiente de la startup" solo cuando el servidor dice "unfulfilled"; sin fila no se inventa un estado.
const PREV = "2026-01";
const period = lastCompletePeriod();

const dash = vi.hoisted(() => ({ rows: [] as unknown[], periods: [] as string[] }));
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
  usePortfolioMetricsDashboard: () => ({ rows: dash.rows, periods: dash.periods, portfolioAggregates: {}, loading: false, forbidden: false, rateLimited: false }),
}));
// recharts no dibuja en jsdom: el gráfico se reemplaza por una lista con lo que recibiría.
vi.mock("@/components/investor/PortfolioMetricBarChart", async (orig) => {
  const real = await orig<typeof import("@/components/investor/PortfolioMetricBarChart")>();
  return {
    ...real,
    PortfolioMetricBarChart: ({ rows }: { rows: { name: string; value: number | null; status: string }[] }) => (
      <ul data-testid="chart">{rows.map((r) => <li key={r.name}>{`${r.name}|${r.value === null ? "null" : r.value}|${r.status}`}</li>)}</ul>
    ),
  };
});

const row = (status: string) => ({
  company_id: "c1", company_name: "Acme", origin: "requirement", requirement_id: "r1", metric_id: null,
  values: {}, compliance_status: { [PREV]: status, [period]: status }, live: false,
});

const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/portfolio"]}>
        <InvestorPortfolio />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Portfolio: rótulo del estado sin vincular para el fondo", () => {
  it("con 'unfulfilled' del servidor muestra 'Pendiente de la startup'", () => {
    dash.rows = [row("unfulfilled")];
    dash.periods = [PREV, period];
    renderIt();
    expect(screen.getAllByText("Pendiente de la startup").length).toBeGreaterThan(0);
    expect(screen.queryByText("Sin vincular")).not.toBeInTheDocument();
  });

  it("sin fila para la startup no pinta el rótulo ni 'Sin vincular'", () => {
    dash.rows = [];
    dash.periods = [PREV, period];
    renderIt();
    expect(screen.queryByText("Pendiente de la startup")).not.toBeInTheDocument();
    expect(screen.queryByText("Sin vincular")).not.toBeInTheDocument();
  });
});

describe("Portfolio: un faltante se dice una sola vez", () => {
  it("con estado 'no_data' queda la píldora 'Sin datos' sin repetir 'Sin dato'", () => {
    dash.rows = [row("no_data")];
    dash.periods = [PREV, period];
    renderIt();
    expect(screen.getByText("Sin datos")).toBeInTheDocument();
    expect(screen.queryByText("Sin dato")).not.toBeInTheDocument();
  });
});

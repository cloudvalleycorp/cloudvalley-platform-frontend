import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorOverview from "@/pages/InvestorOverview";

// Hook real del dashboard: se comprueba qué peticiones salen según el estado de los requisitos. Datos sintéticos.
const st = vi.hoisted(() => ({ reqs: {} as Record<string, unknown> }));
vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => null }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], email: "a@b.c", is_owner: true }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: [{ id: "c1", name: "Acme" }] }),
}));
vi.mock("@/hooks/useMetricRequirements", () => ({ useMetricRequirements: () => st.reqs }));
vi.mock("@/hooks/useReportingStatus", () => ({ useReportingStatus: () => ({ rows: [], loading: false }) }));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => ({ events: [], loading: false }) }));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => ({ tasks: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() }) }));

const REQ = { requirement_id: "r1", name: "Clientes", mandatory: true, metric_class: "standard", value_type: "count", unit: "" };
let calls: string[] = [];
const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <InvestorOverview />
      </MemoryRouter>
    </QueryClientProvider>
  );

beforeEach(() => {
  calls = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("list-portfolio-metrics-dashboard")) calls.push(url);
    return new Response(JSON.stringify(url.includes("entity=cohorts") ? { cohorts: [] } : { connections: [] }));
  });
});

describe("InvestorOverview: el dashboard espera a los requisitos", () => {
  it("con los requisitos cargando no sale ninguna petición del dashboard", async () => {
    st.reqs = { requirements: [], loading: true };
    renderPage();
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toHaveLength(0);
  });

  it("al llegar los requisitos sale una sola petición, con requirement_ids", async () => {
    st.reqs = { requirements: [], loading: true };
    const { rerender } = renderPage();
    st.reqs = { requirements: [REQ], loading: false };
    rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><InvestorOverview /></MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain("requirement_ids=r1");
    expect(calls[0]).toContain("period=");
  });

  it("con los requisitos en error no pide el dashboard y muestra el error de requisitos", async () => {
    st.reqs = { requirements: [], loading: false, isError: true, errorStatus: 500, retry: vi.fn() };
    renderPage();
    await new Promise((r) => setTimeout(r, 50));
    expect(calls).toHaveLength(0);
    expect(screen.getAllByRole("alert").map((a) => a.textContent).join(" ")).toContain("las métricas obligatorias");
  });

  it("mientras no se pide el dashboard, las cifras están en skeleton y no hay 0 ni 'Sin dato'", async () => {
    st.reqs = { requirements: [REQ], loading: false };
    // Petición que nunca termina: el dashboard queda pendiente.
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    renderPage();
    expect(await screen.findByText("Cargando los indicadores del portfolio")).toBeInTheDocument();
    expect(screen.queryByText("Sin dato")).not.toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });
});

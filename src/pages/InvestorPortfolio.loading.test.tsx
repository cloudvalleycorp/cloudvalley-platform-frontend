import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio from "@/pages/InvestorPortfolio";

// PRD-23: mientras la comparación carga no se muestra "Sin dato" (parecía que no había datos), y un fallo del servidor
// (504, 500) se muestra como error con reintento, no como una vista vacía.
const dash = vi.hoisted(() => ({ loading: false, failed: false, refreshing: false, periods: [] as string[], rows: [] as unknown[], refetch: vi.fn() }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Acme", "Beta"], portfolio_companies: [{ company_id: "c1", name: "Acme", logo_url: null }, { company_id: "c2", name: "Beta", logo_url: null }],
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
    rows: dash.rows, periods: dash.periods, portfolioAggregates: {}, forbidden: false, rateLimited: false,
    loading: dash.loading, failed: dash.failed, refreshing: dash.refreshing, refetch: dash.refetch,
  }),
}));

// recharts no dibuja en jsdom: el gráfico se reemplaza por un marcador.
vi.mock("@/components/investor/PortfolioMetricBarChart", async (orig) => {
  const real = await orig<typeof import("@/components/investor/PortfolioMetricBarChart")>();
  return { ...real, PortfolioMetricBarChart: () => <div data-testid="chart" /> };
});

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

describe("Portfolio comparar: textos", () => {
  it("los modos van en español y el subtítulo dice que se compara", () => {
    dash.loading = false; dash.failed = false;
    renderCompare();
    expect(screen.getByRole("radio", { name: "Último período" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Evolución" })).toBeInTheDocument();
    expect(screen.getByText(/Compara tus startups métrica por métrica/)).toBeInTheDocument();
  });

  it("la carga dice cuánto puede tardar", () => {
    dash.loading = true; dash.failed = false;
    renderCompare();
    expect(screen.getByText(/Puede tardar unos segundos/)).toBeInTheDocument();
  });
});

describe("Portfolio comparar: período y actualización", () => {
  it("Último período lee el último mes COMPLETO del rango, no el mes en curso", () => {
    const now = new Date();
    const cur = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prev = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, "0")}`;
    dash.loading = false; dash.failed = false; dash.refreshing = false; dash.periods = [prev, cur];
    dash.rows = [{ company_id: "c1", company_name: "Acme", origin: "requirement", requirement_id: "r1", metric_id: null,
      values: { [prev]: 500, [cur]: null }, compliance_status: { [prev]: "ok", [cur]: "pending" }, live: true }];
    renderCompare();
    expect(screen.getByText(/el último mes completo del rango/)).toBeInTheDocument();
    dash.periods = []; dash.rows = [];
  });

  it("al cambiar de rango avisa que se está actualizando y marca el bloque como ocupado", () => {
    dash.loading = false; dash.failed = false; dash.refreshing = true;
    const { container } = renderCompare();
    expect(screen.getByText(/Actualizando la comparación de 2 startups/)).toBeInTheDocument();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    dash.refreshing = false;
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorOverview from "@/pages/InvestorOverview";
import { lastCompletePeriod } from "@/lib/variation";

// Perf del Resumen: el dashboard (lo más lento) no bloquea el resto. Datos sintéticos y genéricos.
const st = vi.hoisted(() => ({ dash: {} as Record<string, unknown>, dashArgs: [] as unknown[][], tasks: {} as Record<string, unknown>, events: null as unknown[] | null }));

vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => null }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], email: "a@b.c", is_owner: true }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: [{ id: "c1", name: "Acme" }] }),
}));
const REQ = { requirement_id: "r1", name: "Clientes", mandatory: true, metric_class: "standard", value_type: "count", unit: "" };
vi.mock("@/hooks/useMetricRequirements", () => ({ useMetricRequirements: () => ({ requirements: [REQ], loading: false }) }));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({
  usePortfolioMetricsDashboard: (...a: unknown[]) => {
    st.dashArgs.push(a);
    return st.dash;
  },
}));
vi.mock("@/hooks/useReportingStatus", () => ({ useReportingStatus: () => ({ rows: [{ company_id: "c1", company_name: "Acme", status: "missing_data" }], loading: false }) }));
vi.mock("@/hooks/useActivity", () => ({
  useActivity: () => ({ events: st.events ?? [{ type: "report_shared", company_id: "c1", summary: "Acme compartió un reporte", related_id: "r1", occurred_at: "2026-12-09T00:00:00Z" }], loading: false }),
}));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => st.tasks }));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <InvestorOverview />
      </MemoryRouter>
    </QueryClientProvider>
  );

const base = { rows: [], portfolioAggregates: {}, forbidden: false, rateLimited: false, failed: false, refreshing: false, refetch: vi.fn() };

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => new Response(JSON.stringify(String(u).includes("entity=cohorts") ? { cohorts: [] } : { connections: [] })));
  st.dashArgs = [];
  st.events = null;
  st.dash = { ...base, loading: false };
  st.tasks = {
    tasks: [{ startup_task_id: "t1", company_id: "c1", company_name: "Acme", title: "Subir el balance", status: "open", criticality: "medium", due_date: null, is_overdue: true }],
    loading: false, isError: false, errorStatus: null, retry: vi.fn(),
  };
});

describe("InvestorOverview: el dashboard no bloquea el resto", () => {
  it("con el dashboard pendiente pinta tareas, updates y atención; solo las cifras van en skeleton", () => {
    st.dash = { ...base, loading: true };
    renderPage();
    expect(screen.getByText("Subir el balance")).toBeInTheDocument();
    expect(screen.getByText("Acme compartió un reporte")).toBeInTheDocument();
    expect(screen.getByText("Necesitan atención")).toBeInTheDocument();
    expect(screen.getByText("Cargando los indicadores del portfolio").closest("[role=status]")).not.toBeNull();
    // La tarjeta que no depende del dashboard sigue con su valor real.
    expect(screen.getByText("Startups")).toBeInTheDocument();
    expect(screen.getByText("1")).toBeInTheDocument();
  });

  it("pide solo el último mes completo (period), no un rango de seis meses", () => {
    renderPage();
    const params = st.dashArgs[0][0] as Record<string, unknown>;
    expect(params).toEqual({ period: lastCompletePeriod() });
    expect(params).not.toHaveProperty("range");
  });

  it("con el dashboard en error el resto sigue visible y el Reintentar de los indicadores aparece una vez", () => {
    st.dash = { ...base, loading: false, failed: true };
    renderPage();
    expect(screen.getByText("Subir el balance")).toBeInTheDocument();
    expect(screen.getByText("Acme compartió un reporte")).toBeInTheDocument();
    const alert = screen.getAllByRole("alert").find((a) => a.textContent?.includes("los indicadores del portfolio"));
    expect(alert).toBeTruthy();
    expect(screen.getAllByText(/No pudimos cargar los indicadores del portfolio/)).toHaveLength(1);
  });

  it("sin datos del dashboard cargado muestra 'Sin dato', nunca 0; mientras carga, ninguna cifra", () => {
    renderPage();
    expect(screen.getByText("Sin dato")).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });

  it("si se ve lo de otra consulta (refreshing) no se presenta como el dato pedido: skeleton", () => {
    st.dash = { ...base, loading: false, refreshing: true, portfolioAggregates: { r1: { [lastCompletePeriod()]: { sum: 99, avg: 99 } } } };
    renderPage();
    expect(screen.getByText("Cargando los indicadores del portfolio").closest("[role=status]")).not.toBeNull();
    expect(screen.queryByText("99")).not.toBeInTheDocument();
  });
});

describe("InvestorOverview: listas recortadas avisan (AUD-032)", () => {
  it("con 40 tareas abiertas y 8 Updates dice cuántos se muestran de cuántos", () => {
    st.tasks = {
      tasks: Array.from({ length: 40 }, (_, i) => ({ startup_task_id: `t${i}`, company_id: "c1", company_name: "Acme", title: `Tarea ${i}`, status: "open", criticality: "medium", due_date: null, is_overdue: false })),
      loading: false, isError: false, errorStatus: null, retry: vi.fn(),
    };
    st.events = Array.from({ length: 8 }, (_, i) => ({ type: "report_shared", company_id: "c1", summary: `Update ${i}`, related_id: `r${i}`, occurred_at: "2026-12-09T00:00:00Z" }));
    renderPage();
    expect(screen.getByText("Se muestran las primeras 6 de 40 tareas pendientes.")).toBeInTheDocument();
    expect(screen.getByText("Se muestran los 5 Updates más recientes.")).toBeInTheDocument();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorOverview from "@/pages/InvestorOverview";
import { lastCompletePeriod } from "@/lib/variation";

// ADR-0059: con un batch elegido, las cifras, las tareas y la actividad se recalculan en el cliente. Datos sintéticos.
const st = vi.hoisted(() => ({
  cohortSelected: null as string | null,
  activity: {} as Record<string, unknown>,
  c1Missing: false,
  serverCount: undefined as number | undefined,
  valueType: "count",
}));
const PERIOD = lastCompletePeriod();

vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => null }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "investor", fund_id: "f1", portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Alfa", "Beta"], email: "a@b.c" }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: [{ id: "c1", name: "Alfa" }, { id: "c2", name: "Beta" }] }),
}));
vi.mock("@/hooks/useCohortFilter", () => ({
  useCohortFilter: (companies: { id: string }[]) => ({
    cohorts: [], cohortByCompany: new Map(), selected: st.cohortSelected, setSelected: vi.fn(), available: false, loadError: null,
    filtered: st.cohortSelected ? companies.filter((c) => c.id === "c1") : companies,
  }),
}));
const REQ = { requirement_id: "r1", name: "Clientes", mandatory: true, metric_class: "standard", value_type: "count", unit: "" };
vi.mock("@/hooks/useMetricRequirements", () => ({ useMetricRequirements: () => ({ requirements: [{ ...REQ, value_type: st.valueType }], loading: false }) }));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({
  usePortfolioMetricsDashboard: () => ({
    rows: [
      { company_id: "c1", requirement_id: "r1", origin: "requirement", values: { [PERIOD]: st.c1Missing ? null : 10 }, compliance_status: { [PERIOD]: "ok" } },
      { company_id: "c2", requirement_id: "r1", origin: "requirement", values: { [PERIOD]: 90 }, compliance_status: { [PERIOD]: "ok" } },
    ],
    portfolioAggregates: { r1: { [PERIOD]: { sum: 100, avg: 50, count_with_data: st.serverCount } } },
    loading: false, forbidden: false, rateLimited: false, failed: false, refreshing: false, refetch: vi.fn(),
  }),
}));
vi.mock("@/hooks/useReportingStatus", () => ({ useReportingStatus: () => ({ rows: [], loading: false }) }));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => st.activity }));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => ({ tasks: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() }) }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/overview"]}>
        <Routes>
          <Route path="/overview" element={<InvestorOverview />} />
          <Route path="*" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

const EVENTS = [
  { type: "report_shared", company_id: "c1", summary: "Alfa compartió un Update", related_id: "a", occurred_at: "2026-12-09T00:00:00Z" },
  { type: "report_shared", company_id: "c2", summary: "Beta compartió un Update", related_id: "b", occurred_at: "2026-12-09T00:00:00Z" },
];

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ cohorts: [], connections: [] })));
  st.cohortSelected = null;
  st.c1Missing = false;
  st.serverCount = undefined;
  st.valueType = "count";
  st.activity = { events: EVENTS, loading: false, isError: false, errorStatus: null, retry: vi.fn() };
});

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
}

describe("InvestorOverview: filtro por batch (AUD-412)", () => {
  it("sin batch usa el total del servidor", () => {
    renderPage();
    expect(screen.getByText("100")).toBeInTheDocument();
    expect(screen.getByText("Beta compartió un Update")).toBeInTheDocument();
  });

  it("con batch suma solo las startups visibles y filtra los Updates recientes", () => {
    st.cohortSelected = "b1";
    renderPage();
    expect(screen.getByText("10")).toBeInTheDocument();
    expect(screen.queryByText("100")).not.toBeInTheDocument();
    expect(screen.getByText("Alfa compartió un Update")).toBeInTheDocument();
    expect(screen.queryByText("Beta compartió un Update")).not.toBeInTheDocument();
  });
});

describe("InvestorOverview: cobertura de las cifras (AUD-239)", () => {
  it("sin batch, si el total sale de menos startups que las visibles, lo dice", () => {
    st.serverCount = 1;
    renderPage();
    expect(screen.getByText(/suma de 1 de 2 startups \(1 sin dato\)/)).toBeInTheDocument();
  });

  it("con porcentajes o promedios dice promedio, no suma", () => {
    st.serverCount = 1;
    st.valueType = "percentage";
    renderPage();
    expect(screen.getByText(/promedio de 1 de 2 startups \(1 sin dato\)/)).toBeInTheDocument();
  });

  it("con batch, una startup sin dato no se muestra como cero: sin valor y con 0 de 1 con dato", () => {
    st.cohortSelected = "b1";
    st.c1Missing = true;
    renderPage();
    expect(screen.getByText(/Ninguna startup cargó este dato en /)).toBeInTheDocument();
    expect(screen.queryByText(/suma de 0 de/)).not.toBeInTheDocument();
    expect(screen.queryByText("100")).not.toBeInTheDocument();
  });

  it("con todo el dato no agrega la nota", () => {
    st.serverCount = 2;
    renderPage();
    expect(screen.queryByText(/con dato/)).not.toBeInTheDocument();
  });
});

describe("InvestorOverview: vacío de Updates recientes (AUD-239)", () => {
  it("con batch no afirma que no hay Updates: solo se miraron los movimientos recientes", () => {
    st.cohortSelected = "b1";
    st.activity = { events: [EVENTS[1]], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    renderPage();
    expect(screen.getByText("Las startups de este batch no enviaron Updates entre los movimientos recientes del portfolio.")).toBeInTheDocument();
    expect(screen.queryByText(/Todavía no hay Updates/)).not.toBeInTheDocument();
  });

  it("sin batch el vacío es el de siempre", () => {
    st.activity = { events: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
    renderPage();
    expect(screen.getByText("Ninguna startup envió Updates entre los movimientos recientes del portfolio.")).toBeInTheDocument();
    expect(screen.queryByText(/Todavía no hay Updates/)).not.toBeInTheDocument();
  });
});

describe("InvestorOverview: sesión vencida en la actividad (AUD-439)", () => {
  it("un 401 lleva al login conservando el destino, no deja la tarjeta vacía", () => {
    const loc = stubLocation("/overview");
    try {
      st.activity = { events: [], loading: false, isError: true, errorStatus: 401, retry: vi.fn() };
      renderPage();
      expect(loc.assign).toHaveBeenCalledTimes(1);
      expect(loc.assign).toHaveBeenCalledWith("/login?next=%2Foverview");
    } finally { loc.restore(); }
  });
});

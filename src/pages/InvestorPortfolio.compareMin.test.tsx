import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorPortfolio from "@/pages/InvestorPortfolio";

// INV-18: Comparar con menos de 2 startups explica por qué y deja la barra de búsqueda y filtros a la vista.
const fund = vi.hoisted(() => ({
  companies: [] as { company_id: string; name: string; logo_url: null }[],
  segmentId: undefined as string | undefined,
  cohort: undefined as string | undefined,
  sinRequisitos: false,
}));

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
    portfolio_company_ids: fund.companies.map((c) => c.company_id),
    portfolio_company_names: fund.companies.map((c) => c.name),
    portfolio_companies: fund.companies,
  }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useMetricRequirements", () => ({
  useMetricRequirements: () => ({
    requirements: fund.sinRequisitos ? [] : [{ requirement_id: "r1", name: "MRR", mandatory: true, metric_class: "standard", value_type: "number", periodicity: "monthly", unit: "USD", target_startup_ids: ["c1"] }],
  }),
}));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [] }) }));
vi.mock("@/components/investor/PortfolioMetricBarChart", () => ({ PortfolioMetricBarChart: () => <div data-testid="chart" /> }));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: (c: unknown[]) => ({ segments: [], selectedSegmentId: fund.segmentId, setSelectedSegmentId: vi.fn(), filteredCompanies: c }),
}));
vi.mock("@/hooks/useCohortFilter", () => ({
  useCohortFilter: (c: unknown[]) => ({ cohorts: [], selected: fund.cohort, setSelected: vi.fn(), filtered: c, available: false, loadError: null }),
}));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({
  usePortfolioMetricsDashboard: () => ({ rows: [], periods: [], portfolioAggregates: {}, loading: false, forbidden: false, rateLimited: false, failed: false, refreshing: false, refetch: vi.fn() }),
}));

const co = (id: string, name: string) => ({ company_id: id, name, logo_url: null as null });
const Donde = () => <output data-testid="donde">{useLocation().pathname + useLocation().search}</output>;

function renderAt(url: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <InvestorPortfolio />
        <Donde />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  fund.companies = [co("c1", "Acme"), co("c2", "Beta"), co("c3", "Gamma")];
  fund.segmentId = undefined;
  fund.cohort = undefined;
  fund.sinRequisitos = false;
});

describe("Portfolio > Comparar con menos de 2 startups (INV-18)", () => {
  it("con búsqueda que deja 1: explica con el recuento real, no oculta el buscador y Quitar filtros limpia q", () => {
    fund.segmentId = "s1";
    renderAt("/portfolio?mode=compare&q=acme&segmento=s1&cohorte=b2");
    expect(screen.getByText("Para comparar necesitas al menos 2 startups.")).toBeInTheDocument();
    expect(screen.getByText("Con estos filtros queda 1.")).toBeInTheDocument();
    const buscador = screen.getByPlaceholderText("Buscar startup…");
    expect(buscador).toHaveValue("acme");
    // El vacío va debajo de la barra, no en su lugar.
    const vacio = screen.getByText("Para comparar necesitas al menos 2 startups.");
    expect(buscador.compareDocumentPosition(vacio) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByTestId("chart")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    const url = screen.getByTestId("donde").textContent ?? "";
    expect(url).not.toContain("q=");
    expect(url).not.toContain("segmento=");
    expect(url).not.toContain("cohorte=");
    expect(url).toContain("mode=compare");
  });

  it("con búsqueda sin resultados: dice que ninguna coincide con la búsqueda y mantiene el buscador", () => {
    renderAt("/portfolio?mode=compare&q=zzz");
    expect(screen.getByText("Ninguna startup coincide con tu búsqueda.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Buscar startup…")).toHaveValue("zzz");
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(screen.getByTestId("donde").textContent).not.toContain("q=");
  });

  it("con filtro de segmento o cohorte activo y sin búsqueda, queda el título con el recuento real", () => {
    fund.cohort = "b2";
    fund.companies = [co("c1", "Acme"), co("c2", "Beta")];
    renderAt("/portfolio?mode=compare&q=acme");
    expect(screen.getByText("Con estos filtros queda 1.")).toBeInTheDocument();
  });

  it("sin filtros y con una sola startup conectada: pide conectar más y ofrece Ver catálogo", () => {
    fund.companies = [co("c1", "Acme")];
    renderAt("/portfolio?mode=compare");
    expect(screen.getByText("Para comparar necesitas al menos 2 startups conectadas.")).toBeInTheDocument();
    expect(screen.getByText("Hoy tienes 1.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Buscar startup…")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver catálogo" }));
    expect(screen.getByTestId("donde")).toHaveTextContent(/^\/portfolio$/);
  });

  it("con 2 o más startups a la vista no hay vacío y se grafica", () => {
    renderAt("/portfolio?mode=compare");
    expect(screen.queryByText(/Para comparar necesitas/)).toBeNull();
    expect(screen.getByTestId("chart")).toBeInTheDocument();
  });
});

describe("Portfolio > Comparar sin requisitos obligatorios (INV-18)", () => {
  beforeEach(() => {
    fund.sinRequisitos = true;
  });

  it("con búsqueda que deja 1: manda la salida de INV-18 debajo de la barra, no el vacío de requisitos", () => {
    renderAt("/portfolio?mode=compare&q=acme");
    expect(screen.getByText("Para comparar necesitas al menos 2 startups.")).toBeInTheDocument();
    expect(screen.getByText("Con estos filtros queda 1.")).toBeInTheDocument();
    expect(screen.queryByText("Todavía no hay métricas obligatorias definidas.")).toBeNull();
    expect(screen.getByText("1 startup.", { exact: false })).toBeInTheDocument();
    const buscador = screen.getByPlaceholderText("Buscar startup…");
    expect(buscador).toHaveValue("acme");
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(screen.getByTestId("donde").textContent).not.toContain("q=");
  });

  it("con búsqueda sin resultados: dice que ninguna coincide y mantiene el buscador", () => {
    renderAt("/portfolio?mode=compare&q=zzz");
    expect(screen.getByText("Ninguna startup coincide con tu búsqueda.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Buscar startup…")).toBeInTheDocument();
  });

  it("sin filtros y con 1 startup: pide conectar más y ofrece Ver catálogo", () => {
    fund.companies = [co("c1", "Acme")];
    renderAt("/portfolio?mode=compare");
    expect(screen.getByText("Para comparar necesitas al menos 2 startups conectadas.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver catálogo" })).toBeInTheDocument();
  });

  it("con 2 o más startups tras filtrar manda el vacío de requisitos, con barra, y la búsqueda filtra las tarjetas", () => {
    renderAt("/portfolio?mode=compare&q=m");
    expect(screen.getByText("Todavía no hay métricas obligatorias definidas.")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Buscar startup…")).toBeInTheDocument();
    // "m" coincide con Acme y Gamma, no con Beta.
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByText("Beta")).toBeNull();
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorOverview from "@/pages/InvestorOverview";
import InvestorTasks from "@/pages/InvestorTasks";
import InvestorCompany from "@/pages/InvestorCompany";
import InvestorPortfolio, { PortfolioWithoutRequirements } from "@/pages/InvestorPortfolio";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/WrongRoleScreen", () => ({ WrongRoleScreen: () => <p>sin acceso</p> }));
vi.mock("@/hooks/useMetricRequirements", () => ({ useMetricRequirements: () => ({ requirements: [] }) }));
vi.mock("@/hooks/useMetricRequirementCoverage", () => ({ useMetricRequirementCoverage: () => ({ coverage: [] }) }));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: (companies: unknown[]) => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: companies }),
}));

function Probe() {
  const l = useLocation();
  return <p data-testid="loc">{`${l.pathname}${l.search}`}</p>;
}
const wrap = (path: string, element: React.ReactNode, route = path) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Probe />
        <Routes>
          <Route path={route} element={element} />
          <Route path="/login" element={<p>pantalla de login</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

let fetchSpy: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 403 }));
});
afterEach(() => vi.restoreAllMocks());

describe("A-01: sin sesión, /overview y /tasks llevan a login conservando el destino", () => {
  beforeEach(() => {
    auth.v = { user: null, loading: false, role: null };
  });
  it("/overview", async () => {
    wrap("/overview", <InvestorOverview />);
    await screen.findByText("pantalla de login");
    expect(screen.getByTestId("loc")).toHaveTextContent("/login?next=%2Foverview");
  });
  it("/tasks con filtro", async () => {
    wrap("/tasks?filtro=vencidas", <InvestorTasks />, "/tasks");
    await screen.findByText("pantalla de login");
    expect(screen.getByTestId("loc")).toHaveTextContent("/login?next=%2Ftasks%3Ffiltro%3Dvencidas");
  });
});

describe("A-03: el Portfolio lista las startups conectadas aunque no haya requisito obligatorio", () => {
  it("el componente explica el estado y enlaza a cada startup", () => {
    wrap("/portfolio", <PortfolioWithoutRequirements companies={[{ id: "c1", name: "Acme" }, { id: "c2", name: "Beta" }]} />);
    expect(screen.getByText("Todavía no hay métricas obligatorias definidas.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Acme/ })).toHaveAttribute("href", "/companies/c1");
    expect(screen.getByRole("link", { name: /Beta/ })).toHaveAttribute("href", "/companies/c2");
    expect(screen.getAllByText("Conectada. Sin métricas obligatorias para medir.")).toHaveLength(2);
    expect(screen.getByRole("button", { name: "Crear un requisito" })).toBeInTheDocument();
  });

  it("la pantalla del fondo la usa cuando no hay requisitos", () => {
    auth.v = {
      user: { id: "u" }, loading: false, role: "investor", isOrgViewer: true, fund_id: "f1", email: "a@b.c",
      portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], portfolio_companies: [{ company_id: "c1", name: "Acme", logo_url: null }],
    };
    wrap("/portfolio", <InvestorPortfolio />);
    expect(screen.getByRole("link", { name: /Acme/ })).toHaveAttribute("href", "/companies/c1");
    expect(screen.queryByText("Todavía no marcaste ninguna métrica como obligatoria.")).not.toBeInTheDocument();
  });
});

describe("A-09: una startup en /companies/:id no dispara los pedidos del fondo", () => {
  it("muestra el acceso denegado y no llama a ningún endpoint", () => {
    auth.v = { user: { id: "u" }, loading: false, role: "user", isOrgViewer: false, company_id: "c1" };
    wrap("/companies/c9", <InvestorCompany />, "/companies/:company_id");
    expect(screen.getByText("sin acceso")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("un admin tampoco", () => {
    auth.v = { user: { id: "u" }, loading: false, role: "admin", isOrgViewer: false, isAdmin: true };
    wrap("/companies/c9", <InvestorCompany />, "/companies/:company_id");
    expect(screen.getByText("sin acceso")).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

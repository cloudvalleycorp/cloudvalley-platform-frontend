import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorOverview from "@/pages/InvestorOverview";

const auth = vi.hoisted(() => ({ role: "investor" as string, isOwner: true }));
vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => null }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: auth.role, fund_id: "f1", portfolio_company_ids: ["c1"], portfolio_company_names: ["Acme"], email: "a@b.c", is_owner: auth.isOwner }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: () => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: [{ id: "c1", name: "Acme" }] }),
}));
vi.mock("@/hooks/useMetricRequirements", () => ({ useMetricRequirements: () => ({ requirements: [] }) }));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({
  usePortfolioMetricsDashboard: () => ({ rows: [], portfolioAggregates: {}, loading: false }),
}));
vi.mock("@/hooks/useReportingStatus", () => ({ useReportingStatus: () => ({ rows: [{ company_id: "c1", company_name: "Acme", status: "up_to_date" }], loading: false }) }));
const activity = vi.hoisted(() => ({ args: [] as unknown[], events: [] as unknown[] }));
vi.mock("@/hooks/useActivity", () => ({
  useActivity: (a: unknown) => {
    activity.args.push(a);
    return { events: activity.events, loading: false };
  },
}));
const tasks = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/usePortfolioTasks", () => ({ usePortfolioTasks: () => tasks.v }));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <InvestorOverview />
      </MemoryRouter>
    </QueryClientProvider>
  );

beforeEach(() => {
  // El filtro por cohorte pide cohortes y conexiones: sin cohortes el filtro no se ofrece.
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => new Response(JSON.stringify(String(u).includes("entity=cohorts") ? { cohorts: [] } : { connections: [] })));
  tasks.v = { tasks: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
});

describe("InvestorOverview: errores de tareas", () => {
  it("con un 500 muestra el aviso con Reintentar y no 'Sin tareas pendientes'", () => {
    tasks.v = { ...tasks.v, isError: true, errorStatus: 500 };
    renderPage();
    expect(screen.getAllByRole("alert").map((a) => a.textContent).join(" ")).toContain("No pudimos cargar las tareas");
    expect(screen.queryByText("Tus startups no tienen tareas pendientes.")).not.toBeInTheDocument();
    expect(screen.queryByText(/Todas tus startups te enviaron/)).not.toBeInTheDocument();
    // La tarjeta de atención avisa que no pudo revisar las vencidas y ofrece su propio Reintentar.
    expect(screen.getByText(/No pudimos revisar las tareas vencidas/)).toBeInTheDocument();
    const retries = screen.getAllByRole("button", { name: "Reintentar" });
    expect(retries).toHaveLength(2);
    retries.forEach((b) => fireEvent.click(b));
    expect(tasks.v.retry).toHaveBeenCalledTimes(2);
  });

  it("con un 403 dice que falta permiso", () => {
    tasks.v = { ...tasks.v, isError: true, errorStatus: 403 };
    renderPage();
    expect(screen.getAllByRole("alert").map((a) => a.textContent).join(" ")).toContain("Tu usuario no tiene permiso");
  });

  it("sin errores y sin tareas sigue el estado vacío", () => {
    renderPage();
    expect(screen.getByText("Tus startups no tienen tareas pendientes.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("InvestorOverview: Updates recientes (INV-01)", () => {
  it("pide una página amplia de actividad (no 8 eventos mezclados con documentos) y muestra solo Updates compartidos", () => {
    activity.args = [];
    activity.events = [
      { type: "document_uploaded", company_id: "c1", summary: "Acme subió un documento", related_id: "d1", occurred_at: "2026-12-10T00:00:00Z" },
      { type: "report_shared", company_id: "c1", summary: "Acme compartió un reporte", related_id: "r1", occurred_at: "2026-12-09T00:00:00Z" },
    ];
    renderPage();
    expect((activity.args[0] as { page_size: number }).page_size).toBeGreaterThanOrEqual(50);
    expect(screen.getByText("Acme compartió un reporte")).toBeInTheDocument();
    expect(screen.queryByText("Acme subió un documento")).not.toBeInTheDocument();
    activity.events = [];
  });
});

describe("InvestorOverview: limpieza (A5)", () => {
  it("deja una sola lista (Updates recientes), sin Actividad reciente", () => {
    renderPage();
    expect(screen.getByText("Updates recientes")).toBeInTheDocument();
    expect(screen.queryByText("Actividad reciente")).not.toBeInTheDocument();
  });

  it("sin métricas obligatorias ofrece un enlace real a Requisitos, sin la flecha rota", () => {
    renderPage();
    expect(screen.queryByText(/Portfolio →/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ir a Requisitos" })).toBeInTheDocument();
  });
});

describe("InvestorOverview: miembro sin métricas obligatorias (AUD-425)", () => {
  it("no le dice que solo el dueño las marca y le ofrece ir a Requisitos, como a quien es dueño", () => {
    auth.isOwner = false;
    renderPage();
    expect(screen.queryByText(/El dueño de tu fondo las marca/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ir a Requisitos" })).toBeInTheDocument();
    auth.isOwner = true;
  });
});

describe("InvestorOverview: otro perfil", () => {
  it("una startup ve por qué no es su pantalla, sin su correo, y un botón al Dashboard", () => {
    auth.role = "user";
    renderPage();
    expect(screen.getByText("No tienes acceso a esta pantalla.")).toBeInTheDocument();
    expect(screen.getByText(/Es para fondos\./)).toBeInTheDocument();
    expect(screen.getByText(/Tu startup empieza en el Dashboard./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ir al Dashboard" })).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("a@b.c");
    auth.role = "investor";
  });
});

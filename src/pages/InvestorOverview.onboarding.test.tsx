import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorOverview from "@/pages/InvestorOverview";
import { FundOwnerOnboarding } from "@/components/onboarding/FundOwnerOnboarding";
import { myFundProfileKey } from "@/lib/fundProfile";
import { markFundOnboardingSkipped, dismissFundProfileRow } from "@/lib/onboardingState";

// Resumen y onboarding reales en el mismo router: lo que se prueba es el recorrido, no cada pieza por separado.
const auth = vi.hoisted(() => ({ is_owner: true, fund_id: "f1", companyIds: [] as string[] }));
vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => null }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    role: "investor",
    fund_id: auth.fund_id,
    fund_name: "Fondo Norte",
    full_name: "Ana",
    user_id: "u1",
    portfolio_company_ids: auth.companyIds,
    portfolio_company_names: auth.companyIds.map(() => "Acme"),
    email: "a@b.c",
    is_owner: auth.is_owner,
    refreshSession: async () => true,
  }),
}));
vi.mock("@/hooks/useSegmentFilter", () => ({
  useSegmentFilter: (companies: unknown[]) => ({ segments: [], selectedSegmentId: undefined, setSelectedSegmentId: vi.fn(), filteredCompanies: companies }),
}));
vi.mock("@/hooks/useMetricRequirements", () => ({ useMetricRequirements: () => ({ requirements: [], loading: false, isError: false }) }));
vi.mock("@/hooks/usePortfolioMetricsDashboard", () => ({ usePortfolioMetricsDashboard: () => ({ rows: [], portfolioAggregates: {}, loading: false }) }));
vi.mock("@/hooks/useReportingStatus", () => ({ useReportingStatus: () => ({ rows: [], loading: false }) }));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => ({ events: [], loading: false }) }));
vi.mock("@/hooks/usePortfolioTasks", () => ({
  usePortfolioTasks: () => ({ tasks: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() }),
}));

let profile: Record<string, unknown>;
let profileCalls: number;
let fundCounter = 0;

function Nav() {
  return (
    <nav>
      <Link to="/overview">Ir al Resumen</Link>
      <Link to="/requisitos">Ir a requisitos</Link>
    </nav>
  );
}

const renderApp = (qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })) =>
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter initialEntries={["/overview"]}>
        <Nav />
        <Routes>
          <Route path="/overview" element={<InvestorOverview />} />
          <Route path="/onboarding" element={<FundOwnerOnboarding />} />
          <Route path="/requisitos" element={<div>requisitos</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  fundCounter += 1;
  auth.is_owner = true;
  // Un id distinto por prueba: el respaldo en memoria de onboardingState vive todo el archivo.
  auth.fund_id = `f-${fundCounter}`;
  auth.companyIds = [];
  profileCalls = 0;
  profile = { type: "fund", id: auth.fund_id, name: "Fondo Norte", is_owner: true, vertical: null, description: null, website_url: null, linkedin_url: null, logo_url: null, updated_at: "2026-11-01T10:00:00+00:00" };
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("get-my-organization")) {
      profileCalls += 1;
      return new Response(JSON.stringify(profile));
    }
    if (url.includes("list-metric-requirements")) return new Response(JSON.stringify({ requirements: [] }));
    if (url.includes("get-plan")) return new Response(JSON.stringify({}));
    return new Response(JSON.stringify(url.includes("entity=cohorts") ? { cohorts: [] } : { connections: [] }));
  });
});
afterEach(() => vi.restoreAllMocks());

describe("Fondo nuevo: primer ingreso por el onboarding sin bucles", () => {
  it("el dueño sin startups y con el perfil vacío pasa por el onboarding", async () => {
    renderApp();
    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
  });

  it("(a) 'Completar después' y el enlace al Resumen: se queda en el Resumen", async () => {
    renderApp();
    fireEvent.click(await screen.findByRole("button", { name: "Completar después" }));
    expect(await screen.findByRole("heading", { name: "Resumen" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Ir a requisitos" }));
    fireEvent.click(await screen.findByRole("link", { name: "Ir al Resumen" }));
    expect(await screen.findByRole("heading", { name: "Resumen" })).toBeInTheDocument();
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });

  it("(a) salir del onboarding por un enlace, sin pulsar ningún botón de la pantalla, tampoco rebota", async () => {
    renderApp();
    await screen.findByText("Paso 1 de 3");
    fireEvent.click(screen.getByRole("link", { name: "Ir al Resumen" }));
    expect(await screen.findByRole("heading", { name: "Resumen" })).toBeInTheDocument();
    // Se espera a que el Resumen relea el perfil: un rebote llegaría después de esa lectura.
    await waitFor(() => expect(profileCalls).toBeGreaterThanOrEqual(2));
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });

  it("(b) con el perfil vacío, ir a requisitos desde el onboarding y volver al Resumen no rebota", async () => {
    renderApp();
    await screen.findByText("Paso 1 de 3");
    fireEvent.click(screen.getByRole("link", { name: "Ir a requisitos" }));
    expect(await screen.findByText("requisitos")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("link", { name: "Ir al Resumen" }));
    expect(await screen.findByRole("heading", { name: "Resumen" })).toBeInTheDocument();
    await waitFor(() => expect(profileCalls).toBeGreaterThanOrEqual(2));
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });

  it("(c) un fondo con startups y sin descripción no se redirige y ve la fila", async () => {
    auth.companyIds = ["c1"];
    renderApp();
    expect(await screen.findByLabelText("Perfil del fondo pendiente")).toBeInTheDocument();
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });

  it("un fondo sin startups con un solo campo cargado no se redirige", async () => {
    profile = { ...profile, vertical: "Fintech" };
    renderApp();
    // La fila solo aparece cuando el perfil ya se leyó: después de ella una redirección tardía ya no puede llegar.
    expect(await screen.findByLabelText("Perfil del fondo pendiente")).toBeInTheDocument();
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });

  it("si descartó la fila no se redirige", async () => {
    dismissFundProfileRow(auth.fund_id);
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderApp(qc);
    await screen.findByRole("heading", { name: "Resumen" });
    await waitFor(() => expect(profileCalls).toBeGreaterThan(0));
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
    expect(screen.queryByLabelText("Perfil del fondo pendiente")).toBeNull();
  });

  it("(d) sin startups y ya visto: el Resumen muestra el vacío y la fila para retomar el perfil", async () => {
    markFundOnboardingSkipped(auth.fund_id);
    renderApp();
    const row = await screen.findByLabelText("Perfil del fondo pendiente");
    const empty = screen.getByText("Tu fondo todavía no tiene startups conectadas.");
    // El vacío sigue siendo la acción principal: va antes que la fila.
    expect(empty.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });

  it("P2-1: con el perfil demorado no aparece el vacío ni 'Invitar startup' hasta que se sabe; con perfil parcial aparece", async () => {
    profile = { ...profile, vertical: "Fintech" };
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const base = vi.mocked(globalThis.fetch).getMockImplementation() as (u: unknown, i?: RequestInit) => Promise<Response>;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
      if (String(u).includes("get-my-organization")) await gate;
      return base(u, init);
    });
    renderApp();
    await screen.findByRole("heading", { name: "Resumen" });
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Tu fondo todavía no tiene startups conectadas.")).toBeNull();
    expect(screen.queryByRole("link", { name: /Invitar startup/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Invitar startup/ })).toBeNull();
    release();
    expect(await screen.findByText("Tu fondo todavía no tiene startups conectadas.")).toBeInTheDocument();
  });

  it("P2-1: con el perfil demorado de un fondo vacío, el vacío nunca se ve antes del salto", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((r) => { release = r; });
    const base = vi.mocked(globalThis.fetch).getMockImplementation() as (u: unknown, i?: RequestInit) => Promise<Response>;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
      if (String(u).includes("get-my-organization")) await gate;
      return base(u, init);
    });
    renderApp();
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Tu fondo todavía no tiene startups conectadas.")).toBeNull();
    release();
    expect(await screen.findByText("Paso 1 de 3")).toBeInTheDocument();
    expect(screen.queryByText("Tu fondo todavía no tiene startups conectadas.")).toBeNull();
  });

  it.each([
    ["visto", () => markFundOnboardingSkipped(auth.fund_id)],
    ["con la fila descartada", () => dismissFundProfileRow(auth.fund_id)],
  ])("P2-A: con el perfil demorado y %s, el vacío y 'Invitar startup' aparecen sin esperar al perfil", async (_label, setup) => {
    setup();
    const gate = new Promise<void>(() => {}); // el perfil nunca llega durante la prueba
    const base = vi.mocked(globalThis.fetch).getMockImplementation() as (u: unknown, i?: RequestInit) => Promise<Response>;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
      if (String(u).includes("get-my-organization")) await gate;
      return base(u, init);
    });
    renderApp();
    expect(await screen.findByText("Tu fondo todavía no tiene startups conectadas.")).toBeInTheDocument();
    // La acción principal depende de la consulta de invitaciones (no del perfil): "Invitar startup" o, si están apagadas, "Solicitar conexión".
    expect(await screen.findByRole("button", { name: /Invitar startup|Solicitar conexión/ })).toBeInTheDocument();
  });

  it("P2-1: con error del perfil se muestra el vacío", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) =>
      String(u).includes("get-my-organization") ? new Response("{}", { status: 403 }) : new Response(JSON.stringify({ cohorts: [], connections: [] })));
    renderApp();
    expect(await screen.findByText("Tu fondo todavía no tiene startups conectadas.")).toBeInTheDocument();
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });

  it("(e) caché incompleta con refetch completo: no redirige", async () => {
    profile = { ...profile, vertical: "Fintech", description: "Invertimos en seed" };
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    qc.setQueryData(myFundProfileKey, { ...profile, vertical: null, description: null });
    renderApp(qc);
    await waitFor(() => expect(profileCalls).toBeGreaterThan(0));
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(await screen.findByRole("heading", { name: "Resumen" })).toBeInTheDocument();
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });

  it("(f) con localStorage sin escritura, 'Completar después' llega al Resumen y no rebota", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceeded");
    });
    renderApp();
    fireEvent.click(await screen.findByRole("button", { name: "Completar después" }));
    expect(await screen.findByRole("heading", { name: "Resumen" })).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 100));
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });

  it("un miembro que no es dueño no pide el perfil ni redirige", async () => {
    auth.is_owner = false;
    renderApp();
    expect(await screen.findByRole("heading", { name: "Resumen" })).toBeInTheDocument();
    expect(profileCalls).toBe(0);
  });

  it("si el perfil falla no redirige", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      if (String(u).includes("get-my-organization")) {
        profileCalls += 1;
        return new Response("{}", { status: 403 }); // un 4xx no se reintenta: la consulta termina rápido
      }
      return new Response(JSON.stringify({ cohorts: [], connections: [] }));
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    renderApp(qc);
    await waitFor(() => expect(profileCalls).toBeGreaterThan(0));
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByText("Paso 1 de 3")).toBeNull();
  });
});

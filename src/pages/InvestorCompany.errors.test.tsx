import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import InvestorCompany from "@/pages/InvestorCompany";

// Ficha del fondo: errores de carga del perfil y del Resumen. Un fallo no es "la startup no compartió nada".
const sharedState = vi.hoisted(() => ({ reports: {} as Record<string, unknown>, docs: {} as Record<string, unknown> }));
const metricsState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const roadmapState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const activityState = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("sonner", () => ({ toast: { info: vi.fn(), error: vi.fn(), success: vi.fn() } }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/profile/StartupDescriptionSection", () => ({ StartupDescriptionSection: () => null }));
vi.mock("@/components/metrics/MetricInfoSheet", () => ({ MetricInfoSheet: () => null }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, isOrgViewer: true, fund_name: "F", portfolio_company_ids: ["c1", "c2"], portfolio_company_names: ["Acme", "Beta"], user_id: "u1" }),
}));
vi.mock("@/hooks/useConnectedCompanyMetrics", async (orig) => ({
  ...(await orig<typeof import("@/hooks/useConnectedCompanyMetrics")>()),
  useConnectedCompanyMetrics: () => metricsState.v,
}));
vi.mock("@/hooks/useSharedFinancialReports", () => ({ useSharedFinancialReports: () => sharedState.reports }));
vi.mock("@/hooks/useSharedDocuments", () => ({ useSharedDocuments: () => sharedState.docs }));
vi.mock("@/hooks/useSharedRoadmap", () => ({ useSharedRoadmap: () => roadmapState.v }));
vi.mock("@/hooks/useUnauthorizedRedirect", () => ({ useUnauthorizedRedirect: () => {} }));
vi.mock("@/hooks/useActivity", () => ({ useActivity: () => activityState.v }));
vi.mock("@/hooks/useRoadmapPillars", () => ({ useRoadmapPillars: () => ({ pillars: [], isError: false, retry: vi.fn() }) }));
vi.mock("@/hooks/useReportViewTracking", () => ({ useReportViewTracking: () => {} }));
vi.mock("@/hooks/useRawFieldValues", () => ({ useRawFieldValues: () => ({ valuesByPeriod: {} }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {} }) }));
vi.mock("@/hooks/useDeleteStartupTask", () => ({ useDeleteStartupTask: () => ({ deleteTask: vi.fn(), deleting: false }) }));
vi.mock("@/hooks/useMetricReportData", () => ({
  useMetricReportData: () => ({ inputsForPeriod: () => ({}), currentInputs: {}, prevInputs: {}, prev: { m: 1, y: 2026 }, historyInputs: {}, formulaHistory: {}, baseRawFieldPeriods: [] }),
}));

const okProfile = (body: Record<string, unknown>) => ({ ok: true, status: 200, json: async () => body });
const failing = (status: number) => ({ ok: false, status, json: async () => ({}) });

beforeEach(() => {
  activityState.v = { events: [], loading: false, isError: false, errorStatus: null, retry: vi.fn() };
  roadmapState.v = { tasks: [], forbidden: false, readinessScore: 64, readinessApplicable: true };
  metricsState.v = { metrics: [], entries: {}, loading: false, forbidden: false, updatedAt: null, currencies: {}, retry: vi.fn() };
  sharedState.reports = { reports: [], selectedId: null, setSelectedId: vi.fn(), forbidden: false, loadingReports: false, isError: false, errorStatus: null, retry: vi.fn() };
  sharedState.docs = { documents: [], loading: false, isError: false, forbidden: false };
  vi.stubGlobal("fetch", vi.fn(async () => okProfile({ company_id: "c1", name: "Acme", stage: null })));
});

const renderAt = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Routes>
          <Route path="/companies/:company_id" element={<InvestorCompany />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("Ficha del fondo: Resumen con lecturas fallidas", () => {
  it("con 500 en métricas y updates no dice 'Todavía no compartió nada' y ofrece Reintentar", async () => {
    metricsState.v = { ...metricsState.v, loadFailed: true };
    sharedState.reports = { ...sharedState.reports, isError: true, errorStatus: 500 };
    renderAt("/companies/c1");
    expect(await screen.findByText("No pudimos cargar lo que compartió.")).toBeInTheDocument();
    expect(screen.queryByText("Todavía no compartió nada.")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect((sharedState.reports.retry as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(1);
  });

  it("con 403 dice que no tiene acceso y no 'no compartió nada'", async () => {
    metricsState.v = { ...metricsState.v, forbidden: true };
    renderAt("/companies/c1");
    expect(await screen.findByText("No tienes acceso a esta información.")).toBeInTheDocument();
    expect(screen.queryByText("Todavía no compartió nada.")).not.toBeInTheDocument();
  });
});

describe("Ficha del fondo: perfil sin nombre y estados de error con h1", () => {
  it("un perfil con name null no deja la pantalla en blanco: usa el nombre de la sesión", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => okProfile({ company_id: "c1", name: null, stage: null })));
    renderAt("/companies/c1");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Acme");
    expect(screen.getByText("AC")).toBeInTheDocument();
  });

  it("el monograma va en Inter (font-sans, sin cursiva)", async () => {
    renderAt("/companies/c1");
    const mono = await screen.findByText("AC");
    expect(mono.className).toMatch(/font-sans/);
    expect(mono.className).toMatch(/not-italic/);
  });

  it("500 del perfil: h1, aviso con role alert y Reintentar que vuelve a pedirlo", async () => {
    const fetchMock = vi.fn(async () => failing(500));
    vi.stubGlobal("fetch", fetchMock);
    renderAt("/companies/c1");
    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar el perfil de la startup.");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Acme");
    expect(screen.queryByText(/Recarga la página/)).not.toBeInTheDocument();
    fetchMock.mockImplementation(async () => okProfile({ company_id: "c1", name: "Acme", stage: null }) as never);
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Resumen" })).toBeInTheDocument();
  });

  it.each([[403], [404]])("%s del perfil: la pantalla tiene h1", async (status) => {
    vi.stubGlobal("fetch", vi.fn(async () => failing(status)));
    renderAt("/companies/c1");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Acme");
  });

  it("una startup que no es del portfolio también tiene h1", async () => {
    renderAt("/companies/otra");
    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Startup");
  });
});

describe("Ficha del fondo: formato de moneda único", () => {
  it("la pestaña Métricas escribe el monto con el código y número completo, no abreviado", async () => {
    const now = new Date();
    const key = `${now.getFullYear()}-${now.getMonth() + 1}`;
    metricsState.v = {
      ...metricsState.v,
      metrics: [{ id: "a", name: "Ingresos", metric_class: "standard", metric_type: "input", input_key: "a", unit: "USD" }],
      entries: { a: { [key]: 1_234_567 } },
    };
    renderAt("/companies/c1?tab=metrics");
    expect(await screen.findByText("USD 1.234.567")).toBeInTheDocument();
    expect(screen.queryByText(/\$1,2M/)).not.toBeInTheDocument();
  });
});

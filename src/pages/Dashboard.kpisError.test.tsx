import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Dashboard from "@/pages/Dashboard";

// La lectura de get-dashboard-kpis en error no puede mostrar el default como si fuera lo guardado
// ni dejar abrir el selector (guardar desde ahí pisaría la lista real).
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "user", company_id: "c1", user_id: "u1", email: "a@b.c", full_name: "Ana Paz", is_owner: true }),
}));
const fetchKpis = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dashboardKpis", async (orig) => ({ ...(await orig<typeof import("@/lib/dashboardKpis")>()), fetchDashboardKpiIds: fetchKpis }));
const financial = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useFinancialMetrics", () => ({ useFinancialMetrics: () => financial.v }));
vi.mock("@/hooks/useCompanySettings", () => ({ useCompanySettings: () => ({ settings: { number_format: "es" }, isLoading: false }) }));
vi.mock("@/hooks/useFirstUseProgress", () => ({ useFirstUseProgress: () => ({ hasValue: true }) }));
vi.mock("@/hooks/useSheetsSources", () => ({ useSheetsSources: () => ({ accounts: [], connections: [], rawFields: [], loading: false }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({ values: { arpu: { "2026-11": 503 } }, loading: false, error: false, retry: vi.fn() }),
}));
vi.mock("@/components/metrics/KpiPickerDialog", () => ({ KpiPickerDialog: ({ open }: { open: boolean }) => (open ? <div>selector abierto</div> : null) }));
vi.mock("@/components/dashboard/ReportViewsSection", () => ({ ReportViewsSection: () => null }));
vi.mock("@/components/dashboard/DataReadinessSection", () => ({ DataReadinessSection: () => null }));
vi.mock("@/components/dashboard/ActionCenterSection", () => ({ ActionCenterSection: () => null }));
vi.mock("@/components/dashboard/CompleteSettingsCard", () => ({ CompleteSettingsCard: () => null }));
vi.mock("@/components/dashboard/OnboardingRedirect", () => ({ OnboardingRedirect: () => null }));
vi.mock("@/components/dashboard/FirstUseGuide", () => ({ FirstUseGuide: () => null }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => ({ tasks: [], loading: false, error: false, errorStatus: null, retry: vi.fn(), toggleStatus: vi.fn() }) }));
vi.mock("@/hooks/useDocuments", () => ({ useDocuments: () => ({ documents: [], isError: false, errorStatus: null, retry: vi.fn() }) }));

const rev = { id: "rev", name: "Revenue", metric_class: "standard", standard_key: "mrr", unit: "USD", metric_type: "input", value_type: "money", input_key: "revenue", currency: "USD" };
const arpu = { id: "arpu", name: "ARPU", unit: "USD", metric_type: "calculated", value_type: null, input_key: null, currency: null };
const churn = { id: "churn", name: "Churn", unit: "%", metric_type: "calculated", value_type: null, input_key: null, currency: null };
const base = { metrics: [rev, arpu, churn], logs: [], warnings: [], loading: false, loadingLogs: false, reload: vi.fn(), entries: { rev: { "2026-11": 100 } }, currencies: {}, valuesByCurrency: {}, recordsFailed: false };

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Dashboard: lectura de los KPIs guardados", () => {
  beforeEach(() => {
    financial.v = base;
    fetchKpis.mockReset();
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15));
  });
  afterEach(() => vi.useRealTimers());

  it("con la lectura en error no muestra tarjetas del default y no se puede abrir el selector", async () => {
    fetchKpis.mockRejectedValue(new Error("500"));
    renderPage();
    expect(await screen.findByText("No pudimos cargar tus KPIs.")).toBeInTheDocument();
    expect(screen.queryByText("Revenue")).not.toBeInTheDocument();
    expect(screen.queryByText("ARPU")).not.toBeInTheDocument();
    const btn = screen.getByRole("button", { name: /KPIs/ });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(screen.queryByText("selector abierto")).not.toBeInTheDocument();
  });

  it("al reintentar con éxito vuelve la lista guardada y se puede elegir", async () => {
    fetchKpis.mockRejectedValueOnce(new Error("500")).mockResolvedValue(["arpu"]);
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(document.activeElement).not.toBe(document.body);
    await waitFor(() => expect(screen.getByText("ARPU")).toBeInTheDocument());
    expect(screen.queryByText("No pudimos cargar tus KPIs.")).not.toBeInTheDocument();
    expect(screen.queryByText("Revenue")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Elegir KPIs" })).toBeEnabled();
  });

  it("con null del servidor se sigue viendo el default", async () => {
    fetchKpis.mockResolvedValue(null);
    renderPage();
    expect(await screen.findByText("Revenue")).toBeInTheDocument();
    expect(screen.queryByText("No pudimos cargar tus KPIs.")).not.toBeInTheDocument();
    expect(screen.getByText("Son las cifras estándar de tu startup. Para elegir otras, usa el botón Elegir KPIs.")).toBeInTheDocument();
  });

  it("con una lista guardada se ve esa lista", async () => {
    fetchKpis.mockResolvedValue(["arpu"]);
    renderPage();
    expect(await screen.findByText("ARPU")).toBeInTheDocument();
    expect(screen.queryByText("Revenue")).not.toBeInTheDocument();
    expect(screen.queryByText("Son las cifras estándar de tu startup. Para elegir otras, usa el botón Elegir KPIs.")).not.toBeInTheDocument();
  });

  it("con error de lectura no aparece la línea de sugerencia", async () => {
    fetchKpis.mockRejectedValue(new Error("500"));
    renderPage();
    await screen.findByText("No pudimos cargar tus KPIs.");
    expect(screen.queryByText("Son las cifras estándar de tu startup. Para elegir otras, usa el botón Elegir KPIs.")).not.toBeInTheDocument();
  });
});

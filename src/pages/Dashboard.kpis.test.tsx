import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Dashboard from "@/pages/Dashboard";

// Integración: el Dashboard une lo cargado (list-records) con lo calculado (evaluate-metrics) en las tarjetas.
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "user", company_id: "c1", user_id: "u1", email: "a@b.c", full_name: "Ana Paz", is_owner: true }),
}));
const financial = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useFinancialMetrics", () => ({ useFinancialMetrics: () => financial.v }));
vi.mock("@/hooks/useCompanySettings", () => ({ useCompanySettings: () => ({ settings: { number_format: "es" }, isLoading: false }) }));
vi.mock("@/hooks/useFirstUseProgress", () => ({ useFirstUseProgress: () => ({ hasValue: true }) }));
vi.mock("@/hooks/useSheetsSources", () => ({ useSheetsSources: () => ({ accounts: [], connections: [], rawFields: [], loading: false }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({ values: { arpu: { "2026-11": 503, "2026-12": null } }, loading: false, error: false, retry: vi.fn() }),
}));
vi.mock("@/hooks/useDashboardKpis", () => ({ useDashboardKpis: () => ({ kpiIds: ["rev", "arpu"], loading: false, saving: false, saveKpis: vi.fn() }) }));
vi.mock("@/components/metrics/KpiPickerDialog", () => ({ KpiPickerDialog: () => null }));
vi.mock("@/components/dashboard/ReportViewsSection", () => ({ ReportViewsSection: () => null }));
vi.mock("@/components/dashboard/DataReadinessSection", () => ({ DataReadinessSection: () => null }));
vi.mock("@/components/dashboard/ActionCenterSection", () => ({ ActionCenterSection: () => null }));
vi.mock("@/components/dashboard/CompleteSettingsCard", () => ({ CompleteSettingsCard: () => null }));
vi.mock("@/components/dashboard/OnboardingRedirect", () => ({ OnboardingRedirect: () => null }));
vi.mock("@/components/dashboard/FirstUseGuide", () => ({ FirstUseGuide: () => null }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => ({ tasks: [], loading: false, error: false, errorStatus: null, retry: vi.fn(), toggleStatus: vi.fn() }) }));
vi.mock("@/hooks/useDocuments", () => ({ useDocuments: () => ({ documents: [], isError: false, errorStatus: null, retry: vi.fn() }) }));

const rev = { id: "rev", name: "Revenue", unit: "USD", metric_type: "input", value_type: "money", input_key: "revenue", currency: "USD" };
const arpu = { id: "arpu", name: "ARPU", unit: "USD", metric_type: "calculated", value_type: null, input_key: null, currency: null };
const base = { metrics: [rev, arpu], logs: [], warnings: [], loading: false, loadingLogs: false, reload: vi.fn(), entries: {}, currencies: {}, valuesByCurrency: {}, recordsFailed: false };

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
      </Routes>
    </MemoryRouter>,
  );

describe("Dashboard: tarjetas de carga y calculadas", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15));
  });
  afterEach(() => vi.useRealTimers());

  it("una métrica de carga con datos hasta noviembre se ve igual que una calculada, no como sin dato", () => {
    financial.v = { ...base, entries: { rev: { "2026-10": 30800, "2026-11": 33200 } } };
    renderPage();
    // Noviembre es el mes de referencia (hoy es 15 de diciembre): sin rótulo por tarjeta y con la frase una sola vez.
    expect(screen.getAllByText("Datos de noviembre")).toHaveLength(1);
    expect(screen.queryByText(/Dato de noviembre/)).not.toBeInTheDocument();
    expect(screen.queryByText("Sin dato")).not.toBeInTheDocument();
  });

  it("si falla la lectura de lo cargado no dice sin dato ni invita a cargar de nuevo", () => {
    financial.v = { ...base, recordsFailed: true };
    renderPage();
    expect(screen.queryByText(/Cargar el dato de/)).not.toBeInTheDocument();
    expect(screen.getByText(/No pudimos calcular tus KPIs/)).toBeInTheDocument();
    expect(screen.getByText("Datos de noviembre")).toBeInTheDocument();
  });

  it("un valor cargado en pesos no se muestra con el símbolo del dólar", () => {
    financial.v = { ...base, entries: { rev: { "2026-11": 1500000 } }, currencies: { "2026-11": { revenue: "ARS" } } };
    renderPage();
    expect(screen.getByText(/^ARS /)).toBeInTheDocument();
  });
});

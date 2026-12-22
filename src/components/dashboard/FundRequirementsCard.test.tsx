import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Dashboard from "@/pages/Dashboard";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";

const auth = vi.hoisted(() => ({ is_owner: true }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "user", company_id: "c1", user_id: "u1", email: "a@b.c", full_name: "Ana Paz", is_owner: auth.is_owner }),
}));
const financial = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useFinancialMetrics", () => ({ useFinancialMetrics: () => financial.v }));
const readOnly = vi.hoisted(() => ({ explanation: null as string | null }));
vi.mock("@/hooks/useReadOnly", () => ({ useReadOnly: () => ({ readOnly: !!readOnly.explanation, explanation: readOnly.explanation, writeProps: {} }) }));
const firstUse = vi.hoisted(() => ({ hasValue: true }));
vi.mock("@/hooks/useFirstUseProgress", () => ({ useFirstUseProgress: () => ({ hasValue: firstUse.hasValue, loading: false }) }));
vi.mock("@/hooks/useCompanySettings", () => ({ useCompanySettings: () => ({ settings: { number_format: "es" }, isLoading: false }) }));
vi.mock("@/hooks/useSheetsSources", () => ({ useSheetsSources: () => ({ accounts: [], connections: [], rawFields: [], loading: false }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {}, loading: false, error: false, retry: vi.fn() }) }));
vi.mock("@/hooks/useDashboardKpis", () => ({
  useDashboardKpis: () => ({ kpiIds: [], loading: false, error: false, isSaved: true, retry: vi.fn(), saving: false, saveKpis: vi.fn() }),
}));
vi.mock("@/components/dashboard/CompanyHealthStrip", () => ({ CompanyHealthStrip: () => <div>franja de KPIs</div> }));
vi.mock("@/components/dashboard/ReportViewsSection", () => ({ ReportViewsSection: () => null }));
vi.mock("@/components/dashboard/DataReadinessSection", () => ({ DataReadinessSection: () => null }));
vi.mock("@/components/dashboard/ActionCenterSection", () => ({ ActionCenterSection: () => <div>Qué tengo pendiente</div> }));
vi.mock("@/components/dashboard/CompleteSettingsCard", () => ({ CompleteSettingsCard: () => null }));
vi.mock("@/components/dashboard/OnboardingRedirect", () => ({ OnboardingRedirect: () => null }));
vi.mock("@/components/dashboard/FirstUseGuide", () => ({ FirstUseGuide: () => <div>Primeros pasos</div> }));
vi.mock("@/components/onboarding/MemberWelcomeCard", () => ({ MemberWelcomeCard: () => null }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => ({ tasks: [], loading: false, error: false, errorStatus: null, retry: vi.fn(), toggleStatus: vi.fn() }) }));

const row = (o: Partial<FundRequiredMetricRow> = {}): FundRequiredMetricRow => ({
  requirement_id: "r1", source_fund_id: "f1", source_fund_name: "Fondo Norte", is_mandatory: true, linked_own_metric_id: null,
  compliance_status: "unfulfilled", name: "MRR", description: null, why_it_matters: null, unit: "USD", value_type: "money", periodicity: "monthly", ...o,
});
const base = { metrics: [], logs: [], warnings: [], loading: false, loadingLogs: false, reload: vi.fn(), entries: {}, currencies: {}, valuesByCurrency: {}, recordsFailed: false };

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<Dashboard />} />
          <Route path="/metrics" element={<div>pantalla de métricas</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
const setRows = (fundRequired: FundRequiredMetricRow[], extra: Record<string, unknown> = {}) => {
  financial.v = { ...base, fundRequired, ...extra };
};
const card = () => screen.queryByLabelText("Métricas que piden tus fondos");

describe("Dashboard: tarjeta de métricas que pide el fondo (D214b)", () => {
  beforeEach(() => {
    auth.is_owner = true;
    readOnly.explanation = null;
    firstUse.hasValue = true;
    setRows([]);
  });

  it("con cero requisitos pendientes no aparece ni dice 0", () => {
    setRows([row({ linked_own_metric_id: "m1", compliance_status: "ok" })]);
    renderPage();
    expect(card()).toBeNull();
    expect(screen.queryByText(/te pide/)).toBeNull();
  });

  it("con un pendiente dice 1 métrica en singular", () => {
    setRows([row()]);
    renderPage();
    expect(screen.getByText("Fondo Norte te pide 1 métrica que todavía no ve.")).toBeInTheDocument();
    expect(screen.getByText("Puedes vincular una métrica tuya o marcar que no aplica.")).toBeInTheDocument();
  });

  it("con varios pendientes de un fondo dice N métricas", () => {
    setRows([row(), row({ requirement_id: "r2" }), row({ requirement_id: "r3" })]);
    renderPage();
    expect(screen.getByText("Fondo Norte te pide 3 métricas que todavía no ve.")).toBeInTheDocument();
  });

  it("no cuenta las vinculadas, las que no aplican ni las todavía no exigidas", () => {
    setRows([
      row(),
      row({ requirement_id: "r2", compliance_status: "not_applicable" }),
      row({ requirement_id: "r3", compliance_status: "not_required_then" }),
      row({ requirement_id: "r4", linked_own_metric_id: "m1" }),
    ]);
    renderPage();
    expect(screen.getByText("Fondo Norte te pide 1 métrica que todavía no ve.")).toBeInTheDocument();
  });

  it("solo con requisitos que no aplican o no rigen no aparece", () => {
    setRows([row({ compliance_status: "not_applicable" }), row({ requirement_id: "r2", compliance_status: "not_required_then" })]);
    renderPage();
    expect(card()).toBeNull();
  });

  it("con varios fondos usa el texto de Tus fondos", () => {
    setRows([row(), row({ requirement_id: "r2", source_fund_id: "f2", source_fund_name: "Fondo Sur" })]);
    renderPage();
    expect(screen.getByText("Tus fondos te piden 2 métricas que todavía no ven.")).toBeInTheDocument();
  });

  it("mientras carga muestra un solo anuncio de carga y no la tarjeta", () => {
    setRows([row()], { loading: true });
    renderPage();
    expect(card()).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("si la lectura falló (sin requisitos) no aparece ni muestra 0", () => {
    setRows([], { recordsFailed: true });
    renderPage();
    expect(card()).toBeNull();
    expect(screen.queryByText(/0 métricas/)).toBeNull();
  });

  it("sin datos no aparece", () => {
    firstUse.hasValue = false;
    setRows([row()]);
    renderPage();
    expect(card()).toBeNull();
  });

  it("el CTA lleva a /metrics y es el único botón de la tarjeta", () => {
    setRows([row()]);
    renderPage();
    const cta = screen.getByRole("link", { name: "Revisar requisitos" });
    expect(cta).toHaveAttribute("href", "/metrics");
    expect(screen.getAllByText("Revisar requisitos")).toHaveLength(1);
  });

  it("dueño y miembro la ven igual", () => {
    setRows([row()]);
    auth.is_owner = false;
    renderPage();
    expect(screen.getByText("Fondo Norte te pide 1 métrica que todavía no ve.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Revisar requisitos" })).toBeInTheDocument();
  });

  it("en solo lectura el enlace sigue activo y la tarjeta no repite la explicación", () => {
    readOnly.explanation = "Tu startup está en solo lectura.";
    setRows([row()]);
    renderPage();
    expect(screen.getByRole("link", { name: "Revisar requisitos" })).toHaveAttribute("href", "/metrics");
    expect(card()!.textContent).not.toMatch(/solo lectura/);
  });

  it("los fondos se cuentan sobre lo pendiente: un fondo con todo vinculado no cuenta", () => {
    setRows([row(), row({ requirement_id: "r2", source_fund_id: "f2", source_fund_name: "Fondo Sur", linked_own_metric_id: "m1", compliance_status: "ok" })]);
    renderPage();
    expect(screen.getByText("Fondo Norte te pide 1 métrica que todavía no ve.")).toBeInTheDocument();
    expect(screen.queryByText(/Tus fondos/)).toBeNull();
  });

  it("el texto principal y la ayuda llevan separación y el título de sección va como en las tarjetas vecinas", () => {
    setRows([row()]);
    renderPage();
    expect(screen.getByRole("heading", { name: "Métricas que piden tus fondos" })).toBeInTheDocument();
    expect(screen.getByText("Puedes vincular una métrica tuya o marcar que no aplica.").parentElement).toHaveClass("space-y-1");
  });

  it("va entre Primeros pasos y Qué tengo pendiente", () => {
    setRows([row()]);
    renderPage();
    const guide = screen.getByText("Primeros pasos");
    const c = card()!;
    const tasks = screen.getByText("Qué tengo pendiente");
    expect(guide.compareDocumentPosition(c) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(c.compareDocumentPosition(tasks) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

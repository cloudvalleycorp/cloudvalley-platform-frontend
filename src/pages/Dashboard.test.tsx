import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import Dashboard from "@/pages/Dashboard";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" }, loading: false, role: "user", company_id: "c1", user_id: "u1", email: "a@b.c", full_name: "Ana Paz", is_owner: true }),
}));
vi.mock("@/hooks/useFinancialMetrics", () => ({
  useFinancialMetrics: () => ({ metrics: [], logs: [], warnings: [], loading: false, loadingLogs: false, reload: vi.fn() }),
}));
const firstUse = vi.hoisted(() => ({ v: { hasValue: true } as Record<string, unknown> }));
vi.mock("@/hooks/useFirstUseProgress", () => ({ useFirstUseProgress: () => firstUse.v }));
vi.mock("@/hooks/useSheetsSources", () => ({ useSheetsSources: () => ({ accounts: [], connections: [], rawFields: [], loading: false }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {}, loading: false }) }));
vi.mock("@/hooks/useDashboardKpis", () => ({ useDashboardKpis: () => ({ kpiIds: [], loading: false, saving: false, saveKpis: vi.fn() }) }));
vi.mock("@/hooks/useCompanySettings", () => ({ useCompanySettings: () => ({ settings: { number_format: "es" }, isLoading: false }) }));
vi.mock("@/components/dashboard/ReportViewsSection", () => ({ ReportViewsSection: () => null }));
vi.mock("@/components/dashboard/CompanyHealthStrip", () => ({ CompanyHealthStrip: () => null }));
vi.mock("@/components/dashboard/DataReadinessSection", () => ({ DataReadinessSection: () => null }));
vi.mock("@/components/dashboard/ActionCenterSection", () => ({ ActionCenterSection: () => <div>centro de acción</div> }));
vi.mock("@/components/dashboard/CompleteSettingsCard", () => ({ CompleteSettingsCard: () => null }));
vi.mock("@/components/dashboard/OnboardingRedirect", () => ({ OnboardingRedirect: () => null }));
vi.mock("@/components/dashboard/FirstUseGuide", () => ({ FirstUseGuide: () => <div>guía de primeros pasos</div> }));
const roadmap = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const docs = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => roadmap.v }));
vi.mock("@/hooks/useDocuments", () => ({ useDocuments: () => docs.v }));

const renderPage = (path = "/dashboard") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/login" element={<div>pantalla de login</div>} />
        <Route path="/roadmap" element={<div>pantalla de tareas</div>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  firstUse.v = { hasValue: true };
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));
  roadmap.v = { tasks: [], loading: false, error: false, errorStatus: null, retry: vi.fn(), toggleStatus: vi.fn() };
  docs.v = { documents: [], isError: false, errorStatus: null, retry: vi.fn() };
});

/** useUnauthorizedRedirect hace recarga completa (window.location.assign): se observa el assign, no el router. */
function stubLocation(pathname: string, search = "") {
  const real = window.location;
  const assign = vi.fn();
  Object.defineProperty(window, "location", { configurable: true, value: { pathname, search, assign } });
  return { assign, restore: () => Object.defineProperty(window, "location", { configurable: true, value: real }) };
}

describe("Dashboard: errores de carga", () => {
  it("si falla el roadmap avisa con Reintentar en vez de mostrar el centro de acción vacío", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: 500 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar tus tareas");
    expect(screen.queryByText("centro de acción")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(roadmap.v.retry).toHaveBeenCalledTimes(1);
  });

  it("si falla la lectura de valores avisa de los datos (no de la guía) y reintenta", () => {
    const retryValues = vi.fn();
    firstUse.v = { hasValue: false, valuesFailed: true, valuesErrorStatus: 500, retryValues };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar tus datos");
    expect(screen.queryByText("guía de primeros pasos")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(retryValues).toHaveBeenCalledTimes(1);
  });

  it("un 401 del roadmap lleva a login", () => {
    const loc = stubLocation("/dashboard");
    try {
      roadmap.v = { ...roadmap.v, error: true, errorStatus: 401 };
      renderPage();
      expect(loc.assign).toHaveBeenCalledTimes(1);
      expect(loc.assign).toHaveBeenCalledWith("/login?next=%2Fdashboard");
    } finally { loc.restore(); }
  });

  it("no muestra las tarjetas 'Explorar' ni numera las secciones", () => {
    renderPage();
    expect(screen.queryByText("Explorar")).not.toBeInTheDocument();
    expect(screen.queryByText("Ver Data Room")).not.toBeInTheDocument();
  });

  it("monta la guía de primer uso", () => {
    renderPage();
    expect(screen.getByText("guía de primeros pasos")).toBeInTheDocument();
  });

  it("sin errores no hay avisos", () => {
    renderPage();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByText("centro de acción")).toBeInTheDocument();
  });
});

describe("Dashboard: el detalle de una tarea es un panel sobre el Dashboard (FND-33)", () => {
  const task = { startup_task_id: "st1", task_id: "t1", title: "Subir el deck", status: "pending", pillar_id: null, scope: "startup", requires_doc: true, requires_report: false, document_id: null, criticality: "critical", is_overdue: false, due_date: null, created_at: null };

  it("abre el panel de la tarea de ?task= sin salir del Dashboard", async () => {
    roadmap.v = { ...roadmap.v, tasks: [task] };
    renderPage("/dashboard?task=st1");
    expect(await screen.findByRole("heading", { name: "Subir el deck" })).toBeInTheDocument();
    expect(screen.getByText("centro de acción")).toBeInTheDocument();
    expect(screen.queryByText("pantalla de tareas")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Subir en Tareas/ })).toHaveAttribute("href", "/roadmap?task=st1");
  });

  it("una tarea inexistente no deja panel y se queda en el Dashboard", () => {
    roadmap.v = { ...roadmap.v, tasks: [task] };
    renderPage("/dashboard?task=nope");
    expect(screen.queryByRole("heading", { name: "Subir el deck" })).not.toBeInTheDocument();
    expect(screen.getByText("centro de acción")).toBeInTheDocument();
  });
});

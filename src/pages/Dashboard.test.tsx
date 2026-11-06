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
vi.mock("@/hooks/useSheetsSources", () => ({ useSheetsSources: () => ({ accounts: [], connections: [], rawFields: [], loading: false }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {}, loading: false }) }));
vi.mock("@/hooks/useDashboardKpis", () => ({ useDashboardKpis: () => ({ kpiIds: [], loading: false, saving: false, saveKpis: vi.fn() }) }));
vi.mock("@/components/dashboard/CompanyHealthStrip", () => ({ CompanyHealthStrip: () => null }));
vi.mock("@/components/dashboard/DataReadinessSection", () => ({ DataReadinessSection: () => null }));
vi.mock("@/components/dashboard/ActionCenterSection", () => ({ ActionCenterSection: () => <div>centro de acción</div> }));
vi.mock("@/components/dashboard/FirstUseGuide", () => ({ FirstUseGuide: () => <div>guía de primeros pasos</div> }));
const roadmap = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
const docs = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => roadmap.v }));
vi.mock("@/hooks/useDocuments", () => ({ useDocuments: () => docs.v }));

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
        <Route path="/login" element={<div>pantalla de login</div>} />
      </Routes>
    </MemoryRouter>
  );

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({}), { status: 200 })));
  roadmap.v = { tasks: [], loading: false, error: false, errorStatus: null, retry: vi.fn(), toggleStatus: vi.fn() };
  docs.v = { documents: [], isError: false, errorStatus: null, retry: vi.fn() };
});

describe("Dashboard: errores de carga", () => {
  it("si fallan los documentos avisa con Reintentar y la tarjeta no dice '0 de 0'", () => {
    docs.v = { ...docs.v, isError: true, errorStatus: 500 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar los documentos");
    expect(screen.queryByText(/0 de 0 documentos/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(docs.v.retry).toHaveBeenCalledTimes(1);
  });

  it("si falla el roadmap avisa con Reintentar en vez de mostrar el centro de acción vacío", () => {
    roadmap.v = { ...roadmap.v, error: true, errorStatus: 500 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar tus tareas");
    expect(screen.queryByText("centro de acción")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(roadmap.v.retry).toHaveBeenCalledTimes(1);
  });

  it("un 403 en documentos dice que falta permiso", () => {
    docs.v = { ...docs.v, isError: true, errorStatus: 403 };
    renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Tu usuario no tiene permiso");
  });

  it("un 401 lleva a login", () => {
    docs.v = { ...docs.v, isError: true, errorStatus: 401 };
    renderPage();
    expect(screen.getByText("pantalla de login")).toBeInTheDocument();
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

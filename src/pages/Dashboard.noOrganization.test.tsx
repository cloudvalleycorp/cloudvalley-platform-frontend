import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Dashboard from "@/pages/Dashboard";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("@/hooks/useSessionPoll", () => ({ useSessionPoll: () => {} }));
vi.mock("@/hooks/useFinancialMetrics", () => ({
  useFinancialMetrics: () => ({ metrics: [], logs: [], warnings: [], loading: false, loadingLogs: false, reload: vi.fn() }),
}));
vi.mock("@/hooks/useSheetsSources", () => ({ useSheetsSources: () => ({ accounts: [], connections: [], rawFields: [], loading: false }) }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {}, loading: false }) }));
vi.mock("@/hooks/useDashboardKpis", () => ({ useDashboardKpis: () => ({ kpiIds: [], loading: false, saving: false, saveKpis: vi.fn() }) }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => ({ tasks: [], loading: false, error: false, errorStatus: null, retry: vi.fn(), toggleStatus: vi.fn() }) }));

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<Dashboard />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ invitations: [] }), { status: 200 })));
  auth.v = { user: { id: "u1" }, loading: false, role: "user", company_id: null, email: "a@b.c", full_name: "Ana", can_create: null };
});

describe("Dashboard sin startup: una sola pantalla", () => {
  it("registro cerrado: 'Unirme con un código', contacto y sin botón de crear", () => {
    renderPage();
    expect(screen.getByRole("heading", { name: "Aún no tienes una startup" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/se dan de alta con el equipo/);
    expect(screen.queryByRole("button", { name: "Crear mi startup" })).toBeNull();
    expect(screen.getByRole("button", { name: "Unirme con un código" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Escríbenos" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
  });

  it("con can_create=startup ofrece 'Crear mi startup' después de 'Unirme con un código'", () => {
    auth.v = { ...auth.v, can_create: "startup" };
    renderPage();
    const labels = screen.getAllByRole("button").map((b) => b.textContent);
    expect(labels).toContain("Crear mi startup");
    expect(labels.indexOf("Unirme con un código")).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf("Unirme con un código")).toBeLessThan(labels.indexOf("Crear mi startup"));
  });

  it("'Unirme con un código' abre el formulario del código y 'Atrás' vuelve", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Unirme con un código" }));
    expect(screen.getByLabelText("Código de acceso")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Atrás" }));
    expect(screen.getByRole("heading", { name: "Aún no tienes una startup" })).toBeInTheDocument();
  });
});

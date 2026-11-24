import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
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
    <MemoryRouter initialEntries={["/dashboard"]}>
      <Routes>
        <Route path="/dashboard" element={<Dashboard />} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ invitations: [] }), { status: 200 })));
  auth.v = { user: { id: "u1" }, loading: false, role: "user", company_id: null, email: "a@b.c", full_name: "Ana", can_create: null };
});

describe("Dashboard sin startup (después de 'Decidir más tarde')", () => {
  const dismiss = () => fireEvent.click(screen.getByRole("button", { name: /Decidir más tarde/ }));

  it("registro cerrado: texto corregido, 'Unirme a una startup' primero, contacto y sin botón de crear", () => {
    renderPage();
    dismiss();
    expect(screen.getByText("Todavía no tienes una startup en CloudValley")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/se dan de alta con el equipo/);
    expect(screen.getByText(/El registro está cerrado por ahora/)).toBeInTheDocument();
    expect(screen.getByTestId("registration-closed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Crear mi startup" })).toBeNull();
    const join = screen.getByRole("button", { name: "Unirme a una startup" });
    expect(join).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Hablar con el equipo" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
  });

  it("con can_create=startup ofrece 'Crear mi startup' después de 'Unirme a una startup'", () => {
    auth.v = { ...auth.v, can_create: "startup" };
    renderPage();
    dismiss();
    const labels = screen.getAllByRole("button").map((b) => b.textContent);
    expect(labels.indexOf("Unirme a una startup")).toBeGreaterThanOrEqual(0);
    expect(labels.indexOf("Unirme a una startup")).toBeLessThan(labels.indexOf("Crear mi startup"));
    expect(screen.queryByTestId("registration-closed")).toBeNull();
  });

  it("'Unirme a una startup' reabre la pantalla de la organización", () => {
    renderPage();
    dismiss();
    fireEvent.click(screen.getByRole("button", { name: "Unirme a una startup" }));
    expect(screen.getByText(/Tu cuenta todavía no está asociada a una startup/)).toBeInTheDocument();
  });
});

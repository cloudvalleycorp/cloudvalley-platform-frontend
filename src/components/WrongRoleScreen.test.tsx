import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "./AppLayout";
import { WrongRoleContent } from "./WrongRoleContent";

let auth: Record<string, unknown> = {};
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
vi.mock("./AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({ PlatformAgentPanel: () => null }));
vi.mock("@/components/investor/GlobalSearch", () => ({ GlobalSearch: () => null, useGlobalSearchShortcut: () => {} }));

const base = { user: { id: "u" }, loading: false, email: "no-mostrar@x.com", full_name: "Ana", portfolio_company_ids: [], portfolio_company_names: [], signOut: vi.fn() };

describe("regla 8: sin permiso se explica, no se redirige en silencio", () => {
  beforeEach(() => { auth = {}; });

  it("una startup en una pantalla de administración ve la explicación y vuelve al Dashboard", () => {
    auth = { ...base, role: "user", isAdmin: false, isOrgViewer: false };
    render(
      <MemoryRouter initialEntries={["/admin/users"]}>
        <Routes>
          <Route path="/admin/users" element={<WrongRoleContent area="admin" />} />
          <Route path="/dashboard" element={<p>dashboard</p>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("No tienes acceso a esta pantalla.")).toBeInTheDocument();
    expect(screen.getByText(/Es para el equipo de administración\./)).toBeInTheDocument();
    expect(screen.queryByText(/no-mostrar@x.com/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ir al Dashboard" }));
    expect(screen.getByText("dashboard")).toBeInTheDocument();
  });

  it("un fondo en /admin/users ve que es la zona de administración, no de startups (N-1)", () => {
    auth = { ...base, role: "investor", isAdmin: false, isOrgViewer: true, fund_name: "Fondo" };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/admin/users"]}>
          <Routes>
            <Route path="/admin/users" element={<AppLayout><p>contenido admin</p></AppLayout>} />
            <Route path="/overview" element={<p>overview</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.queryByText("contenido admin")).toBeNull();
    expect(screen.getByText(/Es para el equipo de administración\./)).toBeInTheDocument();
    expect(screen.queryByText(/Es para startups\./)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Ir al Overview" }));
    expect(screen.getByText("overview")).toBeInTheDocument();
  });

  it("un fondo en /dashboard ve la explicación dentro del layout y vuelve al Overview", () => {
    auth = { ...base, role: "investor", isAdmin: false, isOrgViewer: true, fund_name: "Fondo" };
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/dashboard"]}>
          <Routes>
            <Route path="/dashboard" element={<AppLayout><p>contenido startup</p></AppLayout>} />
            <Route path="/overview" element={<p>overview</p>} />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.queryByText("contenido startup")).toBeNull();
    expect(screen.getByText("No tienes acceso a esta pantalla.")).toBeInTheDocument();
    expect(screen.getByText(/Es para startups\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ir al Overview" }));
    expect(screen.getByText("overview")).toBeInTheDocument();
  });
});

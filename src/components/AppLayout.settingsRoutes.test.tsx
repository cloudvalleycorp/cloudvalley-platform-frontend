import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "./AppLayout";

// Un fondo (isOrgViewer) puede abrir las rutas propias de Configuración, no solo "/settings" exacto.
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    isOrgViewer: true,
    isAdmin: false,
    role: "investor",
    company_id: null,
    fund_id: "f1",
    company_name: null,
    fund_name: "Fondo",
    email: "f@x.com",
    full_name: "Fondo",
    signOut: vi.fn(),
    portfolio_company_ids: [],
    portfolio_company_names: [],
    avatar_url: null,
  }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
vi.mock("./AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({ PlatformAgentPanel: () => null }));
vi.mock("@/components/investor/GlobalSearch", () => ({ GlobalSearch: () => null, useGlobalSearchShortcut: () => {} }));

const renderAt = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AppLayout>
          <p>contenido</p>
        </AppLayout>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("AppLayout: rutas de Configuración para un fondo", () => {
  it.each(["/settings", "/settings/memoria", "/settings/conexiones-ia"])("%s muestra el contenido", (path) => {
    renderAt(path);
    expect(screen.getByText("contenido")).toBeInTheDocument();
    expect(screen.queryByText(/Es para startups/)).toBeNull();
  });

  it("una ruta de startup sigue bloqueada para un fondo", () => {
    renderAt("/dashboard");
    expect(screen.queryByText("contenido")).toBeNull();
  });
});

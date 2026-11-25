import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "./AppLayout";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({ PlatformAgentPanel: () => null }));
vi.mock("./AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/investor/GlobalSearch", () => ({ GlobalSearch: () => null, useGlobalSearchShortcut: () => {} }));

const fetchMock = vi.fn();
const base = {
  user: { id: "u1" }, loading: false, isOrgViewer: false, isAdmin: false, company_name: null, fund_name: null,
  email: "m@x.com", full_name: "Mario", signOut: vi.fn(), portfolio_company_ids: [], portfolio_company_names: [], avatar_url: null,
};

const renderIt = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppLayout>
          <p>contenido</p>
        </AppLayout>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("AppLayout sin startup ni fondo (D106)", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("startup: sin 'Tu plan' y el Asistente explica, ofrece salidas y no hace ningún fetch", () => {
    auth.v = { ...base, role: "user", company_id: null, fund_id: null };
    renderIt();
    expect(screen.queryByRole("link", { name: "Tu plan" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Asistente" }));
    expect(screen.getByText(/El Asistente trabaja con los datos de una startup\. Para usarlo, únete a una startup con un código o, si tu cuenta lo permite, crea una startup propia\. Si necesitas ayuda, escríbenos\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unirme con un código" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Hablar con el equipo" }).getAttribute("href")).toMatch(/^mailto:team@cloudvalley\.vc/);
    expect(screen.queryByText(/Crear mi/)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("con startup, 'Tu plan' sigue en el encabezado", () => {
    auth.v = { ...base, role: "user", company_id: "c1", fund_id: null, company_name: "Maritos" };
    renderIt();
    expect(screen.getByRole("link", { name: "Tu plan" })).toBeInTheDocument();
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "./AppLayout";

const auth = vi.hoisted(() => ({ role: "user" as string }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    isOrgViewer: auth.role === "investor",
    isAdmin: auth.role === "admin",
    role: auth.role,
    company_id: "c1",
    fund_id: auth.role === "investor" ? "f1" : null,
    company_name: "Maritos",
    fund_name: null,
    email: "m@x.com",
    full_name: "Mario",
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

const openUserMenu = () => {
  const trigger = screen.getByRole("button", { name: /Mario|Mi cuenta/ });
  fireEvent.keyDown(trigger, { key: "Enter" });
};

beforeEach(() => {
  auth.role = "user";
});

describe("AppLayout: entrada 'Tu plan'", () => {
  it("la startup la ve en el encabezado (desde md) apuntando a /plan", () => {
    renderIt();
    const link = screen.getByRole("link", { name: "Tu plan" });
    expect(link).toHaveAttribute("href", "/plan");
    expect(link.parentElement).toHaveClass("hidden", "md:block");
  });

  it("en pantallas chicas va dentro del menú de usuario, no en la barra", async () => {
    renderIt();
    openUserMenu();
    const item = await screen.findByRole("menuitem", { name: "Tu plan" });
    expect(item).toHaveClass("md:hidden", "min-h-control-touch");
  });

  it("D101: el fondo (dueño o miembro) también la ve, en el encabezado y en el menú móvil", async () => {
    auth.role = "investor";
    renderIt();
    const link = screen.getByRole("link", { name: "Tu plan" });
    expect(link).toHaveAttribute("href", "/plan");
    expect(link.parentElement).toHaveClass("hidden", "md:block");
    openUserMenu();
    expect(await screen.findByRole("menuitem", { name: "Tu plan" })).toHaveClass("md:hidden", "min-h-control-touch");
  });

  it("D101: el fondo no ve el aviso de pantalla ajena en /plan", () => {
    auth.role = "investor";
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/plan"]}>
          <AppLayout>
            <p>contenido</p>
          </AppLayout>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(screen.getByText("contenido")).toBeInTheDocument();
  });

  it.each(["admin"])("un %s no ve la entrada", async (role) => {
    auth.role = role;
    renderIt();
    expect(screen.queryByRole("link", { name: "Tu plan" })).not.toBeInTheDocument();
    openUserMenu();
    expect(screen.queryByRole("menuitem", { name: "Tu plan" })).not.toBeInTheDocument();
  });
});

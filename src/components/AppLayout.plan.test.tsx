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
    expect(link).toHaveClass("hidden", "md:inline-flex");
  });

  it("en pantallas chicas va dentro del menú de usuario, no en la barra", async () => {
    renderIt();
    openUserMenu();
    const item = await screen.findByRole("menuitem", { name: "Tu plan" });
    expect(item).toHaveClass("md:hidden", "min-h-11");
  });

  it.each(["investor", "admin"])("un %s no ve la entrada", async (role) => {
    auth.role = role;
    renderIt();
    expect(screen.queryByRole("link", { name: "Tu plan" })).not.toBeInTheDocument();
    openUserMenu();
    expect(screen.queryByRole("menuitem", { name: "Tu plan" })).not.toBeInTheDocument();
  });
});

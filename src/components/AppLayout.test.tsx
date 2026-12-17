import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "./AppLayout";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    isOrgViewer: false,
    isAdmin: false,
    role: "user",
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
vi.mock("@/components/investor/GlobalSearch", () => ({
  GlobalSearch: () => null,
  useGlobalSearchShortcut: () => {},
}));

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

describe("AppLayout, cabecera a 375 px", () => {
  it("no deja un '/' suelto junto al nombre de la startup", () => {
    renderIt();
    const header = screen.getByRole("banner");
    expect(header.textContent).not.toMatch(/\//);
  });

  it("el nombre de la startup solo aparece desde el ancho sm, para no apretar el logo", () => {
    renderIt();
    const name = screen.getByText("Maritos");
    expect(name.parentElement).toHaveClass("hidden", "sm:flex");
  });

  it("el logo móvil conserva nombre accesible y su texto visible solo desde sm", () => {
    renderIt();
    const logo = screen.getByRole("link", { name: "CloudValley" });
    expect(logo).toHaveClass("md:hidden");
    expect(screen.getByText("CloudValley")).toHaveClass("brand-title", "hidden", "sm:inline-block");
  });

  it("el logo móvil tiene área táctil de 44 px (hit-target)", () => {
    renderIt();
    expect(screen.getByRole("link", { name: "CloudValley" })).toHaveClass("hit-target");
  });

  it("la lupa y el Asistente son botones del catálogo con área táctil de 44 px", () => {
    renderIt();
    for (const name of [/^Buscar/, "Asistente"]) {
      expect(screen.getByRole("button", { name })).toHaveClass("hit-target");
    }
  });

  it("la cabecera no genera scroll horizontal propio", () => {
    renderIt();
    expect(screen.getByRole("banner")).toHaveClass("overflow-hidden");
  });
});

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "./AppLayout";

const state = vi.hoisted(() => ({ role: "user" as "user" | "investor" | "admin", logo: null as string | null, name: "Startup Demo" }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    isOrgViewer: false,
    isAdmin: state.role === "admin",
    role: state.role,
    company_id: state.role === "user" ? "c1" : null,
    company_name: state.role === "user" ? state.name : null,
    fund_id: state.role === "investor" ? "f1" : null,
    fund_name: state.role === "investor" ? state.name : null,
    email: "m@x.com",
    full_name: "Mario",
    signOut: vi.fn(),
    portfolio_company_ids: [],
    portfolio_company_names: [],
    avatar_url: null,
  }),
}));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: state.logo ? { logo_url: state.logo } : null }) }));
vi.mock("./AppSidebar", () => ({ AppSidebar: () => null }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({ PlatformAgentPanel: () => null }));
vi.mock("@/components/investor/GlobalSearch", () => ({ GlobalSearch: () => null, useGlobalSearchShortcut: () => {} }));

const renderLayout = (role: "user" | "investor" | "admin", logo: string | null = null, name = "Startup Demo") => {
  state.role = role;
  state.logo = logo;
  state.name = name;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <AppLayout>
          <p>contenido</p>
        </AppLayout>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return within(screen.getByRole("banner"));
};

describe("AppLayout: el nombre de la organización es texto, no un control (INV-45)", () => {
  it.each([
    ["user", "Startup Demo"],
    ["investor", "Fondo Demo"],
  ] as const)("%s sin logo: solo el nombre, sin ícono, cuadro ni imagen", (role, name) => {
    const bar = renderLayout(role, null, name);
    const label = bar.getByText(name);
    expect(label.parentElement).toHaveAttribute("title", name);
    expect(label.parentElement?.querySelector("svg, img, [class*='rounded']")).toBeNull();
    expect(label.parentElement?.className).not.toMatch(/hover|cursor|bg-/);
  });

  it("startup con logo: el logo sin marco ni fondo, junto al nombre", () => {
    const bar = renderLayout("user", "https://cdn.test/logo.png");
    const img = bar.getByText("Startup Demo").parentElement!.querySelector("img")!;
    expect(img).toHaveAttribute("src", "https://cdn.test/logo.png");
    expect(img.className).not.toMatch(/rounded|bg-|border/);
  });

  it("si el logo falla al cargar, queda solo el nombre", () => {
    const bar = renderLayout("user", "https://cdn.test/roto.png");
    const wrap = bar.getByText("Startup Demo").parentElement!;
    fireEvent.error(wrap.querySelector("img")!);
    expect(wrap.querySelector("img")).toBeNull();
    expect(wrap.querySelector("svg")).toBeNull();
    expect(bar.getByText("Startup Demo")).toBeInTheDocument();
  });

  it("nombre largo: se trunca y el nombre completo queda en title", () => {
    const largo = "Una Organización con un Nombre Larguísimo S.A. de C.V. Sociedad por Acciones Simplificada";
    const bar = renderLayout("investor", null, largo);
    const label = bar.getByText(largo);
    expect(label.className).toContain("truncate");
    expect(label.parentElement).toHaveAttribute("title", largo);
  });

  it("el fondo no recibe el logo de ninguna startup", () => {
    const bar = renderLayout("investor", "https://cdn.test/logo.png", "Fondo Demo");
    expect(bar.getByText("Fondo Demo").parentElement!.querySelector("img")).toBeNull();
  });

  it("admin no muestra organización", () => {
    const bar = renderLayout("admin");
    expect(bar.queryByText("Startup Demo")).toBeNull();
  });
});

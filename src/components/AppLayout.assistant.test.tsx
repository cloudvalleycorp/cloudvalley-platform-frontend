import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AppLayout } from "./AppLayout";

const auth = vi.hoisted(() => ({ role: "user" as "user" | "investor" | "admin", company_id: "c1" as string | null, fund_id: null as string | null }));
const panel = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    isOrgViewer: false,
    isAdmin: auth.role === "admin",
    role: auth.role,
    company_id: auth.company_id,
    company_name: "Org",
    fund_id: auth.fund_id,
    fund_name: "Fondo",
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
vi.mock("@/components/ai/PlatformAgentPanel", () => ({
  PlatformAgentPanel: (props: { open: boolean; surface: string }) => {
    panel(props);
    return props.open ? <div role="dialog" aria-label="panel genérico">{props.surface}</div> : null;
  },
}));
vi.mock("@/components/investor/GlobalSearch", () => ({ GlobalSearch: () => null, useGlobalSearchShortcut: () => {} }));

const renderAt = (path: string, onAssistantOpen?: () => void) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <AppLayout onAssistantOpen={onAssistantOpen}>
          <p>contenido</p>
        </AppLayout>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const headerAssistant = () => within(screen.getByRole("banner")).getAllByRole("button", { name: "Asistente" });

describe("AppLayout: el Asistente sale de un solo lugar de la barra superior (FND-28)", () => {
  it.each(["/dashboard", "/roadmap", "/metrics", "/data-room", "/reporting", "/conexiones", "/settings", "/account", "/plan", "/growth-tracker/sheets"])(
    "startup en %s",
    (path) => {
      auth.role = "user";
      auth.company_id = "c1";
      renderAt(path);
      expect(headerAssistant()).toHaveLength(1);
    },
  );

  it.each(["/overview", "/conexiones", "/settings", "/plan"])("fondo en %s", (path) => {
    auth.role = "investor";
    auth.fund_id = "f1";
    renderAt(path);
    expect(headerAssistant()).toHaveLength(1);
  });

  it("admin en una pantalla de admin", () => {
    auth.role = "admin";
    renderAt("/admin/users");
    expect(headerAssistant()).toHaveLength(1);
  });

  it("en Conexiones la startup abre el panel con la superficie de respaldo del rol, sin contexto inventado", () => {
    auth.role = "user";
    auth.company_id = "c1";
    renderAt("/conexiones");
    fireEvent.click(headerAssistant()[0]);
    expect(screen.getByRole("dialog", { name: "panel genérico" })).toHaveTextContent("founder_dashboard");
  });

  it("página con panel propio (reporte): el botón del header abre ese panel y no monta el genérico", () => {
    auth.role = "user";
    auth.company_id = "c1";
    const open = vi.fn();
    renderAt("/reporting/r1", open);
    fireEvent.click(headerAssistant()[0]);
    expect(open).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog", { name: "panel genérico" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Asistente" })).toHaveLength(1);
  });
});

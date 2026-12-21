import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppLayout } from "./AppLayout";
import { AppSidebar } from "./AppSidebar";
import { MemoriaApiError } from "@/lib/memoria";

// Insignia de pendientes del menú (flujo Memoria 3.7): avatar, ítem Configuración y pestaña de la organización.
const h = vi.hoisted(() => ({
  auth: {} as Record<string, unknown>,
  count: vi.fn(),
}));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => h.auth }));
vi.mock("@/lib/memoria", async (orig) => ({ ...(await orig<typeof import("@/lib/memoria")>()), fetchCountPending: (...a: unknown[]) => h.count(...a) }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));
vi.mock("@/hooks/useStartup", () => ({ useStartup: () => ({ startup: null }) }));
vi.mock("@/hooks/useHasSheetConnections", () => ({ useHasSheetConnections: () => ({ hasSheets: false }) }));
vi.mock("@/components/ai/PlatformAgentPanel", () => ({ PlatformAgentPanel: () => null }));
vi.mock("@/components/investor/GlobalSearch", () => ({ GlobalSearch: () => null, useGlobalSearchShortcut: () => {} }));
vi.mock("@/components/plan/PlanAccessBanner", () => ({ PlanAccessBanner: () => null }));
vi.mock("@/components/plan/ReadOnlyNotice", () => ({ ReadOnlyNotice: () => null }));

const founder = {
  user: { id: "u1" },
  loading: false,
  role: "user",
  isAdmin: false,
  isOrgViewer: false,
  company_id: "c1",
  fund_id: null,
  is_owner: true,
  company_name: "Acme",
  fund_name: null,
  email: "a@x.com",
  full_name: "Ana Perez",
  avatar_url: null,
  signOut: vi.fn(),
  portfolio_company_ids: [],
  portfolio_company_names: [],
};

const answer = (por_confirmar: number | null, puede_confirmar = true) =>
  h.count.mockResolvedValue({ puede_confirmar, es_dueno: true, solo_dueno_confirma: false, tiene_dueno_activo: true, sesion_reciente: true, por_confirmar });

function Where() {
  return <output data-testid="url">{useLocation().pathname}</output>;
}

function wrap(node: React.ReactNode, path = "/dashboard") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}>
        <Where />
        {node}
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
// Radix abre el menú con el teclado y elige con clic.
const openMenu = (trigger: HTMLElement) => fireEvent.keyDown(trigger, { key: "Enter" });
const header = (fn: "findByRole", role: string, opts: { name: string }) => within(screen.getByRole("banner")).findByRole(role as "button", opts);
const layout = () => wrap(<AppLayout><p>x</p></AppLayout>);
const sidebar = () => wrap(<SidebarProvider><AppSidebar /></SidebarProvider>);

beforeEach(() => {
  h.count.mockReset();
  h.auth = { ...founder };
});

describe("Insignia en el avatar y el ítem Configuración (encabezado)", () => {
  it("con 3 pendientes: botón con el número en su aria-label y navegación a /settings/memoria", async () => {
    answer(3);
    layout();
    const btn = await header("findByRole", "button", { name: "Ana Perez, 3 por confirmar" });
    expect(btn.querySelector("[data-count='3']")).not.toBeNull();
    openMenu(btn);
    const item = await screen.findByRole("menuitem", { name: "Configuración, 3 por confirmar" });
    fireEvent.click(item);
    expect(screen.getByTestId("url")).toHaveTextContent("/settings/memoria");
  });

  it("con 10 pendientes dice 9+ y el lector oye 10", async () => {
    answer(10);
    layout();
    const btn = await header("findByRole", "button", { name: "Ana Perez, 10 por confirmar" });
    expect(btn).toHaveTextContent("9+");
  });

  it("con 0 pendientes no dibuja nada y Configuración va a /settings", async () => {
    answer(0);
    layout();
    await waitFor(() => expect(h.count).toHaveBeenCalled());
    const btn = within(screen.getByRole("banner")).getByRole("button", { name: /Ana Perez/ });
    expect(btn.querySelector("[data-count]")).toBeNull();
    expect(btn).not.toHaveAttribute("aria-label");
    openMenu(btn);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Configuración" }));
    expect(screen.getByTestId("url")).toHaveTextContent("/settings");
    expect(screen.getByTestId("url")).not.toHaveTextContent("memoria");
  });

  it("sin permiso para confirmar no hay insignia aunque el servidor mande un número", async () => {
    answer(4, false);
    layout();
    await waitFor(() => expect(h.count).toHaveBeenCalled());
    expect(screen.getByRole("banner").querySelector("[data-count]")).toBeNull();
  });

  it.each([[401, "login"], [403, "not_allowed"], [404, "route_missing"]] as const)("un error %s del conteo no rompe el menú ni muestra insignia", async (status, kind) => {
    h.count.mockRejectedValue(new MemoriaApiError(status, null, kind));
    layout();
    await waitFor(() => expect(h.count).toHaveBeenCalled());
    expect(screen.getByRole("banner").querySelector("[data-count]")).toBeNull();
    expect(within(screen.getByRole("banner")).getByRole("button", { name: /Ana Perez/ })).toBeInTheDocument();
    expect(screen.getByTestId("url")).toHaveTextContent("/dashboard");
  });

  it("un admin no hace el pedido", async () => {
    h.auth = { ...founder, role: "admin", isAdmin: true, company_id: null };
    layout();
    await within(screen.getByRole("banner")).findByRole("button", { name: /Ana Perez/ });
    expect(h.count).not.toHaveBeenCalled();
  });

  it("una cuenta sin organización no hace el pedido", async () => {
    h.auth = { ...founder, company_id: null };
    layout();
    await within(screen.getByRole("banner")).findByRole("button", { name: /Ana Perez/ });
    expect(h.count).not.toHaveBeenCalled();
  });

  it("el encabezado y la barra lateral comparten un solo pedido", async () => {
    answer(2);
    layout(); // AppLayout incluye la barra lateral real
    await waitFor(() => expect(screen.getAllByRole("button", { name: /^Ana Perez, (Founder, )?2 por confirmar$/ }).length).toBe(2));
    expect(h.count).toHaveBeenCalledTimes(1);
  });
});

describe("Insignia en la barra lateral", () => {
  it("con 3 pendientes: avatar con aria-label con número e ítem que va a /settings/memoria", async () => {
    answer(3);
    sidebar();
    const btn = await screen.findByRole("button", { name: "Ana Perez, Founder, 3 por confirmar" });
    openMenu(btn);
    fireEvent.click(await screen.findByRole("menuitem", { name: "Configuración, 3 por confirmar" }));
    expect(screen.getByTestId("url")).toHaveTextContent("/settings/memoria");
  });

  it("con 0 pendientes el ítem va a /settings", async () => {
    answer(0);
    sidebar();
    await waitFor(() => expect(h.count).toHaveBeenCalled());
    openMenu(screen.getByRole("button", { name: /Ana Perez/ }));
    fireEvent.click(await screen.findByRole("menuitem", { name: "Configuración" }));
    expect(screen.getByTestId("url")).toHaveTextContent("/settings");
    expect(screen.getByTestId("url")).not.toHaveTextContent("memoria");
  });
});

import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { NAV_SHORTCUTS_ADMIN } from "./investor/GlobalSearch";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    role: "admin",
    isAdmin: true,
    isOrgViewer: false,
    fund_id: null,
    company_id: null,
    portfolio_company_ids: [],
    portfolio_company_names: [],
    signOut: vi.fn(),
  }),
}));

const renderAt = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const MENU: [string, string][] = [
  ["Ecosistema", "/admin"],
  ["Startups", "/admin/companies"],
  ["Fondos", "/admin/funds"],
  ["Usuarios", "/admin/users"],
  ["Conexiones", "/admin/connections"],
  ["Planes y datos", "/admin/financial-data"],
  ["Ajustes de la plataforma", "/admin/plans"],
  ["Catálogo de tareas", "/admin/roadmap"],
];

describe("Menú lateral del admin: plano y a 1 clic (ADM-13)", () => {
  it("tiene exactamente 8 ítems planos, en orden, sin chevrons, sin botones y sin Gestión ni Datos", () => {
    renderAt("/admin");
    const nav = document.querySelector('[data-sidebar="menu"]') as HTMLElement;
    const links = within(nav).getAllByRole("link");
    expect(links.map((a) => a.textContent?.trim())).toEqual(MENU.map(([label]) => label));
    expect(links.map((a) => a.getAttribute("href"))).toEqual(MENU.map(([, to]) => to));
    expect(within(nav).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByText("Gestión")).toBeNull();
    expect(screen.queryByText("Datos")).toBeNull();
    expect(screen.queryByText(/cobros|facturación/i)).toBeNull();
  });

  it.each(MENU)("%s lleva a su ruta y se marca con aria-current en ella", (label, to) => {
    renderAt(to);
    const current = document.querySelectorAll('[aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).toHaveTextContent(label);
    expect(current[0]).toHaveAttribute("href", to);
  });

  it("el detalle de una startup (/admin/startup/:id) marca Startups", () => {
    renderAt("/admin/startup/abc");
    expect(screen.getByRole("link", { name: "Startups" })).toHaveAttribute("aria-current", "page");
  });

  it("/admin/roadmap marca Catálogo de tareas y no deja ningún otro ítem resaltado", () => {
    renderAt("/admin/roadmap");
    expect(screen.getByRole("link", { name: "Catálogo de tareas" })).toHaveAttribute("aria-current", "page");
    expect(document.querySelectorAll('[aria-current="page"]')).toHaveLength(1);
  });
});

describe("Buscador del admin: paridad con el menú lateral", () => {
  it("mismos rótulos, rutas y orden que el menú plano", () => {
    renderAt("/admin");
    const nav = document.querySelector('[data-sidebar="menu"]') as HTMLElement;
    const links = within(nav).getAllByRole("link");
    // D205 (ADM-09): el buscador suma una entrada por pestaña de Ajustes de la plataforma, que no existe en el menú
    // (ese tiene una sola). Son enlaces con ?block= a /admin/plans. Todo lo demás coincide con el menú, en rótulo, ruta y orden.
    const isTabShortcut = (to: string) => to.startsWith("/admin/plans?block=");
    const menuShortcuts = NAV_SHORTCUTS_ADMIN.filter((i) => !isTabShortcut(i.to));
    expect(menuShortcuts.map((i) => i.label)).toEqual(links.map((a) => a.textContent?.trim()));
    expect(menuShortcuts.map((i) => i.to)).toEqual(MENU.map(([, to]) => to));
  });

  it("las entradas extra del buscador son solo las pestañas de Ajustes de la plataforma", () => {
    const extras = NAV_SHORTCUTS_ADMIN.filter((i) => !MENU.some(([, to]) => to === i.to));
    expect(extras.map((i) => i.to)).toEqual([
      "/admin/plans?block=funds",
      "/admin/plans?block=seats",
      "/admin/plans?block=settings",
      "/admin/plans?block=legal",
    ]);
  });
});

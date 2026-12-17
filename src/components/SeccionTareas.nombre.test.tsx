// FND-27 (D173, ADR-0094): la sección que antes se llamaba "Roadmap" (startup) y "Tasks" (fondo) se llama "Tareas"
// para todos los roles. La ruta /roadmap y /tasks, los hooks y los endpoints no cambian.
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { BASIC_FEATURES } from "@/lib/planCopy";
import { titleForPath } from "@/lib/routeTitle";

const auth = vi.hoisted(() => ({ v: {} as Record<string, unknown> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => auth.v }));

const base = { user: { id: "u1" }, loading: false, portfolio_company_ids: [], portfolio_company_names: [], signOut: vi.fn() };

const renderSidebar = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <SidebarProvider>
          <AppSidebar />
        </SidebarProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("La sección se llama Tareas en todo el producto", () => {
  it("menú de la startup: Tareas lleva a /roadmap y no existe 'Roadmap'", () => {
    auth.v = { ...base, role: "user", isAdmin: false, isOrgViewer: false, company_id: "c1", fund_id: null };
    renderSidebar();
    expect(screen.getByRole("link", { name: "Tareas" })).toHaveAttribute("href", "/roadmap");
    expect(screen.queryByText(/roadmap/i)).toBeNull();
  });

  it("menú del fondo: Tareas lleva a /tasks y no existe 'Tasks'", () => {
    auth.v = { ...base, role: "investor", isAdmin: false, isOrgViewer: true, fund_id: "f1", company_id: null };
    renderSidebar();
    expect(screen.getByRole("link", { name: "Tareas" })).toHaveAttribute("href", "/tasks");
    expect(screen.queryByText(/^tasks$/i)).toBeNull();
  });

  it("Tu plan no lista 'Roadmap' como función incluida", () => {
    expect(BASIC_FEATURES).toContain("Tareas");
    expect(BASIC_FEATURES.join(" ")).not.toMatch(/roadmap/i);
  });

  it("el título de la pestaña dice Tareas en /roadmap y /tasks, y el catálogo de admin no dice roadmap", () => {
    expect(titleForPath("/roadmap")).toBe("Tareas | CloudValley");
    expect(titleForPath("/tasks")).toBe("Tareas | CloudValley");
    expect(titleForPath("/admin/roadmap")).toBe("Admin: catálogo de tareas | CloudValley");
  });
});

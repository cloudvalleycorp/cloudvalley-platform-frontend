import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";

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

describe("Menú lateral del admin: grupos desplegables (ADM-23)", () => {
  it.each(["Datos", "Gestión"])("el grupo %s se despliega con el primer clic", (name) => {
    renderAt("/admin");
    const trigger = screen.getByRole("button", { name: new RegExp(name) });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
  });
});

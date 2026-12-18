import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";

vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" },
    loading: false,
    role: "investor",
    isAdmin: false,
    isOrgViewer: true,
    fund_id: "f1",
    company_id: null,
    portfolio_company_ids: ["a", "b", "c"],
    portfolio_company_names: [],
    full_name: "Ana Prueba",
    email: "ana@example.com",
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

describe("AppSidebar del fondo", () => {
  it("ofrece Comparar junto a Catálogo cuando hay 2 o más startups conectadas (PA-23)", () => {
    renderAt("/portfolio");
    expect(screen.getByRole("link", { name: "Catálogo" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Comparar" })).toHaveAttribute("href", "/portfolio?mode=compare");
  });

  it("no ofrece Segmentos, y Métricas sigue", () => {
    renderAt("/requisitos");
    expect(screen.getByRole("link", { name: "Métricas" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Segmentos" })).toBeNull();
  });

  it("no repite al usuario en el pie: su identidad vive solo en la barra superior (INV-56)", () => {
    renderAt("/overview");
    expect(screen.queryByText("Ana Prueba")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ana Prueba/ })).toBeNull();
  });
});

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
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

  it("Requisitos es un ítem plano sin grupo Gestión ni hijos, y no ofrece Segmentos (INV-17)", () => {
    renderAt("/requisitos");
    expect(screen.getByRole("link", { name: "Requisitos" })).toHaveAttribute("href", "/requisitos");
    expect(screen.queryByText("Gestión")).toBeNull();
    expect(screen.queryByRole("button", { name: /Gestión/ })).toBeNull();
    expect(screen.queryByRole("link", { name: "Métricas" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Segmentos" })).toBeNull();
  });

  it("Requisitos queda activo por pathname incluso con ?tab=segments (INV-17)", () => {
    renderAt("/requisitos?tab=segments");
    expect(screen.getByRole("link", { name: "Requisitos" })).toHaveAttribute("aria-current", "page");
  });

  it("el menú del fondo va en este orden: Resumen, Portfolio, Reporting, Data Room, Tareas, Requisitos, Conexiones (INV-17)", () => {
    renderAt("/overview");
    const orden = screen.getAllByRole("link").map((a) => (a.textContent ?? "").trim());
    const esperado = ["Resumen", "Portfolio", "Reporting", "Data Room", "Tareas", "Requisitos", "Conexiones"];
    expect(orden.filter((t) => esperado.includes(t))).toEqual(esperado);
  });

  it("estando en /portfolio, Portfolio, Catálogo y Comparar conservan segmento, cohorte y búsqueda (INV-18)", () => {
    renderAt("/portfolio?segmento=s1&cohorte=b2&q=acme");
    expect(screen.getByRole("link", { name: "Portfolio" })).toHaveAttribute("href", "/portfolio?segmento=s1&cohorte=b2&q=acme");
    expect(screen.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/portfolio?segmento=s1&cohorte=b2&q=acme");
    expect(screen.getByRole("link", { name: "Comparar" })).toHaveAttribute("href", "/portfolio?mode=compare&segmento=s1&cohorte=b2&q=acme");
  });

  it("desde Comparar con filtros, Catálogo vuelve sin mode y con los mismos filtros (INV-18)", () => {
    renderAt("/portfolio?mode=compare&cohorte=b2");
    expect(screen.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/portfolio?cohorte=b2");
  });

  it("desde otra ruta los enlaces del Portfolio van limpios, sin arrastrar filtros (INV-18)", () => {
    renderAt("/overview?segmento=s1&cohorte=b2&q=acme");
    fireEvent.click(screen.getByRole("button", { name: "Expandir Portfolio" }));
    expect(screen.getByRole("link", { name: "Portfolio" })).toHaveAttribute("href", "/portfolio");
    expect(screen.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/portfolio");
    expect(screen.getByRole("link", { name: "Comparar" })).toHaveAttribute("href", "/portfolio?mode=compare");
  });

  it("al pasar de Catálogo a Comparar la URL conserva los filtros", () => {
    const Donde = () => <output data-testid="donde">{useLocation().pathname + useLocation().search}</output>;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/portfolio?cohorte=b2&q=acme"]}>
          <SidebarProvider>
            <AppSidebar />
            <Donde />
          </SidebarProvider>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(screen.getByRole("link", { name: "Comparar" }));
    expect(screen.getByTestId("donde")).toHaveTextContent("/portfolio?mode=compare&cohorte=b2&q=acme");
  });

  it("no repite al usuario en el pie: su identidad vive solo en la barra superior (INV-56)", () => {
    renderAt("/overview");
    expect(screen.queryByText("Ana Prueba")).toBeNull();
    expect(screen.queryByRole("button", { name: /Ana Prueba/ })).toBeNull();
  });
});

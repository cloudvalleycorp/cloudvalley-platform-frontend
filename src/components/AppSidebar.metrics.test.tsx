import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { GlobalSearch } from "@/components/investor/GlobalSearch";

// D213 (FND-26): el grupo Métricas se elimina; con planillas ocultas (valor real de SHEETS_VISIBLE) hay dos ítems planos.
const owner = vi.hoisted(() => ({ is_owner: true }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" }, loading: false, role: "user", isAdmin: false, isOrgViewer: false, fund_id: null, company_id: "c1", is_owner: owner.is_owner,
    portfolio_company_ids: [], portfolio_company_names: [], signOut: vi.fn(),
  }),
}));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => ({ tasks: [], error: false, errorStatus: null, retry: vi.fn() }) }));
vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ connections: [] }) })));

beforeEach(() => {
  owner.is_owner = true;
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= vi.fn();
});

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

const renderAt = (path: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <SidebarProvider>
          <AppSidebar />
          <Where />
        </SidebarProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );

const activos = () => [...document.querySelectorAll("a")].filter((a) => a.getAttribute("aria-current") === "page").map((a) => a.textContent?.trim());
const metricas = () => screen.getByRole("link", { name: "Métricas" });
const valores = () => screen.getByRole("link", { name: "Valores" });

describe.each([true, false])("Menú de la startup: Métricas y Valores como ítems planos (D213), dueño=%s", (isOwner) => {
  beforeEach(() => {
    owner.is_owner = isOwner;
  });

  it("sin grupo ni pliegue: dos enlaces con sus destinos, sin Resumen ni botón de expandir", () => {
    renderAt("/dashboard");
    expect(metricas()).toHaveAttribute("href", "/metrics");
    expect(valores()).toHaveAttribute("href", "/metrics?tab=explorer");
    expect(screen.queryByRole("button", { name: /Expandir|Colapsar/ })).toBeNull();
    expect(document.querySelector("[aria-expanded]")).toBeNull();
    expect(screen.queryByRole("link", { name: "Resumen" })).toBeNull();
    const links = [...document.querySelectorAll("a")].map((a) => a.textContent?.trim());
    expect(links.slice(links.indexOf("Tareas") + 1, links.indexOf("Reporting"))).toEqual(["Métricas", "Valores"]);
  });

  it("un clic en cada ítem lleva directo a su destino", () => {
    renderAt("/dashboard");
    fireEvent.click(valores());
    expect(screen.getByTestId("where")).toHaveTextContent("/metrics?tab=explorer");
    fireEvent.click(metricas());
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/metrics$/);
  });

  it.each([
    ["/dashboard", "Dashboard"],
    ["/metrics", "Métricas"],
    ["/metrics?tab=overview", "Métricas"],
    ["/metrics?tab=zzz", "Métricas"],
    ["/metrics?month=2026-11", "Métricas"],
    ["/metrics?tab=explorer", "Valores"],
    ["/metrics?tab=explorer&month=2026-11", "Valores"],
    ["/metrics/m_cac", "Valores"],
  ])("en %s el único activo es %s", (path, esperado) => {
    renderAt(path);
    expect(activos()).toEqual(esperado ? [esperado] : []);
  });

  it("los enlaces viejos con ?tab=sources o health no marcan ningún ítem de Métricas", () => {
    renderAt("/metrics?tab=health");
    expect(activos()).toEqual([]);
  });

  it("Valores usa otro ícono que Métricas", () => {
    renderAt("/metrics");
    const icono = (a: HTMLElement) => a.querySelector("svg")?.innerHTML;
    expect(icono(metricas())).toBeTruthy();
    expect(icono(valores())).toBeTruthy();
    expect(icono(valores())).not.toEqual(icono(metricas()));
  });
});

const renderSearch = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/dashboard"]}>
        <Routes>
          <Route path="/dashboard" element={<GlobalSearch open onOpenChange={vi.fn()} companies={[]} role="user" companyId="c1" />} />
          <Route path="/metrics" element={<Where />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("Buscador global de la startup (D213)", () => {
  it("'explorador' encuentra Valores y lleva a /metrics?tab=explorer", () => {
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "explorador" } });
    fireEvent.click(screen.getByRole("option", { name: /Valores/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/metrics?tab=explorer");
  });

  it("'resumen' encuentra Métricas y lleva a /metrics", () => {
    renderSearch();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "resumen" } });
    const opcion = screen.getByRole("option", { name: /Métricas/ });
    fireEvent.click(opcion);
    expect(screen.getByTestId("where")).toHaveTextContent(/^\/metrics$/);
  });

  it("Métricas y Valores llevan íconos distintos", () => {
    renderSearch();
    const icono = (n: RegExp) => screen.getByRole("option", { name: n }).querySelector("svg")?.innerHTML;
    expect(icono(/^Métricas/)).toBeTruthy();
    expect(icono(/^Valores/)).toBeTruthy();
    expect(icono(/^Valores/)).not.toEqual(icono(/^Métricas/));
  });
});

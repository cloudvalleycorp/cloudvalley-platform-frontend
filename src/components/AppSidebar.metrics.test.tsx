import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";
import { GlobalSearch } from "@/components/investor/GlobalSearch";

// FND-26. Con planillas ocultas (valor real de SHEETS_VISIBLE) el grupo tiene exactamente 2 hijos.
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

const hijos = () => {
  const links = [...document.querySelectorAll("a")].map((a) => a.textContent?.trim());
  return links.slice(links.indexOf("Métricas") + 1, links.indexOf("Reporting"));
};

describe.each([true, false])("Menú de la startup: grupo Métricas (FND-26), dueño=%s", (isOwner) => {
  beforeEach(() => {
    owner.is_owner = isOwner;
  });

  it("el rótulo Métricas es un enlace a /metrics y la flecha aparte solo pliega", () => {
    renderAt("/dashboard");
    const rotulo = screen.getByRole("link", { name: "Métricas" });
    expect(rotulo).toHaveAttribute("href", "/metrics");
    expect(screen.queryByRole("button", { name: "Métricas" })).toBeNull();
    const flecha = screen.getByRole("button", { name: "Expandir Métricas" });
    expect(flecha).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(flecha);
    expect(screen.getByTestId("where")).toHaveTextContent("/dashboard");
    expect(screen.getByRole("button", { name: "Colapsar Métricas" })).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(screen.getByRole("button", { name: "Colapsar Métricas" }));
    expect(screen.getByRole("button", { name: "Expandir Métricas" })).toBeInTheDocument();
    expect(screen.getByTestId("where")).toHaveTextContent("/dashboard");
  });

  it("un clic en el rótulo lleva al Resumen sin pasar por el desplegable", () => {
    renderAt("/dashboard");
    fireEvent.click(screen.getByRole("link", { name: "Métricas" }));
    expect(screen.getByTestId("where")).toHaveTextContent("/metrics");
  });

  it("con planillas ocultas tiene exactamente 2 hijos, en orden: Resumen y Valores", () => {
    renderAt("/metrics");
    expect(hijos()).toEqual(["Resumen", "Valores"]);
    expect(screen.getByRole("link", { name: "Valores" })).toHaveAttribute("href", "/metrics?tab=explorer");
    expect(screen.queryByText("Explorador")).toBeNull();
  });

  it("/metrics marca Resumen y /metrics?tab=explorer marca Valores", () => {
    const { unmount } = renderAt("/metrics");
    expect(screen.getByRole("link", { name: "Resumen" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Valores" })).not.toHaveAttribute("aria-current");
    unmount();
    renderAt("/metrics?tab=explorer");
    expect(screen.getByRole("link", { name: "Valores" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Resumen" })).not.toHaveAttribute("aria-current");
  });

  it("el detalle /metrics/<id> sigue resaltando Valores", () => {
    renderAt("/metrics/m_cac");
    expect(screen.getByRole("link", { name: "Valores" })).toHaveAttribute("aria-current", "page");
  });

  it("los enlaces viejos con ?tab=sources o health no rompen el menú (sin planillas no hay hijo marcado de más)", () => {
    renderAt("/metrics?tab=health");
    expect(hijos()).toEqual(["Resumen", "Valores"]);
    expect(within(document.body).queryAllByRole("link").filter((a) => a.getAttribute("aria-current") === "page").length).toBeLessThanOrEqual(1);
  });
});

describe("Buscador global de la startup (FND-26)", () => {
  it("'explorador' encuentra Valores y lleva a /metrics?tab=explorer", () => {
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
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "explorador" } });
    fireEvent.click(screen.getByRole("option", { name: /Valores/ }));
    expect(screen.getByTestId("where")).toHaveTextContent("/metrics?tab=explorer");
  });
});

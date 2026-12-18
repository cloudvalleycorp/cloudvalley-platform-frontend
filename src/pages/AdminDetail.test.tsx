import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminStartup from "@/pages/AdminStartup";
import AdminFund from "@/pages/AdminFund";
import { adminBackLink } from "@/lib/adminBackLink";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" } }) }));
vi.mock("@/hooks/useRoadmap", () => ({ useRoadmap: () => ({ loading: false, readinessScore: 50, pillars: [] }) }));

const fetchMock = vi.fn();
beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string) => {
    const u = String(url);
    if (u.includes("get-company-profile")) return { ok: true, status: 200, json: async () => ({ name: "Maritos", stage: "seed" }) };
    if (u.includes("manage-plans")) return { ok: true, status: 200, json: async () => ({ companies: [], funds: [], next_cursor: null }) };
    if (u.includes("list-funds")) return { ok: true, status: 200, json: async () => ({ funds: [{ fund_id: "f1", name: "Fondo Uno", is_active: true, is_demo: false, created_at: null }] }) };
    return { ok: true, status: 200, json: async () => ({ connections: [], statuses: [], users: [] }) };
  });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("detalle de startup y de fondo del admin (A5)", () => {
  it("la startup no repite 'Accesos rápidos' ni 'Reenviar acceso' (viven en la barra lateral y en las listas)", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/admin/startup/c1"]}>
          <Routes><Route path="/admin/startup/:id" element={<AdminStartup />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText("Maritos");
    expect(screen.queryByText("Accesos rápidos")).toBeNull();
    expect(screen.queryByRole("button", { name: /Reenviar acceso/ })).toBeNull();
  });

  it("el fondo tampoco", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={["/admin/funds/f1"]}>
          <Routes><Route path="/admin/funds/:id" element={<AdminFund />} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText("Fondo Uno");
    expect(screen.queryByText("Accesos rápidos")).toBeNull();
    expect(screen.queryByRole("button", { name: /Reenviar acceso/ })).toBeNull();
  });
});

describe("ADM-24: la ficha como destino de 'Plan y cobertura' y 'Gestionar plan'", () => {
  const open = (path: string, state: unknown, route: string, page: React.ReactNode) => {
    const [pathname, search] = path.split("?");
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter initialEntries={[{ pathname, search: `?${search}`, state }]}>
          <Routes><Route path={route} element={page} /></Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    );
  };

  it("con ?bloque=plan enfoca la tarjeta del plan y 'Volver' regresa a Planes y datos con su período y filtro", async () => {
    const state = { backTo: "/admin/financial-data?periodo=2026-11&estado=pendiente", backLabel: "Volver a Planes y datos" };
    open("/admin/startup/c1?bloque=plan", state, "/admin/startup/:id", <AdminStartup />);
    await waitFor(() => expect(document.getElementById("bloque-plan")).toHaveFocus());
    expect(screen.getByRole("link", { name: "Volver a Planes y datos" })).toHaveAttribute("href", state.backTo);
  });

  it("en el fondo también enfoca el plan", async () => {
    open("/admin/funds/f1?bloque=plan", null, "/admin/funds/:id", <AdminFund />);
    await waitFor(() => expect(document.getElementById("bloque-plan")).toHaveFocus());
  });

  it("solo acepta volver a rutas de admin", () => {
    const fallback = { to: "/admin/companies", label: "Volver a Startups" };
    expect(adminBackLink({ backTo: "https://evil.test", backLabel: "x" }, fallback)).toEqual(fallback);
    expect(adminBackLink(null, fallback)).toEqual(fallback);
  });
});

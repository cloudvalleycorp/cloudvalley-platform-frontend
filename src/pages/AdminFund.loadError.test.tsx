import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminFund from "@/pages/AdminFund";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/admin/FundPlanPanel", () => ({ FundPlanPanel: () => <div>Plan del fondo</div> }));
const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.restoreAllMocks());

function renderPage() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/admin/funds/f1"]}>
        <Routes><Route path="/admin/funds/:id" element={<AdminFund />} /></Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("AUD-098: AdminFund distingue el error de la carga de un fondo que no existe", () => {
  it("un 500 muestra el error con Reintentar (no 'ya no existe') y al reintentar carga el fondo", async () => {
    let ok = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      if (String(u).includes("list-funds")) return ok ? json({ funds: [{ fund_id: "f1", name: "Fondo Test", is_active: true, is_demo: false, created_at: null }] }) : json({}, 500);
      return json({ connections: [] });
    });
    renderPage();
    // Un 5xx se reintenta una vez solo (retryUnlessClientError) antes de mostrar el error.
    const alert = await screen.findByRole("alert", {}, { timeout: 4000 });
    expect(alert).toHaveTextContent("No pudimos cargar este fondo.");
    expect(screen.queryByText(/ya no exista/)).toBeNull();
    ok = true;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Fondo Test")).toBeInTheDocument();
  });

  it("un 403 no ofrece Reintentar", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({}, 403));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("no tiene permiso");
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("un 401 lleva a /login conservando el destino", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({}, 401));
    renderPage();
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalled());
  });

  it("un fondo que no está en la lista dice que no existe, sin Reintentar", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => (String(u).includes("list-funds") ? json({ funds: [] }) : json({ connections: [] })));
    renderPage();
    expect(await screen.findByText("No encontramos este fondo.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  it("si fallan las conexiones, el fondo sigue visible y la tarjeta ofrece Reintentar", async () => {
    let connectionsOk = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      if (String(u).includes("list-funds")) return json({ funds: [{ fund_id: "f1", name: "Fondo Test", is_active: true, is_demo: false, created_at: null }] });
      return connectionsOk ? json({ connections: [] }) : json({}, 500);
    });
    renderPage();
    expect(await screen.findByText("Fondo Test")).toBeInTheDocument();
    expect(await screen.findByText(/No pudimos cargar las conexiones de este fondo/)).toBeInTheDocument();
    connectionsOk = true;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(screen.queryByText(/No pudimos cargar las conexiones/)).toBeNull());
  });
});

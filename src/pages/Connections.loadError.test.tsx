import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Connections from "@/pages/Connections";

vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), info: vi.fn() }) }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u" }, loading: false, role: "user", isAdmin: false, fund_id: null, company_id: "c1", is_owner: true, email: "a@example.test" }),
}));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.restoreAllMocks());

describe("AUD-168: una lista de conexiones que falla no se pinta como 'sin conexiones'", () => {
  it("con list-connections en 500 se ve el error con Reintentar; reintentar vuelve a cargar", async () => {
    let ok = false;
    let calls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      if (String(u).includes("list-connections")) {
        calls += 1;
        return ok ? json({ connections: [] }) : json({ error: "boom" }, 500);
      }
      return json({});
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><Connections /></MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/No pudimos cargar las conexiones/)).toBeInTheDocument();
    expect(screen.queryByText(/Aquí verás los fondos conectados/)).toBeNull();
    ok = true;
    const before = calls;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(calls).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByText(/No pudimos cargar las conexiones/)).toBeNull());
  });

  it("P2-1: con list-connections en 403 se muestra el texto de permiso y su pista", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) =>
      String(u).includes("list-connections") ? json({ error: "forbidden" }, 403) : json({}),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><Connections /></MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText(/Pide acceso al dueño de tu organización\./)).toBeInTheDocument();
  });

  it("AUD-589: con la lista en error el botón Solicitar conexión de la cabecera queda deshabilitado", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) =>
      String(u).includes("list-connections") ? json({ error: "boom" }, 500) : json({}),
    );
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><Connections /></MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText(/No pudimos cargar las conexiones/);
    expect(screen.getByRole("button", { name: /Solicitar conexión/ })).toBeDisabled();
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminCompanies from "@/pages/AdminCompanies";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, email: "admin@example.test" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const nav = vi.hoisted(() => ({ redirectToLogin: vi.fn() }));
vi.mock("@/lib/navigation", async (orig) => ({ ...(await orig<typeof import("@/lib/navigation")>()), redirectToLogin: nav.redirectToLogin }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.restoreAllMocks());

describe("AUD-060: una falla al leer usuarios no se pinta como lista vacía", () => {
  it("con list-users en 500 se avisa con Reintentar, no aparece 'Sin dueño', y reintentar vuelve a cargar", async () => {
    let usersCalls = 0;
    let usersOk = false;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      if (String(u).includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme Test", is_active: true }] });
      usersCalls += 1;
      return usersOk
        ? json({ users: [{ user_id: "u1", email: "dueno@example.test", company_id: "c1", is_owner: true, is_active: true, role: "user" }] })
        : json({ error: "boom" }, 500);
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <AdminCompanies />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await screen.findByText("Acme Test");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/No pudimos cargar los usuarios/);
    expect(screen.queryByText(/Sin dueño/)).toBeNull();
    const before = usersCalls;
    usersOk = true;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    await waitFor(() => expect(usersCalls).toBeGreaterThan(before));
    await waitFor(() => expect(screen.queryByText(/No pudimos cargar los usuarios/)).toBeNull());
  });

  it("P1-1: con list-users en 401 persistente no reintenta y redirige al login una sola vez", async () => {
    nav.redirectToLogin.mockClear();
    let usersCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      if (String(u).includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme Test", is_active: true }] });
      usersCalls += 1;
      return json({ error: "unauthorized" }, 401);
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: 3, retryDelay: 1 } } })}>
        <MemoryRouter>
          <AdminCompanies />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(nav.redirectToLogin).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(usersCalls).toBe(1);
    expect(nav.redirectToLogin).toHaveBeenCalledTimes(1);
  });
});

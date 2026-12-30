import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminConnections from "@/pages/AdminConnections";

const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: (m: string) => toastError(m), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, email: "admin@cv.test" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const connection = (n: number, over: Record<string, unknown> = {}) => ({
  connection_id: `k${n}`, status: "pending", company_id: `c${n}`, company_name: `Startup ${n}`, fund_id: "f1", fund_name: "Fondo Norte",
  requested_by_org_type: "fund", requested_by_name: "Ana", created_at: "2026-12-29T00:00:00Z", ...over,
});
const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AdminConnections />
      </MemoryRouter>
    </QueryClientProvider>,
  );
afterEach(() => {
  vi.restoreAllMocks();
  toastError.mockReset();
});

describe("AUD-413: paginación de conexiones", () => {
  it("con más de 10 solicitudes se puede llegar a las demás", async () => {
    const all = Array.from({ length: 12 }, (_, i) => connection(i + 1));
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => json({ connections: all }));
    renderPage();
    expect(await screen.findByText("Startup 1")).toBeInTheDocument();
    expect(screen.queryByText("Startup 12")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Página siguiente" }));
    expect(await screen.findByText("Startup 12")).toBeInTheDocument();
  });
});

describe("AUD-436: desconectar desde Admin", () => {
  it("si falla, el diálogo sigue abierto; el aviso dice la consecuencia", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_u, init) => {
      if (init?.method === "POST") return json({ error: "boom" }, 500);
      return json({ connections: [connection(1, { status: "connected" })] });
    });
    renderPage();
    fireEvent.keyDown(await screen.findByRole("button", { name: /Más acciones/ }), { key: "Enter" });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Desconectar" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("se desactiva todo lo que la startup compartió");
    fireEvent.click(within(dialog).getByRole("button", { name: "Desconectar" }));
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

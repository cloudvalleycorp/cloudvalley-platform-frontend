import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminFunds from "@/pages/AdminFunds";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, email: "admin@cv.test" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const portfolio = (n: number) => Array.from({ length: n }, (_, i) => ({ company_id: `c${i}`, company_name: `Startup ${i}`, connection_id: `k${i}` }));
const fund = (n: number) => ({ fund_id: "f1", name: "Fondo Norte", is_active: true, is_demo: false, created_at: "2026-11-01T00:00:00Z", portfolio: portfolio(n) });

function mockApi(opts: { portfolio?: number; usersStatus?: number } = {}) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("list-funds")) return json({ funds: [fund(opts.portfolio ?? 1)] });
    if (url.includes("list-users")) return opts.usersStatus ? json({}, opts.usersStatus) : json({ users: [] });
    if (url.includes("list-companies")) return json({ companies: [] });
    return json({});
  });
}
const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <AdminFunds />
      </MemoryRouter>
    </QueryClientProvider>,
  );
afterEach(() => vi.restoreAllMocks());

describe("AUD-437 y AUD-442: AdminFunds", () => {
  it("guardar con el nombre vacío marca el campo y no envía", async () => {
    mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Nombre"), { target: { value: "  " } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await within(dialog).findByText("Escribe el nombre del fondo.")).toBeInTheDocument();
    expect(vi.mocked(fetch).mock.calls.some(([, init]) => init?.method === "PATCH")).toBe(false);
  });

  it("desactivar con el interruptor avisa antes de Guardar", async () => {
    mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("switch", { name: "Fondo activo" }));
    expect(within(dialog).getByRole("status")).toHaveTextContent("se desactiva al pulsar Guardar");
  });

  it("si falla list-users no se muestra como 'sin miembros': hay aviso con reintento", async () => {
    mockApi({ usersStatus: 500 });
    renderPage();
    expect(await screen.findByText(/No pudimos cargar los miembros/)).toBeInTheDocument();
  });

  it("el portfolio muestra un tope de insignias y resume el resto", async () => {
    mockApi({ portfolio: 9 });
    renderPage();
    expect(await screen.findByText("+4 más")).toBeInTheDocument();
    expect(screen.queryByText("Startup 8")).not.toBeInTheDocument();
  });
});

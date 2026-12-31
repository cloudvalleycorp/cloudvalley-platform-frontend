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

  it("apagar el interruptor ya no muestra el aviso viejo: Guardar abre la confirmación", async () => {
    mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("switch", { name: "Fondo activo" }));
    expect(within(dialog).queryByText(/se desactiva al pulsar Guardar/)).toBeNull();
    expect(within(dialog).queryByRole("status")).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("¿Desactivar");
  });

  it("si falla list-users no se muestra como 'sin miembros': hay aviso con reintento", async () => {
    mockApi({ usersStatus: 500 });
    renderPage();
    expect(await screen.findByText(/No pudimos cargar los miembros/)).toBeInTheDocument();
  });

  it("si falla list-companies, Reintentar queda fuera del listbox (alcanzable con teclado) y el selector se deshabilita", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      const url = String(u);
      if (url.includes("list-funds")) return json({ funds: [fund(1)] });
      if (url.includes("list-users")) return json({ users: [] });
      if (url.includes("list-companies")) return json({}, 500);
      return json({});
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const dialog = await screen.findByRole("dialog");
    const retry = await within(dialog).findByRole("button", { name: "Reintentar" });
    expect(retry.closest('[role="listbox"]')).toBeNull();
    expect(within(dialog).getByRole("combobox", { name: "Startup para conectar" })).toBeDisabled();
  });

  it("sin startups por conectar, el aviso va fuera del listbox (a 390 px no se salía de la pantalla) y el selector se deshabilita", async () => {
    mockApi();
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const dialog = await screen.findByRole("dialog");
    const note = await within(dialog).findByText(/No hay más startups para conectar/);
    expect(note.closest('[role="listbox"]')).toBeNull();
    expect(within(dialog).getByRole("combobox", { name: "Startup para conectar" })).toBeDisabled();
  });

  it("con el portfolio vacío y sin startups por conectar, el estado vacío no invita a conectar", async () => {
    mockApi({ portfolio: 0 });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const dialog = await screen.findByRole("dialog");
    await within(dialog).findByText(/No hay más startups para conectar/);
    expect(within(dialog).queryByText(/Elige una abajo y conéctala/)).not.toBeInTheDocument();
  });

  it("mientras cargan las startups el selector está deshabilitado", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
      const url = String(u);
      if (url.includes("list-funds")) return json({ funds: [fund(1)] });
      if (url.includes("list-users")) return json({ users: [] });
      if (url.includes("list-companies")) return new Promise<Response>(() => {});
      return json({});
    });
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("combobox", { name: "Startup para conectar" })).toBeDisabled();
    expect(within(dialog).queryByText(/No hay más startups para conectar/)).not.toBeInTheDocument();
  });

  it("el portfolio muestra un tope de insignias y resume el resto", async () => {
    mockApi({ portfolio: 9 });
    renderPage();
    expect(await screen.findByText("+4 más")).toBeInTheDocument();
    expect(screen.queryByText("Startup 8")).not.toBeInTheDocument();
  });
});

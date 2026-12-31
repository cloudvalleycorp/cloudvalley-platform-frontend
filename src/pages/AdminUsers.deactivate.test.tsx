import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const member = { user_id: "u1", email: "ana@acme.test", full_name: "Ana", role: "user", company_id: "c1", company_name: "Acme", fund_id: null, fund_name: null, is_owner: true, is_active: true, created_at: null, last_login_at: null };
let patches: Record<string, unknown>[];

beforeEach(() => {
  patches = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      return json({ message: "ok", results: [{ id: "u1", success: true }] });
    }
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-funds")) return json({ funds: [] });
    return json({ users: [member] });
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><AdminUsers /></MemoryRouter>
    </QueryClientProvider>,
  );

describe("AUD-059: desactivar un usuario pide confirmación con su consecuencia", () => {
  it("desde Editar: el primer clic abre la confirmación y no envía nada; Cancelar no desactiva", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("¿Desactivar a Ana?");
    expect(confirm).toHaveTextContent("Se cierra su sesión");
    expect(confirm).toHaveTextContent("No se elimina nada");
    expect(confirm).toHaveTextContent("el rol de dueño pasa al miembro activo más antiguo");
    expect(patches).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(patches).toHaveLength(0);
  });

  it("desde Editar: confirmar envía is_active false una sola vez", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    await screen.findByRole("dialog");
    fireEvent.click(screen.getByRole("button", { name: "Desactivar" }));
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toEqual([{ user_id: "u1", is_active: false }]));
  });

  it("en bloque: nombra a las personas, no envía hasta confirmar y Cancelar no desactiva", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    const bar = screen.getByRole("region", { name: "Acciones sobre la selección" });
    fireEvent.click(within(bar).getByRole("button", { name: "Desactivar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Ana");
    expect(confirm).toHaveTextContent("Se cierra su sesión");
    expect(patches).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(patches).toHaveLength(0);
    fireEvent.click(within(bar).getByRole("button", { name: "Desactivar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toEqual([{ user_ids: ["u1"], is_active: false }]));
  });
});

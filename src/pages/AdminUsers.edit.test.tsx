import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const user = { user_id: "u1", email: "ana@acme.com", full_name: "Ana", role: "user", company_id: "c1", company_name: "Acme", fund_id: null, fund_name: null, is_owner: false, is_active: true, created_at: null, last_login_at: null };
let patchResponse: () => Promise<Response>;

beforeEach(() => {
  vi.clearAllMocks();
  patchResponse = async () => json({ error: "boom" }, 500);
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (init?.method === "PATCH") return patchResponse();
    if (url.includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }] });
    if (url.includes("list-funds")) return json({ funds: [] });
    return json({ users: [user] });
  });
});
afterEach(() => vi.restoreAllMocks());

const openEdit = async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><AdminUsers /></MemoryRouter>
    </QueryClientProvider>,
  );
  fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
  await screen.findByRole("dialog");
};

describe("AdminUsers: Editar usuario", () => {
  it("un error del servidor se muestra al pie del diálogo (role=alert), no como toast 'Error 500'", async () => {
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/No se pudo guardar los cambios del usuario/);
    expect(alert).toHaveTextContent(/reintenta/i);
    expect(toast.error).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("un error de red también se explica en el diálogo", async () => {
    patchResponse = async () => { throw new TypeError("fail"); };
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/no hubo conexión/);
  });

  it("con el pedido en curso Cancelar queda deshabilitado, la X se oculta y Escape no cierra", async () => {
    let release!: (r: Response) => void;
    patchResponse = () => new Promise<Response>((r) => { release = r; });
    await openEdit();
    fireEvent.click(screen.getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Cancelar" })).toBeDisabled());
    expect(screen.queryByRole("button", { name: "Cerrar" })).toBeNull();
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    release(json({}));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });
});

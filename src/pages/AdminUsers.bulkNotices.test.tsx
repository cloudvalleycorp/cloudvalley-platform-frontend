import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: toastError, info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "yo@x.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const user = (id: string, name: string) => ({
  user_id: id, email: `${id}@x.com`, full_name: name, role: "user", is_active: true,
  company_id: null, company_name: null, fund_id: null, fund_name: null, created_at: null, last_login_at: null,
});
const USERS = [user("u1", "Ana"), user("u2", "Beto"), user("u3", "Caro")];
let listCalls = 0;
let mutate: (method: string) => Response;

beforeEach(() => {
  listCalls = 0;
  toastError.mockClear();
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    if (url.includes("list-companies")) return json({ companies: [] });
    if (url.includes("list-funds")) return json({ funds: [] });
    const method = init?.method ?? "GET";
    if (method === "PATCH" || method === "DELETE") return mutate(method);
    listCalls += 1;
    return json({ users: USERS });
  });
});
afterEach(() => vi.restoreAllMocks());

const selectAllAnd = async (action: "Desactivar" | "Eliminar") => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/admin/users"]}>
        <AdminUsers />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText("Beto");
  for (const box of screen.getAllByLabelText("Seleccionar fila")) fireEvent.click(box);
  fireEvent.click(await screen.findByRole("button", { name: action }));
  return screen.findByRole("alertdialog");
};
const confirm = (dialog: HTMLElement, name: string) => fireEvent.click(within(dialog).getByRole("button", { name }));

describe("AdminUsers: avisos de acciones en bloque", () => {
  it("el diálogo de desactivar nombra con la misma redacción que el de eliminar", async () => {
    const dialog = await selectAllAnd("Desactivar");
    expect(dialog.textContent).toContain("Se van a desactivar: Ana, Beto y Caro.");
  });

  it("los fallos al desactivar duran lo mismo que los de las startups", async () => {
    mutate = () => json({ results: [{ id: "u1", success: false, error: "No existe" }, { id: "u2", success: true }] });
    const dialog = await selectAllAnd("Desactivar");
    confirm(dialog, "Desactivar");
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastError).toHaveBeenCalledWith(expect.stringContaining("No pudimos desactivar a Ana"), { duration: 12000 });
  });

  it("un 500 al desactivar dice que pudo quedar a medias y vuelve a leer la lista", async () => {
    mutate = () => json({}, 500);
    const dialog = await selectAllAnd("Desactivar");
    const before = listCalls;
    confirm(dialog, "Desactivar");
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    expect(toastError.mock.calls[0][0]).toContain("Puede haber quedado a medias");
    expect(toastError.mock.calls[0][0]).not.toContain("No se aplicó ningún cambio");
    await waitFor(() => expect(listCalls).toBeGreaterThan(before));
  });

  it("el aviso de eliminar nombra personas, no correos, y dura lo mismo", async () => {
    mutate = () => json({}, 400);
    const dialog = await selectAllAnd("Eliminar");
    confirm(dialog, "Eliminar");
    await waitFor(() => expect(toastError).toHaveBeenCalled());
    const [msg, opts] = toastError.mock.calls[0];
    expect(msg).toContain("Ana");
    expect(msg).not.toContain("@x.com");
    expect(opts).toEqual({ duration: 12000 });
  });
});

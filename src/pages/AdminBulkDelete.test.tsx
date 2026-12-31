import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";
import AdminCompanies from "@/pages/AdminCompanies";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), info: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let lists: number;
let mixed = false;

beforeEach(() => {
  vi.clearAllMocks();
  lists = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    const url = String(u);
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, string>) : null;
    if (method === "DELETE") return body?.user_id === "u2" ? json({ error: "x" }, 500) : json({ ok: true });
    if (method === "POST" && body?.action === "delete_company") return body.company_id === "c2" ? json({ error: "x" }, 409) : body.company_id === "c3" ? json({ error: "x" }, 500) : json({ ok: true });
    if (url.includes("list-users")) {
      lists += 1;
      return json({ users: ["1", "2"].map((n) => ({ user_id: `u${n}`, email: `p${n}@x.com`, full_name: `Persona ${n}`, role: "user", is_active: true })) });
    }
    if (url.includes("list-companies")) {
      lists += 1;
      return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }, { company_id: "c2", name: "Beta", is_active: true }, ...(mixed ? [{ company_id: "c3", name: "Gamma", is_active: true }] : [])] });
    }
    return json({ users: [], funds: [], companies: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

describe.each([
  ["usuarios", () => <AdminUsers />, "1 usuario eliminado", "No pudimos eliminar 1 usuario: Persona 2. Vuelve a intentarlo."],
  ["startups", () => <AdminCompanies />, "1 startup eliminada", "No pudimos eliminar 1 startup: Beta. Vuelve a intentarlo."],
])("borrado en bloque de %s", (name, page, success, failure) => {
  it("cuenta aciertos y fallos reales, dice cuáles fallaron y refresca la lista", async () => {
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>{page()}</MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    const before = lists;
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(failure, { duration: 12000 }));
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining(success));
    await waitFor(() => expect(lists).toBeGreaterThan(before));
  });
});

describe("borrado en bloque de startups con resultados mezclados", () => {
  it("muestra un solo aviso con los dos grupos", async () => {
    mixed = true;
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter><AdminCompanies /></MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Eliminar" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledTimes(1);
    const msg = toast.error.mock.calls[0][0] as string;
    expect(msg).toContain("No pudimos eliminar 1 startup: Beta.");
    expect(msg).toContain("No pudimos confirmar la eliminación de 1 startup: Gamma.");
    mixed = false;
  });
});

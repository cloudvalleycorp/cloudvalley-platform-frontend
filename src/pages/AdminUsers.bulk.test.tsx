import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "ana@x.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const user = (id: string) => ({
  user_id: id, email: `${id}@x.com`, full_name: `Persona ${id}`, role: "user", is_active: true,
  company_id: null, company_name: null, fund_id: null, fund_name: null, created_at: null, last_login_at: null,
});
const USERS = [user("ana"), user("beto"), user("cora")];

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("list-companies")) return json({ companies: [] });
    if (url.includes("list-funds")) return json({ funds: [] });
    return json({ users: USERS });
  });
});
afterEach(() => vi.restoreAllMocks());

const open = async () => {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={["/admin/users"]}>
        <AdminUsers />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText("beto@x.com");
};

describe("AdminUsers: selección masiva con la cuenta propia", () => {
  it("si la selección incluye tu cuenta, la barra avisa que queda fuera", async () => {
    await open();
    for (const box of screen.getAllByLabelText("Seleccionar fila")) fireEvent.click(box);
    await waitFor(() => expect(screen.getByText(/3 usuarios seleccionados/)).toBeInTheDocument());
    expect(screen.getByText(/Tu cuenta queda fuera\./)).toBeInTheDocument();
  });

  it("sin tu cuenta en la selección no agrega el aviso", async () => {
    await open();
    fireEvent.click(screen.getAllByLabelText("Seleccionar fila")[1]);
    await waitFor(() => expect(screen.getByText(/1 usuario seleccionado/)).toBeInTheDocument());
    expect(screen.queryByText(/Tu cuenta queda fuera/)).not.toBeInTheDocument();
  });
});

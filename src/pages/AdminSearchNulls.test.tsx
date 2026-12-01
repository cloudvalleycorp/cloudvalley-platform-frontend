import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminUsers from "@/pages/AdminUsers";
import AdminConnections from "@/pages/AdminConnections";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, user: { id: "a" }, email: "admin@cv.com" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const connection = (id: string, company_name: string | null, fund_name: string | null) => ({
  connection_id: id, company_id: `c-${id}`, fund_id: `f-${id}`, company_name, fund_name, status: "connected", created_at: "2026-01-01T00:00:00Z",
});

beforeEach(() => {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u) => {
    const url = String(u);
    if (url.includes("list-users"))
      return json({ users: [
        { user_id: "u1", email: null, full_name: null, role: "user", is_active: true },
        { user_id: "u2", email: "ana@x.com", full_name: "Ana", role: "user", is_active: true },
      ] });
    if (url.includes("list-all-connections"))
      return json({ connections: [connection("1", null, null), connection("2", "Acme", null), connection("3", null, "Fondo Sur")] });
    return json({ companies: [], funds: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = (page: React.ReactElement) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{page}</MemoryRouter>
    </QueryClientProvider>,
  );

describe("búsqueda del admin con datos nulos", () => {
  it("usuarios sin nombre ni correo no rompen la búsqueda", async () => {
    renderPage(<AdminUsers />);
    await screen.findByText("Ana");
    const search = screen.getByRole("textbox", { name: /Buscar por nombre o correo/ });
    fireEvent.change(search, { target: { value: "ana" } });
    expect(await screen.findByText("ana@x.com")).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "null" } });
    expect(await screen.findByText("Ningún usuario coincide con el filtro.")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("null");
  });

  it("conexiones sin nombre de startup o de fondo no rompen la búsqueda", async () => {
    renderPage(<AdminConnections />);
    await screen.findByText("Acme");
    const search = screen.getByRole("textbox", { name: /Buscar startup o fondo/ });
    fireEvent.change(search, { target: { value: "sur" } });
    expect(await screen.findByText("Fondo Sur")).toBeInTheDocument();
    expect(screen.queryByText("Acme")).not.toBeInTheDocument();
    fireEvent.change(search, { target: { value: "null" } });
    expect(await screen.findByText("Ninguna conexión coincide.")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain("null");
    fireEvent.click(screen.getByRole("button", { name: "Quitar filtros" }));
    expect(await screen.findByText("Acme")).toBeInTheDocument();
  });
});

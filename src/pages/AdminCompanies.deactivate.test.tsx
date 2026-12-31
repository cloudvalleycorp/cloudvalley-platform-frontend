import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminCompanies from "@/pages/AdminCompanies";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, email: "admin@example.test" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
let patches: Record<string, unknown>[];

beforeEach(() => {
  patches = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
    if (init?.method === "PATCH") {
      patches.push(JSON.parse(String(init.body)));
      return json({ message: "ok" });
    }
    if (String(u).includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme Test", is_active: true, is_demo: false }] });
    return json({ users: [] });
  });
});
afterEach(() => vi.restoreAllMocks());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><AdminCompanies /></MemoryRouter>
    </QueryClientProvider>,
  );

describe("AUD-059: apagar 'Activa' y guardar pide confirmación con las consecuencias", () => {
  it("Guardar sin apagar el interruptor no pregunta nada", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    // Sin apagar el interruptor, Guardar no pide confirmación.
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0].is_active).toBe(true);
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });

  it("al apagar 'Activa' y guardar, abre la confirmación; solo al confirmar envía is_active false", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Editar/ }));
    const form = await screen.findByRole("dialog");
    fireEvent.click(within(form).getByRole("switch", { name: "Startup activa" }));
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("¿Desactivar Acme Test?");
    expect(confirm).toHaveTextContent("se borra definitivamente en 30 días");
    expect(confirm).toHaveTextContent("Sus miembros se desvinculan");
    expect(confirm).toHaveTextContent("Las conexiones no se restablecen");
    expect(patches).toHaveLength(0);
    fireEvent.click(within(confirm).getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(patches).toHaveLength(0);
    fireEvent.click(within(form).getByRole("button", { name: "Guardar" }));
    fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toHaveLength(1));
    expect(patches[0]).toMatchObject({ company_id: "c1", is_active: false });
  });
});

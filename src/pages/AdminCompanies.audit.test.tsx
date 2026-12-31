import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminCompanies from "@/pages/AdminCompanies";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() } }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ isAdmin: true, loading: false, email: "admin@cv.test" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.restoreAllMocks());

describe("AUD-350: desactivar startups en bloque", () => {
  it("pide confirmación, no envía antes y deja seleccionadas solo las que fallaron", async () => {
    const patches: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (u, init) => {
      if (init?.method === "PATCH") {
        patches.push(JSON.parse(String(init.body)));
        return json({ results: [{ id: "c1", success: true }, { id: "c2", success: false, error: "x" }] });
      }
      if (String(u).includes("list-companies")) return json({ companies: [{ company_id: "c1", name: "Acme", is_active: true }, { company_id: "c2", name: "Beta", is_active: true }] });
      return json({ users: [] });
    });
    render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <AdminCompanies />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByRole("checkbox", { name: "Seleccionar todo" }));
    const bar = screen.getByRole("region", { name: "Acciones sobre la selección" });
    fireEvent.click(within(bar).getByRole("button", { name: "Desactivar" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Se van a desactivar: Acme y Beta.");
    expect(patches).toHaveLength(0);
    fireEvent.click(within(dialog).getByRole("button", { name: "Desactivar" }));
    await waitFor(() => expect(patches).toEqual([{ company_ids: ["c1", "c2"], is_active: false }]));
    await waitFor(() => expect(screen.getByRole("region", { name: "Acciones sobre la selección" })).toHaveTextContent("1 startup seleccionada"));
  });
});

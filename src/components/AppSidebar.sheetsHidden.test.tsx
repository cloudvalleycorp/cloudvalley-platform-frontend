import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SidebarProvider } from "@/components/ui/sidebar";
import { AppSidebar } from "./AppSidebar";

// Interruptor de planillas apagado (valor real): aunque el servidor liste conexiones, el menú no las ofrece.
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "u1" }, loading: false, role: "user", isAdmin: false, isOrgViewer: false, fund_id: null, company_id: "c1", is_owner: true,
    portfolio_company_ids: [], portfolio_company_names: [], signOut: vi.fn(),
  }),
}));

const fetchMock = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ connections: [{ connection_id: "k1" }] }) }));
vi.stubGlobal("fetch", fetchMock);
afterEach(() => fetchMock.mockClear());

describe("AppSidebar de la startup con planillas ocultas", () => {
  it("el menú de la startup no muestra Fuentes de datos ni Salud de datos aunque haya conexiones", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/metrics"]}>
          <SidebarProvider>
            <AppSidebar />
          </SidebarProvider>
        </MemoryRouter>
      </QueryClientProvider>
    );
    await waitFor(() => expect(screen.getByRole("link", { name: "Valores" })).toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Métricas" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Fuentes de datos" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Salud de datos" })).not.toBeInTheDocument();
    // El menú puede pedir otras cosas; lo que no debe consultar son las conexiones de planillas.
    expect((fetchMock.mock.calls as unknown as [string][]).some(([url]) => /sheet/i.test(String(url)))).toBe(false);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Settings from "@/pages/Settings";

// Insignia en la pestaña de la organización de Configuración (flujo Memoria 3.7).
const h = vi.hoisted(() => ({ count: vi.fn() }));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", company_id: "c1", fund_id: null, is_owner: true }) }));
vi.mock("@/lib/memoria", async (orig) => ({ ...(await orig<typeof import("@/lib/memoria")>()), fetchCountPending: (...a: unknown[]) => h.count(...a) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: () => null }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => null }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => null }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => null }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => null }));
vi.mock("@/components/settings/memory/MemorySection", () => ({ MemorySection: () => null }));
vi.mock("@/components/settings/memory/AiConnectionsSection", () => ({ AiConnectionsSection: () => null }));

const answer = (por_confirmar: number | null, puede_confirmar = true) =>
  h.count.mockResolvedValue({ puede_confirmar, es_dueno: true, solo_dueno_confirma: false, tiene_dueno_activo: true, sesion_reciente: true, por_confirmar });

const page = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/settings"]}>
        <Settings />
      </MemoryRouter>
    </QueryClientProvider>,
  );

beforeEach(() => h.count.mockReset());

describe("Insignia en la pestaña de la organización", () => {
  it("con 3 pendientes el nombre de la pestaña incluye el número", async () => {
    answer(3);
    page();
    expect(await screen.findByRole("tab", { name: "Mi startup 3 por confirmar" })).toBeInTheDocument();
  });

  it("con 0 pendientes la pestaña queda sin insignia", async () => {
    answer(0);
    page();
    await waitFor(() => expect(h.count).toHaveBeenCalled());
    expect(screen.getByRole("tab", { name: "Mi startup" })).toBeInTheDocument();
  });

  it("sin permiso para confirmar la pestaña queda sin insignia", async () => {
    answer(4, false);
    page();
    await waitFor(() => expect(h.count).toHaveBeenCalled());
    expect(screen.getByRole("tab", { name: "Mi startup" })).toBeInTheDocument();
  });

  it("con 10 pendientes dice 9+", async () => {
    answer(10);
    page();
    const tab = await screen.findByRole("tab", { name: "Mi startup 10 por confirmar" });
    expect(tab).toHaveTextContent("9+");
  });
});

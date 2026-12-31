import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Settings from "@/pages/Settings";

// Insignia en la pestaña de la organización de Configuración (flujo Memoria 3.7).
const h = vi.hoisted(() => ({ count: vi.fn() }));

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", company_id: "c1", fund_id: null, is_owner: true }) }));
vi.mock("@/lib/memory", async (orig) => ({ ...(await orig<typeof import("@/lib/memory")>()), fetchCountPending: (...a: unknown[]) => h.count(...a) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: () => null }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => null }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => null }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => null }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => null }));
vi.mock("@/components/settings/memory/MemorySection", async () => {
  const { useEffect } = await import("react");
  return { MemorySection: ({ onReadyChange, onSettledChange }: { onReadyChange?: (r: boolean) => void; onSettledChange?: (r: boolean) => void }) => { useEffect(() => { onReadyChange?.(true); onSettledChange?.(true); }, [onReadyChange, onSettledChange]); return <div>memoria</div>; } };
});
vi.mock("@/components/settings/memory/AiConnectionsSection", () => ({ AiConnectionsSection: () => null }));

const answer = (to_confirm: number | null, can_confirm = true) =>
  h.count.mockResolvedValue({ can_confirm, is_owner: true, owner_only_confirms: false, has_active_owner: true, recent_session: true, to_confirm });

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
    expect(await screen.findByRole("tab", { name: "Memoria 3 por confirmar" })).toBeInTheDocument();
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
    const tab = await screen.findByRole("tab", { name: "Memoria 10 por confirmar" });
    expect(tab).toHaveTextContent("9+");
  });
});

import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Settings from "@/pages/Settings";

// Interruptor de planillas apagado (valor real): la pestaña Integraciones existe y muestra solo la conexión de IA.
vi.mock("@/hooks/useMemoryBadge", () => ({ useMemoryBadge: () => ({ count: 0, label: "" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", company_id: "c1", fund_id: null, is_owner: true }) }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: ({ showSheets }: { showSheets?: boolean }) => <div>{showSheets ? "con planillas" : "sin planillas"}</div> }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => <div>mi startup</div> }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => <div>miembros</div> }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => <div>perfil</div> }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => <div>regional</div> }));
vi.mock("@/components/settings/memory/MemorySection", async () => {
  const { useEffect } = await import("react");
  return { MemorySection: ({ onReadyChange, onSettledChange }: { onReadyChange?: (r: boolean) => void; onSettledChange?: (r: boolean) => void }) => { useEffect(() => { onReadyChange?.(true); onSettledChange?.(true); }, [onReadyChange, onSettledChange]); return <div>memoria</div>; } };
});
vi.mock("@/components/settings/memory/AiConnectionsSection", () => ({ AiConnectionsSection: () => <div>conexiones de ia</div> }));

describe("Settings con planillas ocultas", () => {
  it("el dueño ve Integraciones sin planillas y ?block=integrations la abre", () => {
    render(
      <MemoryRouter initialEntries={["/settings?block=integrations"]}>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.getByRole("tab", { name: "Integraciones" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("conexiones de ia")).toBeInTheDocument();
    expect(screen.queryByText("sin planillas")).not.toBeInTheDocument();
    expect(screen.queryByText("con planillas")).not.toBeInTheDocument();
  });
});

import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Settings from "@/pages/Settings";

// Interruptor de planillas apagado (valor real): Integraciones queda con la tarjeta de Claude, sin Google Sheets.
vi.mock("@/hooks/useMemoryBadge", () => ({ useMemoryBadge: () => ({ count: 0, label: "" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", company_id: "c1", fund_id: null, is_owner: true }) }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: ({ showSheets }: { showSheets?: boolean }) => <div>{showSheets ? "con planillas" : "sin planillas"}</div> }));
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ data: { plan: { tier: "basic", state: "active" } }, loading: false }) }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => <div>mi startup</div> }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => <div>miembros</div> }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => <div>perfil</div> }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => <div>regional</div> }));

describe("Settings con planillas ocultas", () => {
  it("el dueño entra a Integraciones y no se le ofrecen planillas", () => {
    render(
      <MemoryRouter initialEntries={["/settings?bloque=integraciones"]}>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.getByRole("tab", { name: "Integraciones" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("sin planillas")).toBeInTheDocument();
  });
});

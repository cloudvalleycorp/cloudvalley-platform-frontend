import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Settings from "@/pages/Settings";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ is_owner: true, role: "user", company_id: "c1" as string | null, fund_id: null as string | null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: auth.role, company_id: auth.company_id, fund_id: auth.fund_id, is_owner: auth.is_owner }) }));
vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => <div>plan del fondo</div> }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: () => <div>integraciones</div> }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => <div>mi startup</div> }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => <div>miembros</div> }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => <div>perfil</div> }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => <div>regional</div> }));

describe("Settings", () => {
  it("no tiene una sección 'Privacidad' que repita los conteos de Métricas y Data Room", () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.queryByText("Privacidad")).not.toBeInTheDocument();
    expect(screen.queryByText(/privados|privadas/)).not.toBeInTheDocument();
    for (const t of ["perfil", "mi startup", "miembros", "integraciones"]) expect(screen.getByText(t)).toBeInTheDocument();
  });

  it("un miembro que no es dueño no ve Integraciones (no puede conectar planillas, D-08)", () => {
    auth.is_owner = false;
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.queryByText("integraciones")).not.toBeInTheDocument();
    expect(screen.getByText("perfil")).toBeInTheDocument();
    auth.is_owner = true;
  });

  it("D101: el plan del fondo ya no está en Configuración (vive en Tu plan) para ningún rol", () => {
    auth.role = "investor";
    auth.company_id = null;
    auth.fund_id = "f1";
    const first = render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.getByText("miembros")).toBeInTheDocument();
    expect(screen.queryByText("plan del fondo")).not.toBeInTheDocument();
    first.unmount();
    auth.role = "user";
    auth.company_id = "c1";
    auth.fund_id = null;
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.queryByText("plan del fondo")).not.toBeInTheDocument();
  });
});

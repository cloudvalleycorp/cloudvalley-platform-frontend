import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Settings from "@/pages/Settings";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ is_owner: true, role: "user", company_id: "c1" as string | null, fund_id: null as string | null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: auth.role, company_id: auth.company_id, fund_id: auth.fund_id, is_owner: auth.is_owner }) }));
vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => <div>plan del fondo</div> }));
vi.mock("@/components/IntegrationsSection", () => ({
  IntegrationsSection: ({ showSheets, showClaude }: { showSheets?: boolean; showClaude?: boolean }) => (
    <div>
      {showSheets === false ? "integraciones sin planillas" : "integraciones"}
      {showClaude && <span>con claude</span>}
    </div>
  ),
}));
const plan = vi.hoisted(() => ({ tier: "premium" as "basic" | "premium", state: "active", loading: false }));
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => (plan.loading ? { data: undefined, loading: true } : { data: { plan: { tier: plan.tier, state: plan.state } }, loading: false }) }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => <div>mi startup</div> }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => <div>miembros</div> }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => <div>perfil</div> }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => <div>regional</div> }));

const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const noPrivacy = () => {
  expect(screen.queryByText("Privacidad")).not.toBeInTheDocument();
  expect(screen.queryByText(/privados|privadas/)).not.toBeInTheDocument();
};

describe("Settings", () => {
  it("no tiene una sección 'Privacidad' que repita los conteos de Métricas y Data Room", () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );
    noPrivacy();
    expect(screen.getByText("perfil")).toBeInTheDocument();
    openTab("Mi startup");
    for (const t of ["mi startup", "miembros"]) expect(screen.getByText(t)).toBeInTheDocument();
    noPrivacy();
    openTab("Integraciones");
    expect(screen.getByText("integraciones")).toBeInTheDocument();
    expect(screen.getByText("con claude")).toBeInTheDocument();
    noPrivacy();
  });

  it("un miembro que no es dueño ve Integraciones pero sin planillas (D-08: no puede conectarlas)", () => {
    auth.is_owner = false;
    render(
      <MemoryRouter initialEntries={["/settings?bloque=integraciones"]}>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.getByRole("tab", { name: "Integraciones" })).toBeInTheDocument();
    expect(screen.getByText("integraciones sin planillas")).toBeInTheDocument();
    auth.is_owner = true;
  });

  it("el investor ve Integraciones (la tarjeta de Claude) y nunca las planillas", () => {
    auth.role = "investor";
    auth.company_id = null;
    auth.fund_id = "f1";
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );
    openTab("Integraciones");
    expect(screen.getByText("integraciones sin planillas")).toBeInTheDocument();
    auth.role = "user";
    auth.company_id = "c1";
    auth.fund_id = null;
  });

  it("founder sin Premium: el dueño ve las planillas sin Claude y el miembro no ve la pestaña", () => {
    plan.tier = "basic";
    const first = render(
      <MemoryRouter initialEntries={["/settings?bloque=integraciones"]}>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.getByText("integraciones")).toBeInTheDocument();
    expect(screen.queryByText("con claude")).not.toBeInTheDocument();
    first.unmount();
    auth.is_owner = false;
    render(
      <MemoryRouter initialEntries={["/settings?bloque=integraciones"]}>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.queryByRole("tab", { name: "Integraciones" })).not.toBeInTheDocument();
    expect(screen.getByText("perfil")).toBeInTheDocument();
    auth.is_owner = true;
    plan.tier = "premium";
  });

  it("mientras se consulta el plan, un miembro que entra por el enlace no cae en Mi cuenta", () => {
    auth.is_owner = false;
    plan.loading = true;
    render(
      <MemoryRouter initialEntries={["/settings?bloque=integraciones"]}>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.getByRole("tab", { name: "Integraciones" })).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText("perfil")).not.toBeInTheDocument();
    plan.loading = false;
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
    expect(screen.queryByText("plan del fondo")).not.toBeInTheDocument();
    openTab("Mi organización");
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
    openTab("Mi startup");
    expect(screen.queryByText("plan del fondo")).not.toBeInTheDocument();
  });
});

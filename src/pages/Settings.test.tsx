import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Settings from "@/pages/Settings";

// Estas pruebas describen la interfaz con planillas: el interruptor va encendido (apagado lo cubren los *.sheetsHidden).
vi.mock("@/lib/features", async (orig) => ({ ...(await orig<typeof import("@/lib/features")>()), SHEETS_VISIBLE: true }));
vi.mock("@/hooks/useMemoryBadge", () => ({ useMemoryBadge: () => ({ count: 0, label: "" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ is_owner: true, role: "user", company_id: "c1" as string | null, fund_id: null as string | null }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: auth.role, company_id: auth.company_id, fund_id: auth.fund_id, is_owner: auth.is_owner }) }));
vi.mock("@/components/investor/FundPlanCard", () => ({ FundPlanCard: () => <div>plan del fondo</div> }));
vi.mock("@/components/IntegrationsSection", () => ({
  IntegrationsSection: ({ showSheets }: { showSheets?: boolean }) => <div>{showSheets === false ? "integraciones sin planillas" : "integraciones"}</div>,
}));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => <div>mi startup</div> }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => <div>miembros</div> }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => <div>perfil</div> }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => <div>regional</div> }));
vi.mock("@/components/settings/memory/MemorySection", () => ({ MemorySection: () => <div>memoria</div> }));
vi.mock("@/components/settings/memory/AiConnectionsSection", () => ({ AiConnectionsSection: () => <div>conexiones de ia</div> }));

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
    noPrivacy();
  });

  it("un miembro que no es dueño no ve Integraciones: no puede conectar planillas (D-08) y el enlace viejo cae en Mi cuenta", () => {
    auth.is_owner = false;
    render(
      <MemoryRouter initialEntries={["/settings?block=integrations"]}>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.queryByRole("tab", { name: "Integraciones" })).not.toBeInTheDocument();
    expect(screen.getByText("perfil")).toBeInTheDocument();
    auth.is_owner = true;
  });

  it("el investor no tiene pestaña Integraciones: ya no existe la tarjeta de Claude", () => {
    auth.role = "investor";
    auth.company_id = null;
    auth.fund_id = "f1";
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>
    );
    expect(screen.queryByRole("tab", { name: "Integraciones" })).not.toBeInTheDocument();
    auth.role = "user";
    auth.company_id = "c1";
    auth.fund_id = null;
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

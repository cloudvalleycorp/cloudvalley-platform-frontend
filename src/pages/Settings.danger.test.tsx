import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { Link, MemoryRouter } from "react-router-dom";
import Settings from "@/pages/Settings";

vi.mock("@/hooks/useMemoryBadge", () => ({ useMemoryBadge: () => ({ count: 0, label: "" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
const auth = vi.hoisted(() => ({ is_owner: true, role: "user", company_id: "c1" as string | null, fund_id: null as string | null, email: "a@b.test", company_name: "Acme SA", keepSession: false }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ ...auth }) }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => <div>mi startup</div> }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => <div>miembros del equipo</div> }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => <div>perfil</div> }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => <div>regional</div> }));
vi.mock("@/components/settings/memory/MemorySection", async () => {
  const { useEffect } = await import("react");
  return { MemorySection: ({ onReadyChange, onSettledChange }: { onReadyChange?: (r: boolean) => void; onSettledChange?: (r: boolean) => void }) => { useEffect(() => { onReadyChange?.(true); onSettledChange?.(true); }, [onReadyChange, onSettledChange]); return <div>memoria</div>; } };
});
vi.mock("@/components/settings/memory/AiConnectionsSection", () => ({ AiConnectionsSection: () => null }));
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ data: undefined }) }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: () => <div>integraciones</div> }));
// La sección real se prueba en AccountSection.test: aquí importa dónde se monta y qué hace Configuración con su aviso.
vi.mock("@/components/settings/AccountSection", () => ({
  AccountSection: ({ kind, onOrganizationDeleted }: { kind: string; onOrganizationDeleted?: (d: { kind: "startup"; date: string }) => void }) =>
    kind === "account" ? (
      <Link to="/settings?block=members">Ir al equipo</Link>
    ) : (
      <button type="button" onClick={() => { if (!auth.keepSession) auth.company_id = null; onOrganizationDeleted?.({ kind: "startup", date: "12 de enero de 2027" }); }}>
        Eliminar la startup
      </button>
    ),
}));

const openTab = (name: string) => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
const renderAt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <Settings />
    </MemoryRouter>,
  );

beforeEach(() => Object.assign(auth, { is_owner: true, company_id: "c1", keepSession: false }));

describe("Configuración: zona de peligro (FND-11)", () => {
  it("Mi cuenta no la contiene; está en la pestaña de la organización solo para el dueño", () => {
    renderAt("/settings");
    expect(screen.queryByRole("button", { name: "Eliminar la startup" })).not.toBeInTheDocument();
    openTab("Mi startup");
    expect(screen.getByRole("button", { name: "Eliminar la startup" })).toBeInTheDocument();
  });

  it("un miembro no ve la zona de peligro", () => {
    auth.is_owner = false;
    renderAt("/settings?block=danger-zone");
    expect(screen.getByText("miembros del equipo")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Eliminar la startup" })).not.toBeInTheDocument();
  });

  it("'Ir al equipo' cambia de pestaña estando ya en Configuración", () => {
    renderAt("/settings");
    fireEvent.click(screen.getByRole("link", { name: "Ir al equipo" }));
    expect(screen.getByRole("tab", { name: "Mi startup" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("miembros del equipo")).toBeInTheDocument();
  });

  it("tras eliminar la organización el aviso queda y no sobrevive una pestaña vacía: se vuelve a Mi cuenta", () => {
    renderAt("/settings?block=danger-zone");
    fireEvent.click(screen.getByRole("button", { name: "Eliminar la startup" }));
    expect(screen.getByRole("status")).toHaveTextContent("La startup quedó desactivada. Sus datos se borran de forma definitiva el 12 de enero de 2027.");
    expect(screen.queryByRole("tab", { name: "Mi startup" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tabpanel", { name: "Mi startup" })).not.toBeInTheDocument();
    expect(screen.getByText("perfil")).toBeInTheDocument();
    expect(screen.queryByText("miembros del equipo")).not.toBeInTheDocument();
  });

  it("si la sesión aún trae la organización eliminada, no se ofrece su pestaña (ni código ni invitaciones)", () => {
    auth.keepSession = true;
    renderAt("/settings?block=danger-zone");
    fireEvent.click(screen.getByRole("button", { name: "Eliminar la startup" }));
    expect(screen.queryByRole("tab", { name: "Mi startup" })).not.toBeInTheDocument();
    expect(screen.queryByText("mi startup")).not.toBeInTheDocument();
    expect(screen.queryByText("miembros del equipo")).not.toBeInTheDocument();
  });
});

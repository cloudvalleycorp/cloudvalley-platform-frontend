import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Settings from "@/pages/Settings";

// Maquetación de Configuración a 390 px: la grilla parte de una columna y los hijos pueden encogerse.
vi.mock("@/hooks/useMemoryBadge", () => ({ useMemoryBadge: () => ({ count: 0, label: "" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", company_id: "c1", fund_id: null, is_owner: true }) }));
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ data: { plan: { tier: "basic", state: "active" } }, loading: false }) }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => <div>mi startup</div> }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => <div>miembros</div> }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => <div>perfil</div> }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => <div data-testid="regional">regional</div> }));
vi.mock("@/components/settings/memory/MemorySection", () => ({ MemorySection: () => null }));
vi.mock("@/components/settings/memory/AiConnectionsSection", () => ({ AiConnectionsSection: () => null }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: () => null }));

describe("Settings: maquetación", () => {
  it("Mi startup: grilla de una columna como base, hijos con min-w-0 y regional a todo el ancho", () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Mi startup" }), { button: 0 });
    const grid = screen.getByTestId("block-organization").parentElement as HTMLElement;
    expect(grid.className).toContain("grid-cols-1");
    expect(grid.className).toContain("lg:grid-cols-2");
    expect(screen.getByTestId("block-organization").className).toContain("min-w-0");
    expect(screen.getByTestId("block-members").className).toContain("min-w-0");
    // Regional ya no vive en la columna izquierda: cuelga fuera de la grilla.
    expect(grid.contains(screen.getByTestId("regional"))).toBe(false);
  });

  it("Mi cuenta: la grilla también parte de una columna", () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );
    const grid = screen.getByTestId("block-profile").parentElement!.parentElement as HTMLElement;
    expect(grid.className).toContain("grid-cols-1");
  });

  it("el ancla deja aire propio para que el anillo de foco no quede pegado al contenido", () => {
    render(
      <MemoryRouter>
        <Settings />
      </MemoryRouter>,
    );
    const block = screen.getByTestId("block-profile");
    expect(block.className).toContain("p-1");
    expect(block.className).toContain("-m-1");
  });
});

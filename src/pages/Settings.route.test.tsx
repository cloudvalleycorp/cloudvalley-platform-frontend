import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import Settings from "@/pages/Settings";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", company_id: "c1", fund_id: null, is_owner: true }) }));
vi.mock("@/hooks/useMemoryBadge", () => ({ useMemoryBadge: () => ({ count: 0, label: "" }) }));
vi.mock("@/hooks/usePlanUsage", () => ({ usePlanUsage: () => ({ data: { plan: { tier: "basic", state: "active" } }, loading: false }) }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: () => <div>integraciones</div> }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => <div>mi startup</div> }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => <div>miembros</div> }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => <div>perfil</div> }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => <div>regional</div> }));
vi.mock("@/components/settings/memory/MemorySection", async () => {
  const { useEffect } = await import("react");
  return { MemorySection: ({ onReadyChange, onSettledChange }: { onReadyChange?: (r: boolean) => void; onSettledChange?: (r: boolean) => void }) => { useEffect(() => { onReadyChange?.(true); onSettledChange?.(true); }, [onReadyChange, onSettledChange]); return <div>memoria</div>; } };
});
vi.mock("@/components/settings/memory/AiConnectionsSection", () => ({ AiConnectionsSection: () => <div>conexiones de ia</div> }));

let nav: ReturnType<typeof useNavigate>;
function Probe() {
  nav = useNavigate();
  const loc = useLocation();
  return <output data-testid="url">{loc.pathname + loc.search}</output>;
}

// Igual que App.tsx: el mismo elemento en dos rutas, así el estado de la pantalla sobrevive a la navegación.
function setup(initial: string) {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Probe />
      <Routes>
        <Route path="/settings" element={<Settings />} />
        <Route path="/settings/memoria" element={<Settings />} />
        <Route path="/settings/conexiones-ia" element={<Settings />} />
      </Routes>
    </MemoryRouter>
  );
}
const selected = (name: string) => screen.getByRole("tab", { name }).getAttribute("aria-selected") === "true";
const go = (to: string | number) => act(() => void (nav as (t: string | number) => void)(to));

describe("Settings: pestaña derivada de la ruta (N1)", () => {
  it("entrar por /settings/memoria abre la pestaña Memoria", async () => {
    setup("/settings/memoria");
    expect(await screen.findByRole("tab", { name: "Memoria" })).toBeInTheDocument();
    expect(selected("Memoria")).toBe(true);
    expect(screen.getByText("memoria")).toBeVisible();
  });

  it("el contenido de Memoria no se ve fuera de su pestaña", async () => {
    for (const url of ["/settings", "/settings/conexiones-ia"]) {
      const { unmount } = setup(url);
      await screen.findByRole("tab", { name: "Memoria" });
      expect(screen.getByText("memoria")).not.toBeVisible();
      unmount();
    }
  });

  it("?block=memory también abre la pestaña Memoria, al final", async () => {
    setup("/settings?block=memory");
    await screen.findByRole("tab", { name: "Memoria" });
    expect(selected("Memoria")).toBe(true);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Mi cuenta", "Mi startup", "Integraciones", "Memoria"]);
  });

  it("entrar por /settings/conexiones-ia abre la pestaña Integraciones y el bloque está presente", () => {
    setup("/settings/conexiones-ia");
    expect(selected("Integraciones")).toBe(true);
    expect(screen.getByText("conexiones de ia")).toBeInTheDocument();
  });

  it("navegar de /settings a /settings/memoria dentro de la pantalla cambia la pestaña; una URL sin bloque conserva la pestaña abierta", () => {
    setup("/settings");
    expect(selected("Mi cuenta")).toBe(true);
    go("/settings/memoria");
    expect(selected("Memoria")).toBe(true);
    // Regla vigente de Settings (main): una entrada sin bloque no cambia la pestaña, así que atrás deja "Memoria".
    go(-1);
    expect(selected("Memoria")).toBe(true);
    go(1);
    expect(selected("Memoria")).toBe(true);
  });

  it("un clic en la pestaña solo cambia el estado local y no toca la URL", () => {
    setup("/settings/memoria");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Mi cuenta" }), { button: 0 });
    expect(selected("Mi cuenta")).toBe(true);
    expect(screen.getByTestId("url").textContent).toBe("/settings/memoria");
  });

  it("el alias ?block= sigue funcionando y navegar con otro alias vuelve a fijar la pestaña", () => {
    setup("/settings?block=organization");
    expect(selected("Mi startup")).toBe(true);
    go("/settings?block=organization");
    expect(selected("Mi startup")).toBe(true);
    go("/settings?block=ai-connections");
    expect(selected("Integraciones")).toBe(true);
  });

  it("?block=integrations abre Integraciones aunque no haya planillas", () => {
    setup("/settings?block=integrations");
    expect(selected("Integraciones")).toBe(true);
    expect(screen.getByText("conexiones de ia")).toBeInTheDocument();
  });

  it("un bloque desconocido no rompe y deja la pestaña de la cuenta", () => {
    setup("/settings?block=no-existe");
    expect(selected("Mi cuenta")).toBe(true);
    expect(screen.getByText("perfil")).toBeInTheDocument();
  });
});

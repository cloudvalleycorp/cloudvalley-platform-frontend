import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Settings from "@/pages/Settings";

// La pestaña Memoria no se ve cuando la sección no aplica (sin pestañas vacías) y un enlace directo cae en "Mi cuenta".
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ role: "user", company_id: "c1", fund_id: null, is_owner: true }) }));
const h = vi.hoisted(() => ({ count: 0, ready: false }));
vi.mock("@/hooks/useMemoryBadge", () => ({ useMemoryBadge: () => ({ count: h.count, label: h.count ? `${h.count} por confirmar` : "" }) }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/components/IntegrationsSection", () => ({ IntegrationsSection: () => null }));
vi.mock("@/components/MyOrganization", () => ({ MyOrganization: () => null }));
vi.mock("@/components/OrganizationSection", () => ({ OrganizationSection: () => null }));
vi.mock("@/components/ProfileSection", () => ({ ProfileSection: () => null }));
vi.mock("@/components/settings/RegionalSettingsSection", () => ({ RegionalSettingsSection: () => null }));
vi.mock("@/components/settings/memory/AiConnectionsSection", () => ({ AiConnectionsSection: () => null }));
vi.mock("@/components/settings/memory/MemorySection", async () => {
  const { useEffect } = await import("react");
  return {
    MemorySection: ({ onReadyChange, onSettledChange }: { onReadyChange?: (r: boolean) => void; onSettledChange?: (r: boolean) => void }) => {
      useEffect(() => {
        onReadyChange?.(h.ready);
        onSettledChange?.(true);
      }, [onReadyChange, onSettledChange]);
      return null;
    },
  };
});

const page = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Settings />
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("pestaña Memoria cuando la sección no aplica", () => {
  it("no hay pestaña Memoria", () => {
    page("/settings");
    expect(screen.queryByRole("tab", { name: /Memoria/ })).toBeNull();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Mi cuenta", "Mi startup", "Integraciones"]);
  });

  it("un enlace directo a ?block=memory cae en Mi cuenta", () => {
    page("/settings?block=memory");
    expect(screen.getByRole("tab", { name: "Mi cuenta" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("pestaña Memoria: contador y asentamiento", () => {
  it("con contador 2 y la sección oculta una vez asentada, no hay pestaña", async () => {
    h.count = 2;
    h.ready = false;
    page("/settings");
    await screen.findByRole("tab", { name: "Mi cuenta" });
    expect(screen.queryByRole("tab", { name: /Memoria/ })).toBeNull();
  });

  it("cuando la sección aplica, la pestaña aparece una sola vez, al final y con su contador", async () => {
    h.count = 2;
    h.ready = true;
    page("/settings");
    expect(await screen.findByRole("tab", { name: "Memoria 2 por confirmar" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab", { name: /Memoria/ })).toHaveLength(1);
    expect(screen.getAllByRole("tab").map((t) => t.textContent?.replace(/\d.*$/, "").trim())).toEqual(["Mi cuenta", "Mi startup", "Integraciones", "Memoria"]);
  });
});

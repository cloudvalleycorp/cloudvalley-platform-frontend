import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Metrics from "@/pages/Metrics";

// Interruptor de planillas apagado (valor real de SHEETS_VISIBLE, ADR-0072 y D170): sin mock de features.
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useReadOnly", () => ({ useReadOnly: () => ({ readOnly: false, reason: null, explanation: null, writeProps: {} }) }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: true, loading: false, user: { id: "u1" } }),
}));
vi.mock("@/contexts/AssistantContext", () => ({ useOpenAssistant: () => () => {} }));
vi.mock("@/hooks/useFinancialMetrics", () => ({
  useFinancialMetrics: () => ({ metrics: [], warnings: [], fundRequired: [], loading: false, entries: {}, logs: [], reload: vi.fn() }),
}));
const sheets = vi.hoisted(() => ({ connections: [{ connection_id: "k1" }] as unknown[] }));
vi.mock("@/hooks/useSheetsSources", () => ({
  useSheetsSources: () => ({ rawFields: [], connections: sheets.connections, accounts: [], loading: false, reload: vi.fn() }),
}));
const explorerProps = vi.hoisted(() => ({ last: null as Record<string, unknown> | null }));
vi.mock("@/components/metrics/MetricsOverviewTab", () => ({ MetricsOverviewTab: () => <div>overview</div> }));
vi.mock("@/components/metrics/MetricsExplorerTab", () => ({
  MetricsExplorerTab: (p: Record<string, unknown>) => {
    explorerProps.last = p;
    return <div>explorador</div>;
  },
}));
vi.mock("@/components/metrics/MetricsDataSourcesTab", () => ({ MetricsDataSourcesTab: () => <div>pantalla de fuentes</div> }));
vi.mock("@/components/metrics/MetricsDataHealthTab", () => ({ MetricsDataHealthTab: () => <div>pantalla de salud</div> }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}
const open = (url: string) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[url]}>
        <Metrics />
        <Where />
      </MemoryRouter>
    </QueryClientProvider>
  );

describe("Metrics con planillas ocultas", () => {
  it.each(["sources", "health"])("?tab=%s, aunque haya conexiones, vuelve a /metrics sin pantalla de planillas", (tab) => {
    open(`/metrics?tab=${tab}`);
    expect(screen.getByTestId("where").textContent).toBe("/metrics");
    expect(screen.queryByText("pantalla de fuentes")).not.toBeInTheDocument();
    expect(screen.queryByText("pantalla de salud")).not.toBeInTheDocument();
    expect(screen.getByText("overview")).toBeInTheDocument();
  });

  it("la puerta de la primera planilla (?conectar=1) tampoco abre Fuentes", () => {
    sheets.connections = [];
    open("/metrics?tab=sources&conectar=1");
    expect(screen.getByTestId("where").textContent).toBe("/metrics");
    expect(screen.queryByText("pantalla de fuentes")).not.toBeInTheDocument();
  });

  it("Valores no ofrece 'Conectar una planilla' ni conectar una fuente", () => {
    sheets.connections = [];
    open("/metrics?tab=explorer");
    expect(screen.queryByRole("button", { name: "Conectar una planilla" })).not.toBeInTheDocument();
    expect(screen.queryByText(/planilla/i)).not.toBeInTheDocument();
    expect(explorerProps.last?.canConnectSource).toBe(false);
  });
});

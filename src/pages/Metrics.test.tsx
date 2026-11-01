import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import Metrics from "@/pages/Metrics";

vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: true, loading: false, user: { id: "u1" } }),
}));
vi.mock("@/contexts/AssistantContext", () => ({ useOpenAssistant: () => () => {} }));
vi.mock("@/hooks/useFinancialMetrics", () => ({
  useFinancialMetrics: () => ({
    metrics: [],
    warnings: [],
    fundRequired: [],
    loading: false,
    entries: { m_cac: { "2026-10": 1 } },
    logs: [],
    reload: vi.fn(),
  }),
}));
vi.mock("@/hooks/useSheetsSources", () => ({
  useSheetsSources: () => ({ rawFields: [], connections: [], accounts: [], loading: false, reload: vi.fn() }),
}));
const overviewProps = vi.hoisted(() => ({ last: null as Record<string, unknown> | null }));
vi.mock("@/components/metrics/MetricsOverviewTab", () => ({
  MetricsOverviewTab: (props: Record<string, unknown>) => {
    overviewProps.last = props;
    return (
      <button onClick={() => (props.onGoToInput as (m: { id: string }) => void)({ id: "m_cac" })}>cargar desde overview</button>
    );
  },
}));
vi.mock("@/components/metrics/MetricsExplorerTab", () => ({ MetricsExplorerTab: () => <div>explorador</div> }));
vi.mock("@/components/metrics/MetricsDataSourcesTab", () => ({ MetricsDataSourcesTab: () => null }));
vi.mock("@/components/metrics/MetricsDataHealthTab", () => ({ MetricsDataHealthTab: () => null }));

function Where() {
  const l = useLocation();
  return <div data-testid="where">{l.pathname + l.search}</div>;
}

describe("Metrics: cableado de 'Cargar' desde el Overview", () => {
  it("le pasa las entradas cargadas y el botón lleva al Explorador con ?load=<id>", () => {
    render(
      <MemoryRouter initialEntries={["/metrics?tab=overview"]}>
        <Metrics />
        <Where />
      </MemoryRouter>
    );
    expect(overviewProps.last?.entries).toEqual({ m_cac: { "2026-10": 1 } });
    expect(overviewProps.last?.onGoToScenario).toBeUndefined();
    fireEvent.click(screen.getByText("cargar desde overview"));
    const where = screen.getByTestId("where").textContent ?? "";
    expect(where).toContain("tab=explorer");
    expect(where).toContain("load=m_cac");
    expect(where).not.toContain("scenario");
  });

  it("el subtítulo del Explorador describe la carga", () => {
    render(
      <MemoryRouter initialEntries={["/metrics?tab=explorer"]}>
        <Metrics />
      </MemoryRouter>
    );
    expect(screen.getByText("Cargá tus números y entendé de dónde sale cada métrica.")).toBeInTheDocument();
  });
});

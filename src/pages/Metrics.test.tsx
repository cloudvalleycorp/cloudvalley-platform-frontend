import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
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
const sheets = vi.hoisted(() => ({ connections: [] as unknown[] }));
vi.mock("@/hooks/useSheetsSources", () => ({
  useSheetsSources: () => ({ rawFields: [], connections: sheets.connections, accounts: [], loading: false, reload: vi.fn() }),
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
vi.mock("@/components/metrics/MetricsDataSourcesTab", () => ({ MetricsDataSourcesTab: () => <div>pantalla de fuentes</div> }));
vi.mock("@/components/metrics/MetricsDataHealthTab", () => ({ MetricsDataHealthTab: () => <div>pantalla de salud</div> }));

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

describe("Metrics: Fuentes y Salud solo con planillas conectadas", () => {
  const abrir = (tab: string) =>
    render(
      <MemoryRouter initialEntries={[`/metrics?tab=${tab}`]}>
        <Metrics />
        <Where />
      </MemoryRouter>
    );

  it.each(["sources", "health"])("sin conexiones, ?tab=%s muestra el Explorador con un aviso", (tab) => {
    sheets.connections = [];
    abrir(tab);
    expect(screen.getByRole("status")).toHaveTextContent("Esa sección no está disponible para tu startup todavía");
    expect(screen.getByText("explorador")).toBeInTheDocument();
  });

  it("con una conexión, ?tab=sources y ?tab=health se muestran", () => {
    sheets.connections = [{ connection_id: "c1" }];
    abrir("sources");
    expect(screen.getByText("pantalla de fuentes")).toBeInTheDocument();
    cleanup();
    abrir("health");
    expect(screen.getByText("pantalla de salud")).toBeInTheDocument();
    sheets.connections = [];
  });
});

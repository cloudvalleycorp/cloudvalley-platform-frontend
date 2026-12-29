import { describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import Metrics from "@/pages/Metrics";

const owner = vi.hoisted(() => ({ is_owner: true }));
vi.mock("@/components/AppLayout", () => ({ AppLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("@/hooks/useReadOnly", () => ({ useReadOnly: () => ({ readOnly: false, reason: null, explanation: null, writeProps: {} }) }));
vi.mock("@/contexts/AuthContext", () => ({
  useAuth: () => ({ role: "user", company_id: "c1", is_owner: owner.is_owner, loading: false, user: { id: "u1" } }),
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
const premium = vi.hoisted(() => ({ locked: false }));
// Estas pruebas describen la interfaz con planillas: el interruptor va encendido (apagado lo cubre Metrics.sheetsHidden).
vi.mock("@/lib/features", async (orig) => ({
  ...(await orig<typeof import("@/lib/features")>()),
  SHEETS_VISIBLE: true,
  usePremiumStatus: () => ({ loading: false, failed: false, locked: premium.locked, retry: vi.fn() }),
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
  it("le pasa las entradas cargadas y el botón lleva a Valores con ?load=<id>", () => {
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

  it("FND-26: el H1 de ?tab=explorer es Valores y el del Resumen es Métricas, igual que el menú", () => {
    render(
      <MemoryRouter initialEntries={["/metrics?tab=explorer"]}>
        <Metrics />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { level: 1, name: "Valores" })).toBeInTheDocument();
    expect(screen.queryByText("Explorador")).toBeNull();
    cleanup();
    render(
      <MemoryRouter initialEntries={["/metrics"]}>
        <Metrics />
      </MemoryRouter>
    );
    expect(screen.getByRole("heading", { level: 1, name: "Métricas" })).toBeInTheDocument();
  });

  it("el subtítulo de Valores describe la carga", () => {
    render(
      <MemoryRouter initialEntries={["/metrics?tab=explorer"]}>
        <Metrics />
      </MemoryRouter>
    );
    expect(screen.getByText("Carga tus números y mira de dónde sale cada métrica.")).toBeInTheDocument();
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

  it.each(["sources", "health"])("sin conexiones, ?tab=%s muestra Valores con un aviso", (tab) => {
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

describe("Metrics: la puerta de la primera planilla", () => {
  const abrir = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <Metrics />
        <Where />
      </MemoryRouter>
    );

  it("sin planillas, ?tab=sources&connect=1 abre Fuentes de datos en vez de caer a Valores", () => {
    sheets.connections = [];
    abrir("/metrics?tab=sources&connect=1");
    expect(screen.getByText("pantalla de fuentes")).toBeInTheDocument();
    expect(screen.queryByText(/Esa sección no está disponible/)).not.toBeInTheDocument();
  });

  it("sin planillas, Salud de datos sigue cayendo a Valores aunque venga conectar=1", () => {
    sheets.connections = [];
    abrir("/metrics?tab=health&connect=1");
    expect(screen.getByText("explorador")).toBeInTheDocument();
  });

  it("sin planillas, Valores ofrece 'Conectar una planilla' y lleva a la puerta", () => {
    sheets.connections = [];
    abrir("/metrics?tab=explorer");
    fireEvent.click(screen.getByRole("button", { name: "Conectar una planilla" }));
    expect(screen.getByTestId("where").textContent).toBe("/metrics?tab=sources&connect=1");
  });

  it("con planillas no ofrece el acceso", () => {
    sheets.connections = [{ connection_id: "c1" }];
    abrir("/metrics?tab=explorer");
    expect(screen.queryByRole("button", { name: "Conectar una planilla" })).not.toBeInTheDocument();
    sheets.connections = [];
  });

  it("un miembro que no es dueño no ve 'Conectar una planilla' ni el aviso premium (D-08)", () => {
    owner.is_owner = false;
    sheets.connections = [];
    premium.locked = true;
    abrir("/metrics?tab=explorer");
    expect(screen.getByText("explorador")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Conectar una planilla" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Esta función es premium/)).not.toBeInTheDocument();
    premium.locked = false;
    owner.is_owner = true;
  });

  it("sin plan premium no ofrece la acción ni menciona Premium (D125)", () => {
    sheets.connections = [];
    premium.locked = true;
    abrir("/metrics?tab=explorer");
    expect(screen.queryByText(/parte de Premium/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Conectar una planilla" })).not.toBeInTheDocument();
    premium.locked = false;
  });
});

describe("Metrics > Overview: el mes por defecto es el último mes cerrado (FND-19)", () => {
  const closed = (() => {
    const d = new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
    return { month: d.getMonth() + 1, year: d.getFullYear() };
  })();
  const open = (url: string) =>
    render(
      <MemoryRouter initialEntries={[url]}>
        <Metrics />
      </MemoryRouter>
    );

  it("sin ?month= arranca en el último mes cerrado, no en el mes en curso", () => {
    cleanup();
    open("/metrics?tab=overview");
    expect(overviewProps.last?.period).toEqual(closed);
  });

  it("un ?month= inválido o futuro cae al último mes cerrado y lo avisa", () => {
    for (const mes of ["basura", "2999-01"]) {
      cleanup();
      open(`/metrics?tab=overview&month=${mes}`);
      expect(overviewProps.last?.period).toEqual(closed);
      expect(screen.getByText("Ese mes no está disponible. Te mostramos el último mes cerrado.")).toBeTruthy();
    }
  });
});

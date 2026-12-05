import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { MetricsOverviewTab } from "@/components/metrics/MetricsOverviewTab";
import type { MetricDef } from "@/lib/metrics";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";

const evaluated = vi.hoisted(() => ({ values: {} as Record<string, Record<string, number>> }));
const scenarioArgs = vi.hoisted(() => ({ calls: [] as unknown[][] }));
const authState = vi.hoisted(() => ({ value: null as { role: string; is_owner: boolean } | null }));

vi.mock("@/contexts/AuthContext", async (orig) => ({ ...(await orig<typeof import("@/contexts/AuthContext")>()), useOptionalAuth: () => authState.value }));

vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: (...args: unknown[]) => {
    scenarioArgs.calls.push(args);
    return { values: evaluated.values, valuesActual: null, skipped: [], loading: false };
  },
}));
vi.mock("@/hooks/useMetricHighlights", () => ({
  useMetricHighlights: () => ({ highlights: null, loading: false, error: false, load: vi.fn() }),
}));
vi.mock("@/hooks/useDashboardKpis", () => ({
  useDashboardKpis: (_c: string | null, defaults: string[]) => ({ kpiIds: defaults, saving: false, saveKpis: vi.fn() }),
}));
vi.mock("@/hooks/useCompanySettings", () => ({
  useCompanySettings: () => ({ settings: { number_format: "es", timezone: null }, isLoading: false }),
}));
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: () => null,
  Line: () => null,
}));

function def(p: Partial<MetricDef> & { id: string; name: string }): MetricDef {
  return {
    category: "revenue",
    metric_type: "input",
    input_key: null,
    value_type: "money",
    source: null,
    source_connection_id: null,
    formula_expression: null,
    query: null,
    unit: null,
    formula: null,
    description: null,
    why_it_matters: null,
    benchmark: null,
    order_index: 0,
    metric_class: "custom",
    standard_key: null,
    currency: null,
    source_role: null,
    ...p,
  };
}

const cac = def({ id: "m_cac", name: "CAC", input_key: "cac" });
const nuevos = def({ id: "m_nuevos", name: "Clientes nuevos", input_key: "clientes_nuevos", value_type: "count" });
const total = def({
  id: "tmt",
  name: "Total Monto Transacciones",
  metric_type: "calculated",
  metric_class: "standard",
  standard_key: "revenue",
  unit: "USD",
  query: { type: "arithmetic", operator: "*", left: { type: "metric_ref", metric_id: "m_cac" }, right: { type: "metric_ref", metric_id: "m_nuevos" } },
});

function renderOverview(opts: { fundRequired?: FundRequiredMetricRow[]; entries?: Record<string, Record<string, number>>; onGoToInput?: () => void } = {}) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <MetricsOverviewTab
          companyId="c1"
          metrics={[cac, nuevos, total]}
          warnings={[]}
          fundRequired={opts.fundRequired ?? []}
          rawFields={[]}
          loading={false}
          onChanged={() => {}}
          onGoToExplorer={() => {}}
          entries={opts.entries ?? { m_cac: { "2026-1": 1 } }}
          onGoToInput={opts.onGoToInput}
          onOpenMetric={() => {}}
        />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

const req = (p: Partial<FundRequiredMetricRow>): FundRequiredMetricRow => ({
  requirement_id: "r1",
  source_fund_id: "f1",
  source_fund_name: "Fondo Uno",
  is_mandatory: true,
  linked_own_metric_id: null,
  compliance_status: "unfulfilled",
  name: "Burn rate",
  description: null,
  why_it_matters: null,
  unit: "USD",
  value_type: "money",
  periodicity: "monthly",
  ...p,
});

describe("Overview sin escenarios", () => {
  it("no muestra escenarios ni los pide al calcular", () => {
    evaluated.values = {};
    scenarioArgs.calls = [];
    renderOverview();
    expect(screen.queryByText(/Forecast|Presupuesto|Cargar escenario/)).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: /Escenario/i })).not.toBeInTheDocument();
    expect(scenarioArgs.calls.every((c) => c[3] === undefined)).toBe(true);
  });

  it("el botón de KPIs dice Elegir KPIs, sin contador", () => {
    renderOverview();
    expect(screen.getByRole("button", { name: "Elegir KPIs" })).toBeInTheDocument();
    expect(screen.queryByText(/KPIs \(\d+\/\d+\)/)).not.toBeInTheDocument();
  });
});

describe("Overview: qué te falta cargar", () => {
  it("una tarjeta sin datos dice qué falta y el botón lleva a la fila", () => {
    evaluated.values = {};
    const onGoToInput = vi.fn();
    renderOverview({ onGoToInput });
    expect(screen.getByText("Te falta cargar: CAC, Clientes nuevos")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Sin datos suficientes|Sin datos para este período/);
    fireEvent.click(screen.getByRole("button", { name: /Cargar CAC/ }));
    expect(onGoToInput).toHaveBeenCalledWith(expect.objectContaining({ id: "m_cac" }));
  });

  it("con su dato no muestra el aviso, con formato es-AR", () => {
    const now = new Date();
    const pk = `${now.getFullYear()}-${now.getMonth() + 1}`;
    const period = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    evaluated.values = { tmt: { [period]: 1_700_000 } };
    renderOverview({ entries: { m_cac: { [pk]: 1 }, m_nuevos: { [pk]: 1 } } });
    expect(screen.queryByText(/Te falta cargar/)).not.toBeInTheDocument();
    // B8-02: sin moneda conocida, solo el número (nunca "$" por la unidad "USD").
    expect(screen.getByText("1,7M")).toBeInTheDocument();
  });
});

describe("Overview: bloques", () => {
  it("Qué podemos mejorar y Destacados son un solo bloque con un solo botón y sin autoría de IA", () => {
    renderOverview();
    expect(screen.getByText("Qué podemos mejorar")).toBeInTheDocument();
    expect(screen.queryByText("Destacados")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Buscar mejoras|Generar/ })).toHaveLength(1);
    expect(document.body.textContent).not.toMatch(/con IA|Generado|Sugerido/);
  });

  it("los requisitos van debajo de los KPIs si ya están vinculados, sin el chip 'Todavía no exigido'", () => {
    renderOverview({ fundRequired: [req({ linked_own_metric_id: "m_cac", compliance_status: "not_required_then" })] });
    const kpis = screen.getByText("KPIs principales");
    const reqs = screen.getByText("Requisitos de tus fondos");
    expect(kpis.compareDocumentPosition(reqs) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Todavía no exigido")).not.toBeInTheDocument();
  });

  it("los requisitos sin vincular suben arriba de los KPIs", () => {
    renderOverview({ fundRequired: [req({})] });
    const kpis = screen.getByText("KPIs principales");
    const reqs = screen.getByText("Requisitos de tus fondos");
    expect(reqs.compareDocumentPosition(kpis) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole("button", { name: "Marcar como no aplica" })).toBeInTheDocument();
  });
});

describe("Overview: período del dato y objetivos táctiles", () => {
  const now = new Date();
  const month = (offset: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };

  it("'Dato de {mes}' solo aparece cuando el último período no tiene valor y se usa uno anterior", () => {
    evaluated.values = { tmt: { [month(2)]: 100, [month(0)]: null as unknown as number } };
    renderOverview();
    const mes = new Date(now.getFullYear(), now.getMonth() - 2, 1).toLocaleDateString("es-AR", { month: "long" });
    expect(screen.getByText(`Dato de ${mes}`)).toBeInTheDocument();
  });

  it("si el valor es del último período del rango no se escribe 'Dato de'", () => {
    evaluated.values = { tmt: { [month(1)]: 90, [month(0)]: 100 } };
    renderOverview();
    expect(screen.queryByText(/^Dato de /)).not.toBeInTheDocument();
  });

  it("Elegir KPIs mide al menos 44 px y no hay rangos de 3, 6 y 12 meses que no cambian nada", () => {
    renderOverview();
    expect(screen.getByRole("button", { name: "Elegir KPIs" })).toHaveClass("hit-target");
    for (const name of ["3 meses", "6 meses", "12 meses"]) {
      expect(screen.queryByRole("radio", { name })).not.toBeInTheDocument();
    }
  });
});

describe("crédito agotado en Qué podemos mejorar: audiencia real (D109)", () => {
  const run = async (auth: { role: string; is_owner: boolean }) => {
    authState.value = auth;
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ code: "credits_exhausted" }), { status: 403 }));
    renderOverview();
    fireEvent.click(screen.getByRole("button", { name: /Buscar mejoras/ }));
    return waitFor(() => expect(screen.getByText(/Ya usaste tus consultas de IA de este mes/)).toBeInTheDocument()).then(() => document.body.textContent ?? "");
  };
  it("al miembro no se le ofrece buscar mejoras (el servidor solo lo permite a quien administra)", () => {
    authState.value = { role: "user", is_owner: false };
    renderOverview();
    expect(screen.queryByRole("button", { name: /Buscar mejoras/ })).not.toBeInTheDocument();
    expect(screen.getByText(/La búsqueda la hace quien administra tu startup/)).toBeInTheDocument();
  });
  it("el dueño sí ve cómo ampliar el cupo", async () => {
    const text = await run({ role: "user", is_owner: true });
    expect(text).toMatch(/escríbenos a team@cloudvalley\.vc/);
  });
});

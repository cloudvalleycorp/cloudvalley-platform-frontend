import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MetricsOverviewTab } from "@/components/metrics/MetricsOverviewTab";
import type { MetricDef } from "@/lib/metrics";

// Misma regla que el Dashboard: lectura de KPIs en error, ni default ni selector.
vi.mock("recharts", () => ({ ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, LineChart: () => null, Line: () => null }));
vi.mock("@/hooks/useCompanySettings", () => ({ useCompanySettings: () => ({ settings: { number_format: "es", timezone: null }, isLoading: false }) }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => ({ role: "user", is_owner: true }) }));
const roState = vi.hoisted(() => ({ on: false }));
vi.mock("@/hooks/useReadOnly", () => ({
  useReadOnly: () => ({ readOnly: roState.on, reason: null, explanation: roState.on ? "Tu startup está en solo lectura." : null, writeProps: roState.on ? { disabled: true, "aria-disabled": true } : {} }),
}));
const fetchKpis = vi.hoisted(() => vi.fn());
vi.mock("@/lib/dashboardKpis", async (orig) => ({ ...(await orig<typeof import("@/lib/dashboardKpis")>()), fetchDashboardKpiIds: fetchKpis }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({ useEvaluatedMetrics: () => ({ values: {}, loading: false }) }));
vi.mock("@/hooks/useMetricHighlights", () => ({ useMetricHighlights: () => ({ highlights: null, loading: false, error: false, load: vi.fn() }) }));
vi.mock("@/components/metrics/FundRequiredMetricsSection", () => ({ FundRequiredMetricsSection: () => null }));
vi.mock("@/components/metrics/MetricCoverageReviewDialog", () => ({ MetricCoverageReviewDialog: () => null }));
vi.mock("@/components/metrics/KpiPickerDialog", () => ({ KpiPickerDialog: ({ open }: { open: boolean }) => (open ? <div>selector abierto</div> : null) }));

const mk = (id: string, name: string, key: string): MetricDef => ({
  id, name, category: "revenue", metric_type: "input", input_key: key, value_type: "money", source: null, source_connection_id: null,
  formula_expression: null, query: null, unit: "USD", formula: null, description: null, why_it_matters: null, benchmark: null,
  order_index: 0, metric_class: "standard", standard_key: key, currency: null, source_role: null,
});
const mrr = mk("m_mrr", "MRR", "mrr");
const cash = mk("m_cash", "Caja", "cash");
const custom = { ...mk("m_x", "Propia", "x"), metric_class: "custom", standard_key: null } as MetricDef;

const renderOverview = (metrics: MetricDef[] = [mrr, cash]) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MetricsOverviewTab
        companyId="c1" metrics={metrics} warnings={[]} fundRequired={[]} rawFields={[]} loading={false}
        onChanged={() => {}} onGoToExplorer={() => {}} onOpenMetric={() => {}}
        entries={{ m_mrr: { "2026-12": 90000 }, m_cash: { "2026-12": 5000 } }}
        period={{ month: 12, year: 2026 }} onPeriodChange={() => {}}
      />
    </QueryClientProvider>,
  );

describe("MetricsOverviewTab: lectura de los KPIs guardados", () => {
  beforeEach(() => {
    fetchKpis.mockReset();
    roState.on = false;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15));
  });

  it("con la lectura en error no muestra tarjetas del default y no abre el selector", async () => {
    fetchKpis.mockRejectedValue(new Error("500"));
    renderOverview();
    expect(await screen.findByText("No pudimos cargar tus KPIs.")).toBeInTheDocument();
    expect(screen.queryByText("$90k")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Elegir KPIs/ })).toBeDisabled();
    expect(screen.queryByText("selector abierto")).not.toBeInTheDocument();
  });

  it("al reintentar con éxito vuelve la lista guardada", async () => {
    fetchKpis.mockRejectedValueOnce(new Error("500")).mockResolvedValue(["m_cash"]);
    renderOverview();
    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toHaveAccessibleName("KPIs principales");
    await waitFor(() => expect(screen.getByText("$5k")).toBeInTheDocument());
    expect(screen.queryByText("$90k")).not.toBeInTheDocument();
    expect(screen.queryByText("No pudimos cargar tus KPIs.")).not.toBeInTheDocument();
  });

  it("con null del servidor se ve el default y con lista guardada, esa lista", async () => {
    fetchKpis.mockResolvedValue(null);
    const a = renderOverview();
    expect(await screen.findByText("$90k")).toBeInTheDocument();
    expect(screen.getByText("Son las cifras estándar de tu startup. Para elegir otras, usa el botón Elegir KPIs.")).toBeInTheDocument();
    a.unmount();
    fetchKpis.mockResolvedValue(["m_cash"]);
    renderOverview();
    expect(await screen.findByText("$5k")).toBeInTheDocument();
    expect(screen.queryByText("$90k")).not.toBeInTheDocument();
    expect(screen.queryByText("Son las cifras estándar de tu startup. Para elegir otras, usa el botón Elegir KPIs.")).not.toBeInTheDocument();
  });

  it("con error de lectura no aparece la línea de sugerencia", async () => {
    fetchKpis.mockRejectedValue(new Error("500"));
    renderOverview();
    await screen.findByText("No pudimos cargar tus KPIs.");
    expect(screen.queryByText("Son las cifras estándar de tu startup. Para elegir otras, usa el botón Elegir KPIs.")).not.toBeInTheDocument();
  });

  it("sin tarjetas por defecto mientras carga la lectura ni al llegar una lista guardada", async () => {
    let resolve!: (v: string[]) => void;
    fetchKpis.mockReturnValue(new Promise<string[]>((r) => (resolve = r)));
    renderOverview();
    expect(screen.queryByText("$90k")).not.toBeInTheDocument();
    expect(screen.queryByText(/Son las cifras estándar/)).not.toBeInTheDocument();
    resolve(["m_cash"]);
    expect(await screen.findByText("$5k")).toBeInTheDocument();
    expect(screen.queryByText("$90k")).not.toBeInTheDocument();
  });

  it("estado C: sin lista guardada y sin tarjetas, con un solo Elegir KPIs", async () => {
    fetchKpis.mockResolvedValue(null);
    renderOverview([custom]);
    expect(await screen.findByText("Todavía no has elegido KPIs para esta startup.")).toBeInTheDocument();
    expect(screen.getByText("Elige hasta 12 cifras para ver de un vistazo cómo va tu startup.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Elegir KPIs/ })).toHaveLength(1);
    expect(screen.queryByText("Ir a Métricas")).not.toBeInTheDocument();
  });

  it("estado D: lista guardada vacía, con un solo Elegir KPIs", async () => {
    fetchKpis.mockResolvedValue([]);
    renderOverview([custom]);
    expect(await screen.findByText("Las cifras que elegiste ya no están disponibles.")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Elegir KPIs/ })).toHaveLength(1);
  });

  it("solo lectura: sin línea, botón deshabilitado y explicación visible", async () => {
    roState.on = true;
    fetchKpis.mockResolvedValue(null);
    renderOverview();
    expect(await screen.findByText("$90k")).toBeInTheDocument();
    expect(screen.queryByText(/Son las cifras estándar/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Elegir KPIs/ })).toBeDisabled();
    const note = screen.getByText("Tu startup está en solo lectura.");
    expect(note).toBeVisible();
    // La explicación va en el cuerpo, no en el slot de acción de la cabecera.
    expect(screen.getByRole("button", { name: /Elegir KPIs/ }).parentElement).not.toContainElement(note);
  });

  it("solo lectura en el vacío: botón deshabilitado y explicación visible", async () => {
    roState.on = true;
    fetchKpis.mockResolvedValue(null);
    renderOverview([custom]);
    expect(await screen.findByText("Todavía no has elegido KPIs para esta startup.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Elegir KPIs/ })).toBeDisabled();
    expect(screen.getByText("Tu startup está en solo lectura.")).toBeInTheDocument();
  });
});

describe("MetricsOverviewTab: cabecera única de KPIs", () => {
  beforeEach(() => {
    fetchKpis.mockReset();
    roState.on = false;
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15));
  });

  it("la tarjeta de una métrica estándar rotula con el nombre de la métrica, no con la etiqueta de la clave", async () => {
    fetchKpis.mockResolvedValue(null);
    renderOverview([{ ...mrr, name: "Ingreso mensual propio" }]);
    expect(await screen.findByText("Ingreso mensual propio")).toBeInTheDocument();
  });

  it("la sección no es una tarjeta con borde: el título y el botón van sin contenedor con borde", async () => {
    fetchKpis.mockResolvedValue(null);
    renderOverview();
    const heading = await screen.findByRole("heading", { name: "KPIs principales" });
    expect(heading.closest("section")).toBeNull();
    expect(heading.closest(".border")).toBeNull();
  });

  it("en solo lectura Cargar valores queda deshabilitado", async () => {
    roState.on = true;
    fetchKpis.mockResolvedValue(["m_mrr", "m_cash"]);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MetricsOverviewTab
          companyId="c1" metrics={[mrr, cash]} warnings={[]} fundRequired={[]} rawFields={[]} loading={false}
          onChanged={() => {}} onGoToExplorer={() => {}} onOpenMetric={() => {}}
          entries={{ m_mrr: { "2026-12": 90000 } }}
          period={{ month: 12, year: 2026 }} onPeriodChange={() => {}}
        />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("button", { name: "Cargar valores" })).toBeDisabled();
  });
});

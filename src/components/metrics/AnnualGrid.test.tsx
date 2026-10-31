import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AnnualGrid } from "@/components/metrics/AnnualGrid";
import type { MetricDef } from "@/lib/metrics";

const evalState = vi.hoisted(() => ({ loading: false }));
vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({
    values: evalState.loading
      ? {}
      : {
          mrr: { "2026-01": 155000, "2026-02": 155000, "2026-03": 155000 },
          margen: { "2026-01": 72, "2026-02": 72 },
          varcac: { "2026-02": 12500, "2026-05": 12500 },
        },
    skipped: [],
    loading: evalState.loading,
  }),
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

const revenue = def({ id: "m_rev", name: "Revenue", input_key: "revenue", currency: "USD" });
const cac = def({ id: "m_cac", name: "CAC", input_key: "cac", currency: "USD" });
const mrr = def({
  id: "mrr",
  name: "MRR",
  metric_type: "calculated",
  unit: "USD",
  query: { type: "metric_ref", metric_id: "m_rev" },
});
const varcac = def({
  id: "varcac",
  name: "CAC anterior",
  metric_type: "calculated",
  unit: "USD",
  query: { type: "metric_ref", metric_id: "m_cac", period_offset: -1 },
});
const margen = def({ id: "margen", name: "Margen", metric_type: "calculated", unit: "%", query: { type: "metric_ref", metric_id: "m_cac" } });

function renderGrid(loading = false) {
  evalState.loading = loading;
  render(
    <MemoryRouter>
      <AnnualGrid
        year={2026}
        onYearChange={() => {}}
        inputDefs={[revenue, cac]}
        calcDefs={[mrr, margen, varcac]}
        allInputDefs={[revenue, cac]}
        allCalcDefs={[mrr, margen, varcac]}
        entries={{ m_rev: { "2026-1": 155000, "2026-2": 155000 }, m_cac: { "2026-1": 12500, "2026-2": 12500, "2026-3": 12500 } }}
        onSaveBatch={async () => []}
        privacy={{}}
        onInfo={() => {}}
        companyId="c1"
        numberFormat="es"
      />
    </MemoryRouter>
  );
}

describe("AnnualGrid: un solo formato y valores arrastrados", () => {
  it("las celdas llevan solo el número con el formateador único y la moneda va una vez por fila", () => {
    renderGrid();
    expect(screen.getAllByText("12.500").length).toBeGreaterThan(0);
    expect(screen.getAllByText("155.000").length).toBeGreaterThan(0);
    expect(screen.getAllByText("72,0%").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/155\.0k|72\.0%|\$12\.500/);
    // Ninguna celda repite el código de moneda; las filas lo dicen junto al nombre.
    for (const cell of document.querySelectorAll("tbody td:not(:first-child)")) {
      expect(cell.textContent).not.toMatch(/USD/);
    }
    const cacRow = screen.getByText("CAC").closest("tr") as HTMLElement;
    const mrrRow = screen.getByText("MRR").closest("tr") as HTMLElement;
    expect(within(cacRow).getByText("· USD")).toBeInTheDocument();
    expect(within(mrrRow).getByText("· USD")).toBeInTheDocument();
  });

  it("un valor calculado de un mes en que falta un dato necesario se marca como arrastrado, con texto para lector de pantalla", () => {
    renderGrid();
    const row = screen.getByText("MRR").closest("tr") as HTMLElement;
    // Marzo: MRR trae valor pero Revenue no tiene dato ese mes.
    expect(within(row).getAllByText(/arrastrado del mes anterior/i)).toHaveLength(1);
    expect(row.querySelector("[aria-label*='arrastrado']")).toBeNull();
    expect(screen.getByText(/Arrastrado \(cursiva y subrayado punteado\)/)).toBeInTheDocument();
  });

  it("sin valores arrastrados la fila no marca nada", () => {
    renderGrid();
    const row = screen.getByText("Margen").closest("tr") as HTMLElement;
    expect(within(row).queryAllByText(/arrastrado/i)).toHaveLength(0);
  });

  it("una referencia con period_offset se mira en el mes desplazado: solo se marca si falta ahí", () => {
    renderGrid();
    const row = screen.getByText("CAC anterior").closest("tr") as HTMLElement;
    // Febrero (CAC cargado en enero): no es arrastrado. Mayo (CAC sin cargar en abril): sí.
    expect(within(row).getAllByText(/arrastrado del mes anterior/i)).toHaveLength(1);
  });

  it("la tabla tiene scroll horizontal y el último mes alcanzable", () => {
    renderGrid();
    expect(screen.getByRole("region", { name: /tabla anual/i })).toHaveClass("overflow-x-auto");
    expect(screen.getByText("Dic")).toBeInTheDocument();
  });

  it("mientras se evalúa no hay '—' en las filas calculadas: hay un indicador de carga", () => {
    renderGrid(true);
    const row = screen.getByText("MRR").closest("tr") as HTMLElement;
    expect(within(row).queryAllByText("—")).toHaveLength(0);
    expect(within(row).getAllByRole("status", { name: "Calculando" }).length).toBe(12);
  });

  it("las flechas de año son objetivos de 44 px", () => {
    renderGrid();
    expect(screen.getByRole("button", { name: "Año anterior" })).toHaveClass("h-11", "w-11");
    expect(screen.getByRole("button", { name: "Año siguiente" })).toHaveClass("h-11", "w-11");
  });
});

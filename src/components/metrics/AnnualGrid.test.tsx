import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AnnualGrid } from "@/components/metrics/AnnualGrid";
import type { MetricDef } from "@/lib/metrics";

vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({
    values: { mrr: { "2026-01": 155000, "2026-02": 155000, "2026-03": 155000 }, margen: { "2026-01": 72, "2026-02": 72 } },
    skipped: [],
    loading: false,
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
const margen = def({ id: "margen", name: "Margen", metric_type: "calculated", unit: "%", query: { type: "metric_ref", metric_id: "m_cac" } });

function renderGrid() {
  render(
    <MemoryRouter>
      <AnnualGrid
        year={2026}
        onYearChange={() => {}}
        inputDefs={[revenue, cac]}
        calcDefs={[mrr, margen]}
        allInputDefs={[revenue, cac]}
        allCalcDefs={[mrr, margen]}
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
  it("todas las celdas usan el formateador único con el formato de la empresa", () => {
    renderGrid();
    expect(screen.getAllByText("USD 12.500").length).toBeGreaterThan(0);
    expect(screen.getAllByText("USD 155.000").length).toBeGreaterThan(0);
    expect(screen.getAllByText("72,0%").length).toBeGreaterThan(0);
    expect(document.body.textContent).not.toMatch(/155\.0k|72\.0%|\$12\.500/);
  });

  it("un valor calculado de un mes en que falta un dato necesario se marca como arrastrado", () => {
    renderGrid();
    const row = screen.getByText("MRR").closest("tr") as HTMLElement;
    // Marzo: MRR trae valor pero Revenue no tiene dato ese mes.
    const arrastrados = within(row).getAllByLabelText(/arrastrado/i);
    expect(arrastrados).toHaveLength(1);
    expect(screen.getByText(/arrastrado: valor de un mes anterior/i)).toBeInTheDocument();
  });

  it("sin valores arrastrados no hay leyenda", () => {
    renderGrid();
    // La fila Margen depende de CAC, que tiene dato en enero y febrero: nada arrastrado.
    const row = screen.getByText("Margen").closest("tr") as HTMLElement;
    expect(within(row).queryAllByLabelText(/arrastrado/i)).toHaveLength(0);
  });

  it("la tabla tiene scroll horizontal visible y el último mes alcanzable", () => {
    renderGrid();
    expect(screen.getByRole("region", { name: /tabla anual/i })).toHaveClass("overflow-x-auto");
    expect(screen.getByText("Dic")).toBeInTheDocument();
  });
});

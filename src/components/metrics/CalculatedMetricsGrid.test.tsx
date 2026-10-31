import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CalculatedMetricsGrid } from "@/components/metrics/CalculatedMetricsGrid";
import type { MetricDef } from "@/lib/metrics";

vi.mock("@/hooks/useEvaluatedMetrics", () => ({
  useEvaluatedMetrics: () => ({ values: {}, skipped: [], loading: false }),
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
  id: "ingresos_totales_calculados",
  name: "Ingresos totales calculados",
  metric_type: "calculated",
  formula_expression: "cac * clientes_nuevos",
  formula: "cac * clientes_nuevos",
  unit: "USD",
});

function renderGrid(currentInputs: Record<string, number>, onLoadInput = vi.fn()) {
  render(
    <CalculatedMetricsGrid
      metrics={[total]}
      currentInputs={currentInputs}
      prevInputs={{}}
      historyInputs={[]}
      inputDefs={[cac, nuevos]}
      calcDefs={[total]}
      companyId="c1"
      period={{ month: 10, year: 2026 }}
      onInfo={() => {}}
      onLoadInput={onLoadInput}
    />
  );
  return onLoadInput;
}

describe("CalculatedMetricsGrid: qué te falta cargar", () => {
  it("sin datos dice qué falta cargar y el botón lleva a la primera fila", () => {
    const onLoad = renderGrid({});
    expect(screen.getByText("Te falta cargar: CAC, Clientes nuevos")).toBeInTheDocument();
    expect(screen.queryByText(/Sin datos suficientes/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cargar CAC/ }));
    expect(onLoad).toHaveBeenCalledWith(expect.objectContaining({ id: "m_cac" }));
  });

  it("con todos sus datos no muestra el aviso", () => {
    renderGrid({ cac: 100, clientes_nuevos: 3 });
    expect(screen.queryByText(/Te falta cargar/)).not.toBeInTheDocument();
    expect(screen.getByText("$300")).toBeInTheDocument();
  });

  it("la tarjeta no muestra identificadores internos", () => {
    renderGrid({});
    expect(document.body.textContent).not.toMatch(/ingresos_totales_calculados|clientes_nuevos/);
    expect(screen.getByText("CAC * Clientes nuevos")).toBeInTheDocument();
  });
});

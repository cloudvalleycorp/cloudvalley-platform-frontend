import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MetricsManager } from "@/components/metrics/MetricsManager";
import type { MetricDef } from "@/lib/metrics";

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
const clientes = def({ id: "m_cli", name: "Clientes nuevos", input_key: "clientes", value_type: "count" });
const gasto = def({
  id: "gasto",
  name: "Gasto por cliente",
  metric_type: "calculated",
  query: { type: "arithmetic", operator: "/", left: { type: "metric_ref", metric_id: "m_cac" }, right: { type: "metric_ref", metric_id: "m_cli" } },
});
const tasaCierre = def({
  id: "tasa",
  name: "Tasa de Cierre",
  metric_type: "calculated",
  category: "ventas",
  query: { type: "aggregation", aggregation: "count", field_key: null, distinct_field_key: null, filters: [] },
});
const all = [cac, clientes, gasto, tasaCierre];

function renderManager() {
  const onSelect = vi.fn();
  render(
    <MetricsManager
      metrics={all}
      categories={[
        { id: "revenue", label: "Revenue" },
        { id: "ventas", label: "Ventas" },
      ]}
      allMetrics={all}
      rawFields={[]}
      entries={{ m_cac: { "2026-10": 100 } }}
      onSelect={onSelect}
      onCreateNew={() => {}}
    />
  );
  return onSelect;
}

describe("MetricsManager: Todas las métricas", () => {
  it("solo ofrece buscador y categoría, sin filtros de tipo ni de origen", () => {
    renderManager();
    expect(screen.getByLabelText("Buscar métrica…")).toBeInTheDocument();
    expect(screen.queryByText("Todos los tipos")).not.toBeInTheDocument();
    expect(screen.queryByText("Todos los orígenes")).not.toBeInTheDocument();
    expect(screen.getByText("Todas las categorías")).toBeInTheDocument();
  });

  it("en tarjetas cada métrica dice si tiene dato o falta cargar", () => {
    renderManager();
    const list = screen.getByRole("list", { name: "Métricas en tarjetas" });
    const item = (name: string) => within(list).getByText(name).closest("li") as HTMLElement;
    expect(within(item("CAC")).getByText("Con dato")).toBeInTheDocument();
    expect(within(item("Clientes nuevos")).getByText("Falta cargar")).toBeInTheDocument();
    expect(within(item("Gasto por cliente")).getByText("Falta cargar")).toBeInTheDocument();
  });

  it("las calculadas sin fuente ni datos se agrupan bajo Sin datos", () => {
    const onSelect = renderManager();
    const list = screen.getByRole("list", { name: "Métricas en tarjetas" });
    expect(within(list).queryByText("Tasa de Cierre")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Sin datos \(1\)/ }));
    fireEvent.click(within(screen.getByRole("list", { name: "Métricas sin datos" })).getByText("Tasa de Cierre"));
    expect(onSelect).toHaveBeenCalledWith(tasaCierre);
  });

  it("no repite 'Calculada' en cada fila", () => {
    renderManager();
    expect(screen.queryByText("Calculada")).not.toBeInTheDocument();
  });
});

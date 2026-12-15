import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { QueryBuilder } from "@/components/metrics/query-builder/QueryBuilder";
import { flattenSimpleSources } from "@/components/metrics/query-builder/SimpleSourceList";
import { blankAggregationNode, wrapInArithmetic, type QuerySpec } from "@/lib/querySpec";

// Interruptor de planillas apagado (valor real): el constructor no ofrece sumar columnas de una planilla,
// pero una métrica que ya las usa se abre completa.
describe("QueryBuilder con planillas ocultas", () => {
  it("el punto de partida ofrece solo fórmulas entre métricas y números fijos", () => {
    render(<QueryBuilder value={null} onChange={vi.fn()} rawFields={[]} metricOptions={[]} />);
    expect(screen.queryByRole("button", { name: "Agregación de datos" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Otra métrica" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Número fijo" })).toBeInTheDocument();
  });

  it("combinar un nodo no agrega un operando de planilla", () => {
    const onChange = vi.fn();
    const value: QuerySpec = { type: "metric_ref", metric_id: "m1" };
    render(<QueryBuilder value={value} onChange={onChange} rawFields={[]} metricOptions={[{ id: "m1", name: "Revenue" } as never]} />);
    screen.getAllByRole("button", { name: /Combinar|Sumar/ })[0]?.click();
    for (const call of onChange.mock.calls) expect(JSON.stringify(call[0])).not.toContain('"aggregation"');
  });

  it("una métrica existente con una agregación de planilla se sigue abriendo", () => {
    const q = wrapInArithmetic("+", blankAggregationNode(), { type: "metric_ref", metric_id: "m1" });
    expect(() =>
      render(<QueryBuilder value={q} onChange={vi.fn()} rawFields={[]} metricOptions={[{ id: "m1", name: "Revenue" } as never]} />)
    ).not.toThrow();
    expect(screen.getByText("Vista previa:")).toBeInTheDocument();
    expect(flattenSimpleSources(blankAggregationNode())).toHaveLength(1);
  });
});

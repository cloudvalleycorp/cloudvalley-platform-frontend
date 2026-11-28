import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricReadSummary } from "@/components/metrics/MetricReadSummary";
import type { MetricDef } from "@/lib/metrics";
import type { FundRequiredMetricRow } from "@/lib/metricRequirements";

const def = (over: Partial<MetricDef>) => ({ id: "x", name: "X", metric_type: "input", input_key: null, source: null, query: null, formula_expression: null, formula: null, ...over }) as unknown as MetricDef;
const ventas = def({ id: "m-ventas", name: "Ventas", input_key: "ventas" });
const margen = def({
  id: "m-margen",
  name: "Margen",
  metric_type: "calculated",
  query: { type: "arithmetic", operator: "/", left: { type: "metric_ref", metric_id: "m-ventas" }, right: { type: "constant", value: 2 } },
});
const req = { requirement_id: "r1", name: "Ventas mensuales", source_fund_name: "Fondo Norte", linked_own_metric_id: "m-ventas" } as unknown as FundRequiredMetricRow;

describe("MetricReadSummary", () => {
  it("una calculada dice cómo se calcula con nombres legibles, sin identificadores", () => {
    render(<MetricReadSummary metric={margen} allMetrics={[ventas, margen]} fundRequired={[]} />);
    expect(screen.getByText("Cómo se calcula")).toBeTruthy();
    expect(screen.getByText("Ventas ÷ 2")).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/m-ventas|_/);
  });

  it("dónde se usa lista métricas y pedidos de fondos", () => {
    render(<MetricReadSummary metric={ventas} allMetrics={[ventas, margen]} fundRequired={[req]} />);
    expect(screen.getByText("Dónde se usa")).toBeTruthy();
    expect(screen.getByText("Cálculo de Margen")).toBeTruthy();
    expect(screen.getByText("Pedido «Ventas mensuales» de Fondo Norte")).toBeTruthy();
  });

  it("sin los pedidos de fondos no inventa nada: omite Dónde se usa", () => {
    render(<MetricReadSummary metric={ventas} allMetrics={[ventas, margen]} />);
    expect(screen.queryByText("Dónde se usa")).toBeNull();
    expect(screen.getByText("Se carga a mano cada mes.")).toBeTruthy();
  });

  it("sin usos lo dice", () => {
    render(<MetricReadSummary metric={margen} allMetrics={[ventas, margen]} fundRequired={[]} />);
    expect(screen.getByText(/No la usa ninguna otra métrica ni pedido de un fondo que veamos desde aquí/)).toBeTruthy();
  });

  it("sin allMetrics (inversor, editor de reportes) igual muestra la definición, sin ids internos", () => {
    render(<MetricReadSummary metric={margen} />);
    expect(screen.getByText("Cómo se calcula")).toBeTruthy();
    expect(document.body.textContent).toMatch(/÷ 2/);
    expect(document.body.textContent).not.toMatch(/m-ventas|_/);
    expect(screen.queryByText("Dónde se usa")).toBeNull();
  });

  it("abrir el resumen con usos repetidos no emite avisos de claves duplicadas", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<MetricReadSummary metric={ventas} allMetrics={[ventas, margen, margen]} fundRequired={[req, req]} />);
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

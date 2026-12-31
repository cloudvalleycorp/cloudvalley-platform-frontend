import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { UnitGroupCharts, type ChartSeries } from "@/components/metrics/UnitGroupCharts";

vi.mock("recharts", async () => {
  const React = await import("react");
  const Pass = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>;
  return { ResponsiveContainer: Pass, LineChart: Pass, CartesianGrid: () => null, XAxis: () => null, YAxis: () => null, Line: () => null };
});

const mk = (name: string, unit: string, current: number): ChartSeries => ({ name, unit, current, spark: [current, current, current, current, current, current] });

describe("UnitGroupCharts: leyenda por gráfico", () => {
  it("cada gráfico trae su propia leyenda con el nombre de sus series, no una sola para todos", () => {
    render(
      <UnitGroupCharts
        series={[mk("MRR", "USD", 100), mk("Ingresos", "USD", 120), mk("Clientes activos", "clientes", 7)]}
        months={["a", "b", "c", "d", "e", "f"]}
        numberFormat="es"
        numberFormatLoading={false}
      />,
    );
    const legends = screen.getAllByRole("group").filter((g) => /^KPIs del gráfico en /.test(g.getAttribute("aria-label") ?? ""));
    expect(legends).toHaveLength(2);
    const names = legends.map((g) => within(g).getAllByRole("button").map((b) => b.textContent));
    // La leyenda del grupo de USD no incluye la serie de otra unidad.
    const usd = legends.find((g) => within(g).queryByRole("button", { name: /MRR/ }));
    expect(usd).toBeTruthy();
    expect(within(usd as HTMLElement).queryByRole("button", { name: /Clientes activos/ })).toBeNull();
    expect(within(usd as HTMLElement).getByRole("button", { name: /Ingresos/ })).toBeInTheDocument();
    expect(names.flat()).toHaveLength(3);
    // MRR e Ingresos comparten gráfico: su muestra (color por posición) los distingue.
    const dash = (el: HTMLElement) => el.querySelector("line")?.getAttribute("stroke");
    const mrr = within(usd as HTMLElement).getByRole("button", { name: /MRR/ });
    const ing = within(usd as HTMLElement).getByRole("button", { name: /Ingresos/ });
    expect(dash(mrr)).not.toBe(dash(ing));
  });
});

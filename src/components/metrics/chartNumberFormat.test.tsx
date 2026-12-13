import { cloneElement, useEffect, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MetricHistoryChart } from "@/components/metrics/MetricHistoryChart";
import { UnitGroupCharts } from "@/components/metrics/UnitGroupCharts";
import type { MetricDef } from "@/lib/metrics";

// jsdom no mide: Recharts no dibuja nada. Los dobles exponen lo que formatea el eje y el tooltip.
const lineChartMounts = vi.hoisted(() => ({ count: 0 }));
vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: ReactElement }) => cloneElement(children),
  LineChart: ({ children }: { children: ReactNode }) => {
    useEffect(() => {
      lineChartMounts.count += 1;
    }, []);
    return <div data-testid="chart">{children}</div>;
  },
  Line: () => null,
  XAxis: () => null,
  CartesianGrid: () => null,
  ReferenceLine: () => null,
  YAxis: ({ tickFormatter }: { tickFormatter: (v: number) => string }) => <span data-testid="eje">{tickFormatter(84000)}</span>,
  Tooltip: ({ formatter }: { formatter: (v: number) => string[] }) => <span data-testid="tooltip">{formatter(84000)[0]}</span>,
}));

const metric = { id: "mrr", name: "MRR", unit: "USD" } as unknown as MetricDef;
const history = [
  { year: 2026, month: 3, value: 100 },
  { year: 2026, month: 4, value: 115 },
];

const historyChart = (numberFormat: "es" | "en" | null, numberFormatLoading = false) =>
  render(<MetricHistoryChart metric={metric} history={history} numberFormat={numberFormat} numberFormatLoading={numberFormatLoading} />);

describe("MetricHistoryChart: formato de numeración", () => {
  it.each([
    ["es", "+84000,0%", "$84,0k"],
    ["en", "+84000.0%", "$84.0k"],
    [null, "+84000,0%", "$84,0k"],
  ] as const)("con %s formatea eje y tooltip en ambos modos", (nf, change, absolute) => {
    historyChart(nf);
    const grouped = nf === "en" ? change.replace("84000", "84,000") : change.replace("84000", "84.000");
    expect(screen.getByTestId("eje")).toHaveTextContent(grouped);
    expect(screen.getByTestId("tooltip")).toHaveTextContent(grouped);
    fireEvent.click(screen.getByRole("button", { name: "$" }));
    expect(screen.getByTestId("eje")).toHaveTextContent(absolute);
    expect(screen.getByTestId("tooltip")).toHaveTextContent(absolute);
  });

  it("al cambiar de % cambio a valor remonta el gráfico (sin animar desde la serie anterior)", () => {
    lineChartMounts.count = 0;
    historyChart("es");
    expect(lineChartMounts.count).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "$" }));
    expect(lineChartMounts.count).toBe(2);
  });

  it("mientras carga el formato muestra el skeleton y no dibuja el gráfico", () => {
    historyChart(null, true);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando el gráfico de MRR");
    expect(screen.queryByTestId("chart")).toBeNull();
  });
});

const series = [{ name: "MRR", unit: "USD", spark: [null, 84000], current: 84000 }];
const groupCharts = (numberFormat: "es" | "en" | null, numberFormatLoading = false) =>
  render(<UnitGroupCharts series={series} months={["mar", "abr"]} numberFormat={numberFormat} numberFormatLoading={numberFormatLoading} />);

describe("UnitGroupCharts: formato de numeración", () => {
  it.each([
    ["es", "$84,0k"],
    ["en", "$84.0k"],
    [null, "$84,0k"],
  ] as const)("con %s formatea la leyenda y el eje", (nf, expected) => {
    groupCharts(nf);
    expect(screen.getByRole("button", { name: new RegExp("MRR") })).toHaveTextContent(expected);
    expect(screen.getByTestId("eje")).toHaveTextContent(expected);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("mientras carga el formato muestra el skeleton y ninguna cifra", () => {
    groupCharts(null, true);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando los gráficos de los KPIs");
    expect(screen.queryByText(/84/)).toBeNull();
    expect(screen.queryByTestId("chart")).toBeNull();
  });
});

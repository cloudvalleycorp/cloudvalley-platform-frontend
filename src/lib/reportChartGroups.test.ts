import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  MAX_SERIES_PER_CHART,
  chartTokenNumber,
  groupByUnit,
  seriesColor,
  seriesDash,
  splitSeriesGroups,
} from "./reportChartGroups";

// En vitest "tokens.css?raw" llega vacío (no procesa CSS): se lee el archivo del disco.
const tokensCss = readFileSync(resolve(__dirname, "../styles/tokens.css"), "utf8");

const setRootTokens =(tokens: Record<string, string>) => {
  for (const [name, value] of Object.entries(tokens)) document.documentElement.style.setProperty(name, value);
};

afterEach(() => document.documentElement.removeAttribute("style"));

describe("splitSeriesGroups", () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `KPI ${i + 1}`, unit: "$" }));

  it("deja igual un grupo de hasta cuatro series", () => {
    const groups = splitSeriesGroups(groupByUnit(items(4)));
    expect(groups).toHaveLength(1);
    expect(groups[0].items).toHaveLength(MAX_SERIES_PER_CHART);
  });

  it("parte un grupo de seis en cuatro y dos, en orden, con la continuación rotulada", () => {
    const groups = splitSeriesGroups(groupByUnit(items(6)));
    expect(groups.map((g) => g.key)).toEqual(["USD", "USD (continuación)"]);
    expect(groups.map((g) => g.items.map((s) => s.name))).toEqual([
      ["KPI 1", "KPI 2", "KPI 3", "KPI 4"],
      ["KPI 5", "KPI 6"],
    ]);
  });
});

describe("color y patrón por posición", () => {
  it("cada posición tiene su color de token", () => {
    expect([0, 1, 2, 3].map(seriesColor)).toEqual(["var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)"]);
  });

  it("sin tokens cargados el trazo es continuo y las medidas quedan sin definir", () => {
    expect(seriesDash(1)).toBeUndefined();
    expect(chartTokenNumber("--chart-axis-w-lg")).toBeUndefined();
  });

  it("tokens.css define cuatro patrones distintos: el primero continuo", () => {
    expect(tokensCss.length).toBeGreaterThan(1000);
    const dashes = [1, 2, 3, 4].map((n) => tokensCss.match(new RegExp(`--chart-dash-${n}:([^;]+);`))?.[1].trim());
    expect(dashes[0]).toBe("none");
    expect(new Set(dashes).size).toBe(4);
  });

  it("lee el valor del token desde el documento", () => {
    // jsdom no calcula variables de una hoja de estilos: se fijan en línea sobre la raíz.
    setRootTokens({ "--chart-dash-1": "none", "--chart-dash-2": "6 4", "--chart-axis-w-lg": "96px" });
    expect(seriesDash(0)).toBeUndefined();
    expect(seriesDash(1)).toBe("6 4");
    expect(seriesDash(5)).toBe("6 4");
    expect(chartTokenNumber("--chart-axis-w-lg")).toBe(96);
  });
});

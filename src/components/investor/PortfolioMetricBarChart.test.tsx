import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { BarLabel } from "./PortfolioMetricBarChart";
import { categoryAxisWidth, labelReserve, categoryTickProps } from "./portfolioBarData";

function renderLabel(props: Parameters<typeof BarLabel>[0]) {
  const { container } = render(
    <svg>
      <BarLabel {...props} />
    </svg>,
  );
  return container.querySelector("text");
}

describe("BarLabel (rótulo de la barra de comparación)", () => {
  beforeEach(() => {
    document.documentElement.style.setProperty("--space-1", "4px");
    document.documentElement.style.setProperty("--chart-bar-size", "24px");
  });
  afterEach(() => {
    document.documentElement.style.removeProperty("--space-1");
    document.documentElement.style.removeProperty("--chart-bar-size");
  });

  it("una fila sin barra (width y height NaN) ubica el rótulo junto al eje, alineado con su fila y sin NaN", () => {
    const text = renderLabel({ x: 10, y: 100, width: Number.NaN, height: Number.NaN, value: "Sin dato" });
    expect(text?.textContent).toBe("Sin dato");
    expect(text?.getAttribute("x")).toBe("14");
    expect(text?.getAttribute("y")).toBe("112");
    expect(text?.outerHTML).not.toContain("NaN");
  });

  it("una fila con barra pone el rótulo a la derecha de la barra, centrado en su alto", () => {
    const text = renderLabel({ x: 10, y: 100, width: 80, height: 24, value: "USD 84.000" });
    expect(text?.getAttribute("x")).toBe("94");
    expect(text?.getAttribute("y")).toBe("112");
  });

  it("sin posición finita no dibuja nada", () => {
    expect(renderLabel({ x: Number.NaN, y: 1, value: "Sin dato" })).toBeNull();
  });
});

describe("categoryAxisWidth (ancho del eje de nombres)", () => {
  beforeEach(() => {
    document.documentElement.style.setProperty("--chart-category-w", "128px");
    document.documentElement.style.setProperty("--text-xs", "12px");
    document.documentElement.style.setProperty("--space-2", "8px");
    // 6 px por carácter: lo suficiente para comprobar el cálculo sin depender de la fuente.
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      font: "",
      measureText: (t: string) => ({ width: t.length * 6 }),
    } as unknown as CanvasRenderingContext2D);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    ["--chart-category-w", "--text-xs", "--space-2"].forEach((n) => document.documentElement.style.removeProperty(n));
  });

  it("nombres cortos: se ajusta al más largo más un respiro, sin el hueco del tope", () => {
    expect(categoryAxisWidth(["Acme", "Beta Labs"])).toBe(9 * 6 + 8);
  });
  it("un nombre largo no pasa del tope del token", () => {
    expect(categoryAxisWidth(["Una startup con un nombre larguísimo S.A."])).toBe(128);
  });
  it("sin canvas usa el tope", () => {
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    expect(categoryAxisWidth(["Acme"])).toBe(128);
  });
});

describe("categoryTickProps (texto del eje de nombres)", () => {
  afterEach(() => document.documentElement.style.removeProperty("--text-xs"));

  it("lleva el tamaño y la fuente en style, que es con lo que Recharts mide dónde partir el nombre", () => {
    document.documentElement.style.setProperty("--text-xs", "12px");
    const p = categoryTickProps();
    expect(p.style).toEqual({ fontSize: "12px", fontFamily: "var(--font-sans)" });
    expect(p.fontSize).toBe(12);
    expect(p.fill).toBe("var(--chart-axis-text)");
  });
});

describe("labelReserve (margen derecho para el rótulo de la barra más larga)", () => {
  beforeEach(() => {
    for (const [k, v] of [["--space-1", "4px"], ["--space-2", "8px"], ["--space-12", "48px"], ["--text-xs", "12px"]]) document.documentElement.style.setProperty(k, v);
  });
  afterEach(() => {
    for (const k of ["--space-1", "--space-2", "--space-12", "--text-xs"]) document.documentElement.style.removeProperty(k);
  });

  it("un rótulo largo reserva más que el mínimo y uno corto no baja de --space-12", () => {
    expect(labelReserve(["$1"])).toBe(48);
    const long = labelReserve(["$ 1.234.567.890,76", "$217.76"]);
    expect(long).toBeGreaterThan(48);
    // 18 caracteres a 12 px: al menos lo que ocupa el texto, sin recortarlo.
    expect(long).toBeGreaterThanOrEqual(18 * 12 * 0.5);
  });
});

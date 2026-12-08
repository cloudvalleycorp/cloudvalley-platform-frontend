import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { BarLabel } from "./PortfolioMetricBarChart";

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

// B8-02: el gráfico del reporte usa números es-AR y no rotula con una moneda que no se conoce.
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { UnitGroupCharts } from "@/components/metrics/UnitGroupCharts";

// recharts (ResponsiveContainer) necesita ResizeObserver, que jsdom no trae.
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} } as unknown as typeof ResizeObserver;

const months = ["may", "jun", "jul"];

describe("UnitGroupCharts: formato y moneda (B8-02)", () => {
  it("valores sin moneda: el chip lo dice y el grupo no se rotula USD", () => {
    render(
      <UnitGroupCharts
        months={months}
        series={[{ name: "Revenue", unit: "USD", spark: [9_000, 10_500, 18_000], current: 18_000, currency: null, sparkCurrencies: [null, null, null] }]}
      />
    );
    expect(screen.getByText("18,0k (sin moneda)")).toBeInTheDocument();
    expect(screen.getByText("Montos sin moneda")).toBeInTheDocument();
    expect(screen.queryByText("USD")).toBeNull();
    expect(document.body.textContent).not.toMatch(/\$|18\.0k/);
  });

  it("valores en una moneda: el chip y el grupo llevan el código", () => {
    render(
      <UnitGroupCharts
        months={months}
        series={[{ name: "Revenue", unit: "USD", spark: [9_000, 10_500, 18_000], current: 18_000, currency: "USD", sparkCurrencies: ["USD", "USD", "USD"] }]}
      />
    );
    expect(screen.getByText("USD 18,0k")).toBeInTheDocument();
    expect(screen.getByText("USD")).toBeInTheDocument();
  });

  it("un porcentaje usa coma decimal", () => {
    render(<UnitGroupCharts months={months} series={[{ name: "Churn", unit: "%", spark: [4.2, null, 3.5], current: 3.5 }]} />);
    expect(screen.getByText("3,5%")).toBeInTheDocument();
  });
});

import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricInfoSheet } from "@/components/metrics/MetricInfoSheet";
import type { MetricDef } from "@/lib/metrics";

const metric = {
  id: "ltv-cac",
  name: "LTV/CAC",
  category: "revenue",
  metric_type: "calculated",
  input_key: null,
  value_type: "ratio",
  unit: "x",
  source: null,
  source_connection_id: null,
  description: "Relación entre el valor de un cliente y lo que cuesta conseguirlo.",
  why_it_matters: "Indica si la adquisición es rentable.",
  benchmark: "3x o más es saludable",
} as unknown as MetricDef;

describe("MetricInfoSheet: benchmarks", () => {
  it("no muestra el benchmark aunque la métrica lo traiga del backend", () => {
    render(
      <MemoryRouter>
        <MetricInfoSheet metric={metric} onClose={() => {}} numberFormat="es" numberFormatLoading={false} />
      </MemoryRouter>
    );
    expect(screen.getByText("Indica si la adquisición es rentable.")).toBeInTheDocument();
    expect(screen.queryByText("3x o más es saludable")).not.toBeInTheDocument();
    expect(screen.queryByText("Benchmark")).not.toBeInTheDocument();
  });
});

describe("MetricInfoSheet: formato de numeración (ADR-0069)", () => {
  const sheet = (numberFormat: "es" | "en" | null, numberFormatLoading = false) =>
    render(
      <MemoryRouter>
        <MetricInfoSheet
          metric={metric}
          onClose={() => {}}
          history={[{ year: 2026, month: 4, value: 13.5 }]}
          numberFormat={numberFormat}
          numberFormatLoading={numberFormatLoading}
        />
      </MemoryRouter>
    );

  it("el único período sale con el formato de la startup", () => {
    sheet("en");
    expect(screen.getByText(/13\.50x/)).toBeInTheDocument();
  });

  it("sin formato configurado, ya cargado, se lee como es", () => {
    sheet(null);
    expect(screen.getByText(/13,50x/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("mientras carga el formato muestra el skeleton y ninguna cifra", () => {
    sheet(null, true);
    expect(screen.getByRole("status")).toHaveTextContent("Cargando el valor de LTV/CAC");
    expect(screen.queryByText(/13[.,]50x/)).toBeNull();
  });
});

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
        <MetricInfoSheet metric={metric} onClose={() => {}} />
      </MemoryRouter>
    );
    expect(screen.getByText("Indica si la adquisición es rentable.")).toBeInTheDocument();
    expect(screen.queryByText("3x o más es saludable")).not.toBeInTheDocument();
    expect(screen.queryByText("Benchmark")).not.toBeInTheDocument();
  });
});

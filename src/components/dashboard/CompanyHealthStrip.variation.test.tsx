import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CompanyHealthStrip } from "@/components/dashboard/CompanyHealthStrip";
import type { MetricDef } from "@/lib/metrics";

vi.mock("@/components/metrics/KpiPickerDialog", () => ({ KpiPickerDialog: () => null }));
const metric = { id: "m1", name: "MRR", unit: "number", standard_key: "mrr" } as unknown as MetricDef;
const renderIt = (series: Record<string, number>) =>
  render(
    <MemoryRouter>
      <CompanyHealthStrip metrics={[metric]} selectedIds={["m1"]} values={{ m1: series }} loading={false} monthLabel="octubre" saving={false} onChangeSelected={vi.fn()} />
    </MemoryRouter>,
  );

describe("Dashboard: variación rotulada (F.4)", () => {
  it("dice contra qué mes compara", () => {
    renderIt({ "2026-09": 100, "2026-10": 112 });
    expect(screen.getByText(/vs\. septiembre/)).toBeInTheDocument();
    expect(screen.getByText(/12,0%/)).toBeInTheDocument();
  });
  it("si falta el mes anterior rotula con el último dato anterior", () => {
    renderIt({ "2026-07": 100, "2026-10": 150 });
    expect(screen.getByText(/vs\. julio/)).toBeInTheDocument();
  });
  it("sin dato anterior no inventa variación", () => {
    renderIt({ "2026-10": 150 });
    expect(screen.getByText(/Sin comparación/)).toBeInTheDocument();
    expect(screen.queryByText(/vs\./)).not.toBeInTheDocument();
  });
});

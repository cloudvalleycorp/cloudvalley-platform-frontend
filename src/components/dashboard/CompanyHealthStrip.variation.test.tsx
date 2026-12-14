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
      <CompanyHealthStrip metrics={[metric]} selectedIds={["m1"]} values={{ m1: series }} loading={false} monthLabel="octubre" saving={false} onChangeSelected={vi.fn()} numberFormat="es" />
    </MemoryRouter>,
  );

describe("Dashboard: variación rotulada (F.4)", () => {
  it("dice contra qué mes compara", () => {
    renderIt({ "2026-09": 100, "2026-10": 112 });
    expect(screen.getByText(/vs\. septiembre/)).toBeInTheDocument();
    expect(screen.getByText(/12%/)).toBeInTheDocument();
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
  it("las cifras usan el formato de numeración de la startup (coma en es, punto en en)", () => {
    const ratio = { id: "m2", name: "Magic Number", unit: "x" } as unknown as MetricDef;
    const money = { id: "m3", name: "Caja", unit: "USD" } as unknown as MetricDef;
    const strip = (nf: "es" | "en") => (
      <MemoryRouter>
        <CompanyHealthStrip metrics={[ratio, money]} selectedIds={["m2", "m3"]} values={{ m2: { "2026-10": 48.46 }, m3: { "2026-10": 31000 } }} loading={false} monthLabel="octubre" saving={false} onChangeSelected={vi.fn()} numberFormat={nf} />
      </MemoryRouter>
    );
    const { unmount } = render(strip("es"));
    expect(screen.getByText("48,46x")).toBeInTheDocument();
    expect(screen.getByText("$31k")).toBeInTheDocument();
    unmount();
    render(strip("en"));
    expect(screen.getByText("48.46x")).toBeInTheDocument();
  });
});

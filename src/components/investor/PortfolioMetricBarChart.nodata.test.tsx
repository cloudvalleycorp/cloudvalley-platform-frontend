import { describe, expect, it, vi } from "vitest";
import { cloneElement } from "react";
import { render } from "@testing-library/react";

vi.mock("recharts", async (orig) => {
  const real = await orig<typeof import("recharts")>();
  return {
    ...real,
    ResponsiveContainer: ({ children }: { children: React.ReactElement }) => (
      <div style={{ width: 400, height: 300 }}>{cloneElement(children, { width: 400, height: 300 })}</div>
    ),
  };
});
import { PortfolioMetricBarChart } from "./PortfolioMetricBarChart";
const req = { requirement_id: "r1", name: "Caja", value_type: "number" } as unknown as Parameters<typeof PortfolioMetricBarChart>[0]["requirement"];

describe("PortfolioMetricBarChart sin dato en ninguna startup", () => {
  it("rotula 'Sin dato' en cada fila", () => {
    const { container } = render(
      <PortfolioMetricBarChart requirement={req} rows={[
        { name: "A", value: null, status: "unknown" },
        { name: "B", value: null, status: "unknown" },
        { name: "C", value: null, status: "no_data" },
      ]} />,
    );
    const labels = Array.from(container.querySelectorAll("text")).map((t) => t.textContent);
    expect(labels.filter((l) => l === "Sin dato")).toHaveLength(3);
  });
});

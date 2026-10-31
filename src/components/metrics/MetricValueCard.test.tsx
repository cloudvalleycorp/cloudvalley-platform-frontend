import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricValueCard } from "@/components/metrics/MetricValueCard";

vi.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  LineChart: () => null,
  Line: () => null,
}));

function card(change: number | null) {
  const { container } = render(
    <MetricValueCard name="MRR" unit="USD" onInfo={() => {}} current={1_700_000} missing={[]} change={change} sparkData={[]} numberFormat="es" />
  );
  return container;
}

describe("MetricValueCard: variación", () => {
  it("con 0,0% no hay flecha y dice que no cambió", () => {
    const c = card(0.04);
    expect(screen.getByText("Sin cambios vs mes anterior")).toBeInTheDocument();
    expect(c.querySelector(".lucide-arrow-up, .lucide-arrow-down")).toBeNull();
  });

  it("con una variación real hay flecha y porcentaje con el formato de la startup", () => {
    const c = card(12.5);
    expect(c.querySelector(".lucide-arrow-up")).not.toBeNull();
    expect(screen.getByText(/12,5% vs mes anterior/)).toBeInTheDocument();
  });

  it("una baja muestra la flecha hacia abajo", () => {
    const c = card(-3);
    expect(c.querySelector(".lucide-arrow-down")).not.toBeNull();
  });

  it("el valor sale con formato es-AR", () => {
    card(null);
    expect(screen.getByText("$1,7M")).toBeInTheDocument();
  });
});

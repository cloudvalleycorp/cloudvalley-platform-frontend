import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MetricValueCard } from "@/components/metrics/MetricValueCard";
import { MissingInputsNotice } from "@/components/metrics/MissingInputsNotice";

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
    expect(screen.getByText("1,7M")).toBeInTheDocument();
  });
});

describe("MetricValueCard: aviso de datos faltantes (H-1)", () => {
  it("el aviso con párrafo y botón es HTML válido: sin <div> ni <p> dentro de un <p>", () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    render(
      <MetricValueCard
        name="LTV/CAC"
        unit={null}
        onInfo={() => {}}
        current={null}
        missing={["x"]}
        missingMessage={<MissingInputsNotice names={["CAC"]} onLoad={() => {}} />}
        change={null}
        sparkData={[]}
      />
    );
    expect(screen.getByText("Te falta cargar: CAC")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cargar CAC" })).toBeInTheDocument();
    expect(err.mock.calls.filter((c) => String(c[0]).includes("validateDOMNesting"))).toHaveLength(0);
    err.mockRestore();
  });
});

describe("MetricValueCard: valor repetido", () => {
  it("con carried muestra la leyenda y el valor sigue visible", () => {
    render(<MetricValueCard name="MRR" unit="USD" onInfo={() => {}} current={1_700_000} missing={[]} change={null} sparkData={[]} numberFormat="es" carried />);
    expect(screen.getByText("Sin dato este mes: se muestra el último valor")).toBeInTheDocument();
    expect(screen.getByText("1,7M")).toBeInTheDocument();
  });

  it("sin carried no escribe la leyenda", () => {
    card(null);
    expect(screen.queryByText(/Sin dato este mes/)).toBeNull();
  });

  it("carried sin valor no escribe la leyenda", () => {
    render(<MetricValueCard name="MRR" unit="USD" onInfo={() => {}} current={null} missing={[]} change={null} sparkData={[]} numberFormat="es" carried />);
    expect(screen.queryByText(/Sin dato este mes: se muestra/)).toBeNull();
  });
});

describe("MetricValueCard: valor de dinero sin moneda (D-07)", () => {
  const base = { name: "Revenue", unit: "USD", onInfo: () => {}, current: 15000, missing: [], change: null, sparkData: [], numberFormat: "es" as const };
  it("no afirma $ si el valor se cargó sin moneda", () => {
    render(<MetricValueCard {...base} currency={null} />);
    expect(screen.getByText("15,0k (sin moneda)")).toBeInTheDocument();
    expect(screen.queryByText(/\$/)).toBeNull();
  });
  it("con moneda conocida lleva su código (B8-02)", () => {
    render(<MetricValueCard {...base} currency="USD" />);
    expect(screen.getByText("USD 15,0k")).toBeInTheDocument();
  });
  it("con moneda desconocida no afirma $ ni USD (B8-02)", () => {
    render(<MetricValueCard {...base} />);
    expect(screen.getByText("15,0k")).toBeInTheDocument();
    expect(screen.queryByText(/\$|USD/)).toBeNull();
  });
});

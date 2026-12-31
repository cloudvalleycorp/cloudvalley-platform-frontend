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
    expect(screen.getByText("Sin cambios vs. mes anterior")).toBeInTheDocument();
    expect(c.querySelector(".lucide-arrow-up, .lucide-arrow-down")).toBeNull();
  });

  it("con una variación real hay flecha y porcentaje con el formato de la startup", () => {
    const c = card(12.5);
    expect(c.querySelector(".lucide-arrow-up")).not.toBeNull();
    expect(screen.getByText(/12,5% vs\. mes anterior/)).toBeInTheDocument();
  });

  it("una baja muestra la flecha hacia abajo", () => {
    const c = card(-3);
    expect(c.querySelector(".lucide-arrow-down")).not.toBeNull();
  });

  it("el valor sale con formato es-AR", () => {
    card(null);
    expect(screen.getByText("$1.700.000")).toBeInTheDocument();
  });

  it("solo el resumen (compact) abrevia la cifra", () => {
    render(<MetricValueCard name="MRR" unit="USD" onInfo={() => {}} current={1_700_000} missing={[]} change={null} sparkData={[]} numberFormat="es" compact />);
    expect(screen.getByText("$1,7M")).toBeInTheDocument();
  });

  it("la variación no rellena un decimal en cero", () => {
    card(15);
    expect(screen.getByText(/15% vs\. mes anterior/)).toBeInTheDocument();
  });
});

describe("MetricValueCard: formato de numeración cargando (ADR-0069)", () => {
  const base = { name: "MRR", unit: "USD", onInfo: () => {}, current: 1_700_000, missing: [], change: 12.5, sparkData: [] };

  it("muestra el skeleton, sin cifra ni variación, y no anuncia nada por su cuenta (lo anuncia la grilla)", () => {
    const { container } = render(<MetricValueCard {...base} numberFormatLoading />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(container.querySelectorAll("[data-skeleton]")).toHaveLength(2);
    expect(screen.queryByText(/\$1/)).toBeNull();
    expect(screen.queryByText(/vs\. mes anterior/)).toBeNull();
  });

  it("sin variación el skeleton es una sola línea", () => {
    const { container } = render(<MetricValueCard {...base} change={null} numberFormatLoading />);
    expect(container.querySelectorAll("[data-skeleton]")).toHaveLength(1);
  });

  it("cargado y sin formato configurado se lee como es, sin skeleton", () => {
    render(<MetricValueCard {...base} numberFormat={null} />);
    expect(screen.getByText("$1.700.000")).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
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
    expect(screen.getByText("$1.700.000")).toBeInTheDocument();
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
    render(<MetricValueCard {...base} withoutCurrency />);
    expect(screen.getByText("15.000 (sin moneda)")).toBeInTheDocument();
    expect(screen.queryByText(/\$/)).toBeNull();
  });
  it("con moneda conocida o desconocida sigue como siempre", () => {
    render(<MetricValueCard {...base} />);
    expect(screen.getByText("$15.000")).toBeInTheDocument();
  });

  it.each([
    ["es", 12.5, "12,5% vs. mes anterior"],
    ["en", 12.5, "12.5% vs. mes anterior"],
    ["es", 640, "640% vs. mes anterior"],
    ["en", 124900, "124,900% vs. mes anterior"],
  ] as const)("con formato %s y cambio %s dice %s", (nf, change, text) => {
    render(<MetricValueCard name="MRR" unit="USD" onInfo={() => {}} current={1_700_000} missing={[]} change={change} sparkData={[]} numberFormat={nf} />);
    expect(screen.getByText(text)).toBeInTheDocument();
  });
});

describe("MetricValueCard: moneyStyle code y comparación (ficha del fondo)", () => {
  it("con moneyStyle code el dólar lleva su código y 'vs. octubre' reemplaza a 'vs. mes anterior'", () => {
    render(<MetricValueCard name="MRR" unit="USD" onInfo={() => {}} current={1_172_567} missing={[]} change={12.5} sparkData={[]} numberFormat="es" moneyStyle="code" changeLabel="vs. octubre" />);
    expect(screen.getByText("USD 1.172.567")).toBeInTheDocument();
    expect(screen.getByText(/12,5% vs\. octubre/)).toBeInTheDocument();
  });
  it("sin Sin dato nunca pasa por el formato: un faltante no se vuelve cero", () => {
    render(<MetricValueCard name="MRR" unit="USD" onInfo={() => {}} current={null} missing={[]} change={null} sparkData={[]} numberFormat="es" moneyStyle="code" />);
    expect(screen.getByText("Sin dato")).toBeInTheDocument();
    expect(screen.queryByText(/USD 0/)).toBeNull();
  });
});

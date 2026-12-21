import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { CompanyHealthStrip } from "@/components/dashboard/CompanyHealthStrip";
import type { MetricDef } from "@/lib/metrics";

vi.mock("@/components/metrics/KpiPickerDialog", () => ({ KpiPickerDialog: () => null }));

// Métrica de carga (no la calculada) en dólares, y una calculada: cada una falla por su propia fuente.
const rev = { id: "rev", name: "Revenue", unit: "USD", metric_type: "input", value_type: "money", input_key: "revenue", currency: "USD" } as unknown as MetricDef;
const arpu = { id: "arpu", name: "ARPU", unit: "USD", metric_type: "calculated", value_type: null, input_key: null, currency: null } as unknown as MetricDef;

type Extra = Partial<React.ComponentProps<typeof CompanyHealthStrip>>;
const renderIt = (values: Record<string, Record<string, number | null>>, extra: Extra = {}) =>
  render(
    <MemoryRouter>
      <CompanyHealthStrip
        metrics={[rev, arpu]}
        selectedIds={["rev", "arpu"]}
        values={values}
        loading={false}
        monthLabel="noviembre"
        saving={false}
        onChangeSelected={vi.fn()}
        numberFormat={null}
        {...extra}
      />
    </MemoryRouter>,
  );

describe("Dashboard: métricas de carga y calculadas con la misma regla", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 15));
  });
  afterEach(() => vi.useRealTimers());

  it("las de carga y las calculadas muestran el mes de referencia (noviembre) igual", () => {
    renderIt({ rev: { "2026-11": 33200, "2026-12": null }, arpu: { "2026-11": 503, "2026-12": null } });
    // Noviembre es el mes de referencia: ambas lo muestran sin rótulo propio y la frase va una sola vez.
    expect(screen.getAllByText("Datos de noviembre")).toHaveLength(1);
    expect(screen.queryByText(/Dato de noviembre/)).not.toBeInTheDocument();
    expect(screen.queryByText("Sin dato")).not.toBeInTheDocument();
  });

  it("un monto cargado en otra moneda lleva su código, no un $ que no es", () => {
    renderIt({ rev: { "2026-11": 1500000, "2026-12": null }, arpu: { "2026-11": 5, "2026-12": null } }, { currencies: { "2026-11": { revenue: "ARS" } } });
    expect(screen.getByText(/^ARS /)).toBeInTheDocument();
    expect(screen.queryByText(/\$1[.,]5/)).not.toBeInTheDocument();
  });

  it("un monto cargado sin moneda lo dice", () => {
    renderIt({ rev: { "2026-11": 900, "2026-12": null }, arpu: {} }, { currencies: { "2026-11": { revenue: null } } });
    expect(screen.getByText(/900,00 \(sin moneda\)/)).toBeInTheDocument();
  });

  it("con varias monedas en un mes más reciente no muestra un mes viejo como si fuera el último", () => {
    renderIt(
      { rev: { "2026-10": 1000, "2026-11": null, "2026-12": null }, arpu: { "2026-12": 5 } },
      { currencies: { "2026-10": { revenue: "USD" } }, valuesByCurrency: { "2026-11": { revenue: { USD: 10, ARS: 9000 } } } },
    );
    expect(screen.getByText("Monedas distintas en noviembre")).toBeInTheDocument();
    expect(screen.getByText("Varias")).toBeInTheDocument();
    expect(screen.queryByText("Dato de octubre")).not.toBeInTheDocument();
    expect(screen.queryByText(/Una cifra sin dato/)).not.toBeInTheDocument();
  });

  it("si falló la lectura de lo cargado, las de carga dicen error y las calculadas siguen con su valor", () => {
    renderIt({ rev: {}, arpu: { "2026-12": 503 } }, { inputsError: true });
    expect(screen.queryByText(/Cargar el dato de noviembre/)).not.toBeInTheDocument();
    expect(screen.getByText(/No pudimos calcular tus KPIs/)).toBeInTheDocument();
    expect(screen.getByText("$503,00")).toBeInTheDocument();
  });

  it("si falló el cálculo, las calculadas dicen error y las de carga siguen con su valor", () => {
    renderIt({ rev: { "2026-12": 700 }, arpu: {} }, { error: true });
    expect(screen.getByText("$700,00")).toBeInTheDocument();
    expect(screen.getByText(/No pudimos calcular tus KPIs/)).toBeInTheDocument();
  });
});
